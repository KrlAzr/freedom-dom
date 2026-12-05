import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto,createHash} from 'node:crypto';
const code=await readFile(new URL('../../dom-site/lib/kapso-orc.js',import.meta.url),'utf8');
async function invoke({text='Hi',input={action:'lookup'},context={},offline=false}={}){
 let forwarded;const sandbox={Response,TextEncoder,AbortSignal,crypto:webcrypto,fetch:async(url,o)=>{if(offline)throw Error('offline');forwarded=JSON.parse(o.body);return Response.json({status:'linked'})}};
 vm.createContext(sandbox);vm.runInContext(code,sandbox);
 const response=await sandbox.handler({json:async()=>({input,execution_context:{context:{channel:'whatsapp',phone_number:'+15555550199',...context},system:{whatsapp_config:{phone_number_id:'1294105587127347'}}},whatsapp_context:{messages:[{direction:'inbound',content:text}]}})},{DOM_ORC_BRIDGE_SECRET:'fixture'});
 return {status:response.status,body:await response.json(),forwarded};
}
test('short WhatsApp code hashes canonically and uses trusted BSUID',async()=>{
 const r=await invoke({text:'Hi Dom! My code is ABCD-2345.',context:{phone_number:null,whatsapp_business_scoped_user_id:'MY.123456789'}});
 assert.equal(r.forwarded.identity,'bsuid:MY.123456789');assert.equal(r.forwarded.phone,null);assert.equal(r.forwarded.tokenHash,createHash('sha256').update('abcd2345').digest('hex'));
});
test('existing long activation links continue to work',async()=>{
 const value='a'.repeat(32),r=await invoke({text:'Hi Dom — DOM-'+value});assert.equal(r.forwarded.tokenHash,createHash('sha256').update(value).digest('hex'));
});
test('model arguments cannot substitute a sender or activation code',async()=>{
 const r=await invoke({input:{action:'lookup',phone:'15555559999',code:'ABCD-2345',uid:'somebody-else'}});assert.equal(r.forwarded.identity,'phone:15555550199');assert.equal(r.forwarded.tokenHash,null);
});
test('confirmation requires actual latest inbound consent',async()=>{
 const r=await invoke({text:'I want to change it',input:{action:'confirm',callId:'live_fixture'}});assert.equal(r.forwarded,undefined);assert.match(r.body.error,/reply Confirm/);
});
test('ORC outages do not fail the existing WhatsApp workflow',async()=>{const r=await invoke({offline:true});assert.equal(r.status,200);assert.equal(r.body.vars.orc.status,'unavailable')});
