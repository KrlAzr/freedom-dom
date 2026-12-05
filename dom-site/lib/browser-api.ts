export async function api(path:string,data?:unknown,retry=true):Promise<any>{
 const r=await fetch('/api/'+path,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});
 if(r.status===401&&retry&&path!=='auth'){
  const refresh=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'refresh'})});
  if(refresh.ok)return api(path,data,false);
 }
 const j=await r.json() as {error?:string};if(!r.ok)throw Error(j.error||'Request failed');return j;
}
