import type { Daily } from "../utils/journal"

export function summary(week: Daily[]) {
  const days = week.length
  const sleep = week.reduce((s, r) => s + r.sleep, 0) / days
  const steps = week.reduce((s, r) => s + r.steps, 0) / days
  const spread =
    Math.max(...week.map((r) => r.sleep)) -
    Math.min(...week.map((r) => r.sleep))
  const reflection =
    days < 3
      ? "Add more days before comparing routines. Start with another complete day."
      : spread >= 2
        ? "Sleep varied by " +
          Number(spread.toFixed(2)) +
          " hours. Check for partial records, then note what differed between your shortest and longest nights."
        : week.some((r) => r.steps === 0)
          ? "At least one day shows zero steps. Check whether your device recorded that day before interpreting the average."
          : "Think about the day you felt most rested. Which part of that routine would you like to repeat?"
  return [
    "SAHARA · Week ending " + week[0].date,
    days + " of 7 days recorded. Averages exclude missing days.",
    sleep.toFixed(1) +
      " h sleep and " +
      Math.round(steps) +
      " steps per recorded day.",
    reflection,
    "Journal reflection only. No diagnosis or risk estimate.",
    ...week.map(
      (r) => r.date + " · " + r.sleep + " h sleep · " + r.steps + " steps",
    ),
  ]
}

export default function WeeklyReport({ week }: { week: Daily[] }) {
  if (!week.length) return null
  const lines = summary(week)
  function save() {
    const a = document.createElement("a")
    const url = URL.createObjectURL(
      new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" }),
    )
    a.href = url
    a.download = "SAHARA-week-" + week[0].date + ".txt"
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 30000)
  }
  return (
    <details>
      <summary>My weekly report</summary>
      <h3>{lines[0]}</h3>
      <p>
        {lines[1]} {lines[2]}
      </p>
      <p>{lines[3]}</p>
      <small>
        {lines[4]} The download contains dated entries. Save it on a private
        device.
      </small>
      <button type="button" onClick={save}>
        Download weekly report (.txt)
      </button>
    </details>
  )
}
