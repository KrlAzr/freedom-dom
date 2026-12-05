if(process.stdin.isTTY)process.stdin.setRawMode(true);
console.log('Ready for hidden test request.');
const c=await new Promise(resolve=>{let s='';process.stdin.on('data',b=>{s+=b;if(s.includes('\n')){process.stdin.pause();resolve(JSON.parse(s.trim()))}})});
const r=await fetch(c.url,{method:c.method||'GET',headers:c.headers||{},body:c.body?JSON.stringify(c.body):undefined,redirect:'manual',signal:AbortSignal.timeout(30000)});
console.log(JSON.stringify({status:r.status,body:r.status>=300&&r.status<400?'Redirect received':await r.json().catch(()=>null)}));process.exit(0);
