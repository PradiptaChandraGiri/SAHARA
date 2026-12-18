import {useState,useEffect} from 'react'
import {Frown,Meh,Smile,SmilePlus,Annoyed,ArrowUpRight,Wind,BookOpen,CalendarDays,HeartPulse,MessageCircle,ClipboardList} from 'lucide-react'
import {localDay} from '../utils/journal'
import type {Page} from '../App'
import './today.css'

const moods=['Rough','Low','Okay','Good','Great']
const faces=[Frown,Annoyed,Meh,Smile,SmilePlus]
const colors=['#f4c7b4','#f2d7bb','#f6e3a3','#cce2c6','#96d4bf']
type Entry={mood:number,note:string}
type Log=Record<string,Entry>
export function recentDays(date:Date){
 return Array.from({length:7},(_,i)=>new Date(date.getFullYear(),date.getMonth(),date.getDate()+i-6,12))
}

function Pause(){
 const [end,setEnd]=useState(0)
 const [left,setLeft]=useState(60)
 useEffect(()=>{
   if(!end)return
   const timer=window.setInterval(()=>{
     const remaining=Math.max(0,Math.ceil((end-Date.now())/1000))
     setLeft(remaining)
     if(!remaining)setEnd(0)
   },250)
   return ()=>clearInterval(timer)
 },[end])
 return <section className="pause">
   <Wind size={22}/><div><h3>One quiet minute</h3>
   <p>{end?'Let your shoulders rest and breathe at your own pace.':left===0?'Time’s up. Take another minute if you like.':'A short break between classes.'}</p></div>
   <button onClick={()=>{setLeft(60);setEnd(end?0:Date.now()+60000)}}>{end?'Stop · '+left+'s':'Start 1 min'}</button>
 </section>
}

export default function Today({name,account,go}:{name?:string,account?:string,go:(page:Page)=>void}){
 const [now,setNow]=useState(()=>new Date())
 const today=localDay(now)
 const key='sahara.daily.v1.'+account
 const [log,setLog]=useState<Log>(()=>{
   if(!account)return {}
   try{
     const saved=JSON.parse(localStorage.getItem(key)||'{}')
     return Object.fromEntries(Object.entries(saved).filter(([k,v]:[string,any])=>/^\d{4}-\d\d-\d\d$/.test(k)&&Number.isInteger(v?.mood)&&moods[v.mood]&&typeof v.note==='string')) as Log
   }catch{return {}}
 })
 const [remember,setRemember]=useState(()=>!!Object.keys(log).length)
 const [warning,setWarning]=useState('')
 const [selected,select]=useState(today)
 const entry=log[selected]
 const [confirm,ask]=useState(false)
 useEffect(()=>{
   const tick=window.setInterval(()=>setNow(new Date()),30000)
   return ()=>clearInterval(tick)
 },[])
 useEffect(()=>{select(today)},[today])
 function save(next:Log,persist=remember){
   setWarning('')
   setLog(next)
   if(!account)return
   try{
     if(persist) localStorage.setItem(key,JSON.stringify(next))
     else localStorage.removeItem(key)
     setRemember(persist)
   }catch{setWarning('Storage unavailable. Changes are in this tab only. Earlier saved entries may remain on this device.')}
 }
 const hour=now.getHours()
 return <>
 <header className="dawn">
  <svg viewBox="0 0 320 150" aria-hidden="true">
   <circle cx="202" cy="80" r="55" fill="#f5bb68"/>
   <path d="M0 150 Q72 55 190 93 T340 59V150" fill="#94bca7"/>
   <path d="M0 150 Q83 148 165 111 T325 104V150" fill="#397f72"/>
   <path d="M108 150 Q248 108 330 130V150" fill="#145956"/>
   <path d="M92 53q8 -4 15 3q5 -10 15 -9 M123 32q6 -3 11 2q3 -7 10 -7" fill="none" stroke="#295e55" strokeWidth="2.7" strokeLinecap="round"/>
  </svg>
  <div><small>{now.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'})}</small>
  <h1>Good {hour<12?'morning':hour<17?'afternoon':'evening'}{name?', '+name:''}.</h1>
  <p>Take a moment for yourself.</p></div>
 </header>
 <section className="moodbox">
  <h2>{selected===today?'How are you feeling today?':'How did you feel on '+selected+'?'}</h2>
  <div className="faces">{faces.map((Face,i)=><button key={i} aria-pressed={entry?.mood===i} onClick={()=>save({...log,[selected]:{mood:i,note:entry?.note||''}})}>
   <span style={{background:colors[i]}}><Face size={29} strokeWidth={1.6}/></span>{moods[i]}</button>)}</div>
  {entry&&<div className="memo">
    <label>What was on your mind? <small>Optional</small>
    <textarea key={selected} rows={2} maxLength={500} value={entry.note} placeholder="A lab deadline, lunch with friends…" onChange={e=>save({...log,[selected]:{...entry,note:e.target.value}})}/></label>
    <button onClick={()=>{const next={...log};delete next[selected];save(next)}}>Remove entry</button>
  </div>}
  <div className="weekhead"><h3><CalendarDays size={17}/> Your last 7 days</h3><small>{remember?'Saved on this device':'This tab only'}</small></div>
  <div className="days">{recentDays(now).map(date=>{
   const day=localDay(date), value=log[day]
   return <button key={day} aria-pressed={day===selected} aria-label={day+' '+(value?moods[value.mood]:'no entry')} onClick={()=>select(day)}>
    {date.toLocaleDateString(undefined,{weekday:'short'})}
    <span style={value?{background:colors[value.mood],color:'#163f3a'}:{}}>{date.getDate()}</span>
   </button>
  })}</div>
  <details><summary>Journal privacy & storage</summary>
    <p>Moods and notes stay separate from your check-in. They aren’t sent to SAHARA or used for scores. By default, refreshing or closing this tab clears them.</p>
    {account&&<label><input type="checkbox" checked={remember} onChange={e=>save(log,e.target.checked)}/> Remember on this browser. Anyone with device access may see saved notes. Avoid shared computers. Turning this off removes the saved copy.</label>}
    {confirm?<><button onClick={()=>{save({},false);ask(false)}}>Delete all entries</button><button onClick={()=>ask(false)}>Cancel</button></>:<button onClick={()=>ask(true)}>Clear mood journal</button>}
  </details>
  {warning&&<p role="alert">{warning}</p>}
 </section>
 <div className="quick">
  <button onClick={()=>go('checkin')}><ClipboardList/>Start check-in<ArrowUpRight/></button>
  <button onClick={()=>go('health')}><HeartPulse/>Sleep & steps<ArrowUpRight/></button>
  <button onClick={()=>go('support')}><MessageCircle/>Find support<ArrowUpRight/></button>
 </div>
 <Pause/>
 </>
}
export function Support({go}:{go:(page:Page)=>void}){
 return <div className="today"><h1>What would help right now?</h1>
 <p>Choose how you’d like to talk.</p>
 <div className="support-list">
 <a href="tel:14416">Call Tele-MANAS · 14416 <small>Talk to a person · India, 24/7</small></a>
 <button onClick={()=>go('ai-support')}>Chat with SAHARA AI <small>For everyday questions and study stress</small></button>
 <button onClick={()=>go('whatsapp')}>WhatsApp support <small>See how to reach the wellbeing bot</small></button>
 <button onClick={()=>go('results')}><BookOpen size={18}/> Review your latest check-in</button>
 </div><Pause/></div>
}
