// routes/suggestions.js
const express = require("express");
const pool = require("../db/pool");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/suggestions - a student's own AI-given suggestions, most
// recent first. Useful for a "Suggestions & Follow-ups" section on
// Profile or Dashboard.
router.get("/api/suggestions", requireAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, source, original_question, suggestion_text, category, follow_up_at, followed_up, created_at
       FROM ai_suggestions WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.session.userId]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("Failed to fetch suggestions:", err);
    res.status(500).json({ error: "Could not fetch suggestions" });
  }
});

module.exports = router;
