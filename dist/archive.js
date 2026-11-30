/* Temporary, browser-local file archive for the PNS demo. No server storage. */
(() => {
'use strict';
let opening;
const failure=()=>Error('Arsip file browser penuh atau tidak tersedia. Kosongkan penyimpanan lalu coba lagi.');
function open(){
 if(!opening)opening=new Promise((resolve,reject)=>{
  if(!window.indexedDB){reject(failure());return;}
  const request=window.indexedDB.open('pns-demo-files-v1',1);
  request.onupgradeneeded=()=>{const files=request.result.createObjectStore('files',{keyPath:'key'});files.createIndex('owner','owner');files.createIndex('expiresAt','expiresAt');};
  request.onerror=()=>reject(failure());
  request.onblocked=()=>reject(Error('Tutup tab PNS lain, lalu coba arsip file lagi.'));
  request.onsuccess=()=>{const db=request.result;db.onversionchange=()=>{db.close();opening=null;};resolve(db);};
 }).catch(error=>{opening=null;throw error;});
 return opening;
}
const key=(owner,kind,id)=>JSON.stringify([owner,kind,id]);
async function transaction(mode,work){
 const db=await open();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('files',mode);let value;
  tx.oncomplete=()=>resolve(value);tx.onabort=()=>reject(failure());tx.onerror=()=>{};
  try{work(tx.objectStore('files'),result=>{value=result;});}catch(error){tx.abort();reject(error);}
 });
}
async function put({owner,kind,id,filename,text,expiresAt}){
 if(!owner||!id||!['route','download'].includes(kind)||typeof text!=='string'||!text.length||!Number.isFinite(expiresAt)||expiresAt<=Date.now())throw Error('Arsip file tidak valid atau sudah kedaluwarsa.');
 await transaction('readwrite',store=>store.put({key:key(owner,kind,id),owner,kind,id,filename,text,expiresAt}));
}
async function remove(owner,kind,id){await transaction('readwrite',store=>store.delete(key(owner,kind,id)));}
async function get(owner,kind,id){
 return transaction('readwrite',(store,done)=>{
  const request=store.get(key(owner,kind,id));request.onsuccess=()=>{
   const file=request.result;
   if(!file){done(null);return;}
   if(file.expiresAt<=Date.now()){store.delete(file.key);done(null);return;}
   done(file);
  };
 });
}
async function cleanup(){
 await transaction('readwrite',store=>{
  const cursor=store.index('expiresAt').openKeyCursor(IDBKeyRange.upperBound(Date.now()));
  cursor.onsuccess=()=>{const entry=cursor.result;if(entry){store.delete(entry.primaryKey);entry.continue();}};
 });
}
async function list(owner){
 await cleanup();
 return transaction('readonly',(store,done)=>{
  // Scan keys, so opening a profile never loads every GPX/TCX payload into memory.
  const files=[];const request=store.index('owner').openKeyCursor(IDBKeyRange.only(owner));
  request.onsuccess=()=>{const cursor=request.result;if(!cursor){done(files);return;}const [,kind,id]=JSON.parse(cursor.primaryKey);files.push({id,kind});cursor.continue();};
 });
}
window.PNSArchive=Object.freeze({put,get,remove,cleanup,list});
})();
