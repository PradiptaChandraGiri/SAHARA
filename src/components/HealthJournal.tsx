import { addDay, localDay, compareWeek } from "../utils/journal"

import WeeklyReport from "./WeeklyReport"
import DeviceSteps from "./DeviceSteps"

import HealthApps from "./HealthApps"
import { useState, useRef } from "react"

import { Activity, Bell } from "lucide-react"

export default function HealthJournal({ profile }: { profile: () => void }) {
  const [rows, setRows] = useState<{
    date: string

    sleep: number

    steps: number
  }[]>([])

  const entry=useRef<HTMLDetailsElement>(null)
  const [error, setError] = useState("")

  const [busy, setBusy] = useState(false)

  const comparison = compareWeek(rows)

  const week = rows.filter(
    (r) => Date.parse(rows[0].date) - Date.parse(r.date) < 604800000,
  )

  return (
    <section className="health-panel">
      <header>
        <Activity /> PERSONAL HEALTH · LOCAL ONLY
      </header>
      <h2>Sleep & movement</h2>
      <HealthApps choose={(day,count)=>{
        const panel=entry.current
        const form=panel?.querySelector("form")
        if(!panel || !form)return
        panel.open=true
        form.querySelector<HTMLInputElement>('[name="date"]')!.value=day
        form.querySelector<HTMLInputElement>('[name="steps"]')!.value=String(count)
        const sleep=form.querySelector<HTMLInputElement>('[name="sleep"]')!
        sleep.value=""
        sleep.focus()
      }}/>
      <DeviceSteps />
      <details ref={entry}>
        <summary>Add a daily entry</summary>
        <form
          onSubmit={(e) => {
            e.preventDefault()

            const fields = new FormData(e.currentTarget)

            try {
              setRows(
                addDay(
                  rows,
                  String(fields.get("date")),
                  String(fields.get("steps")),
                  String(fields.get("sleep")),
                ),
              )

              setError("")

              e.currentTarget.reset()
            } catch (err) {
              setError((err as Error).message)
            }
          }}
        >
          <p>Entries stay on this page. Leaving or refreshing clears them.</p>
          <label>
            Date
            <input
              type="date"
              name="date"
              max={localDay()}
              defaultValue={localDay()}
              required
            />
          </label>
          <label>
            Steps
            <input name="steps" type="number" min="0" max="999999" required />
          </label>
          <label>
            Sleep hours
            <input
              name="sleep"
              type="number"
              min="0"
              max="24"
              step="any"
              required
            />
          </label>
          <button disabled={busy}>Add day</button>
        </form>
      </details>
      <p role="alert">{error}</p>
      {rows.length > 0 && (
        <details>
          <summary>Manage entries ({rows.length})</summary>
          {rows.map((row) => (
            <div key={row.date}>
              {row.date} · {row.sleep} h · {row.steps} steps
              <button
                disabled={busy}
                aria-label={"Remove " + row.date}
                onClick={() => {
                  setRows(rows.filter((r) => r.date !== row.date))
                  setError("")
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </details>
      )}
      {week.length ? (
        <>
          <p>
            Week ending {rows[0].date} · {week.length}/7 days recorded
          </p>
          <strong>
            {(week.reduce((s, r) => s + r.sleep, 0) / week.length).toFixed(1)} h
            sleep ·{" "}
            {Math.round(
              week.reduce((s, r) => s + r.steps, 0) / week.length,
            ).toLocaleString()}{" "}
            steps per recorded day
          </strong>
          {comparison ? (
            <aside
              aria-label="Weekly comparison"
              style={{
                padding: 16,
                borderRadius: 12,
                background: "#14b8a615",
                marginTop: 12,
              }}
            >
              <strong>Same weekdays · compared with last week</strong>
              <p>Average change across {comparison.days} of 7 matched days</p>
              <strong>
                {comparison.minutes > 0 ? "+" : ""}
                {comparison.minutes} min sleep ·{" "}
                {comparison.steps > 0 ? "+" : ""}
                {comparison.steps.toLocaleString()} steps
              </strong>
              <p>
                Only dates with an entry exactly seven days earlier count.
                Partial days can affect results.
              </p>
            </aside>
          ) : (
            <p>
              Add an entry exactly seven days before a recorded day to compare
              weeks.
            </p>
          )}
          <WeeklyReport week={week} />
          {week.map((r) => (
            <div key={r.date}>
              {r.date}
              <meter
                aria-label={"Sleep on " + r.date}
                max={24}
                value={r.sleep}
              />
              {r.sleep} h · {r.steps.toLocaleString()} steps
            </div>
          ))}
          <p>
            Compare these dates with your check-ins. What changed in your
            routine? Missing days are excluded from averages.
          </p>
          <button
            disabled={busy}
            onClick={() => {
              setRows([])
              setError("")
            }}
          >
            Clear records
          </button>
        </>
      ) : (
        <p>
          Explore a week of daily totals. Readings stay in this panel until you
          leave and never affect your risk score.
        </p>
      )}
      <details>
        <summary>Import daily totals</summary>
        <p>
          Copy daily totals from Apple Health or a Health Connect compatible app
          into the CSV below. Replace the sample row. Use one source per day to
          avoid double counting. Importing replaces the current records. CSV
          imports do not refresh automatically.
        </p>
        <a
          download="daily.csv"
          href="data:text/csv,date%2Csteps%2Csleep_hours%0A2026-01-01%2C4200%2C7.5"
        >
          Download sample CSV
        </a>
        <input
          aria-label="Import CSV"
          disabled={busy}
          type="file"
          accept=".csv"
          onChange={async (e) => {
            const file = e.target.files?.[0]

            e.target.value = ""

            if (!file) return

            setBusy(true)

            setError("")

            try {
              if (file.size > 65536) throw Error("Choose a file under 64 KB.")

              const [header, ...lines] = (await file.text())

                .trim()

                .split(/\r?\n/)

              if (
                header !== "date,steps,sleep_hours" ||
                !lines.length ||
                lines.length > 366
              )
                throw Error("Use the sample header with 1–366 days.")

              const seen = new Set<string>()

              const now = new Date()

              setRows(
                lines

                  .map((line, i) => {
                    const [date, count, hours, ...extra] = line.split(",")

                    const time = Date.parse(date + "T00:00:00Z")

                    if (
                      !Number.isFinite(time) ||
                      new Date(time).toISOString().slice(0, 10) !== date ||
                      time >
                        Date.UTC(
                          now.getFullYear(),

                          now.getMonth(),

                          now.getDate(),
                        ) ||
                      seen.has(date) ||
                      extra.length ||
                      !/^\d{1,6}$/.test(count) ||
                      !/^\d{1,2}(\.\d+)?$/.test(hours) ||
                      Number(hours) > 24
                    )
                      throw Error(
                        "Check row " +
                          (i + 2) +
                          " for a duplicate or future date, whole steps and 0–24 sleep hours.",
                      )

                    seen.add(date)

                    return { date, steps: Number(count), sleep: Number(hours) }
                  })

                  .sort((a, b) => b.date.localeCompare(a.date)),
              )
            } catch (err) {
              setError((err as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        />
      </details>
      <button onClick={profile}>
        <Bell size={16} /> WhatsApp reminders in Profile
      </button>
    </section>
  )
}
