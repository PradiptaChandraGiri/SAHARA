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
}finally{await server.close()}
