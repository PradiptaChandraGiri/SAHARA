import {useState} from 'react'
import type {HealthSample} from '@capgo/capacitor-health'

const metrics={heartRate:'Heart rate',oxygenSaturation:'Blood oxygen',sleep:'Sleep'}
type Metric=keyof typeof metrics

export function describeSample(s:HealthSample){
  if(s.dataType==='sleep'){
    const mins=Math.round((Date.parse(s.endDate)-Date.parse(s.startDate))/60000)
    return Number.isFinite(mins)&&mins>0 ? mins+' min · '+(s.sleepState||'recorded interval') : null
  }
  if(!Number.isFinite(s.value)||s.value<=0)return null
  if(s.dataType==='oxygenSaturation')return s.value<=100?s.value.toFixed(1)+'%':null
  return s.dataType==='heartRate'?Math.round(s.value)+' bpm':null
}

export default function DeviceReadings({provider}:{provider:string}){
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  async function read(metric:Metric){
    setBusy(true)
    setStatus('')
    try{
      const {Health}=await import('@capgo/capacitor-health')
      const auth=await Health.requestAuthorization({read:[metric]})
      if(provider==='Health Connect'&&!auth.readAuthorized.includes(metric)){
        setStatus('Permission unavailable. Check Health Connect settings.')
        return
      }
      const end=new Date()
      const {samples}=await Health.readSamples({dataType:metric,startDate:new Date(+end-7*86400000).toISOString(),endDate:end.toISOString(),ascending:false,limit:20})
      const latest=samples.filter(s=>s.dataType===metric&&describeSample(s)&&Number.isFinite(Date.parse(s.startDate))).sort((a,b)=>Date.parse(b.startDate)-Date.parse(a.startDate))[0]
      setStatus(latest?metrics[metric]+' · '+describeSample(latest)+' · '+new Date(latest.startDate).toLocaleString()+' · '+(latest.sourceName||provider):'No available reading in the last seven days. Check sharing permissions and source data.')
    }catch{setStatus('Unable to read from '+provider+'. Check device support and permissions.')}
    finally{setBusy(false)}
  }
  return <details>
    <summary>More readings from {provider}</summary>
    <p>Choose one measurement to request read access. Shows the latest available sample from the last seven days. Sleep can be a single stage, not a nightly total. These readings stay on this screen.</p>
    {(Object.keys(metrics) as Metric[]).map(k=><button key={k} disabled={busy} onClick={()=>read(k)}>{metrics[k]}</button>)}
    <output>{busy?'Reading…':status}</output>
    {status&&<button onClick={()=>setStatus('')}>Clear reading</button>}
  </details>
}
