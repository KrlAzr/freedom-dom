import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
// Read the private Site's existing service-access credential without echoing it.
if(process.stdin.isTTY)process.stdin.setRawMode(true);
process.stdin.resume();console.log('Ready for hidden Site test configuration.');
const config=await new Promise(resolve=>{let input='';process.stdin.on('data',chunk=>{input+=chunk.toString();if(input.includes('\n')){process.stdin.pause();resolve(JSON.parse(input.trim()))}})});
const origin=new URL(config.url).origin;
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+resolve('artifacts/voice-test.wav')+'%noloop','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({permissions:['microphone'],viewport:{width:1000,height:900}});
// Send the Site credential exclusively to this Site, never to third parties.
await page.route(origin+'/**',route=>route.continue({headers:{...route.request().headers(),'OAI-Sites-Authorization':'Bearer '+config.token}}));
let result;
page.on('pageerror',e=>console.error('Page error:',e.message));
page.on('response',async r=>{if(r.url()===origin+'/api/finish'&&r.ok())result=await r.json();if(r.status()>=400)console.error('HTTP',r.status(),new URL(r.url()).pathname)});
try{
 await page.goto(config.url);
 console.log('Hosted page:',await page.title());
 const invalid=await page.evaluate(async()=>{const r=await fetch('/api/finish',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ticket:'invalid',transcript:'test'})});return r.status});
 if(invalid!==400)throw Error('Invalid call ticket was not rejected');
 await page.getByRole('button',{name:'Start voice chat'}).click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Dom is listening.',{},{timeout:60000});
 console.log('Hosted browser: GPT-Live connected');
 await page.waitForTimeout(40000);
 await page.getByRole('button',{name:'End call',exact:true}).click();console.log('Hosted browser: End call clicked');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Profile draft saved'),{},{timeout:120000});
 await page.screenshot({path:'artifacts/hosted-call-result.png',fullPage:true});
 if(!result?.draft?.skill||!/rawang/i.test(result.draft.town)||result.draft.rate!==120)throw Error('Incomplete spoken profile');
 await writeFile('artifacts/hosted-call-result.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));
}finally{await browser.close()}
