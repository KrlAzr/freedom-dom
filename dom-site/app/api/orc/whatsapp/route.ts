import {config,rpc,result} from '../../../../lib/orc';
export async function POST(request:Request){
 const expected='Bearer '+config.DOM_ORC_BRIDGE_SECRET,provided=request.headers.get('authorization')||'';
 let diff=expected.length^provided.length;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^(provided.charCodeAt(i)||0);
 if(!config.DOM_ORC_BRIDGE_SECRET||diff!==0)return Response.json({error:'Unauthorized'},{status:401});
 try{
  const raw=await request.text();if(raw.length>1500)throw Error('Request too large');const d=JSON.parse(raw);
  if(typeof d.identity!=='string'||!/^(phone:[1-9][0-9]{7,14}|bsuid:[A-Za-z0-9._:-]{3,150})$/.test(d.identity))throw Error('Invalid sender');
  if(d.tokenHash!=null&&(typeof d.tokenHash!=='string'||!/^[a-f0-9]{64}$/.test(d.tokenHash)))throw Error('Invalid code');
  if(d.confirmCall!=null&&(typeof d.confirmCall!=='string'||!/^live_[\w-]{10,150}$/.test(d.confirmCall)))throw Error('Invalid call');
  return result(await rpc('dom_orc_whatsapp_v2',{p_identity:d.identity,p_phone:d.phone??null,p_username:typeof d.username==='string'?d.username.slice(0,100):null,p_parent_identity:typeof d.parentIdentity==='string'?d.parentIdentity.slice(0,150):null,p_token_hash:d.tokenHash??null,p_confirm_call:d.confirmCall??null}));
 }catch{return Response.json({error:'Could not update WhatsApp account'},{status:400})}
}
