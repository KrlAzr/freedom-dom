'use client';
import {useEffect,useState} from 'react';
import {api} from '../lib/browser-api';
import Voice from './voice';
type Account={uid:string,email:string,phone:string|null,whatsappUsername?:string|null,activated:boolean,draft:any,callId:string,confirmed:boolean};
export default function Home(){
 const [account,setAccount]=useState<Account|null>(null),[loading,setLoading]=useState(true);
 const [mode,setMode]=useState<'signup'|'login'>('signup'),[busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[activation,setActivation]=useState('');
 const [pendingEmail,setPendingEmail]=useState(''),[resendAt,setResendAt]=useState(0),[now,setNow]=useState(Date.now());
 function accept(data:Account){setAccount(data);setPendingEmail('');localStorage.removeItem('dom-verification-email');setNotice('')}
 async function load(){try{let data;try{data=await api('auth')}catch{await api('auth',{action:'refresh'});data=await api('auth')}accept(data);return data}catch{return null}finally{setLoading(false)}}
 useEffect(()=>{setPendingEmail(localStorage.getItem('dom-verification-email')||'');void load()},[]);
 useEffect(()=>{if(!account||account.activated)return;const t=setInterval(()=>void load(),5000);return()=>clearInterval(t)},[account?.uid,account?.activated]);
 useEffect(()=>{
  if(!pendingEmail||account)return;
  const check=()=>{if(document.visibilityState==='visible')void api('auth').then(accept).catch(()=>{})};
  const poll=setInterval(check,5000),clock=setInterval(()=>setNow(Date.now()),1000);
  window.addEventListener('focus',check);document.addEventListener('visibilitychange',check);
  return()=>{clearInterval(poll);clearInterval(clock);window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check)};
 },[pendingEmail,account?.uid]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setNotice('');const form=new FormData(e.currentTarget);
  try{
   const email=String(form.get('email')).trim().toLowerCase();const data=await api('auth',{action:mode,email,password:form.get('password')});
   if(data.status==='verify'){localStorage.setItem('dom-verification-email',email);setPendingEmail(email);setResendAt(Date.now()+60000);setNow(Date.now());window.scrollTo({top:0,behavior:'smooth'})}else await load();
  }catch(e){setNotice(e instanceof Error?e.message:'Please try again.')}finally{setBusy(false)}
 }
 async function resend(){setBusy(true);setNotice('');try{await api('auth',{action:'resend',email:pendingEmail});setResendAt(Date.now()+60000);setNow(Date.now());setNotice('A fresh confirmation email is on its way. Check your inbox and spam folder.')}catch(e){setNotice(e instanceof Error?e.message:'Please retry.')}finally{setBusy(false)}}
 async function activate(){setBusy(true);setNotice('');try{const d=await api('account',{action:'activation'});setActivation(d.url)}catch(e){setNotice(e instanceof Error?e.message:'Please retry.')}finally{setBusy(false)}}
 const remaining=Math.max(0,Math.ceil((resendAt-now)/1000));
 return <main>
  <header><a href="/" className="wordmark">FreeDom</a>{account&&<button className="text-button" onClick={async()=>{await api('auth',{action:'logout'});setAccount(null);setActivation('');setNotice('Signed out.')}}>Sign out</button>}</header>
  {loading?<p role="status">Loading your account…</p>:!account&&pendingEmail?<>
   <div className="brand">One quick email check</div><h1>Check your email.</h1>
   <p className="lead">We sent a confirmation link to:<strong className="email-address">{pendingEmail}</strong></p>
   <section className="card signup"><h2>Tap “Confirm email” in your inbox.</h2><p>The link signs you in and takes you straight to WhatsApp setup. You won’t need to enter your password again.</p><p className="note">Can’t see it? Check spam or junk for an email from FreeDom at dom@stegg.dev.</p><div className="actions"><button onClick={resend} disabled={busy||remaining>0}>{busy?'Sending…':remaining>0?`Resend email in ${remaining}s`:'Resend confirmation email'}</button></div><button className="text-button" onClick={()=>{localStorage.removeItem('dom-verification-email');setPendingEmail('');setMode('signup');setNotice('')}}>Use a different email</button></section>
   <p className="note" role="status">Waiting for email confirmation. You can leave this tab open.</p>
  </>:!account?<>
   <div className="brand">Your skills. Your next opportunity.</div><h1>A little freedom.<br/>A lot of possibility.</h1>
   <p className="lead">Meet Dom, your AI assistant for finding work or finding help. Start with your email, say hi on WhatsApp, then tell Dom your story.</p>
   <section className="card signup"><h2>{mode==='signup'?'Start your FreeDom account':'Welcome back'}</h2>
    <form onSubmit={submit}><label htmlFor="email">Email</label><input id="email" name="email" type="email" autoComplete="email" required maxLength={254}/><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete={mode==='signup'?'new-password':'current-password'} minLength={8} maxLength={200} required/>
    <p className="note">{mode==='signup'?'Use at least 8 characters. We’ll email a link to verify your address.':'Use the password you chose when you signed up.'}</p>
    <button type="submit" disabled={busy}>{busy?'Please wait…':mode==='signup'?'Create account':'Sign in'}</button></form>
    <button className="text-button" onClick={()=>{setMode(mode==='signup'?'login':'signup');setNotice('')}}>{mode==='signup'?'Already signed up? Sign in':'New here? Create an account'}</button>
   </section>
  </>:<>
   <div className="account-line">Signed in as {account!.email}</div>
   {!account!.activated?<><div className="brand">Email confirmed · Final step</div><h1>Say hi to Dom.</h1><p className="lead">Open WhatsApp and send the ready-made message. Dom will connect your account and help you get started.</p><section className="card"><h2>Meet Dom on WhatsApp</h2><p>Your message includes a short, one-time code so Dom knows it’s you. Just tap send.</p>{activation?<div className="actions"><a className="button" href={activation} target="_blank" rel="noreferrer">Open WhatsApp and send Hi</a><button className="secondary" onClick={activate} disabled={busy}>Get a new code</button></div>:<button onClick={activate} disabled={busy}>{busy?'Preparing…':'Activate Dom on WhatsApp'}</button>}<p className="note" role="status">This page updates after you send the message. Your code is valid for 20 minutes.</p></section></>:<><p className="connected">WhatsApp connected{account!.phone?' · +'+account!.phone:account!.whatsappUsername?' · @'+account!.whatsappUsername:''}</p><Voice key={account!.uid} uid={account!.uid} initialDraft={account!.draft} initialCallId={account!.callId} initialConfirmed={account!.confirmed}/></>}
  </>}
  {notice&&<p className="status" role="status">{notice}</p>}<footer>FreeDom · English atau Bahasa Melayu.<br/>Your email, WhatsApp and voice drafts belong to one account.</footer>
 </main>
}
