import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {HttpError,required,uuid} from './errors.mjs';
import {parseRoute,validateSettings,createArtifact} from './engine.mjs';
import {verifiedPayment} from './midtrans.mjs';
import {MAX_GPX} from './config.mjs';
const digest=text=>createHash('sha256').update(text).digest('hex');
const future=value=>Date.parse(value)>Date.now();
export function orderView(o){return {id:o.id,reference:o.public_id,name:o.name,filename:o.filename,activityType:o.activity_type,distance:o.distance,pace:o.pace,duration:o.duration,price:o.amount,status:o.status,createdAt:o.created_at,paidAt:o.paid_at,method:o.paid_method,amount:o.paid_method==='voucher'?0:o.amount,fileExpiresAt:o.file_expires_at,paymentExpiresAt:o.payment_expires_at,available:o.status==='paid'&&o.file_state==='ready'&&future(o.file_expires_at)&&!o.history_deleted_at,needsReview:!!o.review_reason};}
export function routeView(r){return {id:r.id,filename:r.filename,activityType:r.activity_type,distance:r.distance,points:r.points,createdAt:r.uploaded_at,fileExpiresAt:r.file_expires_at,available:r.file_state==='ready'&&future(r.file_expires_at)&&!r.history_deleted_at};}
export class Service{
 constructor({repo,storage,gateway,config}){Object.assign(this,{repo,storage,gateway,config});}
 async ownedOrder(id,owner){const o=await this.repo.order(uuid(id),owner);if(!o||o.history_deleted_at)throw new HttpError(404,'Pesanan tidak ditemukan.');return o;}
 async upload(owner,data){
  required(['lari','jalan','sepeda'].includes(data.activityType),'Jenis aktivitas tidak valid.');required(typeof data.filename==='string'&&/\.gpx$/i.test(data.filename)&&data.filename.length<=160,'Nama file GPX tidak valid.');required(Number.isInteger(data.size)&&data.size>0&&data.size<=MAX_GPX,'Ukuran GPX maksimal 10 MB.');
  const id=randomUUID(),r=await this.repo.reserveRoute({p_id:id,p_owner:owner,p_type:data.activityType,p_filename:data.filename.replace(/[\\/\x00-\x1f]/g,'_'),p_size:data.size});
  return {id:r.id,uploadUrl:await this.storage.uploadUrl(r.object_path)};
 }
 async completeRoute(owner,id){
  const r=await this.repo.route(uuid(id),owner);if(!r||r.history_deleted_at)throw new HttpError(404,'Rute tidak ditemukan.');if(r.file_state==='ready')return routeView(r);
  if(r.file_state!=='uploading'||!future(r.upload_deadline))throw new HttpError(410,'Waktu unggah berakhir. Unggah ulang rute.');
  const file=await this.storage.text('pns-gpx',r.object_path);let route;
  try{required(file.size===r.byte_size&&file.size<=MAX_GPX,'Ukuran file unggahan tidak cocok.');route=parseRoute(file.text);}catch(error){await this.repo.patchRoute(id,{file_state:'invalid'});await this.storage.remove('pns-gpx',r.object_path).catch(()=>{});throw error;}
  return routeView(await this.repo.completeRoute({p_id:id,p_owner:owner,p_hash:digest(file.text),p_distance:route.totalDist,p_points:route.totalPts}));
 }
 async withLock(id,owner,work){const token=randomUUID(),order=await this.repo.acquire(id,owner,token);try{return await work(order,token);}finally{await this.repo.release(id,token).catch(()=>{});}}
 async createOrder(owner,data,key){
  uuid(key);const r=await this.repo.route(uuid(data.routeId),owner);if(!r||r.history_deleted_at||r.file_state!=='ready'||!future(r.file_expires_at))throw new HttpError(410,'Rute tidak tersedia untuk ekspor. Unggah ulang GPX.');
  const file=await this.storage.text('pns-gpx',r.object_path);required(digest(file.text)===r.sha256,'Arsip rute berubah. Unggah ulang GPX.');const route=parseRoute(file.text),settings=validateSettings(data.settings,route,r.activity_type);
  const filename=(settings.runName.replace(/[^a-zA-Z0-9_\- ]/g,'').trim()||'PNS')+'.tcx';
  const fingerprint=digest(JSON.stringify({routeId:r.id,settings,engineVersion:1}));
  let order=await this.repo.beginOrder({p_id:randomUUID(),p_owner:owner,p_key:key,p_route:r.id,p_settings:settings,p_fingerprint:fingerprint,p_name:settings.runName,p_filename:filename,p_pace:settings.avgPaceSecPerKm,p_duration:route.totalDist*settings.avgPaceSecPerKm/1000});
  if(order.file_state==='ready')return orderView(order);
  order=await this.withLock(order.id,owner,async locked=>{
   if(locked.file_state==='ready')return locked;
   try{const artifact=createArtifact(route,settings);await this.storage.put('pns-tcx',locked.object_path,artifact.text);return await this.repo.patchOrder(locked.id,{status:'pending',file_state:'ready'});}
   catch(error){await this.repo.patchOrder(locked.id,{status:'failed'}).catch(()=>{});throw error;}
  });return orderView(order);
 }
 async reconcile(order,{force=false}={}){
  if(!order.charge_attempted_at)return order;
  if(!force&&Date.now()-Date.parse(order.last_payment_check||0)<8000)return order;
  await this.repo.patchOrder(order.id,{last_payment_check:new Date().toISOString()});
  const data=await this.gateway.status(order.public_id);if(!data){if(force)throw new HttpError(503,'Status pembayaran masih diperiksa penyedia. Coba lagi sebentar.');return order;}
  return this.repo.applyPayment(verifiedPayment(data,order));
 }
 async status(owner,id){return orderView(await this.reconcile(await this.ownedOrder(id,owner)));}
 async qr(owner,id){
  if(!this.config.paymentReady)throw new HttpError(503,'Pembayaran QRIS belum diaktifkan. Voucher tetap dapat digunakan.');
  const o=await this.ownedOrder(id,owner);if(o.status==='paid')return orderView(o);
  return this.withLock(id,owner,async order=>{
   if(order.status==='paid')return orderView(order);
   if(order.file_state!=='ready'||!future(order.file_expires_at)||order.status!=='pending')throw new HttpError(409,'Pesanan tidak tersedia untuk QRIS. Buat pesanan baru atau gunakan voucher yang valid.');
   let data=order.charge_attempted_at?await this.gateway.status(order.public_id):null;
   if(!data){await this.repo.patchOrder(id,{charge_attempted_at:new Date().toISOString()});try{data=await this.gateway.create(order);}catch(error){data=await this.gateway.status(order.public_id).catch(()=>null);if(!data)throw error;}}
   let updated=await this.repo.applyPayment(verifiedPayment(data,order));
   const qr=this.gateway.qrUrl(data)||order.qr_url;
   const expiry=data.expiry_time&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(data.expiry_time)?new Date(data.expiry_time.replace(' ','T')+'+07:00').toISOString():order.payment_expires_at||new Date(Date.now()+15*60000).toISOString();
   updated=await this.repo.patchOrder(id,{qr_url:qr,payment_expires_at:expiry});return {...orderView(updated),qrUrl:qr?'/api/v1/orders/'+id+'/qr-image':null};
  });
 }
 async qrImage(owner,id){const o=await this.ownedOrder(id,owner);if(o.status!=='pending'||!o.qr_url)throw new HttpError(410,'QR pembayaran tidak aktif.');return this.gateway.image(o.qr_url);}
 async voucher(owner,id,code){
  required(typeof code==='string'&&code.trim().length>=8&&code.length<=80,'Masukkan kode voucher.');
  return this.withLock(id,owner,async o=>{
   if(o.history_deleted_at)throw new HttpError(404,'Pesanan tidak ditemukan.');if(o.status==='paid')return orderView(o);
   if(o.charge_attempted_at){let verified=await this.reconcile(o,{force:true});if(verified.status==='paid')return orderView(verified);
    if(verified.status==='pending'){try{await this.gateway.expire(o.public_id);}catch{}verified=await this.reconcile(verified,{force:true});}
    if(verified.status==='paid')return orderView(verified);if(!['expired','canceled'].includes(verified.status))throw new HttpError(409,'QRIS belum dapat ditutup. Tunggu status akhir sebelum memakai voucher.');
   }
   return orderView(await this.repo.redeem({p_order:id,p_owner:owner,p_hash:digest(code.trim().toUpperCase())}));
  });
 }
 async webhook(body){
  this.gateway.verifySignature(body);const order=await this.repo.orderByRef(body.order_id);if(!order)throw new HttpError(404,'Pesanan tidak ditemukan.');
  // The notification signature does not cover every status field. Always query the provider.
  const authoritative=await this.gateway.status(order.public_id);if(!authoritative)throw new HttpError(503,'Status penyedia belum tersedia.');
  await this.repo.applyPayment(verifiedPayment(authoritative,order));return {ok:true};
 }
 async history(owner){const {routes,orders}=await this.repo.history(owner);return {routes:routes.map(routeView),downloads:orders.filter(o=>o.paid_at).map(orderView),orders:orders.filter(o=>!o.paid_at).map(orderView)};}
 async file(owner,kind,id){
  const r=kind==='route'?await this.repo.route(uuid(id),owner):await this.repo.order(uuid(id),owner);
  if(!r||r.history_deleted_at)throw new HttpError(404,'Riwayat tidak ditemukan.');
  if(!future(r.file_expires_at)||r.file_state!=='ready'||(kind==='download'&&r.status!=='paid'))throw new HttpError(410,'File kedaluwarsa atau belum tersedia. Ringkasan riwayat tetap tersimpan.');
  const seconds=Math.floor((Date.parse(r.file_expires_at)-Date.now())/1000);if(seconds<1)throw new HttpError(410,'Masa simpan file berakhir.');
  return {url:await this.storage.signed(kind==='route'?'pns-gpx':'pns-tcx',r.object_path,Math.min(60,seconds),r.filename),filename:r.filename,activityType:r.activity_type,expiresAt:r.file_expires_at};
 }
 async cancel(owner,id){
  return this.withLock(id,owner,async o=>{
   if(o.status==='paid')return orderView(o);
   if(o.charge_attempted_at){let current=await this.reconcile(o,{force:true});if(current.status==='paid')return orderView(current);if(current.status==='pending'){try{await this.gateway.expire(o.public_id);}catch{}current=await this.reconcile(current,{force:true});}if(current.status==='paid')return orderView(current);if(!['expired','canceled'].includes(current.status))throw new HttpError(409,'Pembatalan menunggu status penyedia.');}
   return orderView(await this.repo.patchOrder(id,{status:'canceled'}));
  });
 }
 async deleteHistory(owner,kind,id){
  let r=kind==='route'?await this.repo.route(uuid(id),owner):await this.repo.order(uuid(id),owner);if(!r)throw new HttpError(404,'Riwayat tidak ditemukan.');
  if(kind==='download'&&!r.paid_at&&r.charge_attempted_at){await this.cancel(owner,id);r=await this.repo.order(id,owner);if(r.status==='paid')throw new HttpError(409,'Pembayaran baru diterima. Periksa kembali riwayat.');}
  const patch=kind==='route'?this.repo.patchRoute.bind(this.repo):this.repo.patchOrder.bind(this.repo);
  await patch(id,{history_deleted_at:r.history_deleted_at||new Date().toISOString()});
  try{await this.storage.remove(kind==='route'?'pns-gpx':'pns-tcx',r.object_path);await patch(id,{file_state:'deleted',...(kind==='route'&&future(r.upload_deadline)?{}:{object_path:null})});return {ok:true};}
  catch{return {ok:true,cleanupPending:true};}
 }
 async cleanup(){
  let synced=0;for(const order of await this.repo.pendingPayments()){try{await this.reconcile(order,{force:true});synced++;}catch{}}
  const rows=await this.repo.cleanupRows(new Date().toISOString());let removed=0,retry=0;
  for(const r of rows.routes){try{await this.storage.remove('pns-gpx',r.object_path);await this.repo.patchRoute(r.id,{file_state:r.history_deleted_at?'deleted':'expired',...(future(r.upload_deadline)?{}:{object_path:null})});removed++;}catch{retry++;}}
  for(let o of rows.orders){try{if(o.charge_attempted_at&&o.status!=='refunded'){o=await this.reconcile(o,{force:true});if(future(o.file_expires_at)&&!o.history_deleted_at)continue;}await this.storage.remove('pns-tcx',o.object_path);await this.repo.patchOrder(o.id,{file_state:'deleted',object_path:null,...(!o.paid_at?{status:'expired'}:{})});removed++;}catch{retry++;}}
  await this.repo.cleanupRates();return {removed,retry,synced};
 }
 async createVoucher(admin,data){
  required(Number.isInteger(data.maxUses)&&data.maxUses>=1&&data.maxUses<=100000,'Jumlah penggunaan voucher tidak valid.');required(Number.isInteger(data.perUserLimit)&&data.perUserLimit>=1&&data.perUserLimit<=1000,'Batas per akun tidak valid.');required(future(data.expiresAt)&&Date.parse(data.expiresAt)<Date.now()+366*86400000,'Kedaluwarsa voucher maksimal satu tahun.');
  const code='PNS-'+randomBytes(10).toString('hex').toUpperCase(),id=randomUUID();const voucher=await this.repo.createVoucher({id,code_hash:digest(code),code_hint:code.slice(-6),max_uses:data.maxUses,per_user_limit:data.perUserLimit,expires_at:new Date(data.expiresAt).toISOString(),created_by:admin});await this.repo.audit(admin,'voucher.created',id);return {...voucher,code};
 }
}
