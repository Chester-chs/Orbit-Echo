import {fetchCodexReset} from '../backend/codex-reset.mjs';
export const providerAttemptKey=path=>path==='/api/forecast'?'codex-reset:attempt':'codex-reset:attempt:'+path;
// Cron runs start a few hundred milliseconds early or late. A permit of exactly
// one minute refused every second run, so the minute check really ran every two.
const SLOT=55000;
export async function readProvider(env,path,{now=Date.now(),fetcher=fetch}={}){
 const db=env.NOTIFY_DB,key=providerAttemptKey(path);
 if(db){const claim=await db.prepare('INSERT INTO bark_meta(name,value) VALUES(?,?) ON CONFLICT(name) DO UPDATE SET value=excluded.value WHERE CAST(bark_meta.value AS INTEGER)<=? RETURNING value').bind(key,String(now),now-SLOT).first();if(!claim)throw Object.assign(new Error('Endpoint minute budget already used'),{code:'minute_budget'});}
 try{return await fetchCodexReset(path,{fetcher,now,ttl:SLOT});}
 catch(error){if(error.retryAt&&db)await db.prepare('UPDATE bark_meta SET value=? WHERE name=?').bind(String(error.retryAt-SLOT),key).run();throw error;}
}
