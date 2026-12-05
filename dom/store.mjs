import {DatabaseSync} from 'node:sqlite';
import {readFile} from 'node:fs/promises';
export async function openStore(url, local=':memory:') {
  const sqlite=!url;
  let db;
  if(sqlite){
    db=new DatabaseSync(local);
    const ddl=await readFile(new URL('./schema.sql',import.meta.url),'utf8');
    db.exec('pragma foreign_keys=on;'+ddl.slice(ddl.indexOf('create table'),ddl.indexOf('revoke all')).replace('vector(1536)','text'));
  }else{
    const {Client}= (await import('pg')).default;
    db=new Client({connectionString:url});
    await db.connect();
    await db.query('set search_path=dom,extensions,public');
  }
  // This demo processes one transaction at a time on a single connection.
  let tail=Promise.resolve();
  const query=async(sql,args=[])=>sqlite?db.prepare(sql.replace(/\$\d+/g,'?')).all(...args):(await db.query(sql,args)).rows;
  function transaction(work){
    const result=tail.then(async()=>{
      await query('begin');
      try{const value=await work(query);await query('commit');return value;}
      catch(error){await query('rollback');throw error;}
    });
    tail=result.catch(()=>{});
    return result;
  }
  return {transaction,sqlite,close:()=>sqlite?db.close():db.end()};
}
