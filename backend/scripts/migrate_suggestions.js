const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const pool = require("../db/pool");

(async () => {
  const sql = fs.readFileSync(path.resolve(__dirname, "../db/suggestions_schema.sql"), "utf8");
  console.log("Running suggestions_schema.sql migration...");
  await pool.query(sql);
  console.log("Migration applied successfully!");

  const res = await pool.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'ai_suggestions'");
  console.log("ai_suggestions columns:", res.rows);

  const cons = await pool.query("SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid = 'notification_log'::regclass AND conname = 'notification_log_type_check'");
  console.log("Updated notification_log_type_check:", cons.rows);

  await pool.end();
})().catch(err => {
  console.error("Migration error:", err);
  process.exit(1);
});
