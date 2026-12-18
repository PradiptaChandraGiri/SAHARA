# SAHARA release review

## Priorities and evidence

1. Make wellbeing tools accessible before sign-in. [WHO](https://www.who.int/news/item/02-09-2025-over-a-billion-people-living-with-mental-health-conditions-services-require-urgent-scale-up) describes a worldwide mental health service gap. This is desk research. Interview students and counselors across languages, accessibility needs and low-connectivity settings before generalizing.
2. Keep imported readings optional and separate from assessments. Check source, date, completeness and permission status. [Android Health Connect](https://developer.android.com/health-and-fitness/health-connect/read-data) and [Apple HealthKit](https://developer.apple.com/documentation/healthkit/authorizing-access-to-health-data) require native access. Native Apple Health and Health Connect code supports steps plus separate on-demand sleep, heart rate and oxygen readings.
3. Make reminder failures visible. Confirm user opt-in and approved [WhatsApp templates](https://help.twilio.com/articles/360039737753-Recommendations-and-Best-Practices-for-Creating-WhatsApp-Message-Templates) before proactive messaging.

## Try the build

Run npm ci, npm run build and npm run preview. The local site expects an API at port 8080. On Home, expand Import daily totals. Use date,steps,sleep_hours with ISO dates, one row per day. Try two days with 4000 and 6000 steps and 7 and 8 hours. Expect 5000 steps and 7.5 hours. Try duplicate dates and clear the panel.

For Android run npx cap sync android and npx cap open android with the Android SDK installed. Minimum SDK increased from 24 to 26 for the plugin. Verify the merged manifest permits only reading steps, sleep, heart rate and oxygen saturation among health permissions. On a Health Connect compatible phone enable step sharing in the source app, tap Read steps, grant access and compare the result with Health Connect. Test denial and revocation. Enable optional refresh for 5-minute updates while the journal is visible. Test resuming the app and revoking access. No background sync. On macOS run npm run build, npx cap sync ios and npx cap open ios. Configure signing and HealthKit in Xcode, then compare the step count on a physical iPhone. Test empty data and revoked access. Windows cannot build or sign the iOS app.

## Verification and remaining work

The public GET /api/health returned 200. This static response does not test PostgreSQL or upstream services. Test sign-in, check-ins, recommendations, counselor isolation and privacy deletion with synthetic accounts on staging. Verify WhatsApp sender, linked number, opt-in, template, pause and delivery callbacks. The supplied Vercel configuration has no scheduled trigger. Verify an external scheduler or run the Express worker before relying on recurring reminders.

Run node --test backend/health.test.js. Six synthetic cases passed. In sahara_backend run python -m pytest test_backend.py with scikit-learn 1.8.0. All five assets matched their Git LFS SHA-256 hashes. Seven tests passed after removing a duplicate health route and isolating test databases. Synthetic low, medium and high combined scores were 0.165, 0.445 and 0.800. No external accuracy study was performed.

Express combines anxiety and academic strain. FastAPI combines anxiety with dropout probability. Their tiers are not interchangeable. The Express response now identifies formula fallback. Historical records lack provenance. Validate both pipelines on held-out representative data with consent, measure error and calibration by subgroup and have qualified reviewers assess suggestions and missed urgent cases before clinical use.


## Production check and subsequent local fixes

Vercel reported success for commit 14c3d9c. The homepage and /api/health returned 200. Without a session /api/auth/me and /api/notifications/preferences returned 401. The latest report route returned 200 and its handler returns null for guests. These checks do not verify signed-in workflows.

That release can display hard-coded scores when submission fails or no report exists. Do not rely on those results. Commit 6a7d4e0 introduces changes that remove both fallbacks and label scoring sources. Run node tests/report.mjs to check report rendering. The live bundle included both unavailable states and no longer contained the fixed score. Run node tests/journal.mjs on Node 24 to check manual entries and paired weekday calculations.

Weekly reports use only journal entries. Review the dates and missing days before downloading a plain text copy. No step readings are added to the journal automatically.
