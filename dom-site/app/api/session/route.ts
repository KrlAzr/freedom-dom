import {user,orc} from '../../../lib/orc';
import {body,openai,ticket,fail} from '../../../lib/voice-server';
export async function POST(request:Request){
 let reservation='',uid='',provider='';
 try{
  const u=await user(request);uid=u.id;
  const {sdp}=await body(request);if(typeof sdp!=='string'||!sdp.startsWith('v=0'))throw Error('Invalid call offer');
  reservation=crypto.randomUUID();await orc('reserve',uid,{reservation});
  const result=await openai('live/sessions',{session:{model:'gpt-live-1.1',instructions:'You are Dom, a friendly Malaysian AI personal assistant. Speak Malay or English to match the user. Ask one short natural question at a time. Discover a skill they can offer or a hiring need, town, timing and price. Ask about actual past tasks. Only ask what is missing. Collect facts for a draft they will review on this page when they end the call. Do not claim a profile is published or that WhatsApp messages have been sent. Do not delegate tasks.'},transport:{type:'webrtc',sdp}});
  provider=result.session.id;await orc('register',uid,{reservation,callId:provider});
  return Response.json({sdp:result.transport.sdp,ticket:await ticket(result.session.id,uid)},{headers:{'Cache-Control':'no-store'}});
 }catch(e){if(provider)await openai('live/sessions/'+provider+'/hangup').catch(()=>{});if(reservation)await orc('release',uid,{reservation}).catch(()=>{});return fail(e)}
}
