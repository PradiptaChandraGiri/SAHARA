// services/suggestionExtractor.js
//
// Two jobs:
// 1. SAFETY FIRST: detect if the student's question describes a physical
//    symptom that needs real medical attention (not a lifestyle question)
//    and route it to a fixed, safe response instead of letting the AI
//    freely suggest a "cure" - same conservative pattern as the existing
//    crisis-keyword check in groq.js, applied to physical health.
// 2. If it's a safe, general wellness question, extract a short summary
//    of whatever specific suggestion the AI gave, so it can be followed
//    up on later.

const Groq = require("groq-sdk");
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// Conservative keyword list - anything matching routes to a fixed
// "see a real doctor" response instead of AI-generated advice. Prefer
// false positives (occasionally over-caution on something mild) over
// false negatives (never let something serious get an AI "home remedy").
const MEDICAL_SYMPTOM_KEYWORDS = [
  "chest pain", "can't breathe", "difficulty breathing", "fever",
  "vomiting", "blood in", "bleeding", "severe pain", "injury", "injured",
  "broken bone", "fainted", "fainting", "allergic reaction", "rash",
  "medication", "medicine dosage", "how much should i take", "overdose",
  "pregnant", "pregnancy",
];

function isMedicalSymptomQuestion(message) {
  if (!message || typeof message !== "string") return false;
  const lower = message.toLowerCase();
  return MEDICAL_SYMPTOM_KEYWORDS.some((kw) => lower.includes(kw));
}

const MEDICAL_REDIRECT_RESPONSE =
  "That sounds like something worth having a real doctor or your campus " +
  "health center look at, rather than me guessing. I want to make sure " +
  "you get an actual medical opinion, not just a suggestion from an AI. " +
  "If it feels urgent, please don't wait — get in-person care.";

// For SAFE wellness questions: after the AI replies, ask a small, fast
// follow-up call to decide whether the reply contains one specific,
// actionable suggestion worth checking back in on (vs. just general
// conversation with nothing concrete to follow up on).
async function extractSuggestion(userMessage, aiReplyText) {
  try {
    const promptMessages = [
      {
        role: "system",
        content:
          "Look at a student's question and an AI wellness assistant's reply. " +
          "If the reply contains ONE specific, actionable suggestion (like a " +
          "technique, habit, or exercise the student could actually try), " +
          "respond in this exact format:\n" +
          "SUGGESTION: <short summary, under 12 words>\n" +
          "CATEGORY: <one of: sleep, stress, study, exercise, general_wellness>\n" +
          "If there's no specific actionable suggestion (just general " +
          "conversation, or the reply already redirected to a doctor), " +
          "respond with exactly: NONE",
      },
      {
        role: "user",
        content: `Student asked: "${userMessage}"\n\nAI replied: "${aiReplyText}"`,
      },
    ];

    let completion;
    try {
      completion = await groq.chat.completions.create({
        model: "llama-3.1-8b-instant",
        messages: promptMessages,
        temperature: 0.2,
        max_tokens: 60,
      });
    } catch (modelErr) {
      completion = await groq.chat.completions.create({
        model: "qwen/qwen3.8-27b",
        messages: promptMessages,
        temperature: 0.2,
        max_tokens: 60,
      });
    }

    const text = completion.choices[0].message.content.trim();
    if (text === "NONE" || !text.includes("SUGGESTION:")) return null;

    const suggestionMatch = text.match(/SUGGESTION:\s*(.+)/i);
    const categoryMatch = text.match(/CATEGORY:\s*(\w+)/i);
    if (!suggestionMatch) return null;

    const rawCategory = categoryMatch ? categoryMatch[1].toLowerCase().trim() : "general_wellness";
    const validCategories = ["sleep", "stress", "study", "exercise", "general_wellness"];
    const category = validCategories.includes(rawCategory) ? rawCategory : "general_wellness";

    return {
      suggestionText: suggestionMatch[1].trim().replace(/^["']|["']$/g, ""),
      category,
    };
  } catch (err) {
    console.error("Suggestion extraction failed (non-fatal):", err.message);
    return null;
  }
}

module.exports = { isMedicalSymptomQuestion, MEDICAL_REDIRECT_RESPONSE, extractSuggestion };
