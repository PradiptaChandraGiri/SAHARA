-- db/suggestions_schema.sql
-- AI Suggestion tracking and follow-up reminders table

CREATE TABLE IF NOT EXISTS ai_suggestions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id           UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    source            TEXT NOT NULL CHECK (source IN ('web', 'whatsapp')),
    original_question TEXT NOT NULL,
    suggestion_text   TEXT NOT NULL,
    category          TEXT NOT NULL,
    follow_up_at      TIMESTAMPTZ NOT NULL,
    followed_up       BOOLEAN NOT NULL DEFAULT false,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_suggestions_due
    ON ai_suggestions(followed_up, follow_up_at) WHERE followed_up = false;

CREATE INDEX IF NOT EXISTS idx_ai_suggestions_user
    ON ai_suggestions(user_id, created_at DESC);

-- Update notification_log's allowed types to include 'suggestion_followup'
ALTER TABLE notification_log DROP CONSTRAINT IF EXISTS notification_log_type_check;
ALTER TABLE notification_log ADD CONSTRAINT notification_log_type_check
    CHECK (type IN ('morning', 'evening', 'contextual', 'test', 'suggestion_followup'));
