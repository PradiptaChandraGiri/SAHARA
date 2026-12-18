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
}finally{await server.close()}
