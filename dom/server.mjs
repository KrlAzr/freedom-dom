import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {randomBytes,randomUUID} from 'node:crypto';
import {openStore} from './store.mjs';
import {processOne,enqueue,hash} from './engine.mjs';
import {signed,inbound,deliver} from './gateway.mjs';
import {createVoice} from './voice.mjs';
const env=process.env;
const local=env.LOCAL_VOICE_ONLY==='1';
for(const key of ['DATABASE_URL','PUBLIC_ORIGIN','OPENAI_API_KEY',...local?[]:['KAPSO_PHONE_NUMBER_ID','KAPSO_API_KEY','KAPSO_WEBHOOK_SECRET','DASHBOARD_TOKEN']]){
 if(!env[key])throw Error('Missing '+key);
}
const origin=new URL(env.PUBLIC_ORIGIN).origin;
if(local && !/^http:\/\/localhost:\d+$/.test(origin))throw Error('Local voice requires a localhost origin');
const store=await openStore(env.DATABASE_URL);
const workerStore=await openStore(env.DATABASE_URL);
const {intelligence}=await import('./agents.mjs');
const voice=createVoice(store,{onFinished:local?eventId=>processOne(workerStore,intelligence,origin,{eventId,queueReply:false}):undefined});
let running=false;
async function tick(){
 if(running)return;
 running=true;
 try{
  await processOne(workerStore,intelligence,origin);
 }catch(e){console.error('Inbound processing failed',e.name)}
 try{
  const row=await store.transaction(async q=>{
   const [mail]=await q("select o.* from outbox o join people p on p.phone=o.phone where o.state='queued' and p.last_seen>$1 order by o.created,o.id limit 1",[Date.now()-86400000]);
   if(mail)await q("update outbox set state='sending' where id=$1",[mail.id]);
   return mail;
  });
  if(row){
   let state='sent';
   try{await deliver(row.phone,row.body)}catch{state='review'}
   await store.transaction(q=>q('update outbox set state=$1 where id=$2',[state,row.id]));
  }
 }catch(e){console.error('Delivery processing failed',e.name)}
 finally{running=false}
}
if(!local)setInterval(tick,750);
const staticFiles={'/call':['call.html','text/html'],'/call.js':['call.js','text/javascript'],'/dashboard':['dashboard.html','text/html']};
createServer(async(req,res)=>{
 res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');
 const send=(code,body='',type='text/plain')=>{res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});res.end(body)};
 try{
  if(req.method==='GET' && req.url==='/config')return send(200,JSON.stringify({localVoice:local}),'application/json');
  if(req.method==='GET' && Object.hasOwn(staticFiles,req.url)){
   const [name,type]=staticFiles[req.url];return send(200,await readFile(new URL('./public/'+name,import.meta.url)),type);
  }
  if(req.method==='GET' && req.url==='/stats'){
   if(local)return send(404);
   if(hash(req.headers.authorization??'')!==hash('Bearer '+env.DASHBOARD_TOKEN))return send(401);
   const stats=await store.transaction(async q=>({listings:await q('select kind,count(*) as total from listings group by kind'),matches:await q('select state,reason from matches order by id limit 30'),delivery:await q('select state,count(*) as total from outbox group by state')}));
   return send(200,JSON.stringify(stats),'application/json');
  }
  if(req.method!=='POST'||!['/kapso','/session','/session/end','/session/status','/local-invitation'].includes(req.url))return send(404);
  const chunks=[];let size=0;
  for await(const chunk of req){size+=chunk.length;if(size>262144)return send(413);chunks.push(chunk)}
  const raw=Buffer.concat(chunks);
  if(req.url==='/kapso'){
   if(local)return send(404);
   if(!signed(raw,req.headers['x-webhook-signature'],env.KAPSO_WEBHOOK_SECRET))return send(403);
   const messages=inbound(JSON.parse(raw),env.KAPSO_PHONE_NUMBER_ID,req.headers['x-webhook-event']);
   await store.transaction(async q=>{for(const m of messages)await enqueue(q,m)});
   return send(200);
  }
  if(req.headers.origin!==origin)return send(403);
  const body=JSON.parse(raw);
  if(req.url==='/local-invitation'){
   if(!local)return send(404);
   const token=randomBytes(24).toString('base64url'),phone='local:'+randomUUID();
   await store.transaction(async q=>{
    await q('insert into people(phone,last_seen) values($1,$2)',[phone,0]);
    await q('insert into invitations(token,phone,expires) values($1,$2,$3)',[hash(token),phone,Date.now()+900000]);
   });
   return send(200,JSON.stringify({token}),'application/json');
  }
  if(req.url==='/session/end'){voice.end(body.callKey);return send(202,'{}','application/json')}
  if(req.url==='/session/status')return send(200,JSON.stringify(await voice.status(body.callKey)),'application/json');
  return send(200,JSON.stringify(await voice.start(body.token,body.sdp)),'application/json');
 }catch(e){
  console.error('Request failed',e.name);
  const known=/^(Invalid (invitation|call)|OpenAI API key|This OpenAI project|Voice provider)/.test(e.message);
  send(e.message.startsWith('Invalid ')?403:e instanceof SyntaxError?400:502,known?e.message:'Request could not be completed. Check the server log.');
 }
}).listen(Number(env.PORT||3000),local?'127.0.0.1':undefined,()=>console.log('Dom listening at '+origin+'/call'+(local?' (local voice only; WhatsApp delivery disabled)':'')));
