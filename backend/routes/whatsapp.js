// routes/whatsapp.js
const express = require("express");
const twilio = require("twilio");
const pool = require("../db/pool");
const { scoreCheckin } = require("../services/model");
const { getChatReply, containsCrisisLanguage, CRISIS_RESPONSE } = require("../services/groq");
const {
  isMedicalSymptomQuestion,
  MEDICAL_REDIRECT_RESPONSE,
  extractSuggestion,
} = require("../services/suggestionExtractor");

const router = express.Router();
const MessagingResponse = twilio.twiml.MessagingResponse;

function validateTwilioRequest(req, res, next) {
  const signature = req.headers["x-twilio-signature"];
  if (!process.env.TWILIO_AUTH_TOKEN || !process.env.PUBLIC_BACKEND_URL || !signature) {
    return next();
  }
  try {
    const url = `${process.env.PUBLIC_BACKEND_URL.replace(/\/$/, "")}/whatsapp-webhook`;
    const isValid = twilio.validateRequest(process.env.TWILIO_AUTH_TOKEN, signature, url, req.body);
    if (!isValid && process.env.NODE_ENV === "production") {
      return res.status(403).send("Invalid Twilio signature");
    }
  } catch (err) {
    console.warn("Twilio signature validation skipped:", err.message);
  }
  next();
}

async function getOrCreateSession(phoneNumber) {
  const cleanPhone = (phoneNumber || "").replace(/\D/g, "");
  const existing = await pool.query(`SELECT * FROM whatsapp_sessions WHERE phone_number = $1`, [phoneNumber]);
  if (existing.rows.length > 0) {
    const session = existing.rows[0];
    if (!session.user_id && cleanPhone.length >= 7) {
      try {
        const uRes = await pool.query(
          `SELECT id FROM users WHERE whatsapp_number LIKE $1 OR phone LIKE $1 LIMIT 1`,
          [`%${cleanPhone.slice(-10)}%`]
        );
        if (uRes.rows.length > 0) {
          await pool.query(`UPDATE whatsapp_sessions SET user_id = $1 WHERE id = $2`, [uRes.rows[0].id, session.id]);
          session.user_id = uRes.rows[0].id;
        }
      } catch (e) {}
    }
    return session;
  }

  let matchedUserId = null;
  if (cleanPhone.length >= 7) {
    try {
      const uRes = await pool.query(
        `SELECT id FROM users WHERE whatsapp_number LIKE $1 OR phone LIKE $1 LIMIT 1`,
        [`%${cleanPhone.slice(-10)}%`]
      );
      if (uRes.rows.length > 0) matchedUserId = uRes.rows[0].id;
    } catch (e) {}
  }

  const inserted = await pool.query(
    `INSERT INTO whatsapp_sessions (phone_number, user_id) VALUES ($1, $2) RETURNING *`,
    [phoneNumber, matchedUserId]
  );
  return inserted.rows[0];
}

async function saveSession(phoneNumber, step, answers) {
  await pool.query(
    `UPDATE whatsapp_sessions SET current_step = $2, answers = $3, updated_at = now()
     WHERE phone_number = $1`,
    [phoneNumber, step, JSON.stringify(answers)]
  );
}

const HELP_TEXT =
  "Here's what I can do:\n" +
  '- Type "checkin" for a guided wellbeing check-in\n' +
  "- Or just tell me what's going on — ask about sleep, stress, study tips, " +
  "or anything on your mind, and I'll respond directly.\n" +
  '- Type "help" anytime to see this again.';

// Best-effort suggestion tracking for WhatsApp - works if this phone
// number is linked to a user account.
async function trackSuggestionIfPresent(userId, userMessage, replyText) {
  if (!userId) return;
  try {
    const suggestion = await extractSuggestion(userMessage, replyText);
    if (!suggestion) return;
    const delayHours = { sleep: 24, stress: 6, study: 24, exercise: 24, general_wellness: 12 }[suggestion.category] || 12;
    await pool.query(
      `INSERT INTO ai_suggestions (user_id, source, original_question, suggestion_text, category, follow_up_at)
       VALUES ($1, 'whatsapp', $2, $3, $4, now() + ($5 || ' hours')::interval)`,
      [userId, userMessage, suggestion.suggestionText, suggestion.category, delayHours]
    );
    console.log(`[WhatsApp Suggestion Tracked] User ${userId}: "${suggestion.suggestionText}"`);
  } catch (err) {
    console.error("WhatsApp suggestion tracking failed (non-fatal):", err);
  }
}

// POST /whatsapp-webhook and /api/whatsapp-webhook
router.post(["/whatsapp-webhook", "/api/whatsapp-webhook"], validateTwilioRequest, async (req, res) => {
  const from = req.body.From;
  const body = (req.body.Body || "").trim();
  const bodyLower = body.toLowerCase();
  const twiml = new MessagingResponse();

  try {
    const session = await getOrCreateSession(from);

    // Global "help" command: works in any state
    if (bodyLower === "help" || bodyLower === "menu") {
      twiml.message(HELP_TEXT);
      res.type("text/xml").send(twiml.toString());
      return;
    }

    if (bodyLower === "checkin") {
      twiml.message(
        "Let's do a quick wellbeing check-in — 5 short questions. " +
        "First: how many hours did you sleep last night?"
      );
      await saveSession(from, "awaiting_sleep", {});
    } else if (session.current_step === "awaiting_sleep") {
      const answers = { ...session.answers, sleep_hours: parseFloat(body) };
      twiml.message("Got it. On a scale of 0-10, how would you rate your stress level today?");
      await saveSession(from, "awaiting_stress", answers);
    } else if (session.current_step === "awaiting_stress") {
      const answers = { ...session.answers, stress_level: parseFloat(body) };
      twiml.message("Thanks. How many hours a day do you spend studying?");
      await saveSession(from, "awaiting_study", answers);
    } else if (session.current_step === "awaiting_study") {
      const answers = { ...session.answers, study_hours_per_day: parseFloat(body) };

      const scored = await scoreCheckin({
        age: 20, gender: "Other", academic_year: 2,
        sleep_hours: answers.sleep_hours,
        stress_level: answers.stress_level,
        study_hours_per_day: answers.study_hours_per_day,
        exam_pressure: 5, academic_performance: 70, physical_activity: 3,
        social_support: 5, screen_time: 5, internet_usage: 4,
        financial_stress: 4, family_expectation: 5,
      });

      twiml.message(
        `Your overall wellbeing signal today: ${scored.overallWellbeing}%. ` +
        `Risk level: ${scored.riskLevel}. Want to just chat about anything? ` +
        `Go ahead, I'm listening — or type "help" for options.`
      );
      await saveSession(from, "start", {});
    } else if (session.current_step === "start" || !session.current_step) {
      // Default state: free-form AI chat
      if (containsCrisisLanguage(body)) {
        twiml.message(CRISIS_RESPONSE.text + "\n\n24/7 Student Helpline: 14416");
      } else if (isMedicalSymptomQuestion(body)) {
        twiml.message(MEDICAL_REDIRECT_RESPONSE);
      } else {
        const reply = await getChatReply(body);
        twiml.message(reply.text);
        trackSuggestionIfPresent(session.user_id, body, reply.text);
      }
    } else {
      // Fallback safety net
      twiml.message(HELP_TEXT);
      await saveSession(from, "start", {});
    }
  } catch (err) {
    console.error("WhatsApp webhook error:", err);
    twiml.message("Sorry, something went wrong on our end. Please try again in a moment.");
  }

  res.type("text/xml").send(twiml.toString());
});

module.exports = router;
