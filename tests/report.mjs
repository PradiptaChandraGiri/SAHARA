import {createServer} from 'vite'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import assert from 'node:assert/strict'
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'})
try {
 const {default:Results}=await server.ssrLoadModule('/src/pages/Results.tsx')
 const sample={riskLevel:'moderate',riskScore:44,anxietyRisk:40,dropoutRisk:48,factors:[],timestamp:'2026-12-18T04:00:00Z'}
 for(const [data,expected] of [[null,'Checking for a report'],[{},'No report available'],[{...sample,riskScore:110},'No report available'],[sample,'Scoring source unavailable'],[{...sample,isAiPredicted:false},'Formula estimate'],[{...sample,isAiPredicted:true},'Model + formula']]){
  const html=renderToStaticMarkup(createElement(Results,{data,onNavigate:()=>{}}))
  assert(html.includes(expected),expected)
  assert(!html.includes('High exam pressure'))
  console.log('Passed',expected)
 }
 const {summary,default:WeeklyReport}=await server.ssrLoadModule('/src/components/WeeklyReport.tsx')
 const days=[3,2,1].map(n=>({date:'2026-01-0'+n,sleep:7,steps:n*1000}))
 assert(summary(days)[2].includes('2000 steps'))
 assert(summary(days.slice(0,1))[3].includes('more days'))
 assert(summary([...days,{date:'2025-12-31',sleep:4,steps:500}])[3].includes('3 hours'))
 assert(summary([...days,{date:'2025-12-31',sleep:7,steps:0}])[3].includes('zero steps'))
 assert(renderToStaticMarkup(createElement(WeeklyReport,{week:days})).includes('Download weekly report'))
 console.log('Weekly report checks passed')
 const {dailySteps,civil,default:HealthApps}=await server.ssrLoadModule('/src/components/HealthApps.tsx')
 const date=new Date(2026,0,1,12)
 assert.deepEqual(civil(-1,date).date,{year:2025,month:12,day:31})
 assert.deepEqual(dailySteps([{civilStartTime:civil(-1,date)},{civilStartTime:civil(0,date),steps:{countSum:'0'}},{civilStartTime:civil(-2,date),steps:{countSum:'3241'}}]),[{day:'2026-01-01',count:0},{day:'2025-12-30',count:3241}])
 assert(renderToStaticMarkup(createElement(HealthApps,{choose:()=>{}})).includes('Connect health apps'))
 console.log('Google Health checks passed')
 const {workout}=await server.ssrLoadModule('/src/utils/workout.ts')
 const start='2026-01-01T01:00:00Z',end='2026-01-01T01:30:00Z'
 const gpx='<gpx xmlns:t="urn:test"><trk><trkseg><trkpt><time>'+start+'</time><extensions><t:hr>100</t:hr></extensions></trkpt><trkpt><time>'+end+'</time><extensions><t:hr>120</t:hr></extensions></trkpt></trkseg></trk></gpx>'
 assert.equal(workout(gpx).minutes,30)
 assert.equal(workout(gpx).bpm,110)
 const tcx='<TrainingCenterDatabase><Trackpoint><Time>'+start+'</Time><HeartRateBpm><Value>115</Value></HeartRateBpm></Trackpoint><Trackpoint><Time>'+end+'</Time></Trackpoint></TrainingCenterDatabase>'
 assert.equal(workout(tcx).bpm,115)
 assert.throws(()=>workout('<gpx/>'))
 assert.throws(()=>workout('<!DOCTYPE gpx>'+gpx))
 const {describeSample}=await server.ssrLoadModule('/src/components/DeviceReadings.tsx')
 assert.equal(describeSample({dataType:'sleep',startDate:start,endDate:end,sleepState:'deep'}),'30 min · deep')
 assert.equal(describeSample({dataType:'oxygenSaturation',value:97}),'97.0%')
 assert.equal(describeSample({dataType:'oxygenSaturation',value:105}),null)
 assert.equal(describeSample({dataType:'heartRate',value:85}),'85 bpm')
 console.log('Workout and native sample checks passed')
 const {default:Today,recentDays}=await server.ssrLoadModule('/src/components/Today.tsx')
 const home=renderToStaticMarkup(createElement(Today,{go:()=>{}}))
 assert(home.includes('How are you feeling today?'))
 assert(home.includes('This tab only'))
 assert.equal(recentDays(new Date(2026,0,1))[0].getDate(),26)
 assert.equal(recentDays(new Date(2026,0,1))[6].getDate(),1)
 console.log('Today and week rollover checks passed')
}finally{await server.close()}
