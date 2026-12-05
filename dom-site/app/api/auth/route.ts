import {auth,user,orc,cookie,sessionCookies,result,HttpError} from '../../../lib/orc';
import {body,fail} from '../../../lib/voice-server';
export async function POST(request:Request){try{
 const d=await body(request),headers=new Headers();let session;
 if(d.action==='signup'||d.action==='login'){
  if(typeof d.email!=='string'||typeof d.password!=='string'||d.password.length<8||d.password.length>200||d.email.length>254)throw new HttpError('Enter your email and a password of at least 8 characters.');
  const email=d.email.trim().toLowerCase();
  session=await auth(d.action==='signup'?'signup?redirect_to='+encodeURIComponent(new URL('/auth/confirm',request.url).href):'token?grant_type=password',{email,password:d.password});
  if(d.action==='signup'){
   // Duplicate-email responses may contain a deliberately obfuscated user ID.
   const signupId=session.user?.id||session.id;if(signupId)await orc('provision',signupId).catch(()=>{});
   if(!session.access_token)return result({status:'verify',message:'Check your email. The confirmation link will sign you in automatically.'});
  }
 }else if(d.action==='resend'){
  if(typeof d.email!=='string'||d.email.length>254||!/^\S+@\S+\.\S+$/.test(d.email))throw new HttpError('Enter a valid email address.');
  await auth('resend?redirect_to='+encodeURIComponent(new URL('/auth/confirm',request.url).href),{type:'signup',email:d.email.trim().toLowerCase()});
  return result({status:'verify'});
 }else if(d.action==='verify'){
  if(typeof d.access_token!=='string'||typeof d.refresh_token!=='string')throw new HttpError('Invalid confirmation link');
  const verified=await auth('user',undefined,d.access_token);if(!verified.email_confirmed_at)throw new HttpError('Email has not been confirmed');
  session=await auth('token?grant_type=refresh_token',{refresh_token:d.refresh_token});
  if(session.user?.id!==verified.id)throw new HttpError('Invalid confirmation session');
 }else if(d.action==='refresh'){
  const token=cookie(request,'dom-refresh');if(!token)throw new HttpError('Please sign in.',401);
  session=await auth('token?grant_type=refresh_token',{refresh_token:token});
 }else if(d.action==='logout'){
  const token=cookie(request,'dom-access');if(token)await auth('logout',{},token).catch(()=>{});
  for(const name of ['dom-access','dom-refresh'])headers.append('Set-Cookie',`${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
  return result({status:'signed_out'},headers);
 }else throw new HttpError('Unknown account action');
 sessionCookies(headers,session);await orc('provision',session.user.id);
 return result({status:'signed_in',uid:session.user.id},headers);
 }catch(e){return fail(e)}}
export async function GET(request:Request){try{const u=await user(request);return result(await orc('status',u.id))}catch(e){return fail(e)}}
