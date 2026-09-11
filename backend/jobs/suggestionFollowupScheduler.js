// jobs/suggestionFollowupScheduler.js
//
// Runs alongside the existing morning/evening scheduler (separate job,
// same cron cadence). Checks for suggestions whose follow_up_at time has
// passed and haven't been followed up on yet, and sends ONE reminder per
// suggestion referencing exactly what was suggested - not a generic
// "come back" nudge.

const pool = require("../db/pool");
const { sendBrowserNotification } = require("../services/webpush");
const { sendWhatsAppReminder } = require("../services/whatsappOutbound");

async function runSuggestionFollowupTick() {
  try {
    const due = await pool.query(`
      SELECT s.*, np.channel_browser, np.channel_whatsapp, np.contextual_enabled, np.paused_until
      FROM ai_suggestions s
      LEFT JOIN notification_preferences np ON np.user_id = s.user_id
      WHERE s.followed_up = false
        AND s.follow_up_at <= now()
        AND (np.paused_until IS NULL OR np.paused_until < now())
        AND np.contextual_enabled = true
    `);

    for (const row of due.rows) {
      const questionSnippet = (row.original_question || "").slice(0, 60);
      const message = `Following up: earlier you asked about "${questionSnippet}" — did you get a chance to try "${row.suggestion_text}"? No pressure either way, just checking in.`;

      let sentAny = false;

      if (row.channel_browser) {
        try {
          await sendBrowserNotification(row.user_id, "Checking in on that suggestion", message);
          await pool.query(
            `INSERT INTO notification_log (user_id, channel, type, content) VALUES ($1, 'browser', 'suggestion_followup', $2)`,
            [row.user_id, message]
          );
          sentAny = true;
        } catch (pushErr) {
          console.error(`Browser push suggestion follow-up failed for user ${row.user_id}:`, pushErr.message);
        }
      }

      if (row.channel_whatsapp) {
        try {
          await sendWhatsAppReminder(row.user_id, message);
          await pool.query(
            `INSERT INTO notification_log (user_id, channel, type, content) VALUES ($1, 'whatsapp', 'suggestion_followup', $2)`,
            [row.user_id, message]
          );
          sentAny = true;
        } catch (waErr) {
          console.error(`WhatsApp suggestion follow-up failed for user ${row.user_id}:`, waErr.message);
        }
      }

      // Mark as followed-up regardless of whether channels succeeded or not, so this
      // suggestion is never re-processed or spammed in an infinite retry loop.
      await pool.query(`UPDATE ai_suggestions SET followed_up = true WHERE id = $1`, [row.id]);
      console.log(`[Suggestion Follow-up] Processed suggestion ${row.id} for user ${row.user_id} (sent: ${sentAny})`);
    }
  } catch (err) {
    console.error("Suggestion follow-up scheduler tick error:", err);
  }
}

module.exports = { runSuggestionFollowupTick };
