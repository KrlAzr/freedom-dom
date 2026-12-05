import {createHmac,timingSafeEqual} from 'node:crypto';
export function signed(raw,signature,secret){
  return Boolean(secret && /^[\da-f]{64}$/i.test(signature??'') &&
    timingSafeEqual(createHmac('sha256',secret).update(raw).digest(),Buffer.from(signature,'hex')));
}
export function inbound(payload,number,event){
  if(payload.batch===true && Array.isArray(payload.data))return payload.data.flatMap(item=>inbound(item,number,event??payload.type));
  if((event??payload.event??payload.type)!=='whatsapp.message.received' || String(payload.phone_number_id)!==number)return [];
  return (payload.messages??[payload.message]).filter(m=>m?.id && !m.kapso?.passive && /^\d{7,15}$/.test(m.from) && m.text?.body)
    .map(m=>({id:m.id,phone:m.from,body:m.text.body,source:'chat'}));
}
export async function deliver(phone,body){
  const url='https://api.kapso.ai/meta/whatsapp/v24.0/'+process.env.KAPSO_PHONE_NUMBER_ID+'/messages';
  const response=await fetch(url,{method:'POST',headers:{'X-API-Key':process.env.KAPSO_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({messaging_product:'whatsapp',to:phone,type:'text',text:{body}}),signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Kapso HTTP '+response.status);
}
