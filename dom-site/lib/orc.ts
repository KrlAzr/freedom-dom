import {env} from 'cloudflare:workers';
export const config=env as unknown as Record<string,string>;
export type User={id:string,email:string,email_confirmed_at?:string};
export class HttpError extends Error{constructor(message:string,public status=400){super(message)}}
export async function rpc(name:string,args:unknown){
 const r=await fetch(config.SUPABASE_URL+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:config.SUPABASE_SECRET_KEY,'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(20000)});
 const data=await r.json() as Record<string,any>;if(!r.ok){console.error('ORC request failed',name,r.status);throw new HttpError(data.message||'Could not update your account. Please retry.')}return data;
}
export function orc(action:string,uid:string,data:unknown={}){return rpc('dom_orc_account',{p_action:action,p_uid:uid,p_data:data})}
export async function auth(path:string,data?:unknown,token?:string){
 const r=await fetch(config.SUPABASE_URL+'/auth/v1/'+path,{method:data===undefined?'GET':'POST',headers:{apikey:config.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:data===undefined?undefined:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
 const j=await r.json().catch(()=>({})) as any;if(!r.ok)throw new HttpError(j.msg||j.message||j.error_description||'Sign-in failed',r.status===429?429:400);return j;
}
export function cookie(request:Request,name:string){return request.headers.get('cookie')?.split(';').map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1)}
export function sessionCookies(headers:Headers,session:{access_token:string,refresh_token:string,expires_in:number}){
 headers.append('Set-Cookie',`dom-access=${session.access_token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${session.expires_in}`);
 headers.append('Set-Cookie',`dom-refresh=${session.refresh_token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=2592000`);
}
export async function user(request:Request):Promise<User>{
 const token=cookie(request,'dom-access');if(!token)throw new HttpError('Please sign in to continue.',401);
 try{const u=await auth('user',undefined,token);if(!u.email_confirmed_at)throw Error('unverified');return u}catch{throw new HttpError('Please sign in to continue.',401)}
}
export function result(data:unknown,headers=new Headers()){headers.set('Cache-Control','no-store');return Response.json(data,{headers})}
export async function hash(text:string){return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(x=>x.toString(16).padStart(2,'0')).join('')}
