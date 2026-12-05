// Prefer this project's private settings over a stale inherited shell key.
import {readFile} from 'node:fs/promises';
import {parseEnv} from 'node:util';
try{Object.assign(process.env,parseEnv(await readFile(new URL('./.env',import.meta.url),'utf8')))}catch(e){if(e.code!=='ENOENT')throw e}
process.env.LOCAL_VOICE_ONLY='1';
process.env.PUBLIC_ORIGIN='http://localhost:'+(process.env.PORT||3000);
await import('./server.mjs');
