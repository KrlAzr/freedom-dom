import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomUUID} from 'node:crypto';
import {openStore} from '../store.mjs';
import {enqueue,processOne} from '../engine.mjs';
import {signed,inbound} from '../gateway.mjs';
const job={kind:'job',skill:'aircond',town:'Rawang',timing:'Saturday morning',rate:180,summary:'Service two air conditioners'};
const worker={...job,kind:'worker',rate:120,summary:'Aircond servicing'};
const hirerPhone='60111111111',workerPhone='60222222222';
async function setup(){
 const db=await openStore();
 const ai={turn:async({message})=>({reply:'Please confirm the recap.',draft:message==='hirer'?job:worker}),embed:async()=>[1,0],fit:async()=>({fits:true,reason:'Rawang, aircond servicing and Saturday morning match.'})};
 const turn=async(phone,body,source='chat',id=randomUUID())=>{
  await db.transaction(q=>enqueue(q,{id,phone,body,source}));
  await processOne(db,ai,'https://example.test');
 };
 const rows=sql=>db.transaction(q=>q(sql));
 return {db,turn,rows};
}
test('signed Kapso envelope is scoped to Dom and incoming messages',()=>{
 const packet={message:{id:'wamid.1',from:workerPhone,text:{body:'Hello'}},phone_number_id:'dom'};
 const raw=Buffer.from(JSON.stringify(packet)),sig=createHmac('sha256','test').update(raw).digest('hex');
 assert.ok(signed(raw,sig,'test'));assert.equal(signed(Buffer.from('other'),sig,'test'),false);
 assert.equal(inbound(packet,'dom','whatsapp.message.received').length,1);
 assert.equal(inbound(packet,'other','whatsapp.message.received').length,0);
 assert.equal(inbound(packet,'dom','whatsapp.message.sent').length,0);
});
for(const first of ['worker','hirer'])test('voice draft and two-party consent, '+first+' first',async()=>{
 const {db,turn,rows}=await setup();
 try{
 const addWorker=async()=>{await turn(workerPhone,'worker','voice');assert.equal((await rows("select * from listings where kind='worker'")).length,0);await turn(workerPhone,'CONFIRM')};
 const addJob=async()=>{await turn(hirerPhone,'hirer');await turn(hirerPhone,'CONFIRM')};
 if(first==='worker'){await addWorker();await addJob()}else{await addJob();await addWorker()}
 const [m]=await rows('select * from matches');assert.equal(m.state,'worker');
 await turn(hirerPhone,'YES '+m.id);await turn(workerPhone,'YES '+m.id);
 assert.equal((await rows('select state from matches'))[0].state,'hirer');
 assert.equal((await rows("select * from outbox where body like '%wa.me/%'")).length,0);
 await turn(hirerPhone,'YES '+m.id,'chat','same');await turn(hirerPhone,'YES '+m.id,'chat','same');
 assert.equal((await rows("select * from outbox where body like '%wa.me/%'")).length,2);
 }finally{db.close()}
});
test('declining prevents contact release and a late YES cannot revive it',async()=>{
 const {db,turn,rows}=await setup();try{
 await turn(workerPhone,'worker');await turn(workerPhone,'CONFIRM');await turn(hirerPhone,'hirer');await turn(hirerPhone,'CONFIRM');
 const [m]=await rows('select * from matches');await turn(workerPhone,'NO '+m.id);await turn(hirerPhone,'YES '+m.id);
 assert.equal((await rows('select state from matches'))[0].state,'declined');assert.equal((await rows("select * from outbox where body like '%wa.me/%'")).length,0);
 }finally{db.close()}
});
