import { useState } from 'react'
import type { workout } from '../utils/workout'

export default function WorkoutImport(){
  const [data,setData]=useState<ReturnType<typeof workout>|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState('')
  return <details>
    <summary>Garmin Connect & Strava</summary>
    <p>Export one activity as GPX or TCX from the source service. Choose the uncompressed file here. Processing stays on this page and excludes route coordinates from the summary.</p>
    <input type="file" accept=".gpx,.tcx" aria-label="Open Garmin or Strava workout" disabled={busy} onChange={async e=>{
      const file=e.target.files?.[0]
      e.target.value=''
      if(!file)return
      setBusy(true)
      setData(null)
      setError('')
      try{
        if(file.size>8*1024*1024){setError('Choose a file up to 8 MB.');return}
        const {workout}=await import('../utils/workout')
        setData(workout(await file.text()))
      }catch{setError('Choose a valid GPX or TCX activity with at least two timestamped track points.')}
      finally{setBusy(false)}
    }}/>
    <div role="status">{busy?'Reading workout…':error}</div>
    {data&&<aside>
      <strong>{new Date(data.start).toLocaleString()}</strong>
      <p>{data.minutes} min elapsed including pauses · {data.bpm===null?'No heart rate samples':data.bpm+' bpm average across recorded samples'}</p>
      <button onClick={()=>setData(null)}>Clear workout</button>
    </aside>}
  </details>
}
