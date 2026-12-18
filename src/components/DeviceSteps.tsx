import { Capacitor } from "@capacitor/core"
import { useState } from "react"

export default function DeviceSteps() {
  const [status, setStatus] = useState("")
  const [busy, setBusy] = useState(false)
  if (Capacitor.getPlatform() !== "android") return null
  async function readToday() {
    setBusy(true)
    setStatus("")
    try {
      const { Health } = await import("@capgo/capacitor-health")
      if (!(await Health.isAvailable()).available) {
        setStatus("Install or update Health Connect, then try again.")
        return
      }
      const access = await Health.requestAuthorization({ read: ["steps"] })
      if (!access.readAuthorized.includes("steps")) {
        setStatus(
          "Read access unavailable. Check Health Connect app permissions.",
        )
        return
      }
      const end = new Date()
      const start = new Date(end)
      start.setHours(0, 0, 0, 0)
      const { samples } = await Health.queryAggregated({
        dataType: "steps",
        aggregation: "sum",
        bucket: "day",
        startDate: start.toISOString(),
        endDate: end.toISOString(),
      })
      const total = samples.reduce((n, s) => n + s.value, 0)
      setStatus(
        samples.length && Number.isSafeInteger(total) && total >= 0
          ? total.toLocaleString() +
              " steps since local midnight · Health Connect · " +
              end.toLocaleString()
          : "No usable step data. Check that your tracking app shares steps with Health Connect.",
      )
    } catch {
      setStatus("Could not read steps. Check Health Connect and try again.")
    } finally {
      setBusy(false)
    }
  }
  return (
    <div>
      <p>
        Allow read-only access to show today’s steps here. Each refresh reads
        once. Revoke access in Health Connect → App permissions.
      </p>
      <button disabled={busy} onClick={readToday}>
        {busy ? "Reading…" : "Read steps from Health Connect"}
      </button>
      <output>{status}</output>
      {status && <button onClick={() => setStatus("")}>Dismiss</button>}
    </div>
  )
}
