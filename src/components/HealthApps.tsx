import WorkoutImport from "./WorkoutImport"
import { useState } from "react"
import { Capacitor } from "@capacitor/core"
import { API_BASE } from "../config"

const scope =
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly"
type Token = { access_token?: string, scope?: string }
type Options = {
  client_id: string
  scope: string
  include_granted_scopes: boolean
  callback: (t: Token) => void
  error_callback: () => void
}
type GoogleWindow = Window & {
  google?: {
    accounts?: {
      oauth2?: {
        initTokenClient: (o: Options) => { requestAccessToken: () => void }
      }
    }
  }
}
const oauth = () => (window as GoogleWindow).google?.accounts?.oauth2
type Civil = { year: number, month: number, day: number }
type Point = { civilStartTime?: { date?: Civil }, steps?: { countSum?: string } }
export function dailySteps(points: Point[]) {
  return points
    .flatMap((p) => {
      const date = p.civilStartTime?.date
      const count = p.steps?.countSum
      if (!date || count == null || !/^\d{1,6}$/.test(count)) return []
      const day = [
        date.year,
        String(date.month).padStart(2, "0"),
        String(date.day).padStart(2, "0"),
      ].join("-")
      return [{ day, count: Number(count) }]
    })
    .sort((a, b) => b.day.localeCompare(a.day))
}
export function civil(offset: number, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset)
  return {
    date: { year: d.getFullYear(), month: d.getMonth() + 1, day: d.getDate() },
    time: { hours: 0, minutes: 0, seconds: 0 },
  }
}
export default function HealthApps({
  choose,
}: {
  choose: (day: string, count: number) => void
}) {
  const [records, setRecords] = useState<ReturnType<typeof dailySteps>>([])
  const [client, setClient] = useState("")
  const [message, setMessage] = useState("")
  const [busy, setBusy] = useState(false)
  function finish(text: string) {
    setMessage(text)
    setBusy(false)
  }
  async function prepare() {
    setBusy(true)
    try {
      const r = await fetch(API_BASE + "/api/auth/health-client", {
        signal: AbortSignal.timeout(12000),
      })
      if (!r.ok) throw Error()
      const { clientId } = await r.json()
      if (!clientId) throw Error()
      if (!oauth())
        await new Promise<void>((resolve, reject) => {
          const script = document.createElement("script")
          script.src = "https://accounts.google.com/gsi/client"
          script.onload = () => resolve()
          script.onerror = reject
          document.head.appendChild(script)
        })
      if (!oauth()) throw Error()
      setClient(clientId)
      finish("Choose a Google account linked to Google Health or Fitbit.")
    } catch {
      finish(
        "Google connection unavailable. Check the OAuth setup or try again later.",
      )
    }
  }
  async function read(t: Token) {
    if (!t.access_token || !t.scope?.split(" ").includes(scope))
      return finish("No activity access granted. No readings imported.")
    try {
      const now = new Date()
      const r = await fetch(
        "https://health.googleapis.com/v4/users/me/dataTypes/steps/dataPoints:dailyRollUp",
        {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(15000),
          headers: {
            Authorization: "Bearer " + t.access_token,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            range: { start: civil(-6, now), end: civil(1, now) },
            windowSizeDays: 1,
            pageSize: 7,
          }),
        },
      )
      if (!r.ok) throw Error()
      const days = dailySteps((await r.json()).rollupDataPoints || [])
      setRecords(days)
      finish(
        days.length
          ? "Select a day, enter sleep hours and save. Today may be incomplete."
          : "No step readings returned for the last seven days.",
      )
    } catch {
      finish(
        "Google Health could not provide steps. Check account access and API availability.",
      )
    }
  }
  function connect() {
    setRecords([])
    setBusy(true)
    setMessage("Waiting for Google…")
    try {
      const api = oauth()
      if (!api) throw Error()
      api
        .initTokenClient({
          client_id: client,
          scope,
          include_granted_scopes: false,
          callback: read,
          error_callback: () =>
            finish("Google sign-in did not complete. Check pop-up settings."),
        })
        .requestAccessToken()
    } catch {
      finish("Could not open Google sign-in.")
    }
  }
  return (
    <details>
      <summary>Connect health apps</summary>
      <WorkoutImport />
      <h3>Google Health & Fitbit</h3>
      <p>
        Allow read-only activity and fitness access to fetch seven days of steps
        directly from Google. SAHARA does not save the access token. Revoke
        permission in your Google Account under third-party connections.
      </p>
      {Capacitor.isNativePlatform() ? (
        <p>Open the SAHARA website in your browser for Google sign-in.</p>
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={client ? connect : prepare}
        >
          {client ? "Authorize Google & read steps" : "Set up Google Health"}
        </button>
      )}
      <p role="status">{message}</p>
      {records.map((r) => (
        <button
          key={r.day}
          type="button"
          onClick={() => choose(r.day, r.count)}
        >
          {r.day} · {r.count.toLocaleString()} steps · Use this day
        </button>
      ))}
      {!!records.length && (
        <button
          type="button"
          onClick={() => {
            setRecords([])
            setMessage("")
          }}
        >
          Clear Google preview
        </button>
      )}
      <h3>Google Fit & Samsung Health</h3>
      <p>
        On Android, enable step sharing in your source app. In Health Connect →
        App permissions, allow the source to write steps. Then open the SAHARA
        Android app and tap Read steps from Health Connect. The total may
        combine multiple sources.
      </p>
      <a
        href="https://support.google.com/fit/answer/12830119"
        target="_blank"
        rel="noreferrer"
      >
        Google Fit setup
      </a>{" "}
      ·{" "}
      <a
        href="https://developer.samsung.com/health/health-connect-faq.html"
        target="_blank"
        rel="noreferrer"
      >
        Samsung Health setup
      </a>
    </details>
  )
}
