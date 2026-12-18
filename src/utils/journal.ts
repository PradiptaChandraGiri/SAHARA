export type Daily = { date: string, steps: number, sleep: number }

export function localDay(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10)
}

export function addDay(
  rows: Daily[],
  date: string,
  count: string,
  hours: string,
  today = localDay(),
) {
  const time = Date.parse(date + "T00:00:00Z")
  if (
    !Number.isFinite(time) ||
    new Date(time).toISOString().slice(0, 10) !== date ||
    date > today
  )
    throw Error("Choose today or an earlier date.")
  if (
    !/^\d{1,6}$/.test(count) ||
    !/^\d{1,2}(\.\d+)?$/.test(hours) ||
    Number(hours) > 24
  )
    throw Error("Enter whole steps and 0–24 sleep hours.")
  if (rows.some((r) => r.date === date))
    throw Error(
      "This day already has a record. Remove it before adding a correction.",
    )
  if (rows.length >= 366)
    throw Error("Remove an entry before adding more than 366 days.")
  return [...rows, { date, steps: Number(count), sleep: Number(hours) }].sort(
    (a, b) => b.date.localeCompare(a.date),
  )
}

export function compareWeek(rows: Daily[]) {
  if (!rows.length) return null
  const week = 7 * 86400000
  const byTime = new Map(rows.map((r) => [Date.parse(r.date), r]))
  const latest = Math.max(...byTime.keys())
  let days = 0,
    steps = 0,
    sleep = 0
  for (const [time, row] of byTime) {
    const previous = byTime.get(time - week)
    if (latest - time >= week || !previous) continue
    days++
    steps += row.steps - previous.steps
    sleep += row.sleep - previous.sleep
  }
  return days
    ? {
        days,
        steps: Math.round(steps / days),
        minutes: Math.round((60 * sleep) / days),
      }
    : null
}
