// Opt-in end-to-end test against a running local server and real providers.
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {writeFile} from 'node:fs/promises';
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture='+resolve('artifacts/voice-test.wav')+'%noloop','--autoplay-policy=no-user-gesture-required']});
const page=await browser.newPage({permissions:['microphone'],viewport:{width:1000,height:800}});
let result;
page.on('pageerror',e=>console.error('Page error:',e.message));
page.on('response',async r=>{
 if(r.url().endsWith('/session/status')&&r.ok()){
  const data=await r.json();if(data.status==='saved')result=data;
 }
 if(r.status()>=400)console.error('HTTP',r.status(),new URL(r.url()).pathname);
});
try{
 await page.goto('http://localhost:3000/call');
 await page.getByRole('button',{name:'Start voice chat'}).click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent==='Dom is listening.',{},{timeout:45000});
 console.log('Browser: GPT-Live connected');
 await page.waitForTimeout(32000);
 await page.getByRole('button',{name:'End call',exact:true}).click();
 console.log('Browser: End call clicked');
 await page.waitForFunction(()=>/Profile draft saved|No speech|saving the draft failed|Could not verify|not enough/.test(document.querySelector('#status').textContent),{},{timeout:90000});
 console.log('Browser:',await page.locator('#status').innerText());
 await page.screenshot({path:'artifacts/local-call-result.png',fullPage:true});
 if(!result||!result.finalized)throw Error('No finalized saved draft');
 if(!/rawang/i.test(result.draft.town)||!result.draft.skill||result.draft.rate!==120)throw Error('Draft did not capture the full spoken fixture');
 await writeFile('artifacts/browser-call-result.json',JSON.stringify(result,null,2));
 console.log(JSON.stringify(result));
}finally{await browser.close()}
