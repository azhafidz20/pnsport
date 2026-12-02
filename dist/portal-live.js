/* Production/sandbox UI. Credentials and payment verification live on the server. */
(() => {
'use strict';
const api=window.PNSBackend.api,config=window.PNSBackend.config,$=id=>document.getElementById(id);
let current=null,pending=null,checkout=null,poll=null,settling=false,creating=false;
const uploaded=new Map(),delivered=new Set(),orderKeys=new Map();
const ready=(async()=>{if(!config.configured)return;current=(await api('/auth/session')).user;})();ready.catch(()=>{});
const user=()=>current;
const nameOf=type=>({lari:'Lari',jalan:'Jalan Kaki',sepeda:'Sepeda'}[type]||'Lari');
const movement=r=>r.activityType==='sepeda'?(3600/r.pace).toFixed(1)+' km/jam':`${Math.floor(Math.round(r.pace)/60)}:${String(Math.round(r.pace)%60).padStart(2,'0')} /km`;
const date=value=>new Date(value).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',dateStyle:'medium',timeStyle:'short'})+' WIB';
const money=n=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const status=(id,message,ok=false)=>{const el=$(id);if(!el)return;el.textContent=message;el.hidden=!message;el.classList.toggle('is-success',ok);};
const next=()=>{const value=new URLSearchParams(location.search).get('next');return ['pelayanan.html','profil.html','admin.html'].includes(value)?value:'pelayanan.html';};
function nav(){
 const element=document.querySelector('.site-header nav');if(!element)return;
 let link=$('accountNav');if(!link){link=document.createElement('a');link.id='accountNav';element.append(link);}link.href=current?'profil.html':'login.html';link.textContent=current?'Profil Saya':'Masuk';
 let exit=$('logoutNav');if(!exit){exit=document.createElement('button');exit.id='logoutNav';exit.type='button';exit.className='account-logout';exit.textContent='Keluar';exit.addEventListener('click',async()=>{try{await logout();location.assign('index.html');}catch(e){status('historyStatus',e.message);}});element.append(exit);}exit.hidden=!current;
 if(current?.isAdmin&&!$('adminNav')){const a=document.createElement('a');a.id='adminNav';a.href='admin.html';a.textContent='Admin';element.append(a);}
 document.querySelectorAll('.demo-accounts,.voucher-examples,[data-demo-fill],[data-google-demo],[data-download-demo-fill],[data-download-google],#downloadGmailOptions').forEach(el=>el.hidden=true);
 document.querySelectorAll('.demo-chip').forEach(el=>{el.textContent=config.mode==='production'?'PNS':'SANDBOX';});
 document.querySelectorAll('.gmail-button').forEach(el=>{const small=el.querySelector('small');if(small)small.remove();});
 if($('downloadGmail'))$('downloadGmail').textContent='Masuk dengan Google';
 if($('gmailLogin'))$('gmailLogin').textContent='Masuk dengan Google';
 document.querySelectorAll('#downloadRegisterPassword,#registerPassword').forEach(el=>{el.minLength=10;el.placeholder='Minimal 10 karakter';});
 const count=$('downloadCount')?.nextElementSibling;if(count)count.textContent='Unduhan';
 const deleteInfo=document.querySelector('#deleteHistoryDialog .portal-muted');if(deleteInfo)deleteInfo.textContent='Riwayat disembunyikan dan file terkait dihapus. Penghapusan ini tidak dapat dibatalkan; catatan transaksi tetap disimpan untuk administrasi.';
 document.querySelectorAll('[data-live-copy]').forEach(el=>el.textContent=el.dataset.liveCopy);
 const info=document.querySelector('.profile-page .demo-notice');if(info){info.replaceChildren();const strong=document.createElement('strong');strong.textContent='Arsip akun PNS';info.append(strong,document.createTextNode('TCX dapat diunduh ulang tanpa bayar selama 24 jam. GPX dapat dipakai ulang selama 1 bulan. Setelah kedaluwarsa, ringkasan tetap ada. File dan riwayat tersimpan pada akunmu.'));}
 document.querySelectorAll('.action-price+*,.action-card .action-hint').forEach(el=>{if(el.textContent.includes('Pembayaran masih demo'))el.textContent='Login saat mengunduh. TCX tersedia 24 jam; GPX 1 bulan.';});
 if(config.mode==='sandbox')document.querySelectorAll('.action-price').forEach(el=>{const p=document.createElement('p');p.className='portal-muted';p.textContent='Pembayaran sandbox: gunakan simulator penyedia, bukan uang sungguhan.';el.after(p);});
 if(!config.configured){document.querySelectorAll('#loginForm button,#registerForm button,#gmailLogin').forEach(el=>el.disabled=true);status('loginStatus','Layanan akun sedang disiapkan. Preview aktivitas tetap dapat dicoba.');}
}
async function login(identity,password){const result=await api('/auth/login',{method:'POST',body:{identity,password}});current=result.user;nav();return current;}
async function register(values){const result=await api('/auth/register',{method:'POST',body:{...values,username:values.username.trim().toLowerCase()}});current=result.user;nav();return result;}
async function logout(){await api('/auth/logout',{method:'POST',body:{}});current=null;uploaded.clear();nav();}
async function updateName(name){current=(await api('/profile',{method:'PATCH',body:{name}})).user;return current;}
const changePassword=(current,password)=>api('/auth/password',{method:'POST',body:{current,password}});
async function signedText(kind,id){const file=await api('/'+(kind==='route'?'routes':'downloads')+'/'+encodeURIComponent(id)+'/file');const url=new URL(file.url);if(url.origin!==config.storageOrigin)throw Error('Alamat arsip tidak valid.');const response=await fetch(file.url,{credentials:'omit',cache:'no-store'});if(!response.ok)throw Error('Arsip tidak tersedia. Muat ulang profil.');return {...file,text:await response.text()};}
async function saveRoute(meta,text){
 await ready;if(!current)return null;if(typeof text!=='string'||!text)throw Error('Unggah ulang GPX untuk menyimpan rute.');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
 const key=[current.id,meta.activityType,meta.filename,hash].join('|');if(uploaded.has(key))return uploaded.get(key);
 const promise=(async()=>{const reserve=await api('/routes/uploads',{method:'POST',body:{filename:meta.filename,activityType:meta.activityType||'lari',size:new Blob([text]).size}});const url=new URL(reserve.uploadUrl);if(url.origin!==config.storageOrigin)throw Error('Alamat unggahan tidak valid.');const response=await fetch(url,{method:'PUT',body:text,headers:{'Content-Type':'application/gpx+xml'},credentials:'omit'});if(!response.ok)throw Error('Unggahan GPX belum berhasil. Coba lagi.');return (await api('/routes/'+reserve.id+'/complete',{method:'POST',body:{}})).id;})();
 uploaded.set(key,promise);try{return await promise;}catch(e){uploaded.delete(key);throw e;}
}
const history=()=>api('/history');
const deleteHistory=(kind,id)=>api('/'+(kind==='route'?'routes':'downloads')+'/'+encodeURIComponent(id),{method:'DELETE'});
function deliver(file){const url=URL.createObjectURL(new Blob([file.text],{type:'application/xml'}));const a=document.createElement('a');a.href=url;a.download=file.filename;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(url);a.remove();},1000);}
async function submit(form,work,errorId){const button=form.querySelector('[type=submit]');button.disabled=true;status(errorId,'');try{await work();}catch(e){status(errorId,e.message);}finally{button.disabled=false;}}
// One short-lived local draft preserves GPX/settings across an OAuth redirect. No tokens.
async function draftStore(work){return new Promise((resolve,reject)=>{const open=indexedDB.open('pns-oauth-draft',1);open.onupgradeneeded=()=>open.result.createObjectStore('draft');open.onerror=()=>reject(Error('Browser tidak dapat menyimpan draf login. Gunakan akun PNS agar pengaturan tetap terbuka.'));open.onsuccess=()=>{const db=open.result,tx=db.transaction('draft','readwrite');let value;try{const req=work(tx.objectStore('draft'));if(req)req.onsuccess=()=>value=req.result;}catch(e){db.close();reject(e);return;}tx.oncomplete=()=>{db.close();resolve(value);};tx.onerror=()=>{db.close();reject(Error('Draf login belum tersimpan.'));};};});}
async function keepDraft(meta){const draft={meta,expires:Date.now()+15*60000};await draftStore(store=>{store.clear();store.put(draft,'current');});sessionStorage.setItem('pns-oauth-draft','1');}
async function takeDraft(){await ready;if(!current||!sessionStorage.getItem('pns-oauth-draft'))return null;const draft=await draftStore(store=>store.get('current'));await draftStore(store=>store.clear());sessionStorage.removeItem('pns-oauth-draft');return draft?.expires>Date.now()?draft.meta:null;}
async function google(){try{if(pending)await keepDraft(pending);location.assign('/api/v1/auth/google?next='+encodeURIComponent(location.pathname.includes('profil')?'/profil.html':'/pelayanan.html'+location.search));}catch(e){status('downloadLoginStatus',e.message);status('loginStatus',e.message);}}
function initLogin(){
 if(!$('loginForm'))return;const show=mode=>{const signup=mode==='daftar';$('loginPanel').hidden=signup;$('registerPanel').hidden=!signup;$('loginTitle').textContent=signup?'Daftar jadi PNS.':'Selamat datang kembali.';};show(new URLSearchParams(location.search).get('mode'));
 document.querySelectorAll('[data-auth-mode]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.authMode)));
 $('loginForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{await login($('loginIdentity').value,$('loginPassword').value);location.assign(next());},'loginStatus');});
 $('registerForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{const r=await register({name:$('registerName').value,username:$('registerUsername').value,email:$('registerEmail').value,password:$('registerPassword').value});if(r.requiresVerification){status('registerStatus','Pendaftaran diterima. Periksa email untuk verifikasi, lalu masuk.',true);e.target.reset();}else location.assign(next());},'registerStatus');});
 $('gmailLogin').addEventListener('click',google);$('continueSession').hidden=!current;$('continueSession').href=next();
 if(new URLSearchParams(location.search).has('error'))status('loginStatus','Tautan masuk/verifikasi belum berhasil. Ulangi masuk atau minta tautan baru.');
 const note=document.querySelector('.auth-intro .demo-notice');if(note)note.textContent='Gunakan email aktif untuk verifikasi akun dan pemulihan password. Login Google tidak meminta password Gmail di PNS.';
}
function initDownloadLogin(){
 const dialog=$('downloadLoginDialog');if(!dialog)return;
 $('closeDownloadLogin').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{pending=null;});
 const show=mode=>{const signup=mode==='daftar';$('downloadLoginPanel').hidden=signup;$('downloadRegisterPanel').hidden=!signup;status('downloadLoginStatus','');status('downloadRegisterStatus','');};document.querySelectorAll('[data-download-auth-mode]').forEach(b=>b.addEventListener('click',()=>show(b.dataset.downloadAuthMode)));
 const proceed=async()=>{const meta=pending;pending=null;dialog.close();if(meta)await requestDownload(meta);};
 $('downloadLoginForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{await login($('downloadLoginIdentity').value,$('downloadLoginPassword').value);await proceed();},'downloadLoginStatus');});
 $('downloadRegisterForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{const r=await register({name:$('downloadRegisterName').value,username:$('downloadRegisterUsername').value,email:$('downloadRegisterEmail').value,password:$('downloadRegisterPassword').value});if(r.requiresVerification)status('downloadRegisterStatus','Periksa email untuk verifikasi, lalu masuk di sini. Pengaturan aktivitas tetap tersedia.',true);else await proceed();},'downloadRegisterStatus');});
 $('downloadGmail').addEventListener('click',google);const foot=dialog.querySelector('.payment-footnote');if(foot)foot.textContent='Masuk dengan akun PNS atau Google milikmu.';
}
let paymentReady=null;
async function initPayment(){
 if(paymentReady)return paymentReady;
 paymentReady=(async()=>{
  if(!$('paymentDialog')){const response=await fetch('payment-panel.html',{cache:'no-store'});if(!response.ok)throw Error('Panel pembayaran belum dapat dibuka.');const template=document.createElement('template');template.innerHTML=await response.text();document.body.append(template.content);}
  const dialog=$('paymentDialog');$('closePayment').addEventListener('click',()=>dialog.close());dialog.addEventListener('close',()=>{clearTimeout(poll);checkout=null;});
  $('qrTab').textContent='QRIS';$('confirmQr').textContent='Cek Status Pembayaran';$('paymentDescription').textContent='Pindai QRIS pesananmu atau masukkan voucher. Unduhan dibuka setelah server memverifikasi pembayaran.';
  const note=dialog.querySelector('.payment-demo-note');note.textContent=config.mode==='production'?'Bayar sesuai nominal pada QRIS. Pesanan dicocokkan otomatis ke akunmu.':'QRIS sandbox untuk pengujian. Jangan gunakan uang sungguhan.';
  dialog.querySelector('.payment-footnote').textContent=config.mode==='production'?'Pembayaran diverifikasi otomatis oleh penyedia pembayaran.':'Gunakan simulator pembayaran Midtrans sandbox.';
  dialog.querySelector('.qr-demo-wrap strong').textContent=config.mode==='production'?'QRIS PESANAN':'QRIS SANDBOX';dialog.querySelectorAll('.voucher-examples').forEach(el=>el.hidden=true);
  document.querySelectorAll('[data-pay-method]').forEach(button=>button.addEventListener('click',()=>{const qr=button.dataset.payMethod==='qr';$('qrPanel').hidden=!qr;$('voucherPanel').hidden=qr;document.querySelectorAll('[data-pay-method]').forEach(b=>{b.setAttribute('aria-selected',String(b===button));b.tabIndex=b===button?0:-1;});status('paymentStatus','');if(qr&&checkout)activateQr();}));
  $('paymentTabs').addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;e.preventDefault();const tabs=[...document.querySelectorAll('[data-pay-method]')],i=e.key==='Home'?0:e.key==='End'?1:(tabs.indexOf(document.activeElement)+1)%2;tabs[i].click();tabs[i].focus();});
  $('confirmQr').addEventListener('click',()=>checkPayment());
  $('voucherForm').addEventListener('submit',e=>{e.preventDefault();if(settling||!checkout)return;settling=true;const id=checkout.id;$('confirmVoucher').disabled=true;api('/orders/'+id+'/voucher',{method:'POST',body:{code:$('voucherCode').value}}).then(result=>paid(result)).catch(e=>status('paymentStatus',e.message)).finally(()=>{settling=false;$('confirmVoucher').disabled=false;});});
 })();return paymentReady;
}
async function paid(order){
 if(order.status!=='paid')return false;if(delivered.has(order.id))return true;
 delivered.add(order.id);try{const file=await signedText('download',order.id);deliver(file);$('paymentDialog').close();status('downloadStatus','Pembayaran berhasil. Unduhan dimulai; unduh ulang tersedia di profil selama 24 jam.',true);status('historyStatus','Pembayaran berhasil. Unduhan dimulai.',true);if($('downloadHistory'))await renderHistory();}
 catch(e){delivered.delete(order.id);status('paymentStatus','Pembayaran tercatat. '+e.message+' Buka profil untuk mencoba unduh ulang tanpa bayar lagi.');}return true;
}
async function activateQr(){
 if(!checkout)return;if(!config.paymentsReady){status('paymentStatus','QRIS belum diaktifkan. Voucher tetap dapat dipakai.');return;}const id=checkout.id;$('demoQr').hidden=true;status('paymentStatus','Menyiapkan QRIS…');
 try{const result=await api('/orders/'+id+'/qr',{method:'POST',body:{}});if(checkout?.id!==id)return;if(await paid(result))return;if(result.qrUrl){$('demoQr').src=result.qrUrl;$('demoQr').alt='QRIS pesanan '+result.reference;$('demoQr').hidden=false;}status('paymentStatus',result.paymentExpiresAt?'Batas pembayaran: '+date(result.paymentExpiresAt):'QRIS siap dipindai.',true);}
 catch(e){if(checkout?.id===id)status('paymentStatus',e.message);}
 schedulePoll();
}
function schedulePoll(){clearTimeout(poll);if(checkout)poll=setTimeout(()=>checkPayment(false),8000);}
async function checkPayment(manual=true){
 if(!checkout)return;const id=checkout.id;
 try{const result=await api('/orders/'+id);if(checkout?.id!==id)return;if(await paid(result))return;if(['expired','canceled','failed','refunded'].includes(result.status)){status('paymentStatus','Status pesanan: '+result.status+'. Periksa profil atau gunakan voucher bila tersedia.');clearTimeout(poll);return;}if(manual)status('paymentStatus','Pembayaran belum terkonfirmasi. Status akan diperiksa lagi.');}
 catch(e){if(manual)status('paymentStatus',e.message);}schedulePoll();
}
async function showCheckout(order){
 await initPayment();checkout=order;delivered.delete(order.id);$('orderName').textContent=order.name;$('orderDistance').textContent=nameOf(order.activityType)+' · '+(order.distance/1000).toFixed(2)+' km · '+movement(order);$('orderTotal').textContent=money(order.price);$('orderReference').textContent=order.reference;$('voucherForm').reset();$('paymentDialog').showModal();document.querySelector('[data-pay-method="qr"]').click();
}
async function requestDownload(meta){
 let ownsCreation=false;try{await ready;if(!config.configured)throw Error('Layanan akun dan pembayaran sedang disiapkan. Preview tetap dapat dicoba.');
  if(!current){pending=structuredClone(meta);$('downloadLoginPanel').hidden=false;$('downloadRegisterPanel').hidden=true;$('downloadLoginDialog').showModal();return;}
  if(checkout||creating)return;creating=true;ownsCreation=true;status('downloadStatus','Menyiapkan pesanan…');
  const routeId=meta.routeId||await saveRoute({filename:meta.routeName,activityType:meta.activityType},meta.gpxText);
  const signature=JSON.stringify([routeId,meta.settings]);if(!orderKeys.has(signature))orderKeys.set(signature,crypto.randomUUID());const order=await api('/orders',{method:'POST',body:{routeId,settings:meta.settings},headers:{'Idempotency-Key':orderKeys.get(signature)}});status('downloadStatus','');await showCheckout(order);orderKeys.delete(signature);
 }catch(e){if(e.status===401){current=null;nav();return requestDownload(meta);}status('downloadStatus',e.message);}finally{if(ownsCreation)creating=false;}
}
function card(title,lines){const el=document.createElement('article');el.className='history-item';const content=document.createElement('div'),h=document.createElement('h3');h.textContent=title;content.append(h);for(const line of lines){const p=document.createElement('p');p.textContent=line;content.append(p);}el.append(content);return el;}
function action(label,work){const b=document.createElement('button');b.type='button';b.className='portal-button secondary';b.textContent=label;b.addEventListener('click',async()=>{b.disabled=true;try{await work();}catch(e){status('historyStatus',e.message);}finally{b.disabled=false;}});return b;}
let deletion=null,historyTimer=null;
async function renderHistory(){
 const data=await history();$('routeCount').textContent=data.routes.length;$('downloadCount').textContent=data.downloads.length;
 for(const kind of ['route','download']){const list=$(kind==='route'?'routeHistory':'downloadHistory');list.replaceChildren();const records=kind==='route'?data.routes:data.downloads;if(!records.length)list.append(card('Belum ada riwayat.',[]));
  for(const r of records){const lines=[nameOf(r.activityType)+' · '+(r.distance/1000).toFixed(2)+' km'+(kind==='download'?' · '+movement(r):''),date(r.paidAt||r.createdAt),r.available?'File tersedia sampai '+date(r.fileExpiresAt):'Masa simpan berakhir atau arsip tidak tersedia. Ringkasan tetap tersimpan.'];const el=card(r.name||r.filename,lines),actions=document.createElement('div');actions.className='history-actions';const use=action(kind==='route'?'Pakai Ulang GPX':'Unduh Ulang TCX',async()=>{if(kind==='route'){await api('/routes/'+r.id+'/file');location.assign('pelayanan.html?olahraga='+r.activityType+'&rute='+r.id);}else{deliver(await signedText(kind,r.id));status('historyStatus','Unduh ulang dimulai tanpa pembayaran tambahan.',true);}});use.disabled=!r.available;actions.append(use,action('Hapus',()=>{deletion={kind,id:r.id};$('deleteHistoryName').textContent=r.name||r.filename;$('deleteHistoryDialog').showModal();}));el.append(actions);list.append(el);}
 }
 const list=$('pendingOrders');if(list){list.replaceChildren();for(const r of data.orders){const el=card(r.name,[r.reference+' · '+nameOf(r.activityType)+' · '+r.status]),actions=document.createElement('div');actions.className='history-actions';actions.append(action('Lihat Pesanan',()=>showCheckout(r)),action('Batalkan',async()=>{await api('/orders/'+r.id+'/cancel',{method:'POST',body:{}});await renderHistory();}));el.append(actions);list.append(el);}if(!data.orders.length)list.append(card('Tidak ada pesanan tertunda.',[]));}
 clearTimeout(historyTimer);const remaining=[...data.routes,...data.downloads].map(r=>Date.parse(r.fileExpiresAt)-Date.now()).filter(x=>x>0);if(remaining.length)historyTimer=setTimeout(()=>renderHistory().catch(e=>status('historyStatus',e.message)),Math.min(...remaining,86400000)+50);
}
async function initProfile(){
 if(!$('profileForm'))return;$('profileGreeting').textContent=current.name;$('profileName').value=current.name;$('profileUsername').textContent='@'+current.username;$('profileEmail').textContent=current.email;
 await renderHistory();$('logoutButton').addEventListener('click',async()=>{await logout();location.assign('index.html');});
 $('profileForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{await updateName($('profileName').value);$('profileGreeting').textContent=current.name;status('profileStatus','Nama diperbarui.',true);},'profileStatus');});
 $('passwordForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{if($('newPassword').value!==$('confirmPassword').value)throw Error('Konfirmasi password belum sama.');await changePassword($('currentPassword').value,$('newPassword').value);e.target.reset();status('passwordStatus','Password diperbarui.',true);},'passwordStatus');});
 $('cancelHistoryDelete').addEventListener('click',()=>$('deleteHistoryDialog').close());$('deleteHistoryDialog').addEventListener('close',()=>deletion=null);
 $('confirmHistoryDelete').addEventListener('click',async()=>{if(!deletion)return;const button=$('confirmHistoryDelete');button.disabled=true;try{const result=await deleteHistory(deletion.kind,deletion.id);$('deleteHistoryDialog').close();await renderHistory();status('historyStatus',result.cleanupPending?'Riwayat dihapus. Pembersihan file akan diulang otomatis.':'Riwayat dan file terkait dihapus.',true);}catch(e){status('deleteHistoryStatus',e.message);}finally{button.disabled=false;}});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderHistory().catch(e=>status('historyStatus',e.message));});
}
function initRecovery(){
 if($('forgotForm'))$('forgotForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{const result=await api('/auth/forgot',{method:'POST',body:{email:$('forgotEmail').value}});status('forgotStatus',result.message,true);},'forgotStatus');});
 if($('resetForm'))$('resetForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{if($('resetPassword').value!==$('resetConfirm').value)throw Error('Konfirmasi password belum sama.');await changePassword('', $('resetPassword').value);status('resetStatus','Password diperbarui. Kamu bisa membuka profil.',true);e.target.reset();},'resetStatus');});
}
async function initAdmin(){
 if(!$('adminOrders'))return;if(!current?.isAdmin){status('adminStatus','Akses admin diperlukan.');return;}
 const render=async()=>{const result=await api('/admin/orders?q='+encodeURIComponent($('adminSearch').value));$('adminOrders').replaceChildren();for(const o of result.orders){const el=card(o.reference,[o.customer?.username||'',o.name+' · '+o.status+' · '+money(o.price),o.reviewReason||'']);el.append(action('Sinkronkan Status',async()=>{await api('/admin/orders/'+o.id+'/sync',{method:'POST',body:{}});await render();}));$('adminOrders').append(el);}const data=await api('/admin/vouchers');$('adminVouchers').replaceChildren();for(const v of data.vouchers){const el=card('Voucher …'+v.code_hint,[`${v.uses}/${v.max_uses} penggunaan · sampai ${date(v.expires_at)}`,v.revoked_at?'Dicabut':'Aktif']);if(!v.revoked_at)el.append(action('Cabut Voucher',async()=>{await api('/admin/vouchers/'+v.id+'/revoke',{method:'POST',body:{}});await render();}));$('adminVouchers').append(el);}};
 $('adminSearchForm').addEventListener('submit',e=>{e.preventDefault();render().catch(e=>status('adminStatus',e.message));});
 $('voucherCreateForm').addEventListener('submit',e=>{e.preventDefault();submit(e.currentTarget,async()=>{const result=await api('/admin/vouchers',{method:'POST',body:{maxUses:Number($('voucherMaxUses').value),perUserLimit:Number($('voucherPerUser').value),expiresAt:new Date($('voucherExpires').value).toISOString()}});$('issuedVoucher').textContent=result.code;$('issuedVoucher').hidden=false;await render();},'adminStatus');});
 $('adminCleanup').addEventListener('click',async()=>{try{const r=await api('/admin/cleanup',{method:'POST',body:{}});status('adminStatus',`Pembersihan: ${r.removed} file dihapus, ${r.retry} menunggu ulang.`,true);}catch(e){status('adminStatus',e.message);}});await render();
}
window.PNSPortal=Object.freeze({ready,user,takeDraft,login,register,logout,updateName,changePassword,saveRoute,history,historyFile:signedText,deleteHistory,requestDownload});
const init=async()=>{try{await ready;nav();initLogin();initDownloadLogin();initRecovery();if(document.documentElement.hasAttribute('data-pns-private')&&!current){location.replace('login.html?next='+nextPage());return;}if(current){await initProfile();await initAdmin();}}catch(e){status('loginStatus',e.message);status('profileStatus',e.message);status('historyStatus',e.message);status('adminStatus',e.message);}};
const nextPage=()=>['profil.html','admin.html'].includes(location.pathname.split('/').pop())?location.pathname.split('/').pop():'pelayanan.html';
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
})();
