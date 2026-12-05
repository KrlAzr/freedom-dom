import {user,orc,result,hash} from '../../../lib/orc';
import {body,fail} from '../../../lib/voice-server';
export async function POST(request:Request){try{
 const d=await body(request),u=await user(request);
 if(d.action==='activation'){
  const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const code=Array.from(crypto.getRandomValues(new Uint8Array(8)),b=>alphabet[b%32]).join('');await orc('activation',u.id,{hash:await hash(code.toLowerCase())});
  return result({url:'https://wa.me/12015101452?text='+encodeURIComponent('Hi Dom! My code is '+code.slice(0,4)+'-'+code.slice(4)+'.'),expiresIn:1200});
 }
 if(d.action==='confirm')return result({draft:await orc('confirm',u.id,{callId:d.callId}),confirmed:true});
 throw Error('Unknown account action');
 }catch(e){return fail(e)}}
