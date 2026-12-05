// Opt-in live provider test: npm run test:live (bills a short voice session).
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
import WebSocket from 'ws';
Object.assign(process.env,parseEnv(await readFile(new URL('../.env',import.meta.url),'utf8')));
const socket=new WebSocket('wss://api.openai.com/v1/live/sessions',{headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY},handshakeTimeout:10000});
let started=false,closed=false;
const timeout=setTimeout(()=>{socket.terminate();console.error('Live smoke timed out');process.exitCode=1},30000);
socket.on('open',()=>socket.send(JSON.stringify({type:'session.start',session:{model:'gpt-live-1.1',instructions:'You are Dom. This is a connection smoke test. Wait quietly.',audio:{format:{type:'audio/pcm',rate:24000}},delegation:{type:'client'}}})));
socket.on('message',raw=>{
 const e=JSON.parse(raw);
 if(e.type==='session.started'){started=true;console.log('GPT-Live session.started received');socket.send(JSON.stringify({type:'session.close'}))}
 if(e.type==='session.closed'){closed=true;console.log('GPT-Live session.closed received',JSON.stringify({reason:e.reason,usage:e.usage}));socket.close()}
 if(e.type==='error'){console.error('GPT-Live rejected request',e.error?.code,e.error?.message);socket.close();process.exitCode=1}
});
socket.on('error',e=>{console.error('Live smoke failed',e.code??e.name);process.exitCode=1});
socket.on('close',()=>{clearTimeout(timeout);if(!started||!closed)process.exitCode=1});
