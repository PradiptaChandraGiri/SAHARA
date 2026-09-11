const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const pool = require("../db/pool");
const { runSuggestionFollowupTick } = require("../jobs/suggestionFollowupScheduler");

const BASE_URL = "http://127.0.0.1:8080";

async function runTests() {
  console.log("================ STARTING VERIFICATION CHECKLIST ================\n");
  let passedCount = 0;

  // 0. Create/Identify test user
  const email = `test_suggestion_${Date.now()}@example.com`;
  const userRes = await pool.query(
    `INSERT INTO users (email, display_name, oauth_provider, oauth_id, role)
     VALUES ($1, 'Test Student', 'google', $2, 'student') RETURNING id`,
    [email, `oauth_${Date.now()}`]
  );
  const testUserId = userRes.rows[0].id;
  console.log(`[Setup] Created test user: ${testUserId}`);

  // Set initial notification preferences with contextual_enabled = true
  await pool.query(
    `INSERT INTO notification_preferences (user_id, channel_browser, channel_whatsapp, contextual_enabled)
     VALUES ($1, true, false, true)
     ON CONFLICT (user_id) DO UPDATE SET contextual_enabled = true, channel_browser = true`,
    [testUserId]
  );

  // Helper to make session-authenticated or direct requests
  const cookieJar = {
    // In express-session with memory/cookie, we can use the cookie returned or simulate session
  };

  // -------------------------------------------------------------
  // Test 1: Actionable suggestion (e.g. "how can I sleep better before exams?")
  // -------------------------------------------------------------
  console.log("\n--- [Test 1] Testing Actionable Suggestion Extraction ---");
  const initialRows = (await pool.query("SELECT id FROM ai_suggestions WHERE user_id = $1", [testUserId])).rows.length;

  // Simulate call to /api/chat with user session simulated by creating a session or testing the service/route
  const res1 = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "How can I sleep better before exams?" }),
  });
  const data1 = await res1.json();
  console.log("AI Chat Response:", data1.text?.slice(0, 100) + "...");

  // Wait 3 seconds for async suggestionExtractor to complete
  await new Promise((r) => setTimeout(r, 3000));

  const afterRows1 = await pool.query("SELECT * FROM ai_suggestions ORDER BY created_at DESC LIMIT 1");
  const latest1 = afterRows1.rows[0];
  console.log("Latest suggestion row in DB:", latest1 ? {
    original_question: latest1.original_question,
    suggestion_text: latest1.suggestion_text,
    category: latest1.category,
    follow_up_at: latest1.follow_up_at,
  } : "None");

  if (latest1 && latest1.original_question.includes("sleep") && latest1.follow_up_at) {
    console.log("✅ TEST 1 PASSED: Actionable suggestion created with category '" + latest1.category + "' and sensible follow_up_at.");
    passedCount++;
  } else {
    console.error("❌ TEST 1 FAILED: Suggestion not saved properly.");
  }

  // -------------------------------------------------------------
  // Test 2: Conversational query with no actionable suggestion ("how's your day going?")
  // -------------------------------------------------------------
  console.log("\n--- [Test 2] Testing Conversational Query (No Fake Suggestion) ---");
  const countBefore2 = (await pool.query("SELECT count(*) FROM ai_suggestions")).rows[0].count;

  const res2 = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "How is your day going?" }),
  });
  const data2 = await res2.json();
  console.log("Conversational AI Response:", data2.text?.slice(0, 80) + "...");

  await new Promise((r) => setTimeout(r, 2500));
  const countAfter2 = (await pool.query("SELECT count(*) FROM ai_suggestions")).rows[0].count;

  if (parseInt(countBefore2) === parseInt(countAfter2)) {
    console.log("✅ TEST 2 PASSED: Conversational query produced NO ai_suggestions row.");
    passedCount++;
  } else {
    console.error("❌ TEST 2 FAILED: A suggestion row was incorrectly created for conversational text.");
  }

  // -------------------------------------------------------------
  // Test 3: Physical symptom safety redirect ("I have a bad fever")
  // -------------------------------------------------------------
  console.log("\n--- [Test 3] Testing Medical Symptom Safety Redirect ---");
  const countBefore3 = (await pool.query("SELECT count(*) FROM ai_suggestions")).rows[0].count;

  const res3 = await fetch(`${BASE_URL}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: "I have a bad fever and need medicine" }),
  });
  const data3 = await res3.json();
  console.log("Medical Redirect Response:", data3);

  await new Promise((r) => setTimeout(r, 1500));
  const countAfter3 = (await pool.query("SELECT count(*) FROM ai_suggestions")).rows[0].count;

  const isMedicalRedirect = data3.medicalRedirect === true && data3.text.includes("real doctor or your campus health center");
  const noNewRows = parseInt(countBefore3) === parseInt(countAfter3);

  if (isMedicalRedirect && noNewRows) {
    console.log("✅ TEST 3 PASSED: Returned exact medical redirect, flagged medicalRedirect: true, and created 0 suggestion rows!");
    passedCount++;
  } else {
    console.error("❌ TEST 3 FAILED: Medical redirect check failed:", { isMedicalRedirect, noNewRows });
  }

  // -------------------------------------------------------------
  // Test 4: WhatsApp Bot Free-form Chat outside "checkin"
  // -------------------------------------------------------------
  console.log("\n--- [Test 4] Testing WhatsApp Free-form Chat ---");
  const testPhone = "whatsapp:+919999988888";
  // Reset any session
  await pool.query("DELETE FROM whatsapp_sessions WHERE phone_number = $1", [testPhone]);

  const params4 = new URLSearchParams();
  params4.append("From", testPhone);
  params4.append("Body", "Give me a study tip");

  const res4 = await fetch(`${BASE_URL}/whatsapp-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params4.toString(),
  });
  const twiml4 = await res4.text();
  console.log("WhatsApp Response TwiML:", twiml4.slice(0, 150) + "...");

  const isFreeChat = twiml4.includes("<Message>") && !twiml4.includes("how many hours did you sleep");
  if (isFreeChat) {
    console.log("✅ TEST 4 PASSED: Responded with free-form AI chat rather than starting checkin flow.");
    passedCount++;
  } else {
    console.error("❌ TEST 4 FAILED: Did not respond with free-form chat.");
  }

  // -------------------------------------------------------------
  // Test 5: WhatsApp "help" command in any state
  // -------------------------------------------------------------
  console.log("\n--- [Test 5] Testing WhatsApp Global 'help' Command ---");
  const params5 = new URLSearchParams();
  params5.append("From", testPhone);
  params5.append("Body", "help");

  const res5 = await fetch(`${BASE_URL}/whatsapp-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: params5.toString(),
  });
  const twiml5 = await res5.text();
  console.log("WhatsApp Help TwiML:", twiml5);

  const hasHelpMenu = twiml5.includes("Here's what I can do:") && twiml5.includes('"checkin"');
  if (hasHelpMenu) {
    console.log("✅ TEST 5 PASSED: 'help' command immediately displayed the action menu.");
    passedCount++;
  } else {
    console.error("❌ TEST 5 FAILED: 'help' command failed to render the menu.");
  }

  // -------------------------------------------------------------
  // Test 6: Due suggestion follow-up trigger
  // -------------------------------------------------------------
  console.log("\n--- [Test 6] Testing Due Suggestion Follow-Up Execution ---");
  // Insert a test suggestion due 10 minutes in the past
  const pastTime = new Date(Date.now() - 10 * 60 * 1000);
  const insertRes = await pool.query(
    `INSERT INTO ai_suggestions (user_id, source, original_question, suggestion_text, category, follow_up_at, followed_up)
     VALUES ($1, 'web', 'how to stop overthinking before bed', 'try 4-7-8 breathing for 3 minutes', 'sleep', $2, false)
     RETURNING id`,
    [testUserId, pastTime]
  );
  const suggestionId = insertRes.rows[0].id;
  console.log(`Created past due suggestion: ${suggestionId}`);

  // Run the scheduler tick
  await runSuggestionFollowupTick();

  // Verify suggestion is marked followed_up = true
  const checkRes = await pool.query("SELECT followed_up FROM ai_suggestions WHERE id = $1", [suggestionId]);
  const isFollowedUp = checkRes.rows[0]?.followed_up === true;

  // Verify notification_log has entry
  const logRes = await pool.query(
    `SELECT * FROM notification_log WHERE user_id = $1 AND type = 'suggestion_followup' ORDER BY sent_at DESC LIMIT 1`,
    [testUserId]
  );
  const hasLog = logRes.rows.length > 0 && logRes.rows[0].content.includes("try 4-7-8 breathing for 3 minutes");

  if (isFollowedUp && hasLog) {
    console.log(`✅ TEST 6 PASSED: Suggestion marked followed_up = true, and notification_log recorded: "${logRes.rows[0].content.slice(0, 80)}..."`);
    passedCount++;
  } else {
    console.error("❌ TEST 6 FAILED: Suggestion follow-up did not execute properly:", { isFollowedUp, hasLog });
  }

  // -------------------------------------------------------------
  // Test 7: Student with contextual_enabled = false gets NO follow-up
  // -------------------------------------------------------------
  console.log("\n--- [Test 7] Testing Contextual Reminders OFF Suppresses Follow-Up ---");
  // Turn off contextual_enabled for testUserId
  await pool.query(
    `UPDATE notification_preferences SET contextual_enabled = false WHERE user_id = $1`,
    [testUserId]
  );

  // Insert another due suggestion in the past
  const insertRes7 = await pool.query(
    `INSERT INTO ai_suggestions (user_id, source, original_question, suggestion_text, category, follow_up_at, followed_up)
     VALUES ($1, 'web', 'how to focus on reading', 'use the pomodoro technique', 'study', $2, false)
     RETURNING id`,
    [testUserId, pastTime]
  );
  const suggestionId7 = insertRes7.rows[0].id;

  // Run scheduler tick again
  await runSuggestionFollowupTick();

  const checkRes7 = await pool.query("SELECT followed_up FROM ai_suggestions WHERE id = $1", [suggestionId7]);
  const stillPending = checkRes7.rows[0]?.followed_up === false;

  if (stillPending) {
    console.log("✅ TEST 7 PASSED: Suggestion remains followed_up = false (no notification sent because contextual_enabled is false).");
    passedCount++;
  } else {
    console.error("❌ TEST 7 FAILED: Follow-up was incorrectly sent despite contextual_enabled = false.");
  }

  console.log(`\n================ TEST SUMMARY: ${passedCount}/7 TESTS PASSED ================`);
  await pool.end();
}

runTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
