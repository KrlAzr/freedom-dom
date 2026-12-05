import {env} from 'cloudflare:workers';
import {orc,HttpError} from './orc';
const e=env as unknown as Record<string,string>;
const encoder=new TextEncoder();
function b64(bytes:Uint8Array){return btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')}
function bytes(s:string){return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0))}
async function signingKey(){return crypto.subtle.importKey('raw',encoder.encode(e.CALL_SIGNING_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])}
export async function ticket(id:string,uid:string){
 const body=b64(encoder.encode(JSON.stringify({id,uid,expires:Date.now()+3600000})));
 return body+'.'+b64(new Uint8Array(await crypto.subtle.sign('HMAC',await signingKey(),encoder.encode(body))));
}
export async function verify(value:unknown,uid:string){
 if(typeof value!=='string'||value.length>1000)throw Error('Invalid call ticket');
 const [body,signature]=value.split('.');
 if(!body||!signature||!await crypto.subtle.verify('HMAC',await signingKey(),bytes(signature),encoder.encode(body)))throw Error('Invalid call ticket');
 const data=JSON.parse(new TextDecoder().decode(bytes(body)));
 if(data.uid!==uid||data.expires<Date.now()||!/^live_[\w-]{10,150}$/.test(data.id))throw Error('Call ticket expired');
 return data.id as string;
}
export async function body(request:Request){
 if(request.headers.get('origin')!==new URL(request.url).origin)throw Error('Invalid origin');
 const raw=await request.text();if(raw.length>100000)throw Error('Request too large');return JSON.parse(raw);
}
export async function openai(path:string,data?:unknown){
 const r=await fetch('https://api.openai.com/v1/'+path,{method:'POST',headers:{Authorization:'Bearer '+e.OPENAI_API_KEY,'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(60000)});
 if(!r.ok){console.error('OpenAI request failed',path,r.status);throw Error('The voice service could not complete this request. Please retry.')}
 if(r.status===204)return null;
 const raw=await r.text();return raw?JSON.parse(raw):null;
}
export async function hangup(id:string){await openai('live/sessions/'+encodeURIComponent(id)+'/hangup')}
export async function draftRecord(id:string,uid:string,transcript:string|null=null,draft:unknown=null){
 return orc(draft===null?'draft':'finish',uid,{callId:id,transcript,draft});
}
export function fail(error:unknown){console.error(error instanceof Error?error.message:'Request failed');return Response.json({error:error instanceof Error?error.message:'Request failed'},{status:error instanceof HttpError?error.status:400,headers:{'Cache-Control':'no-store'}})}
