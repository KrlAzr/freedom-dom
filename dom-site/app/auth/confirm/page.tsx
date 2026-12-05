'use client';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {useEffect,useRef,useState} from 'react';
export default function Confirm(){
 const [message,setMessage]=useState('Confirming your email and signing you in…'),[failed,setFailed]=useState(false),started=useRef(false);
 useEffect(()=>{
  if(started.current)return;started.current=true;
  const p=new URLSearchParams(location.hash.slice(1)),access_token=p.get('access_token'),refresh_token=p.get('refresh_token'),error=p.get('error_description');
  history.replaceState(null,'','/auth/confirm');
  async function finish(){
   if(access_token&&refresh_token){
    const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'verify',access_token,refresh_token})});
    const j=await r.json() as {error?:string};if(!r.ok)throw Error(j.error||'We couldn’t confirm this link. Please request a new one.');
   }else{
    const r=await fetch('/api/auth');if(!r.ok)throw Error(error?'This confirmation link has expired or was already used. Request a fresh email from the signup page.':'This link has already been used. If you’re not signed in, request a fresh confirmation email.');
   }
   localStorage.removeItem('dom-verification-email');setMessage('Email confirmed. Taking you to WhatsApp setup…');location.replace('/');
  }
  void finish().catch(e=>{setFailed(true);setMessage(e.message)});
 },[]);
 return <main><header><a href="/" className="wordmark"><img src="/brand/freedom-light.webp" alt="FreeDom" width="150" height="27"/></a></header><h1>{failed?'Let’s try that again.':'You’re nearly there.'}</h1><Card className="card"><p role="status">{message}</p>{failed&&<Button asChild><a href="/">Back to email confirmation</a></Button>}</Card></main>
}
