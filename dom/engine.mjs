import {randomBytes,randomUUID,createHash} from 'node:crypto';
export const hash=s=>createHash('sha256').update(s).digest('hex');
export async function enqueue(q,{id,phone,body,source}){
  await q('insert into inbox(id,phone,body,source,created) values($1,$2,$3,$4,$5) on conflict(id) do nothing',[id,phone,body,source,Date.now()]);
}
export async function say(q,phone,body){
  await q('insert into outbox(id,phone,body,state,created) values($1,$2,$3,$4,$5)',[randomUUID(),phone,body,'queued',Date.now()]);
}
const ready=d=>d?.skill?.trim() && d.town?.trim() && d.timing?.trim();
export async function processOne(store,ai,origin,{eventId,queueReply=true}={}){
 let selected;
 try {return await store.transaction(async q=>{
  const [event]=await q('select * from inbox i where done=0 and retry_at<=$1 '+(eventId?'and i.id=$2 ':'')+'and not exists(select 1 from inbox earlier where earlier.phone=i.phone and earlier.done=0 and (earlier.created<i.created or (earlier.created=i.created and earlier.id<i.id))) order by created,id limit 1',eventId?[Date.now(),eventId]:[Date.now()]);
  selected=event;
  if(!event)return false;
  const {id,phone,body,source}=event;
  const [old]=await q('select * from people where phone=$1',[phone]);
  const memory=JSON.parse(old?.memory??'{}');
  await q('insert into people(phone,last_seen) values($1,$2) on conflict(phone) do update set last_seen=excluded.last_seen',[phone,source==='chat'?Date.now():Number(old?.last_seen??0)]);
  const decision=/^(YES|NO)\s+([\da-f]{12})[.!]?$/i.exec(body.trim());
  if(source==='chat' && decision){
    await coordinate(q,phone,decision[2].toLowerCase(),decision[1].toUpperCase()==='YES');
  }else if(source==='chat' && /^confirm[.!]?$/i.test(body.trim()) && ready(memory.draft)){
    const d=memory.draft;
    const listingId=d.kind==='worker'?hash('worker:'+phone):randomUUID();
    const vector=JSON.stringify(await ai.embed(d.skill+' '+d.summary));
    await q('insert into listings(id,phone,kind,details,embedding) values($1,$2,$3,$4,$5) on conflict(id) do update set details=excluded.details,embedding=excluded.embedding',[listingId,phone,d.kind,JSON.stringify(d),vector]);
    memory[d.kind]=d;
    delete memory.draft;
    await say(q,phone,'Dah simpan 👍 I’ll check for a fit.');
    await findMatch(q,store.sqlite,ai,{id:listingId,phone,kind:d.kind,details:d},vector);
  }else{
    const result=await ai.turn({history:memory.history??[],confirmedWorker:memory.worker,latestJob:memory.job,draft:memory.draft,source,message:body});
    if(result.draft)memory.draft=result.draft;
    let reply=result.reply;
    if(ready(memory.draft) && !/\bconfirm\b/i.test(reply))reply+=' Reply CONFIRM if these details are right.';
    if(queueReply && (!old || result.offerVoice)){
      const token=randomBytes(24).toString('base64url');
      await q('insert into invitations(token,phone,expires) values($1,$2,$3)',[hash(token),phone,Date.now()+900000]);
      reply+='\n\nSembang dengan Dom (voice): '+origin+'/call#'+token+'\nOr keep chatting here.';
    }
    memory.history=[...(memory.history??[]),{user:body,dom:result.reply}].slice(-6);
    if(queueReply)await say(q,phone,reply);
  }
  await q('update people set memory=$1 where phone=$2',[JSON.stringify(memory),phone]);
  await q('update inbox set done=1 where id=$1',[id]);
  return true;
 });} catch(error){
  if(selected)await store.transaction(q=>q('update inbox set attempts=attempts+1, retry_at=$1, done=$2 where id=$3',[Date.now()+30000,selected.attempts>=4?-1:0,selected.id]));
  throw error;
 }
}
async function findMatch(q,sqlite,ai,item,vector){
 const args=[item.phone,item.kind==='worker'?'job':'worker'];
 const order=sqlite?'order by id':'order by embedding <=> $3::vector';
 if(!sqlite)args.push(vector);
 const rows=await q('select id,phone,details from listings where phone<>$1 and kind=$2 '+order+' limit 12',args);
 for(const row of rows){
   const other={...row,details:JSON.parse(row.details)};
   const [w,j]=item.kind==='worker'?[item,other]:[other,item];
   if(w.details.rate!=null && j.details.rate!=null && w.details.rate>j.details.rate)continue;
   if((await q("select id from matches where job=$1 and state in ('worker','hirer','introduced')",[j.id])).length)continue;
   const {fits,reason}=await ai.fit({worker:w.details,job:j.details});
   if(!fits)continue;
   const id=randomBytes(6).toString('hex');
   const inserted=await q('insert into matches(id,worker,job,state,reason) values($1,$2,$3,$4,$5) on conflict(worker,job) do nothing returning id',[id,w.id,j.id,'worker',reason]);
   if(!inserted.length)continue;
   await say(q,w.phone,'Ada job: '+j.details.summary+' · '+j.details.town+' · '+j.details.timing+(j.details.rate!=null?' · RM'+j.details.rate:'')+'\nInterested in sharing your WhatsApp number if they agree? Reply YES '+id+' or NO '+id+'.');
   break;
 }
}
export async function coordinate(q,phone,id,yes){
 const [m]=await q('select m.*,w.phone as worker_phone,j.phone as hirer_phone from matches m join listings w on w.id=m.worker join listings j on j.id=m.job where m.id=$1',[id]);
 const allowed=m && ((m.state==='worker' && m.worker_phone===phone)||(m.state==='hirer' && m.hirer_phone===phone));
 if(!allowed)return say(q,phone,'There’s no pending introduction for you with that code.');
 const state=!yes?'declined':m.state==='worker'?'hirer':'introduced';
 await q('update matches set state=$1 where id=$2',[state,id]);
 if(state==='declined')return say(q,phone,'Okay, I’ll skip this introduction.');
 if(state==='hirer'){
   await say(q,phone,'Got it. I’ll ask the other person.');
   return say(q,m.hirer_phone,'Someone is interested. '+m.reason+'\nShare WhatsApp numbers for this introduction? Reply YES '+id+' or NO '+id+'.');
 }
 await say(q,m.worker_phone,'Both agreed. Contact the hirer at https://wa.me/'+m.hirer_phone);
 await say(q,m.hirer_phone,'Both agreed. Contact the worker at https://wa.me/'+m.worker_phone);
}
