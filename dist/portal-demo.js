/* PNS front-end demo. Local accounts and simulated payments are not server authorization. */
(() => {
'use strict';
const STORE_KEY='pns-demo-portal-v1',SESSION_KEY='pns-demo-session-v1';
const PRICE=5000,VOUCHERS=['PNSCOBA5000','PNSSAHABAT'];
const DEMOS=[{id:'demo-pelari',name:'Andi Pelari',username:'pelari',email:'pelari@example.com',password:'PnsDemo123!'}, {id:'demo-sahabat',name:'Sari Sahabat',username:'sahabat',email:'sahabat@example.com',password:'PnsDemo456!'}];
const orders=new Map();
const ACTIVITY_NAMES=Object.freeze({lari:'Lari',jalan:'Jalan Kaki',sepeda:'Sepeda'});
function activityType(value='lari'){if(!Object.hasOwn(ACTIVITY_NAMES,value))throw Error('Jenis aktivitas tidak tersedia.');return value;}
const activityName=value=>ACTIVITY_NAMES[Object.hasOwn(ACTIVITY_NAMES,value)?value:'lari'];
const movementText=record=>record.activityType==='sepeda'?`${(3600/record.pace).toFixed(1)} km/jam`:paceText(record.pace);
const archiving=new Set(),DAY_MS=24*60*60*1000;
function routeExpiry(time){
 const date=new Date(time),day=date.getUTCDate();date.setUTCDate(1);date.setUTCMonth(date.getUTCMonth()+1);
 const last=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();date.setUTCDate(Math.min(day,last));return date.getTime();
}
const read=()=>{const raw=localStorage.getItem(STORE_KEY);if(!raw)return {version:1,users:[]};const data=JSON.parse(raw);if(data.version!==1||!Array.isArray(data.users))throw Error('Data demo tidak dapat dibaca. Gunakan browser lain untuk mencoba.');return data;};
const write=data=>{try{localStorage.setItem(STORE_KEY,JSON.stringify(data));}catch(e){throw Error('Penyimpanan browser penuh atau tidak tersedia. Perubahan belum tersimpan.');}};
const uid=()=>crypto.randomUUID();
const session=()=>{try{return JSON.parse(sessionStorage.getItem(SESSION_KEY))?.userId||null;}catch(e){return null;}};
const publicUser=u=>u?{id:u.id,name:u.name,username:u.username,email:u.email}:null;
function user(){try{return publicUser(read().users.find(u=>u.id===session()));}catch(e){return null;}}
function requireUser(data){const u=data.users.find(u=>u.id===session());if(!u)throw Error('Sesi berakhir. Silakan masuk lagi.');return u;}
function safeNext(value){return ['pelayanan.html','profil.html'].includes(value)?value:'pelayanan.html';}
const next=safeNext(new URLSearchParams(location.search).get('next'));
if(document.documentElement.hasAttribute('data-pns-private')&&!user()){
 document.documentElement.dataset.session='guest';location.replace('login.html?next='+safeNext(location.pathname.split('/').pop()));
}
async function hashPassword(password,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:100000,hash:'SHA-256'},key,256);
 return Array.from(new Uint8Array(bits),b=>b.toString(16).padStart(2,'0')).join('');
}
async function credentials(password){const salt=uid();return {salt,passwordHash:await hashPassword(password,salt)};}
function validatePassword(value){if(typeof value!=='string'||value.length<8||value.length>128)throw Error('Password perlu 8–128 karakter.');}
function validateName(value){const name=String(value||'').trim();if(!name||name.length>60)throw Error('Isi nama, maksimal 60 karakter.');return name;}
const ready=(async()=>{
 try{
  let data=read();
  if(!data.users.length){
   const users=await Promise.all(DEMOS.map(async({password,...u})=>({...u,...await credentials(password),routes:[],downloads:[],usedVouchers:[]})));
   data=read();if(!data.users.length){data.users=users;write(data);}
  }
 }catch(e){throw Error('Demo membutuhkan penyimpanan browser dan koneksi HTTPS. '+e.message);}
})();
// A handled rejection keeps public pages usable; forms display the same error when used.
ready.catch(()=>{});
async function login(identity,password){
 await ready;const data=read(),key=String(identity).trim().toLowerCase(),u=data.users.find(x=>x.username.toLowerCase()===key||x.email.toLowerCase()===key);
 if(!u||await hashPassword(password,u.salt)!==u.passwordHash)throw Error('Username/email atau password belum cocok.');
 sessionStorage.setItem(SESSION_KEY,JSON.stringify({userId:u.id}));return publicUser(u);
}
async function register(values){
 await ready;const name=validateName(values.name),username=String(values.username||'').trim().toLowerCase(),email=String(values.email||'').trim().toLowerCase();
 if(!/^[a-z0-9][a-z0-9_.-]{2,23}$/.test(username))throw Error('Username 3–24 karakter: huruf, angka, titik, garis bawah, atau strip.');
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Isi alamat email yang valid.');
 validatePassword(values.password);const auth=await credentials(values.password),data=read();
 if(data.users.some(u=>u.username.toLowerCase()===username||u.email.toLowerCase()===email))throw Error('Username atau email sudah dipakai.');
 const u={id:uid(),name,username,email,...auth,routes:[],downloads:[],usedVouchers:[]};data.users.push(u);write(data);
 sessionStorage.setItem(SESSION_KEY,JSON.stringify({userId:u.id}));return publicUser(u);
}
async function demoGoogle(id){await ready;const u=read().users.find(x=>x.id===id&&DEMOS.some(d=>d.id===id));if(!u)throw Error('Akun contoh tidak tersedia.');sessionStorage.setItem(SESSION_KEY,JSON.stringify({userId:u.id}));return publicUser(u);}
function logout(){sessionStorage.removeItem(SESSION_KEY);orders.clear();}
function leaveAccount(){logout();location.replace('index.html');}
async function updateName(value){await ready;const data=read(),u=requireUser(data);u.name=validateName(value);write(data);return publicUser(u);}
async function changePassword(current,password){
 await ready;validatePassword(password);const data=read(),u=requireUser(data);
 if(await hashPassword(current,u.salt)!==u.passwordHash)throw Error('Password saat ini belum cocok.');
 const auth=await credentials(password);const fresh=read(),active=requireUser(fresh);if(active.id!==u.id)throw Error('Sesi berubah. Silakan coba lagi.');Object.assign(active,auth);write(fresh);
}
async function saveRoute(meta,text){
 await ready;if(!user())return null;const data=read(),u=requireUser(data);
 const type=activityType(meta.activityType);
 const item={filename:String(meta.filename).slice(0,160),distance:Number(meta.distance),points:Number(meta.points)};
 if(!Number.isFinite(item.distance)||item.distance<=0||!Number.isFinite(item.points))throw Error('Ringkasan rute tidak valid.');
 if(text!==undefined&&(typeof text!=='string'||!text.length||new TextEncoder().encode(text).length>10*1024*1024))throw Error('File GPX kosong atau lebih besar dari 10 MB.');
 const digest=text===undefined?null:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 const key=JSON.stringify({...item,...(type==='lari'?{}:{activityType:type}),...(digest?{digest}:{})});
 // Re-read after asynchronous work, including the account. Identical active files never extend retention.
 const fresh=read(),active=requireUser(fresh);if(active.id!==u.id)throw Error('Sesi akun berubah. Unggah ulang rute.');
 const existing=active.routes.find(r=>r.key===key&&(text===undefined||Date.parse(r.fileExpiresAt)>Date.now()));
 if(existing&&(text===undefined||await window.PNSArchive.get(u.id,'route',existing.id)))return existing.id;
 const createdAt=new Date().toISOString(),id=uid(),until=text===undefined?null:routeExpiry(Date.parse(createdAt));
 if(text!==undefined)await window.PNSArchive.put({owner:u.id,kind:'route',id,filename:item.filename,text,expiresAt:until});
 try{
  const latest=read(),owner=requireUser(latest);if(owner.id!==u.id)throw Error('Sesi akun berubah. Unggah ulang rute.');
  const duplicate=owner.routes.find(r=>r.key===key&&Date.parse(r.fileExpiresAt)>Date.now());
  if(duplicate&&duplicate.id!==existing?.id){if(text!==undefined)await window.PNSArchive.remove(u.id,'route',id);return duplicate.id;}
  const record={...item,activityType:type,key,id,createdAt,fileExpiresAt:until?new Date(until).toISOString():null};
  owner.routes.unshift(record);const evicted=owner.routes.splice(100);write(latest);
  evicted.forEach(r=>window.PNSArchive?.remove(u.id,'route',r.id).catch(()=>{}));return id;
 }catch(error){if(text!==undefined)await window.PNSArchive.remove(u.id,'route',id).catch(()=>{});throw error;}
}
function history(){const u=requireUser(read());return {routes:structuredClone(u.routes),downloads:structuredClone(u.downloads)};}
async function historyFile(kind,id){
 await ready;const u=requireUser(read()),records=kind==='route'?u.routes:kind==='download'?u.downloads:null;
 const record=records?.find(r=>r.id===id);if(!record)throw Error('Riwayat tidak ditemukan pada akun ini.');
 if(!record.fileExpiresAt)throw Error('File belum tersedia untuk riwayat lama ini.');
 const file=await window.PNSArchive.get(u.id,kind,id);
 if(session()!==u.id)throw Error('Sesi akun berubah. Silakan coba lagi.');
 if(!file||Date.parse(record.fileExpiresAt)<=Date.now())throw Error('Masa simpan file sudah berakhir atau file tidak lagi tersedia di browser ini. Ringkasan riwayat tetap ada.');
 return {filename:file.filename,text:file.text,expiresAt:file.expiresAt,activityType:record.activityType||'lari'};
}
async function deleteHistory(kind,id){
 await ready;const data=read(),u=requireUser(data),field=kind==='route'?'routes':kind==='download'?'downloads':null;
 if(!field||!u[field].some(r=>r.id===id))throw Error('Riwayat tidak ditemukan pada akun ini.');
 await window.PNSArchive.remove(u.id,kind,id);
 const fresh=read(),active=requireUser(fresh);if(active.id!==u.id)throw Error('Sesi akun berubah. Silakan coba lagi.');
 active[field]=active[field].filter(r=>r.id!==id);write(fresh);
}
function createCheckout(meta){
 const u=requireUser(read());if(!meta||!Number.isFinite(meta.distance)||meta.distance<=0||!Number.isFinite(meta.pace)||!Number.isFinite(meta.duration))throw Error('Buat aktivitas yang valid terlebih dahulu.');
 const order={id:uid(),userId:u.id,activityType:activityType(meta.activityType),createdAt:new Date().toISOString(),filename:String(meta.filename).slice(0,160),name:String(meta.name).slice(0,120),distance:meta.distance,pace:meta.pace,duration:meta.duration,routeName:String(meta.routeName||'Rute GPX').slice(0,160),price:PRICE};
 orders.set(order.id,order);return {...order};
}
function cancelCheckout(id){orders.delete(id);}
function checkCheckout(id,method,code=''){
 const order=orders.get(id);if(!order)throw Error('Pesanan sudah selesai atau dibatalkan. Mulai unduhan baru.');
 const data=read(),u=requireUser(data);if(u.id!==order.userId)throw Error('Sesi akun berubah. Buka ulang pembayaran.');
 let voucher=null;if(method==='voucher'){
  voucher=String(code).trim().toUpperCase();
  if(!VOUCHERS.includes(voucher))throw Error('Kode voucher belum valid. Periksa kembali kodenya.');
  if(u.usedVouchers.includes(voucher))throw Error('Voucher ini sudah dipakai di akun demo ini.');
 }else if(method!=='qr-demo')throw Error('Metode pembayaran tidak tersedia.');
 return {data,u,order,voucher};
}
function settleCheckout(id,method,code='',fileExpiresAt=null){
 const {data,u,order,voucher}=checkCheckout(id,method,code);
 const receipt={...order,method,voucher,amount:method==='voucher'?0:PRICE,paidAt:new Date(fileExpiresAt?Date.parse(fileExpiresAt)-DAY_MS:Date.now()).toISOString(),fileExpiresAt,status:'demo-confirmed'};
 if(voucher)u.usedVouchers.push(voucher);u.downloads.unshift(receipt);const evicted=u.downloads.splice(100);write(data);orders.delete(id);
 evicted.forEach(r=>window.PNSArchive?.remove(u.id,'download',r.id).catch(()=>{}));return {...receipt};
}
async function checkoutWithFile(id,method,code,text){
 if(archiving.has(id))throw Error('Pesanan sedang diproses.');
 const {u,order}=checkCheckout(id,method,code);
 if(typeof text!=='string'||!text.length)throw Error('File TCX tidak tersedia. Buat ulang aktivitas.');
 const until=Date.now()+DAY_MS;archiving.add(id);
 try{
  await window.PNSArchive.put({owner:u.id,kind:'download',id,filename:order.filename,text,expiresAt:until});
  return settleCheckout(id,method,code,new Date(until).toISOString());
 }catch(error){await window.PNSArchive.remove(u.id,'download',id).catch(()=>{});throw error;}
 finally{archiving.delete(id);}
}
const byId=id=>document.getElementById(id);
function status(id,message,ok=false){const el=byId(id);if(!el)return;el.textContent=message;el.hidden=!message;el.classList.toggle('is-success',ok);}
function updateNav(){
 const nav=document.querySelector('.site-header nav');if(!nav)return;
 let link=byId('accountNav');if(!link){link=document.createElement('a');link.id='accountNav';nav.appendChild(link);}
 let exit=byId('logoutNav');if(!exit){exit=document.createElement('button');exit.id='logoutNav';exit.type='button';exit.className='account-logout';exit.textContent='Keluar';exit.setAttribute('aria-label','Keluar dari akun PNS');exit.addEventListener('click',leaveAccount);nav.appendChild(exit);}
 const u=user();exit.hidden=!u;link.href=u?'profil.html':'login.html';link.textContent=u?'Profil Saya':'Masuk';if(location.pathname.endsWith('/profil.html'))link.setAttribute('aria-current','page');
 document.querySelectorAll('a[href="pelayanan.html"],a[href="login.html?next=pelayanan.html"]').forEach(a=>{a.href='pelayanan.html';});
}
async function submitForm(form,handler,errorId){
 const button=form.querySelector('[type=submit]');button.disabled=true;status(errorId,'');
 try{await handler();}catch(e){status(errorId,e.message);}finally{button.disabled=false;}
}
function initLogin(){
 if(!byId('loginForm'))return;
 function show(mode){const signup=mode==='daftar';byId('loginPanel').hidden=signup;byId('registerPanel').hidden=!signup;byId('loginTitle').textContent=signup?'Daftar jadi PNS.':'Selamat datang kembali.';status('loginStatus','');status('registerStatus','');}
 show(new URLSearchParams(location.search).get('mode'));
 document.querySelectorAll('[data-auth-mode]').forEach(button=>button.addEventListener('click',()=>show(button.dataset.authMode)));
 byId('loginForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{await login(byId('loginIdentity').value,byId('loginPassword').value);location.assign(next);},'loginStatus');});
 byId('registerForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{await register({name:byId('registerName').value,username:byId('registerUsername').value,email:byId('registerEmail').value,password:byId('registerPassword').value});location.assign(next);},'registerStatus');});
 document.querySelectorAll('[data-demo-fill]').forEach(button=>button.addEventListener('click',()=>{const demo=DEMOS.find(d=>d.username===button.dataset.demoFill);byId('loginIdentity').value=demo.username;byId('loginPassword').value=demo.password;byId('loginIdentity').focus();}));
 const modal=byId('gmailDialog');byId('gmailLogin').addEventListener('click',()=>modal.showModal());byId('closeGmail').addEventListener('click',()=>modal.close());
 document.querySelectorAll('[data-google-demo]').forEach(button=>button.addEventListener('click',async()=>{button.disabled=true;try{await demoGoogle(button.dataset.googleDemo);location.assign(next);}catch(e){status('gmailStatus',e.message);button.disabled=false;}}));
 byId('continueSession').hidden=!user();byId('continueSession').href=next;
}
function formatMoney(value){return new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(value);}
function dateText(value){return new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(value))+' WIB';}
function paceText(value){const seconds=Math.round(value);return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')} /km`;}
function historyCard(title,details,tag){const card=document.createElement('article');card.className='history-item';const info=document.createElement('div'),h=document.createElement('h3');h.textContent=title;info.appendChild(h);details.forEach(detail=>{const p=document.createElement('p');p.textContent=detail;info.appendChild(p);});card.appendChild(info);if(tag){const badge=document.createElement('span');badge.className='demo-chip';badge.textContent=tag;card.appendChild(badge);}return card;}
function deliverFile(file){
 const url=URL.createObjectURL(new Blob([file.text],{type:'application/xml'})),link=document.createElement('a');link.href=url;link.download=file.filename;document.body.appendChild(link);link.click();setTimeout(()=>{URL.revokeObjectURL(url);link.remove();},1000);
}
let historyRefresh=null,pendingDeletion=null;
function addHistoryActions(card,record,kind,files){
 const available=Date.parse(record.fileExpiresAt)>Date.now()&&files.some(f=>f.id===record.id&&f.kind===kind);
 const info=card.querySelector('div'),expiry=document.createElement('p');expiry.className='history-expiry';
 expiry.textContent=available?`${kind==='download'?'Unduh ulang tanpa bayar':'Pakai ulang GPX'} sampai ${dateText(record.fileExpiresAt)}.`:record.fileExpiresAt?'Masa simpan berakhir atau file tidak tersedia. Ringkasan riwayat tetap tersimpan.':'Riwayat lama: file belum diarsipkan.';info.appendChild(expiry);
 const actions=document.createElement('div');actions.className='history-actions';
 const use=document.createElement('button');use.type='button';use.className='portal-button secondary';use.textContent=kind==='download'?'Unduh Ulang TCX':'Pakai Ulang GPX';use.disabled=!available;use.setAttribute('aria-label',use.textContent+' — '+(record.name||record.filename));
 use.addEventListener('click',async()=>{
  use.disabled=true;status('historyStatus','');
  try{const file=await historyFile(kind,record.id);if(kind==='download'){deliverFile(file);status('historyStatus','Unduhan ulang dimulai tanpa pembayaran tambahan. Batas waktu file tidak berubah.',true);use.disabled=false;}
   else location.assign('pelayanan.html?olahraga='+encodeURIComponent(file.activityType)+'&rute='+encodeURIComponent(record.id));
  }catch(error){status('historyStatus',error.message);await renderHistories();}
 });
 const remove=document.createElement('button');remove.type='button';remove.className='portal-button history-delete';remove.textContent='Hapus';remove.setAttribute('aria-label','Hapus riwayat '+(record.name||record.filename));
 remove.addEventListener('click',()=>{pendingDeletion={kind,id:record.id};byId('deleteHistoryName').textContent=record.name||record.filename;status('deleteHistoryStatus','');byId('deleteHistoryDialog').showModal();});
 actions.append(use,remove);card.appendChild(actions);
}
async function renderHistories(){
 const account=user();if(!account||!byId('downloadHistory'))return;
 let files=[];try{files=await window.PNSArchive.list(account.id);}catch(error){status('historyStatus',error.message);}
 if(user()?.id!==account.id)return;
 const data=history();byId('routeCount').textContent=data.routes.length;byId('downloadCount').textContent=data.downloads.length;
 const downloads=byId('downloadHistory'),routes=byId('routeHistory');downloads.replaceChildren();routes.replaceChildren();
 if(!data.downloads.length)downloads.appendChild(historyCard('Belum ada unduhan.',['Selesaikan pembayaran demo atau gunakan voucher untuk unduhan pertamamu.']));
 data.downloads.forEach(r=>{
  const card=historyCard(r.name,[`${activityName(r.activityType)} · ${(r.distance/1000).toFixed(2)} km · ${movementText(r)} · ${r.filename}`,`${dateText(r.paidAt)} · ${r.method==='voucher'?'Voucher '+r.voucher:'QR demo'} · ${formatMoney(r.amount)}`]);addHistoryActions(card,r,'download',files);downloads.appendChild(card);
 });
 if(!data.routes.length)routes.appendChild(historyCard('Belum ada rute.',['Rute akan muncul setelah file GPX berhasil diunggah di Ruang Pelayanan.']));
 data.routes.forEach(r=>{const card=historyCard(r.filename,[`${activityName(r.activityType)} · ${(r.distance/1000).toFixed(2)} km · ${r.points} titik · ${dateText(r.createdAt)}`]);addHistoryActions(card,r,'route',files);routes.appendChild(card);});
 clearTimeout(historyRefresh);const remaining=[...data.routes,...data.downloads].map(r=>Date.parse(r.fileExpiresAt)-Date.now()).filter(n=>n>0);
 if(remaining.length)historyRefresh=setTimeout(()=>renderHistories().catch(error=>status('historyStatus',error.message)),Math.min(...remaining,DAY_MS)+25);
}
async function renderProfile(){
 const u=user();if(!u)return;byId('profileGreeting').textContent=u.name;byId('profileName').value=u.name;byId('profileUsername').textContent='@'+u.username;byId('profileEmail').textContent=u.email;
 await renderHistories();
}
function initProfile(){
 if(!byId('profileForm')||!user())return;
 renderProfile().catch(error=>status('historyStatus',error.message));byId('logoutButton').addEventListener('click',leaveAccount);
 const dialog=byId('deleteHistoryDialog');dialog.addEventListener('close',()=>{pendingDeletion=null;});byId('cancelHistoryDelete').addEventListener('click',()=>dialog.close());
 byId('confirmHistoryDelete').addEventListener('click',async()=>{
  const target=pendingDeletion;if(!target)return;const button=byId('confirmHistoryDelete');button.disabled=true;
  try{await deleteHistory(target.kind,target.id);dialog.close();await renderHistories();status('historyStatus','Riwayat dan file terkait berhasil dihapus.',true);}catch(error){status('deleteHistoryStatus',error.message);}finally{button.disabled=false;}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderHistories().catch(error=>status('historyStatus',error.message));});
 byId('profileForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{await updateName(byId('profileName').value);await renderProfile();status('profileStatus','Nama berhasil diperbarui.',true);},'profileStatus');});
 byId('passwordForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{if(byId('newPassword').value!==byId('confirmPassword').value)throw Error('Konfirmasi password belum sama.');await changePassword(byId('currentPassword').value,byId('newPassword').value);e.target.reset();status('passwordStatus','Password akun PNS demo berhasil diganti.',true);},'passwordStatus');});
}
let pendingDownload=null;
function cancelDownloadLogin(){pendingDownload=null;}
async function continueDownloadLogin(){
 const pending=pendingDownload;pendingDownload=null;byId('downloadLoginDialog').close();updateNav();
 if(pending)await requestDownload(pending.meta,pending.deliver);
}
function initDownloadLogin(){
 const dialog=byId('downloadLoginDialog');if(!dialog)return;
 byId('closeDownloadLogin').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',cancelDownloadLogin);
 const show=mode=>{const register=mode==='daftar';byId('downloadLoginPanel').hidden=register;byId('downloadRegisterPanel').hidden=!register;byId('downloadGmailOptions').hidden=true;status('downloadLoginStatus','');status('downloadRegisterStatus','');};
 document.querySelectorAll('[data-download-auth-mode]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.downloadAuthMode)));
 byId('downloadLoginForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{await login(byId('downloadLoginIdentity').value,byId('downloadLoginPassword').value);await continueDownloadLogin();},'downloadLoginStatus');});
 byId('downloadRegisterForm').addEventListener('submit',e=>{e.preventDefault();submitForm(e.currentTarget,async()=>{await register({name:byId('downloadRegisterName').value,username:byId('downloadRegisterUsername').value,email:byId('downloadRegisterEmail').value,password:byId('downloadRegisterPassword').value});await continueDownloadLogin();},'downloadRegisterStatus');});
 byId('downloadGmail').addEventListener('click',()=>{byId('downloadGmailOptions').hidden=!byId('downloadGmailOptions').hidden;});
 document.querySelectorAll('[data-download-google]').forEach(b=>b.addEventListener('click',async()=>{b.disabled=true;try{await demoGoogle(b.dataset.downloadGoogle);await continueDownloadLogin();}catch(e){status('downloadLoginStatus',e.message);}finally{b.disabled=false;}}));
 document.querySelectorAll('[data-download-demo-fill]').forEach(b=>b.addEventListener('click',()=>{const demo=DEMOS.find(d=>d.username===b.dataset.downloadDemoFill);byId('downloadLoginIdentity').value=demo.username;byId('downloadLoginPassword').value=demo.password;byId('downloadLoginIdentity').focus();}));
}
let checkout=null,finishDownload=null,settling=false;
function initPayment(){
 const dialog=byId('paymentDialog');if(!dialog)return;
 const cancel=()=>{if(checkout)cancelCheckout(checkout.id);checkout=null;finishDownload=null;};
 byId('closePayment').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',cancel);
 document.querySelectorAll('[data-pay-method]').forEach(b=>b.addEventListener('click',()=>{
  const qr=b.dataset.payMethod==='qr';byId('qrPanel').hidden=!qr;byId('voucherPanel').hidden=qr;
  document.querySelectorAll('[data-pay-method]').forEach(t=>{t.setAttribute('aria-selected',String(t===b));t.tabIndex=t===b?0:-1;});status('paymentStatus','');if(!qr)byId('voucherCode').focus();
 }));
 // Arrow navigation follows the standard tab pattern; Enter/Space are native button actions.
 byId('paymentTabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[data-pay-method]')],current=tabs.indexOf(document.activeElement);const index=e.key==='Home'?0:e.key==='End'?1:(current+1)%2;tabs[index].click();tabs[index].focus();});
 async function confirm(method){
  if(settling||!checkout)return;settling=true;const buttons=[byId('confirmQr'),byId('confirmVoucher')];buttons.forEach(b=>b.disabled=true);
  try{
   const receipt=await checkoutWithFile(checkout.id,method,byId('voucherCode').value,finishDownload.text),deliver=finishDownload.deliver;
   checkout=null;finishDownload=null;dialog.close();deliver();status('downloadStatus',`${receipt.method==='voucher'?'Voucher berhasil dipakai':'Pembayaran demo dikonfirmasi'}. Unduhan TCX dimulai. Unduh ulang tanpa bayar tersedia di Profil Saya selama 24 jam.`,true);
  }catch(e){status('paymentStatus',e.message);}finally{settling=false;buttons.forEach(b=>b.disabled=false);}
 }
 byId('confirmQr').addEventListener('click',()=>confirm('qr-demo'));
 byId('voucherForm').addEventListener('submit',e=>{e.preventDefault();confirm('voucher');});
}
async function requestDownload(meta,deliver){
 try{
  await ready;
  if(typeof meta.tcxText!=='string'&&meta.settings){const result=await window.PNSBackend.api('/demo/export',{method:'POST',body:{gpxText:meta.gpxText,settings:meta.settings}});meta={...meta,tcxText:result.text};deliver=()=>deliverFile({text:result.text,filename:meta.filename});}
  if(!user()){
   if(pendingDownload)return;
   pendingDownload={meta,deliver};status('downloadLoginStatus','');status('downloadRegisterStatus','');
   byId('downloadLoginPanel').hidden=false;byId('downloadRegisterPanel').hidden=true;byId('downloadGmailOptions').hidden=true;
   byId('downloadLoginDialog').showModal();return;
  }
  if(Number.isFinite(meta.routePoints))await saveRoute({filename:meta.routeName,distance:meta.distance,points:meta.routePoints,activityType:meta.activityType},meta.gpxText);
  if(checkout)return;
  checkout=createCheckout(meta);finishDownload={deliver,text:meta.tcxText};status('paymentStatus','');status('downloadStatus','');byId('voucherForm').reset();
  byId('orderName').textContent=checkout.name;byId('orderDistance').textContent=activityName(checkout.activityType)+' · '+(checkout.distance/1000).toFixed(2)+' km · '+movementText(checkout);byId('orderTotal').textContent=formatMoney(PRICE);byId('orderReference').textContent='DEMO-'+checkout.id.slice(0,8).toUpperCase();
  byId('demoQr').src='assets/qr-demo-'+(crypto.getRandomValues(new Uint8Array(1))[0]%4+1)+'.svg';
  document.querySelector('[data-pay-method="qr"]').click();byId('paymentDialog').showModal();
 }catch(e){pendingDownload=null;if(checkout)cancelCheckout(checkout.id);checkout=null;finishDownload=null;status('downloadStatus',e.message);}
}
window.PNSPortal=Object.freeze({ready,user,login,register,demoGoogle,logout,updateName,changePassword,saveRoute,history,historyFile,deleteHistory,routeExpiry,createCheckout,cancelCheckout,settleCheckout,checkoutWithFile,requestDownload,safeNext});
ready.then(()=>window.PNSArchive?.cleanup()).catch(()=>{});
const initDemo=()=>{document.querySelectorAll('a[href="lupa-password.html"]').forEach(a=>a.hidden=true);for(const id of ['forgotForm','resetForm']){const form=document.getElementById(id);if(form){form.querySelectorAll('input,button').forEach(el=>el.disabled=true);status(id==='forgotForm'?'forgotStatus':'resetStatus','Pemulihan email tersedia setelah backend akun diaktifkan.');}}const pending=document.getElementById('pendingOrders');if(pending)pending.closest('section').hidden=true;updateNav();initLogin();initDownloadLogin();initPayment();ready.then(()=>{updateNav();initProfile();}).catch(e=>{status('loginStatus',e.message);status('registerStatus',e.message);status('profileStatus',e.message);});};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initDemo);else if(document.readyState) initDemo();
// Recheck access when returning from the browser's back/forward cache.
window.addEventListener('pageshow',()=>{updateNav();if(document.documentElement.hasAttribute('data-pns-private')&&!user())location.replace('login.html?next='+safeNext(location.pathname.split('/').pop()));});
})();
