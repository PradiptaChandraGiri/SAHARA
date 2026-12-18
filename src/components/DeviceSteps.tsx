import DeviceReadings from "./DeviceReadings"
import { Capacitor } from "@capacitor/core"

import { useState, useEffect, useRef } from "react"

export default function DeviceSteps() {
  const [status, setStatus] = useState("")

  const [busy, setBusy] = useState(false)

  const [automatic, setAutomatic] = useState(false)

  const pending = useRef(false)

  useEffect(() => {
    if (!automatic) return

    function refresh() {
      if (document.visibilityState === "visible") void readToday(false)
    }

    const timer = window.setInterval(refresh, 300000)

    document.addEventListener("visibilitychange", refresh)

    return () => {
      window.clearInterval(timer)

      document.removeEventListener("visibilitychange", refresh)
    }
  }, [automatic])

  const platform = Capacitor.getPlatform()
  if (platform !== "android" && platform !== "ios") return null
  const apple = platform === "ios"
  const provider = apple ? "Apple Health" : "Health Connect"

  async function readToday(prompt: boolean) {
    if (pending.current) return

    pending.current = true

    setBusy(true)

    setStatus("")

    try {
      const { Health } = await import("@capgo/capacitor-health")

      if (!(await Health.isAvailable()).available) {
        setAutomatic(false)

        setStatus(apple ? "Apple Health is unavailable on this device." : "Install or update Health Connect, then try again.")

        return
      }

      const access = prompt
        ? await Health.requestAuthorization({ read: ["steps"] })
        : await Health.checkAuthorization({ read: ["steps"] })

      if (!apple && !access.readAuthorized.includes("steps")) {
        setAutomatic(false)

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
              " steps since local midnight · " + provider + " · " +
              end.toLocaleString()
          : "No usable step data. Check permissions and step records in " + provider + ".",
      )
    } catch {
      setAutomatic(false)

      setStatus("Could not read steps. Check " + provider + " and try again.")
    } finally {
      pending.current = false

      setBusy(false)
    }
  }

  return (
    <div>
      <p>
        Allow read-only access to show today’s steps here. Each refresh reads
        once. Manage access in {apple ? "Apple Health under your profile" : "Health Connect → App permissions"}.
      </p>
      <button disabled={busy} onClick={() => readToday(true)}>
        {busy ? "Reading…" : "Read steps from " + provider}
      </button>
      <label>
        <input
          type="checkbox"
          checked={automatic}
          disabled={busy}
          onChange={(e) => {
            setAutomatic(e.target.checked)

            if (e.target.checked) void readToday(true)
          }}
        />
        Refresh every 5 minutes while this panel is open and when returning to
        the app. Leaving this page stops refresh.
      </label>
      <DeviceReadings provider={provider} />
      <output>{status}</output>
      {status && <button onClick={() => setStatus("")}>Dismiss</button>}
    </div>
  )
}
