import {user} from '../../../lib/orc';
import {body,verify,hangup,fail} from '../../../lib/voice-server';
export async function POST(request:Request){try{const data=await body(request);await hangup(await verify(data.ticket,(await user(request)).id));return Response.json({ended:true})}catch(e){return fail(e)}}
