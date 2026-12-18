import assert from "node:assert/strict"
import { addDay } from "../src/utils/journal.ts"
const day = "2026-01-10"
const start = addDay([], day, "0", "0", day)
assert.equal(start[0].sleep, 0)
assert.throws(() => addDay(start, day, "0", "0", day))
for (const [date, steps, sleep] of [
  ["2026-01-11", "1", "1"],
  ["2025-02-29", "1", "1"],
  [day, "1.5", "1"],
  [day, "1", "25"],
  [day, "", ""],
]) {
  assert.throws(() => addDay([], date, steps, sleep, day))
}
assert.equal(addDay(start, "2026-01-02", "4200", "7.5", day)[1].sleep, 7.5)
console.log("Journal validation passed")

import { compareWeek } from "../src/utils/journal.ts"
assert.equal(compareWeek(start), null)
const pair = addDay(start, "2026-01-03", "200", "7.5", day)
assert.deepEqual(compareWeek(pair), { days: 1, steps: -200, minutes: -450 })
const unmatched = addDay(pair, "2026-01-09", "300", "8", day)
assert.deepEqual(compareWeek(unmatched), compareWeek(pair))
assert.deepEqual(compareWeek(addDay(unmatched, "2026-01-02", "0", "0", day)), {
  days: 2,
  steps: 50,
  minutes: 15,
})
console.log("Paired weekday calculations passed")
