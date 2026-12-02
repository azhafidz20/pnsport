/* Select one explicit mode. A configured backend never falls back to fake payments. */
(() => {
 'use strict';
 let selected=null;
 async function api(path,{method='GET',body,headers={}}={}){
  const response=await fetch('/api/v1'+path,{method,credentials:'same-origin',cache:'no-store',headers:{'X-PNS-Client':'1',...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(30000)});
  let data;try{data=await response.json();}catch{throw Error('Layanan akun belum merespons. Coba lagi sebentar.');}
  if(!response.ok){const error=Error(data.error||'Permintaan belum berhasil.');error.status=response.status;error.code=data.code;throw error;}return data;
 }
 const configuration=api('/config').catch(()=>({mode:'unavailable',enabled:true,configured:false,paymentsReady:false}));
 window.PNSBackend={api,ready:configuration,config:null};
 const load=src=>new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>reject(Error('Halaman akun belum dapat dimuat. Muat ulang halaman.'));document.head.appendChild(script);});
 const ready=(async()=>{
  const config=await configuration;window.PNSBackend.config=config;
  await load(config.mode==='demo'?'portal-demo.js?v=1':'portal-live.js?v=1');selected=window.PNSPortal;
  await selected.ready;return selected;
 })();
 const proxy={ready,user:()=>selected?.user()||null};
 for(const name of ['login','register','logout','updateName','changePassword','saveRoute','history','historyFile','deleteHistory','requestDownload','takeDraft'])proxy[name]=async(...args)=>{const portal=await ready;return portal[name]?.(...args);};
 window.PNSPortal=proxy;
 ready.catch(error=>{console.error('PNS account interface unavailable');const show=()=>{const el=document.getElementById('downloadStatus')||document.getElementById('profileStatus')||document.getElementById('loginStatus');if(el){el.textContent=error.message;el.hidden=false;}};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',show);else show();});
})();
