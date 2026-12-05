import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {randomBytes} from 'node:crypto';
import {openStore} from '../store.mjs';
import {hash,enqueue,processOne} from '../engine.mjs';
import {createVoice} from '../voice.mjs';
const draft={kind:'worker',skill:'Aircond servicing',town:'Rawang',timing:'Saturday morning',rate:120,summary:'Service air conditioners'};
async function setup(options={}){
 const db=await openStore(),token=randomBytes(24).toString('base64url');
 await db.transaction(async q=>{
  await q('insert into people(phone,last_seen) values($1,$2)',['local:test',0]);
  await q('insert into invitations(token,phone,expires) values($1,$2,$3)',[hash(token),'local:test',Date.now()+60000]);
  await enqueue(q,{id:'unrelated',phone:'other',body:'Keep WhatsApp untouched',source:'chat'});
 });
 let socket,turns=0;
 class FakeSocket extends EventEmitter{
  constructor(){super();socket=this;this.readyState=0;setImmediate(()=>{this.readyState=1;this.emit('open')})}
  send(s){this.sent=JSON.parse(s)}
  close(){this.readyState=3;this.emit('close')}
  terminate(){this.close()}
  event(e){this.emit('message',Buffer.from(JSON.stringify(e)))}
 }
 const ai={turn:async()=>{turns++;return {draft,reply:'Review this draft.',offerVoice:false}}};
 const voice=createVoice(db,{Socket:FakeSocket,fetchImpl:async()=>({ok:true,json:async()=>({session:{id:'live_test'},transport:{sdp:'v=0\r\nanswer'}})}),onFinished:eventId=>processOne(db,ai,'http://localhost:3000',{eventId,queueReply:false}),...options});
 const read=sql=>db.transaction(q=>q(sql));
 return {db,token,voice,read,get socket(){return socket},get turns(){return turns}};
}
async function waitResult(voice,key){
 for(let i=0;i<100;i++){
  const r=await voice.status(key);if(['saved','empty','error'].includes(r.status))return r;
  await new Promise(r=>setTimeout(r,5));
 }
 throw Error('Draft did not finish');
}
test('End call drains late fragments, deduplicates replay, saves one draft, leaves WhatsApp untouched',async()=>{
 const s=await setup();try{
  const {callKey}=await s.voice.start(s.token,'v=0\r\noffer');
  assert.throws(()=>s.voice.end('wrong'),/Invalid call/);
  s.socket.event({type:'session.input_transcript.delta',event_id:'second',start_ms:200,delta:' Rawang.'});
  s.socket.event({type:'session.input_transcript.delta',event_id:'first',start_ms:100,delta:'I service air conditioners in'});
  s.socket.event({type:'session.input_transcript.delta',event_id:'first',start_ms:100,delta:'I service air conditioners in'});
  s.voice.end(callKey);s.voice.end(callKey);
  assert.equal(s.socket.sent.type,'session.close');
  assert.equal((await s.read("select * from inbox where source='voice'")).length,0);
  s.socket.event({type:'session.input_transcript.delta',event_id:'late',start_ms:300,delta:' Saturday morning, RM120.'});
  s.socket.event({type:'session.closed'});
  const result=await waitResult(s.voice,callKey);
  assert.equal(result.status,'saved');assert.equal(result.finalized,true);assert.deepEqual(result.draft,draft);
  const [event]=await s.read("select * from inbox where source='voice'");
  assert.equal(event.body,'I service air conditioners in Rawang. Saturday morning, RM120.');
  assert.equal(s.turns,1);
  assert.equal((await s.read("select done from inbox where id='unrelated'"))[0].done,0);
  assert.equal((await s.read('select * from outbox')).length,0);
  assert.equal((await s.read('select * from listings')).length,0);
 }finally{await s.db.close()}
});
test('No speech does not fabricate a draft',async()=>{
 const s=await setup();try{
  const {callKey}=await s.voice.start(s.token,'v=0');s.socket.event({type:'session.closed'});
  assert.equal((await waitResult(s.voice,callKey)).status,'empty');assert.equal(s.turns,0);
 }finally{await s.db.close()}
});
test('Abrupt disconnect preserves captured speech and reports unconfirmed finalization',async()=>{
 const s=await setup();try{
  const {callKey}=await s.voice.start(s.token,'v=0');
  s.socket.event({type:'session.input_transcript.delta',event_id:'one',start_ms:0,delta:'Aircond Rawang Saturday RM120'});s.socket.close();
  const result=await waitResult(s.voice,callKey);assert.equal(result.status,'saved');assert.equal(result.finalized,false);
 }finally{await s.db.close()}
});
test('Failed provider setup releases invitation for retry',async()=>{
 const s=await setup({fetchImpl:async()=>({ok:false,status:401})});try{
  await assert.rejects(s.voice.start(s.token,'v=0'),/API key is invalid/);
  assert.equal((await s.read('select used from invitations'))[0].used,0);
 }finally{await s.db.close()}
});
