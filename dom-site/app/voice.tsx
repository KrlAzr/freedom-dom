'use client';
import {useEffect,useRef,useState} from 'react';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {revealOnEntry} from '../lib/reveal-on-entry';
import {api} from '../lib/browser-api';
type Draft={kind:string,skill:string,town:string,timing:string,rate:number|null,summary:string};
type Fragment={event_id?:string,delta:string,start_ms:number};
export default function Voice({uid,initialDraft,initialCallId,initialConfirmed}:{uid:string,initialDraft:Draft|null,initialCallId:string,initialConfirmed:boolean}){
 const [callId,setCallId]=useState(initialCallId),[confirmed,setConfirmed]=useState(initialConfirmed);
 const pendingKey='dom-pending-call:'+uid;
 const [phase,setPhase]=useState('idle'),[message,setMessage]=useState('Ready when you are.'),[draft,setDraft]=useState<Draft|null>(initialDraft),[caption,setCaption]=useState('');
 const pc=useRef<RTCPeerConnection|null>(null),media=useRef<MediaStream|null>(null),channel=useRef<RTCDataChannel|null>(null),audio=useRef<HTMLAudioElement|null>(null);
 const ticket=useRef(''),fragments=useRef(new Map<string,Fragment>()),saving=useRef(false),ending=useRef(false),finalized=useRef(false),timer=useRef<ReturnType<typeof setTimeout>|null>(null),closeTimer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const post=api;
 function clean(){if(timer.current)clearTimeout(timer.current);if(closeTimer.current)clearTimeout(closeTimer.current);timer.current=null;closeTimer.current=null;media.current?.getTracks().forEach(t=>t.stop());pc.current?.close();if(audio.current)audio.current.srcObject=null}
 function transcript(){return [...fragments.current.values()].sort((a,b)=>a.start_ms-b.start_ms).map(x=>x.delta).join('').trim()}
 async function save(){
  if(saving.current||!ticket.current)return;saving.current=true;ending.current=true;clean();setPhase('saving');setMessage('Call ended. Saving your draft…');
  try{const result=await post('finish',{ticket:ticket.current,transcript:transcript()});if(result.status==='empty'){sessionStorage.removeItem(pendingKey);setPhase('idle');setMessage('No speech was captured. Try another call.');return}setDraft(result.draft);setCallId(result.callId);setConfirmed(false);setPhase('saved');setMessage(finalized.current?'Your profile draft is saved. Review it below or continue on WhatsApp.':'Draft saved from captured speech. The call disconnected before finalization.');sessionStorage.removeItem(pendingKey)}
  catch(e){setPhase('save-error');setMessage(e instanceof Error?e.message:'Could not save your draft.')}
  finally{saving.current=false}
 }
 function end(){
  if(ending.current||!ticket.current)return;ending.current=true;setPhase('ending');setMessage('Finishing your conversation…');
  if(channel.current?.readyState==='open')channel.current.send(JSON.stringify({type:'session.close'}));else void post('hangup',{ticket:ticket.current}).catch(()=>{});
  closeTimer.current=setTimeout(()=>void save(),15000);
 }
 async function start(){
  setPhase('connecting');setDraft(null);setCaption('');setMessage('Allow microphone access to begin…');fragments.current.clear();ticket.current='';ending.current=false;finalized.current=false;
  try{
   if(!navigator.mediaDevices?.getUserMedia)throw Error('Open this page in Chrome or Safari to use your microphone.');
   media.current=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
   const peer=new RTCPeerConnection();pc.current=peer;for(const track of media.current.getTracks())peer.addTrack(track,media.current);
   peer.ontrack=e=>{if(audio.current){audio.current.srcObject=e.streams[0]??new MediaStream([e.track]);void audio.current.play().catch(()=>{})}};
   const dc=peer.createDataChannel('oai-events');channel.current=dc;
   dc.onmessage=({data})=>{let event;try{event=JSON.parse(data)}catch{return}
    if(event.type==='session.started'){setPhase('active');setMessage('Dom is listening.');if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(end,180000)}
    if(event.type==='session.input_transcript.delta'){fragments.current.set(event.event_id??crypto.randomUUID(),event);setCaption(transcript());sessionStorage.setItem(pendingKey,JSON.stringify({ticket:ticket.current,fragments:[...fragments.current.values()]}))}
    if(event.type==='session.closed'){finalized.current=true;void save()}
    if(event.type==='error')end();
   };
   peer.onconnectionstatechange=()=>{if(peer.connectionState==='failed'){end();void save()}};
   setMessage('Connecting to Dom…');await peer.setLocalDescription(await peer.createOffer());
   if(peer.iceGatheringState!=='complete')await Promise.race([new Promise(r=>setTimeout(r,5000)),new Promise<void>(r=>{peer.onicegatheringstatechange=()=>{if(peer.iceGatheringState==='complete')r()}})]);
   const result=await post('session',{sdp:peer.localDescription?.sdp});ticket.current=result.ticket;
   await peer.setRemoteDescription({type:'answer',sdp:result.sdp});
   if(!timer.current)timer.current=setTimeout(end,30000);
  }catch(e){if(ticket.current)void post('hangup',{ticket:ticket.current}).catch(()=>{});clean();setPhase('idle');setMessage(e instanceof DOMException&&e.name==='NotAllowedError'?'Allow microphone access in your browser and macOS settings, then try again.':e instanceof Error?e.message:'Could not connect.')}
 }
 useEffect(()=>{
  const pending=sessionStorage.getItem(pendingKey);if(pending){try{const data=JSON.parse(pending);ticket.current=data.ticket;for(const fragment of data.fragments)fragments.current.set(fragment.event_id??crypto.randomUUID(),fragment);setCaption(transcript());setPhase('save-error');setMessage('Your previous call has unsaved speech. Save the draft before starting another call.')}catch{sessionStorage.removeItem(pendingKey)}}
  const leave=()=>{if(ticket.current&&!saving.current)fetch('/api/hangup',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:ticket.current}),keepalive:true}).catch(()=>{});media.current?.getTracks().forEach(t=>t.stop())};
  window.addEventListener('pagehide',leave);return()=>{window.removeEventListener('pagehide',leave);clean()};
 },[]);
 const busy=['connecting','active','ending','saving'].includes(phase);
 return <section className="voice"><div className="brand">Dom · Voice discovery</div><h1>Talk to Dom</h1><p className="lead">Tell me what you like doing, or who you’re looking for. English atau BM pun boleh.</p><p className="note">I’m an AI assistant. Your spoken details become a draft for you to review. Your draft stays linked to your FreeDom account and is available to Dom on WhatsApp.</p><div className="actions"><Button onClick={start} disabled={busy||phase==='save-error'}>{phase==='saved'?'Start another call':'Start voice chat'}</Button>{['active','ending','saving'].includes(phase)&&<Button variant="secondary" onClick={end} disabled={phase!=='active'}>End call</Button>}{phase==='save-error'&&<Button onClick={save}>Retry saving draft</Button>}</div><p id="status" className="status" role="status">{message}</p><audio ref={audio} autoPlay controls hidden={!['active','ending'].includes(phase)}/>{draft&&<Card ref={revealOnEntry} className="card" id="draft"><h2>Your {draft.kind==='job'?'job':'worker'} draft</h2><dl className="fields"><div><dt>Skill or need</dt><dd>{draft.skill||'Not specified yet'}</dd></div><div><dt>Town</dt><dd>{draft.town||'Not specified yet'}</dd></div><div><dt>Availability</dt><dd>{draft.timing||'Not specified yet'}</dd></div><div><dt>Rate per task</dt><dd>{draft.rate===null?'Not specified yet':'RM'+draft.rate}</dd></div></dl><p className="summary">{draft.summary}</p><p className="note">{confirmed?'You confirmed this profile.':'This is a draft. Please check the details before confirming.'}</p><div className="actions">{!confirmed&&<Button onClick={async()=>{try{await api('account',{action:'confirm',callId});setConfirmed(true);setMessage('Profile confirmed.')}catch(e){setMessage(e instanceof Error?e.message:'Please retry.')}}}>Confirm profile</Button>}<Button asChild variant="secondary"><a href={'https://wa.me/12015101452?text='+encodeURIComponent('Please review my latest Dom voice draft')} target="_blank" rel="noreferrer">Review in WhatsApp</a></Button></div></Card>}{caption&&<details ref={revealOnEntry} className="card"><summary>What Dom heard</summary><p className="transcript">{caption}</p></details>}</section>
}
