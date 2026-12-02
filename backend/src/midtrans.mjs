import {createHash,timingSafeEqual} from 'node:crypto';
import {HttpError,required} from './errors.mjs';
export class MidtransGateway{
 constructor(config,fetcher=fetch){this.config=config;this.fetch=fetcher;}
 async request(path,method='GET',body){
  if(!this.config.midtransKey)throw new HttpError(503,'Pembayaran QRIS belum diaktifkan.');
  const response=await this.fetch(this.config.gatewayOrigin+path,{method,headers:{Authorization:'Basic '+Buffer.from(this.config.midtransKey+':').toString('base64'),'Content-Type':'application/json',Accept:'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(12000),redirect:'error'});
  let data;try{data=await response.json();}catch{throw new HttpError(503,'Penyedia pembayaran belum merespons. Cek status lagi.');}
  if(String(data.status_code)==='404')return null;
  if(!response.ok||!['200','201','202'].includes(String(data.status_code)))throw new HttpError(503,'Permintaan pembayaran belum berhasil. Cek status sebelum mencoba lagi.');return data;
 }
 status(ref){return this.request('/v2/'+encodeURIComponent(ref)+'/status');}
 create(order){return this.request('/v2/charge','POST',{payment_type:'qris',transaction_details:{order_id:order.public_id,gross_amount:order.amount},item_details:[{id:'pns-tcx',name:'Unduhan TCX PNS',price:order.amount,quantity:1}],custom_expiry:{expiry_duration:15,unit:'minute'}});}
 expire(ref){return this.request('/v2/'+encodeURIComponent(ref)+'/expire','POST',{});}
 verifySignature(body){
  const keys=['order_id','status_code','gross_amount','signature_key'];required(keys.every(k=>typeof body[k]==='string'&&body[k].length<=200),'Notifikasi pembayaran tidak valid.');
  const expected=createHash('sha512').update(body.order_id+body.status_code+body.gross_amount+this.config.signatureKey).digest(),supplied=Buffer.from(body.signature_key,'hex');
  if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw new HttpError(403,'Tanda tangan notifikasi tidak valid.');
 }
 qrUrl(data){const action=data.actions?.find(a=>a.name==='generate-qr-code');if(!action)return null;const url=new URL(action.url);if(url.origin!==this.config.gatewayOrigin||!/^\/v[24]\/qris\//.test(url.pathname))throw new HttpError(502,'Alamat QR tidak valid.');return url.href;}
 async image(url){const parsed=new URL(url);if(parsed.origin!==this.config.gatewayOrigin||!/^\/v[24]\/qris\//.test(parsed.pathname))throw new HttpError(502,'Alamat QR tidak valid.');const response=await this.fetch(url,{headers:{Authorization:'Basic '+Buffer.from(this.config.midtransKey+':').toString('base64')},signal:AbortSignal.timeout(10000),redirect:'error'});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw new HttpError(503,'Gambar QR belum tersedia.');const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length>1024*1024)throw new HttpError(502,'Gambar QR terlalu besar.');return {bytes,type:response.headers.get('content-type')};}
}
export function verifiedPayment(data,order){
 required(data&&data.order_id===order.public_id&&data.currency==='IDR','Identitas pembayaran tidak cocok.');
 const amount=Number(data.gross_amount);required(Number.isInteger(amount)&&amount===order.amount,'Nominal pembayaran tidak cocok.');
 required(typeof data.transaction_id==='string'&&data.transaction_id.length<=200,'ID transaksi tidak valid.');
 required(['pending','settlement','expire','deny','cancel','refund','partial_refund'].includes(data.transaction_status),'Status pembayaran belum didukung.');
 if(data.transaction_status==='settlement')required(String(data.status_code)==='200'&&(!data.fraud_status||data.fraud_status==='accept'),'Pembayaran belum terverifikasi.');
 let paidAt=null;if(data.transaction_status==='settlement'){
  const raw=data.settlement_time;const parsed=typeof raw==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)?Date.parse(raw.replace(' ','T')+'+07:00'):Date.now();
  required(Number.isFinite(parsed)&&parsed>=Date.parse(order.created_at)-60000&&parsed<=Date.now()+300000,'Waktu pembayaran tidak valid.');paidAt=new Date(parsed).toISOString();
 }
 return {p_public_id:order.public_id,p_provider_id:data.transaction_id,p_amount:amount,p_status:data.transaction_status,p_paid_at:paidAt};
}
