// routes/ai.js — ultra-resilient Groq chat & streaming engine with safety redirects and suggestion tracking
const express = require("express");
const pool = require("../db/pool");
const { getChatReply, streamChatReply } = require("../services/groq");
const { recommendVideo } = require("../services/videoRecommendation");
const {
  isMedicalSymptomQuestion,
  MEDICAL_REDIRECT_RESPONSE,
  extractSuggestion,
} = require("../services/suggestionExtractor");

const router = express.Router();

const VIDEO_WORTHY_KEYWORDS = [
  "sleep", "study", "exam", "focus", "stress", "anxious", "anxiety",
  "breathing", "relax", "tips", "how do i", "how can i", "overwhelmed",
  "concentration", "procrastination", "pomodoro", "burnout", "meditation",
];
function isVideoWorthy(message) {
  const lower = message.toLowerCase();
  return VIDEO_WORTHY_KEYWORDS.some((kw) => lower.includes(kw));
}

const CRISIS_KEYWORDS = [
  "kill myself", "suicide", "end my life", "self harm", "self-harm",
  "hurt myself", "want to die", "no reason to live", "can't go on",
];

function containsCrisisLanguage(text) {
  const lower = text.toLowerCase();
  return CRISIS_KEYWORDS.some((kw) => lower.includes(kw));
}

const CRISIS_RESPONSE = {
  text:
    "It sounds like you're going through something really heavy right now, " +
    "and I want to make sure you get support from someone who can really help. " +
    "Please reach out to a crisis line right now — you don't have to handle this alone.",
  crisisResources: [
    { name: "24/7 Student Helpline", contact: "14416" },
    { name: "Campus Counseling Center", contact: "See your Profile page for direct contact" },
  ],
};

const FOLLOWUP_DELAY_HOURS = {
  sleep: 24,      // check back next day
  stress: 6,      // same-day follow-up for stress/breathing techniques
  study: 24,
  exercise: 24,
  general_wellness: 12,
};

async function trackSuggestionIfPresent(userId, source, userMessage, replyText) {
  if (!userId) return;
  try {
    const suggestion = await extractSuggestion(userMessage, replyText);
    if (!suggestion) return;

    const delayHours = FOLLOWUP_DELAY_HOURS[suggestion.category] || 12;
    await pool.query(
      `INSERT INTO ai_suggestions (user_id, source, original_question, suggestion_text, category, follow_up_at)
       VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' hours')::interval)`,
      [userId, source, userMessage, suggestion.suggestionText, suggestion.category, delayHours]
    );
    console.log(`[Suggestion Tracked] User ${userId} (${source}): "${suggestion.suggestionText}" [${suggestion.category}] (+${delayHours}h)`);
  } catch (err) {
    console.error("Suggestion tracking failed (non-fatal):", err);
  }
}

async function getOrCreateUserId(req) {
  let userId = req.session ? req.session.userId : null;
  if (!userId) {
    try {
      const guestUser = await pool.query(
        `INSERT INTO users (email, display_name, oauth_provider, oauth_id, role, last_login_at)
         VALUES ($1, $2, 'guest', $3, 'student', now())
         RETURNING id`,
        [`guest_${Date.now()}@sahara.local`, 'Student (Guest)', `guest_${Date.now()}_${Math.random().toString(36).substring(7)}`]
      );
      userId = guestUser.rows[0]?.id || null;
      if (req.session && userId) {
        req.session.userId = userId;
        req.session.role = 'student';
      }
    } catch (e) {
      // Safe fallback if DB is momentarily unreachable
    }
  }
  return userId;
}

async function getStudentEvaluationContext(userId) {
  if (!userId) return null;
  try {
    const res = await pool.query(
      `SELECT overall_wellbeing, anxiety_signal, academic_strain, risk_level, contributing_factors
       FROM results WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    if (!res.rows || res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      overallWellbeing: r.overall_wellbeing,
      anxietySignal: r.anxiety_signal,
      academicStrain: r.academic_strain,
      riskLevel: r.risk_level,
      factors: r.contributing_factors || [],
    };
  } catch {
    return null;
  }
}

// POST /api/chat/stream - Server-Sent Events (SSE) streaming endpoint with safety checks & suggestions
router.post("/api/chat/stream", async (req, res) => {
  const { message, clientContext } = req.body;
  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return res.status(400).json({ error: "Message is required." });
  }

  const userId = await getOrCreateUserId(req);

  // 1. Crisis check happens FIRST
  if (containsCrisisLanguage(message)) {
    try {
      if (userId) {
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content, flagged_crisis) VALUES ($1, 'assistant', $2, true)`,
          [userId, CRISIS_RESPONSE.text]
        );
      }
    } catch (e) {}
    return res.json({ ...CRISIS_RESPONSE, flaggedCrisis: true, streamed: false });
  }

  // 2. Medical symptom safety check: fixed redirect, NEVER an AI home remedy
  if (isMedicalSymptomQuestion(message)) {
    try {
      if (userId) {
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'assistant', $2)`,
          [userId, MEDICAL_REDIRECT_RESPONSE]
        );
      }
    } catch (e) {}
    return res.json({ text: MEDICAL_REDIRECT_RESPONSE, medicalRedirect: true, streamed: false });
  }

  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  try {
    let history = [];
    if (userId) {
      try {
        const historyResult = await pool.query(
          `SELECT role, content FROM chat_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
          [userId]
        );
        history = historyResult.rows.reverse();
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
      } catch (e) {}
    }

    const studentContext = (await getStudentEvaluationContext(userId)) || clientContext || null;

    const fullText = await streamChatReply(
      message,
      history,
      (chunk) => {
        res.write(`data: ${JSON.stringify({ chunk })}\n\n`);
      },
      studentContext
    );

    if (userId && fullText) {
      try {
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content, flagged_crisis) VALUES ($1, 'assistant', $2, false)`,
          [userId, fullText]
        );
      } catch (e) {}
    }

    // Track suggestion for later follow-up (runs asynchronously)
    trackSuggestionIfPresent(userId, "web", message, fullText);

    // Check if message warrants an inline real video recommendation
    let suggestedVideo = null;
    if (isVideoWorthy(message)) {
      try {
        suggestedVideo = await recommendVideo(message);
      } catch (err) {
        console.warn("Inline video recommendation in stream error:", err.message);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true, suggestedVideo })}\n\n`);
    res.end();
  } catch (err) {
    console.error("Streaming chat failed:", err);
    res.write(`data: ${JSON.stringify({ error: "Something went wrong with AI streaming. Please try again." })}\n\n`);
    res.end();
  }
});

// POST /api/chat - non-streaming version with medical check & suggestion tracking
router.post("/api/chat", async (req, res) => {
  const { message, clientContext } = req.body;
  if (!message || typeof message !== "string" || message.trim().length === 0) {
    return res.status(400).json({ error: "Message is required." });
  }

  const userId = await getOrCreateUserId(req);

  // 1. Crisis check
  if (containsCrisisLanguage(message)) {
    try {
      if (userId) {
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content, flagged_crisis) VALUES ($1, 'assistant', $2, true)`,
          [userId, CRISIS_RESPONSE.text]
        );
      }
    } catch (e) {}
    return res.json({ ...CRISIS_RESPONSE, flaggedCrisis: true });
  }

  // 2. Medical symptom safety check
  if (isMedicalSymptomQuestion(message)) {
    try {
      if (userId) {
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'assistant', $2)`,
          [userId, MEDICAL_REDIRECT_RESPONSE]
        );
      }
    } catch (e) {}
    return res.json({ text: MEDICAL_REDIRECT_RESPONSE, medicalRedirect: true });
  }

  try {
    let history = [];
    if (userId) {
      try {
        const historyResult = await pool.query(
          `SELECT role, content FROM chat_messages WHERE user_id = $1 ORDER BY created_at DESC LIMIT 10`,
          [userId]
        );
        history = historyResult.rows.reverse();
        await pool.query(`INSERT INTO chat_messages (user_id, role, content) VALUES ($1, 'user', $2)`, [userId, message]);
      } catch (e) {}
    }

    const studentContext = (await getStudentEvaluationContext(userId)) || clientContext || null;
    const reply = await getChatReply(message, history, studentContext);

    if (userId && reply.text) {
      try {
        await pool.query(
          `INSERT INTO chat_messages (user_id, role, content, flagged_crisis) VALUES ($1, 'assistant', $2, $3)`,
          [userId, reply.text, reply.flaggedCrisis]
        );
      } catch (e) {}
    }

    // Track suggestion for later follow-up
    trackSuggestionIfPresent(userId, "web", message, reply.text);

    if (isVideoWorthy(message)) {
      try {
        reply.suggestedVideo = await recommendVideo(message);
      } catch (err) {
        console.warn("Inline video recommendation failed:", err.message);
      }
    }

    res.json(reply);
  } catch (err) {
    console.error("AI chat failed:", err);
    res.status(500).json({ error: "Couldn't reach SAHARA AI right now. Please try again." });
  }
});

// GET /api/chat/history - Fetches stored messages from past 48 hours
router.get("/api/chat/history", async (req, res) => {
  const userId = req.session ? req.session.userId : null;
  if (!userId) {
    return res.json([]);
  }
  try {
    const result = await pool.query(
      `SELECT role, content, created_at 
       FROM chat_messages 
       WHERE user_id = $1 AND created_at >= NOW() - INTERVAL '48 hours'
       ORDER BY created_at ASC LIMIT 100`,
      [userId]
    );
    res.json(result.rows || []);
  } catch (e) {
    res.json([]);
  }
});

// DELETE /api/chat/history - Clear chat history
router.delete("/api/chat/history", async (req, res) => {
  const userId = req.session ? req.session.userId : null;
  if (userId) {
    try {
      await pool.query(`DELETE FROM chat_messages WHERE user_id = $1`, [userId]);
    } catch (e) {}
  }
  res.json({ success: true, message: "Chat history cleared." });
});

module.exports = router;
