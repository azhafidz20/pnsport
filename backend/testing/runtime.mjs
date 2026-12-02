// Local tests only. api/index.js never imports this file or exposes fixture endpoints.
import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {dbError,HttpError} from '../src/errors.mjs';
import {MidtransGateway} from '../src/midtrans.mjs';
import {setCookie,cookies} from '../src/supabase.mjs';
const normalize=value=>JSON.parse(JSON.stringify(value));
export class TestRepository{
 constructor(db){this.db=db;}
 async q(sql,args=[]){try{return normalize((await this.db.query(sql,args)).rows);}catch(error){throw dbError(error);}}
 async rpc(name,args){const keys=Object.keys(args);const rows=await this.q('select * from public.'+name+'('+keys.map((k,i)=>k+'=> $'+(i+1)).join(',')+')',Object.values(args));if(name==='take_rate_limit')return rows[0].take_rate_limit;return rows[0];}
 profile(id){return this.q('select * from profiles where id=$1',[id]).then(r=>r[0]);}
 admin(id){return this.q('select 1 from admin_users where user_id=$1',[id]).then(r=>!!r.length);}
 username(name){return this.q('select id from profiles where username=$1',[name]).then(r=>r[0]?.id);}
 async patch(table,id,fields){const keys=Object.keys(fields);return (await this.q('update '+table+' set '+keys.map((key,i)=>key+'=$'+(i+2)).join(',')+' where id=$1 returning *',[id,...Object.values(fields)]))[0];}
 updateName(id,name){return this.patch('profiles',id,{display_name:name});}
 reserveRoute(args){return this.rpc('reserve_route',args);}completeRoute(args){return this.rpc('complete_route',args);}
 route(id,owner){return this.q('select * from routes where id=$1 and owner_id=$2',[id,owner]).then(r=>r[0]);}
 patchRoute(id,fields){return this.patch('routes',id,fields);}
 order(id,owner){return this.q('select * from orders where id=$1'+(owner?' and owner_id=$2':''),owner?[id,owner]:[id]).then(r=>r[0]);}
 orderByRef(ref){return this.q('select * from orders where public_id=$1',[ref]).then(r=>r[0]);}
 beginOrder(args){return this.rpc('begin_order',args);}patchOrder(id,fields){return this.patch('orders',id,fields);}acquire(id,owner,token){return this.rpc('acquire_order',{p_id:id,p_owner:owner,p_token:token});}release(id,token){return this.rpc('release_order',{p_id:id,p_token:token});}
 applyPayment(args){return this.rpc('apply_payment',args);}redeem(args){return this.rpc('redeem_voucher',args);}rate(key,limit,seconds){return this.rpc('take_rate_limit',{p_key:key,p_limit:limit,p_seconds:seconds});}
 async history(owner){const [routes,orders]=await Promise.all([this.q('select * from routes where owner_id=$1 and uploaded_at is not null and history_deleted_at is null order by created_at desc limit 100',[owner]),this.q('select * from orders where owner_id=$1 and history_deleted_at is null order by created_at desc limit 100',[owner])]);return {routes,orders};}
 audit(actor,event,target){return this.q('insert into audit_events(actor_id,event,target_id) values($1,$2,$3)',[actor,event,target]);}
 async adminOrders(search='',page=0){const rows=await this.q('select * from orders where public_id ilike $1 order by created_at desc limit 30 offset $2',['%'+search+'%',page*30]);return Promise.all(rows.map(async r=>({...r,profile:await this.profile(r.owner_id)})));}
 vouchers(){return this.q('select * from vouchers order by created_at desc');}
 async createVoucher(row){const keys=Object.keys(row);return (await this.q('insert into vouchers('+keys.join(',')+') values('+keys.map((_,i)=>'$'+(i+1)).join(',')+') returning *',Object.values(row)))[0];}
 revokeVoucher(id){return this.patch('vouchers',id,{revoked_at:new Date().toISOString()});}
 pendingPayments(){return this.q("select * from orders where charge_attempted_at is not null and status in ('pending','preparing') and history_deleted_at is null order by last_payment_check nulls first limit 20");}
 async cleanupRows(now){return {routes:await this.q("select * from routes where object_path is not null and (file_expires_at<=$1 or history_deleted_at is not null or file_state='invalid') limit 30",[now]),orders:await this.q("select * from orders where object_path is not null and (file_expires_at<=$1 or history_deleted_at is not null or status='refunded') limit 30",[now])};}
 cleanupRates(){return this.q("delete from api_rate_limits where window_start<now()-interval '2 days'");}
}
export async function createTestRuntime(origin='http://127.0.0.1:4173'){
 const db=new PGlite();await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create schema storage;create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}'::jsonb);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema public,auth,storage to anon,authenticated,service_role;grant select,insert,update,delete on storage.objects to anon,authenticated;`);
 await db.exec(await readFile(new URL('../migrations/001_initial.sql',import.meta.url),'utf8'));
 const users=[{id:randomUUID(),email:'tester@example.test',name:'Pelari Uji',username:'tester',isAdmin:true},{id:randomUUID(),email:'other@example.test',name:'Akun Kedua',username:'other',isAdmin:false}];
 for(const u of users)await db.query('insert into auth.users(id,email,raw_user_meta_data) values($1,$2,$3)',[u.id,u.email,{name:u.name,username:u.username}]);await db.query('insert into admin_users(user_id) values($1)',[users[0].id]);
 const repo=new TestRepository(db),objects=new Map(),tokens=new Map(),payments=new Map();
 const config={mode:'sandbox',origin,supabaseUrl:origin,authReady:true,paymentReady:true,rateSecret:'test-only-rate-secret-at-least-32-characters',cronSecret:'test-only-cron-secret-at-least-32-characters',midtransKey:'test-only-server-key',signatureKey:'test-only-server-key',gatewayOrigin:'https://api.sandbox.midtrans.com',supportEmail:''};
 const sign=(kind,bucket,path)=>{const token=randomUUID();tokens.set(token,{kind,bucket,path});return origin+'/__fixtures/'+kind+'/'+token;};
 const storage={
  failPut:false,
  uploadUrl:async path=>sign('upload','pns-gpx',path),
  text:async(bucket,path)=>{const text=objects.get(bucket+':'+path);if(text===undefined)throw new HttpError(410,'File tidak lagi tersedia.');return {text,size:Buffer.byteLength(text)};},
  put:async(bucket,path,text)=>{if(storage.failPut)throw new HttpError(503,'Arsip belum dapat disimpan.');objects.set(bucket+':'+path,text);},
  remove:async(bucket,path)=>{objects.delete(bucket+':'+path);},
  signed:async(bucket,path)=>{if(!objects.has(bucket+':'+path))throw new HttpError(410,'File tidak lagi tersedia.');return sign('file',bucket,path);}
 };
 const nativeGateway=new MidtransGateway(config);
 const gateway={
  status:async ref=>payments.get(ref)||null,
  create:async o=>{const data={order_id:o.public_id,transaction_id:randomUUID(),gross_amount:String(o.amount),currency:'IDR',payment_type:'qris',transaction_status:'pending',status_code:'201',actions:[{name:'generate-qr-code',url:config.gatewayOrigin+'/v2/qris/'+o.id+'/qr-code'}]};payments.set(o.public_id,data);return data;},
  expire:async ref=>{const data=payments.get(ref);if(data&&data.transaction_status==='pending'){data.transaction_status='expire';data.status_code='202';}return data;},
  verifySignature:body=>nativeGateway.verifySignature(body),qrUrl:data=>nativeGateway.qrUrl(data),
  image:async()=>({bytes:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240"><rect width="240" height="240" fill="white"/><rect x="20" y="20" width="65" height="65" fill="#0b2d4a"/><rect x="155" y="20" width="65" height="65" fill="#0b2d4a"/><rect x="20" y="155" width="65" height="65" fill="#0b2d4a"/><text x="18" y="125" fill="#0b2d4a" font-size="18">QR TEST ONLY</text></svg>'),type:'image/svg+xml'})
 };
 const authFactory=(req,res)=>({
  async user(){const id=cookies(req.headers.cookie).find(x=>x.name==='fixture-user')?.value;const u=users.find(u=>u.id===id);if(!u)throw new HttpError(401,'Silakan masuk.');return {...u,name:(await repo.profile(u.id)).display_name};},
  async login(identity){const u=users.find(u=>u.email===identity||u.username===identity);if(!u)throw new HttpError(401,'Login tidak valid.');setCookie(res,'fixture-user',u.id);return u;},
  async register(){return {requiresVerification:true,user:null};},async google(){return origin+'/__fixtures/login';},
  async logout(){setCookie(res,'fixture-user','',{maxAge:0});return {ok:true};},async forgot(){return {message:'Tautan pemulihan uji telah diminta.'};},async password(){return {ok:true};}
 });
 const settle=ref=>{const data=payments.get(ref);if(!data)throw Error('Unknown fixture payment');data.transaction_status='settlement';data.status_code='200';data.fraud_status='accept';return data;};
 const webhook=data=>({...data,signature_key:createHash('sha512').update(data.order_id+data.status_code+data.gross_amount+config.signatureKey).digest('hex')});
 async function fixtureHandler(req,res){
  const url=new URL(req.url,origin),path=url.pathname;res.setHeader('Cache-Control','no-store');
  const send=(type,text)=>{res.setHeader('Content-Type',type);res.end(text);};
  if(path==='/__fixtures/login'){if(url.searchParams.has('user')){const u=users[Number(url.searchParams.get('user'))]||users[0];setCookie(res,'fixture-user',u.id);res.statusCode=303;res.setHeader('Location','/profil.html');return res.end();}return send('text/html','<h1>LOCAL TEST LOGIN</h1><p>Fixture account only. No Google credentials.</p>'+users.map((u,i)=>'<p><a href="?user='+i+'">Masuk sebagai '+u.name+'</a></p>').join(''));}
  if(path==='/__fixtures/checkout')return send('text/html','<h1>LOCAL PAYMENT SIMULATOR</h1><p>No money is transferred.</p>'+[...payments].map(([ref,data])=>'<form method="POST" action="/__fixtures/settle/'+encodeURIComponent(ref)+'"><p>'+ref+' · '+data.transaction_status+'</p><button type="submit">Bayar Pesanan Uji '+ref+'</button></form>').join(''));
  if(path.startsWith('/__fixtures/settle/')&&req.method==='POST'){const data=settle(decodeURIComponent(path.split('/').pop()));const {Service}=await import('../src/service.mjs');await new Service({repo,storage,gateway,config}).webhook(webhook(data));res.statusCode=303;res.setHeader('Location','/__fixtures/checkout');return res.end();}
  const match=path.match(/^\/__fixtures\/(upload|file)\/([^/]+)$/);if(match){const token=tokens.get(match[2]);if(!token||token.kind!==match[1]){res.statusCode=404;return res.end();}if(match[1]==='upload'&&req.method==='PUT'){const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>10485760){res.statusCode=413;return res.end();}chunks.push(chunk);}objects.set(token.bucket+':'+token.path,Buffer.concat(chunks).toString());return send('application/json','{}');}if(match[1]==='file'&&req.method==='GET')return send('application/xml',objects.get(token.bucket+':'+token.path)||'');}
  res.statusCode=404;res.end('Fixture not found');
 }
 return {db,repo,storage,gateway,config,authFactory,objects,tokens,payments,users,settle,webhook,fixtureHandler};
}
