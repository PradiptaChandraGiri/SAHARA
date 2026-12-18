import { SaxesParser } from 'saxes'

export function workout(xml:string) {
  const parser=new SaxesParser({xmlns:true})
  let root='', point=false, text='', first=Infinity, last=-Infinity, pulses=0, sum=0, samples=0
  const stack:string[]=[]
  parser.on('doctype',()=>{throw Error('Unsupported document')})
  parser.on('opentag',tag=>{
    if(!stack.length)root=tag.local
    if(!['gpx','TrainingCenterDatabase'].includes(root)||stack.length>64)throw Error('Invalid format')
    stack.push(tag.local)
    if(tag.local==='trkpt'||tag.local==='Trackpoint')point=true
    text=''
  })
  parser.on('text',value=>{if(point)text+=value})
  parser.on('closetag',tag=>{
    const name=stack.pop()
    if(!point)return
    if(name==='time'||name==='Time'){
      const time=Date.parse(text.trim())
      if(Number.isFinite(time)){
        first=Math.min(first,time)
        last=Math.max(last,time)
        samples++
      }
    }
    if(name==='hr'||(name==='Value'&&stack.at(-1)==='HeartRateBpm')){
      const bpm=Number(text)
      if(Number.isFinite(bpm)&&bpm>0){sum+=bpm;pulses++}
    }
    if(tag.local==='trkpt'||tag.local==='Trackpoint')point=false
    text=''
  })
  parser.write(xml).close()
  if(samples<2||last<=first)throw Error('Missing activity times')
  return {start:new Date(first).toISOString(),minutes:Math.round((last-first)/60000),bpm:pulses?Math.round(sum/pulses):null}
}
