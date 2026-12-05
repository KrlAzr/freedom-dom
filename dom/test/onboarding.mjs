import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
if(process.stdin.isTTY)process.stdin.setRawMode(true);
let input='',queue=[],wake;process.stdin.on('data',chunk=>{input+=chunk.toString();while(input.includes('\n')){const i=input.indexOf('\n');queue.push(JSON.parse(input.slice(0,i)));input=input.slice(i+1);if(wake){wake();wake=null}}});
async function next(){while(!queue.length)await new Promise(r=>wake=r);return queue.shift()}
console.log('Ready for hidden onboarding test configuration.');
const cfg=await next(),origin=new URL(cfg.url).origin,password=randomBytes(24).toString('base64url');
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+resolve('artifacts/voice-test.wav')+'%noloop','--autoplay-policy=no-user-gesture-required']});
const context=await browser.newContext({permissions:['microphone'],viewport:{width:1000,height:1000}}),page=await context.newPage();
if(cfg.token)await context.route(origin+'/**',route=>route.continue({headers:{...route.request().headers(),'OAI-Sites-Authorization':'Bearer '+cfg.token}}));
page.on('pageerror',e=>console.log('pageerror',e.message));
let callResult,callTicket;
page.on('response',async r=>{if(r.url()===origin+'/api/finish'&&r.ok())callResult=await r.json();if(r.url()===origin+'/api/session'&&r.ok())callTicket=(await r.json()).ticket});
await page.goto(origin);console.log('Test browser ready.');
async function req(path,data){return page.evaluate(async({path,data})=>{const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return {status:r.status,body:await r.json()}},{path,data})}
while(true){const command=await next();try{
 if(command.action==='debug'){console.log(JSON.stringify({path:new URL(page.url()).pathname,text:(await page.locator('body').innerText()).slice(0,2500),account:await req('auth')}));
 }else if(command.action==='login'){await page.goto(origin);await req('auth',{action:'login',email:cfg.email,password});await page.reload();console.log(JSON.stringify({login:await req('auth')}));
 }else if(command.action==='signup'){
  await page.getByLabel('Email',{exact:true}).fill(cfg.email);await page.getByLabel('Password',{exact:true}).fill(password);await page.getByRole('button',{name:'Create account',exact:true}).click();await page.getByRole('heading',{name:'Check your email.',exact:true}).waitFor({timeout:45000});if(await page.getByLabel('Password',{exact:true}).count())throw Error('Signup incorrectly showed sign-in form');await page.screenshot({path:'artifacts/onboarding-email-confirmation.png',fullPage:true});
  const denied=await req('session',{sdp:'v=0\r\n'});if(denied.status!==401)throw Error('Unauthenticated call allowed');
  console.log(JSON.stringify({signup:'verification_sent',anonymousCall:denied.status,email:cfg.email}));
 }else if(command.action==='confirm'){
  await page.goto(command.url);console.log('Confirmation destination:',new URL(page.url()).pathname);await page.getByRole('button',{name:'Activate Dom on WhatsApp',exact:true}).waitFor({timeout:45000});
  console.log(JSON.stringify({confirmed:await req('auth')}));
 }else if(command.action==='activation'){
  const blocked=await req('session',{sdp:'v=0\r\n'});if(blocked.status!==400)throw Error('Unexpected unlinked call response: '+JSON.stringify(blocked));
  await page.getByRole('button',{name:'Activate Dom on WhatsApp',exact:true}).click();const a=page.getByRole('link',{name:'Open WhatsApp and send Hi'});await a.waitFor();console.log(JSON.stringify({activationUrl:await a.getAttribute('href'),unlinkedCall:blocked.status}));
 }else if(command.action==='call'){
  await page.getByRole('button',{name:'Start voice chat'}).waitFor({timeout:30000});await page.getByRole('button',{name:'Start voice chat'}).click();await page.waitForFunction(()=>document.querySelector('#status')?.textContent==='Dom is listening.',{},{timeout:60000});console.log('GPT-Live connected.');await page.waitForTimeout(40000);await page.getByRole('button',{name:'End call',exact:true}).click();console.log('End call clicked.');await page.waitForFunction(()=>document.querySelector('#status')?.textContent?.includes('Your profile draft is saved'),{},{timeout:120000});
  if(!callResult?.draft?.skill||!/rawang/i.test(callResult.draft.town)||callResult.draft.rate!==120)throw Error('Incomplete spoken draft');
  await page.screenshot({path:'artifacts/onboarding-call.png',fullPage:true});await writeFile('artifacts/onboarding-call.json',JSON.stringify(callResult,null,2));console.log(JSON.stringify({call:callResult,account:await req('auth')}));
 }else if(command.action==='replay'){
  const r=await req('finish',{ticket:callTicket,transcript:'Changed duplicate transcript should not overwrite saved draft'});console.log(JSON.stringify({replay:r}));
 }else if(command.action==='status'){console.log(JSON.stringify(await req('auth')));
 }else if(command.action==='isolation'){
  const cookies=await context.cookies();await context.clearCookies();const login=await req('auth',{action:'login',email:command.email,password:command.password});if(login.status!==200)throw Error('Second account login failed');
  const a=await req('finish',{ticket:callTicket,transcript:'Stolen call'}),b=await req('account',{action:'confirm',callId:callResult.callId});if(a.status!==400||b.status!==400)throw Error('Cross-account access allowed');console.log(JSON.stringify({otherAccountTicket:a.status,otherAccountConfirm:b.status,otherAccount:await req('auth')}));await context.clearCookies();await context.addCookies(cookies);
 }else if(command.action==='screenshots'){
  await page.screenshot({path:'artifacts/onboarding-account.png',fullPage:true});await req('auth',{action:'logout'});await page.reload();await page.getByRole('button',{name:'Create account',exact:true}).waitFor();await page.screenshot({path:'artifacts/onboarding-signup.png',fullPage:true});await page.setViewportSize({width:390,height:844});await page.screenshot({path:'artifacts/onboarding-mobile.png',fullPage:true});console.log('Screenshots saved.');
 }else if(command.action==='close'){await browser.close();process.exit(0)}
}catch(e){console.log(JSON.stringify({error:e.message}));}}
