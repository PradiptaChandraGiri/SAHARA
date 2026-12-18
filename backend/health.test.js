const {test} = require('node:test')
const assert = require('node:assert/strict')
const {scoreCheckin} = require('./services/model')
for (const [value,expected,source] of [[0,5,'model_and_formula'],[8,80,'model_and_formula'],[11,60,'formula'],['8',60,'formula'],[null,60,'formula']]) {
  test('score '+JSON.stringify(value), async t=>{
    t.mock.method(global,'fetch',async()=>({ok:true,json:async()=>({score:value})}))
    const r=await scoreCheckin({stress_level:5,exam_pressure:5,sleep_hours:0,academic_performance:0})
    assert.equal(r.anxietySignal,expected)
    assert.equal(r.academicStrain,75)
    assert.equal(r.scoringSource,source)
  })
}
test('failed WhatsApp requests do not count as sent',async t=>{
  let inserts=0
  const stub=(path,exports)=>{
    const id=require.resolve(path)
    require.cache[id]={id,loaded:true,exports}
    t.after(()=>delete require.cache[id])
  }
  stub('./db/pool',{query:async sql=>{if(sql.includes('INSERT')) inserts++;return {rows:[]}}})
  stub('./services/notificationContent',{generateReminderContent:async()=>'Test'})
  stub('./services/webpush',{})
  let ok=false
  stub('./services/whatsappOutbound',{sendWhatsAppReminder:async()=>({ok})})
  const send=()=>require('./jobs/notificationScheduler').sendReminder({user_id:1,channel_whatsapp:true},'morning')
  assert.equal((await send()).success,false)
  assert.equal(inserts,0)
  ok=true
  assert.equal((await send()).success,true)
  assert.equal(inserts,1)
})
