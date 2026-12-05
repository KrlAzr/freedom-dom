const button=document.querySelector('#start'),end=document.querySelector('#end'),status=document.querySelector('#status'),audio=document.querySelector('audio'),draft=document.querySelector('#draft');
let token=location.hash.slice(1);
history.replaceState(null,'',location.pathname);
let pc,media,channel,callKey,finishing=false,local=false,pollTimer,connectTimer;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function post(path,body){
 const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error(await response.text());
 return response.json();
}
function clean(){
 clearTimeout(connectTimer);clearTimeout(pollTimer);
 media?.getTracks().forEach(t=>t.stop());pc?.close();audio.srcObject=null;end.hidden=true;
}
function showResult(result){
 clean();
 const warning=result.finalized?'':' Provider finalization was not confirmed; the draft may be partial.';
 if(result.status==='saved'){
  status.textContent=(local?'Profile draft saved in Supabase. Review it below.':'Draft saved. Continue with Dom on WhatsApp.')+warning;
  draft.hidden=false;draft.textContent=JSON.stringify(result.draft,null,2);
 }else status.textContent=({empty:'No speech was captured. Start a new call and speak before ending.',no_draft:'Call saved, but there were not enough details to create a draft.',error:'Call ended, but saving the draft failed. Check the server log.'})[result.status]+warning;
 if(local){token='';button.disabled=false;button.textContent='Start another call'}
}
async function poll(){
 if(!callKey)return;
 try{
  const result=await post('/session/status',{callKey});
  if(['saved','empty','no_draft','error'].includes(result.status)){showResult(result);return}
  if(['ending','saving','processing'].includes(result.status)){finishing=true;end.disabled=true;status.textContent='Finishing call and saving your draft…'}
  pollTimer=setTimeout(poll,1000);
 }catch(e){
  clean();status.textContent='Could not verify the saved draft. '+e.message;
 }
}
async function finish(){
 if(finishing||!callKey)return;
 finishing=true;end.disabled=true;status.textContent='Finishing call and saving your draft…';
 // The server owns close; keep WebRTC alive while final transcript events drain.
 try{await post('/session/end',{callKey})}catch(e){clean();status.textContent='Could not finish the call: '+e.message}
}
button.disabled=true;
try{
 ({localVoice:local}=await (await fetch('/config')).json());
 if(local){document.querySelector('#privacy').textContent='Local microphone test. Spoken details create a draft in Supabase for review here. Dom’s WhatsApp workflow stays active.'}
 if(token||local)button.disabled=false;
 else status.textContent='Open your personal invitation from Dom on WhatsApp.';
}catch{status.textContent='Could not reach Dom’s local server. Reload after it starts.'}
button.onclick=async()=>{
 button.disabled=true;end.disabled=false;draft.hidden=true;finishing=false;callKey=null;
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Microphone access requires localhost or HTTPS.');
  status.textContent='Allow microphone access to start…';
  media=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
  if(!token&&local)({token}=await post('/local-invitation',{}));
  pc=new RTCPeerConnection();
  for(const track of media.getTracks())pc.addTrack(track,media);
  pc.ontrack=e=>{audio.srcObject=e.streams[0]??new MediaStream([e.track]);audio.hidden=false;audio.play().catch(()=>{})};
  channel=pc.createDataChannel('oai-events');
  channel.onmessage=({data})=>{
   let e;try{e=JSON.parse(data)}catch{return}
   if(e.type==='session.started'){clearTimeout(connectTimer);status.textContent='Dom is listening.';end.hidden=false}
   if(e.type==='session.closed'){finishing=true;clean();status.textContent='Saving your draft…';pollTimer=setTimeout(poll,100)}
   if(e.type==='error')void finish();
  };
  pc.onconnectionstatechange=()=>{if(pc.connectionState==='failed')void finish()};
  status.textContent='Connecting…';
  await pc.setLocalDescription(await pc.createOffer());
  if(pc.iceGatheringState!=='complete')await Promise.race([pause(5000),new Promise(resolve=>{pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve()}})]);
  const result=await post('/session',{token,sdp:pc.localDescription.sdp});
  callKey=result.callKey;
  await pc.setRemoteDescription({type:'answer',sdp:result.sdp});
  end.hidden=false;
  connectTimer=setTimeout(()=>{void finish()},30000);
  void poll();
 }catch(e){
  if(callKey)await post('/session/end',{callKey}).catch(()=>{});
  clean();status.textContent=e.name==='NotAllowedError'?'Microphone access is off. Allow it in your browser and macOS Privacy & Security, then retry.':e.message;
  button.disabled=false;
  if(local)token='';
 }
};
end.onclick=finish;
window.addEventListener('pagehide',()=>{
 if(callKey)fetch('/session/end',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({callKey}),keepalive:true}).catch(()=>{});
 media?.getTracks().forEach(t=>t.stop());
});
