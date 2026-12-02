import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';
import {readConfig,publicConfig} from './config.mjs';
import {HttpError,required,uuid} from './errors.mjs';
import {adminClient,authFor,cookies,setCookie,recoveryValid} from './supabase.mjs';
import {SupabaseRepository} from './repository.mjs';
import {SupabaseStorage} from './supabase.mjs';
import {MidtransGateway} from './midtrans.mjs';
import {Service,orderView} from './service.mjs';
import {parseRoute,validateSettings,createArtifact} from './engine.mjs';
const noStore=res=>{res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Pragma','no-cache');res.setHeader('X-Content-Type-Options','nosniff');};
function json(res,status,body){noStore(res);res.statusCode=status;res.setHeader('Content-Type','application/json; charset=utf-8');res.end(JSON.stringify(body));}
function redirect(res,url){noStore(res);res.statusCode=303;res.setHeader('Location',url);res.end();}
export function safeNext(value){try{const url=new URL(value||'/pelayanan.html','https://pns.invalid');if(url.origin!=='https://pns.invalid'||!['/pelayanan.html','/profil.html','/admin.html'].includes(url.pathname))return '/pelayanan.html';const query=new URLSearchParams();if(['lari','jalan','sepeda'].includes(url.searchParams.get('olahraga')))query.set('olahraga',url.searchParams.get('olahraga'));return url.pathname+(query.size?'?'+query:'');}catch{return '/pelayanan.html';}}
async function body(req,limit=131072){
 required(String(req.headers['content-type']||'').split(';')[0].trim()==='application/json','Gunakan JSON untuk permintaan ini.');
 if(req.body!==undefined){const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);if(Buffer.byteLength(raw)>limit)throw new HttpError(413,'Permintaan terlalu besar.');try{return JSON.parse(raw);}catch{throw new HttpError(400,'JSON tidak valid.');}}
 let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>limit)throw new HttpError(413,'Permintaan terlalu besar.');chunks.push(chunk);}try{return JSON.parse(Buffer.concat(chunks).toString());}catch{throw new HttpError(400,'JSON tidak valid.');}
}
function csrf(req,c){if(req.headers.origin!==c.origin||req.headers['x-pns-client']!=='1')throw new HttpError(403,'Asal permintaan tidak diizinkan.');}
function sameSecret(got,want){const a=Buffer.from(got||''),b=Buffer.from(want||'');return b.length>=32&&a.length===b.length&&timingSafeEqual(a,b);}
const demoLimits=new Map();
export function createHandler(dependencies={}){
 let cached;
 return async function handler(req,res){
  const requestId=randomUUID();noStore(res);res.setHeader('X-Request-Id',requestId);
  try{
   const c=dependencies.config||readConfig();const url=new URL(req.url,c.origin);const path='/'+(url.searchParams.get('route')||url.pathname.replace(/^\/api\/?/,'')).replace(/^\//,'');const method=req.method;
   if(method==='GET'&&['/v1/config','/v1/health'].includes(path))return json(res,200,{...publicConfig(c),codeReady:true});
   if(method==='POST'&&path==='/v1/demo/export'){
    if(c.mode!=='demo')throw new HttpError(404,'Layanan tidak ditemukan.');csrf(req,c);
    const key=req.socket?.remoteAddress||'demo',previous=demoLimits.get(key)||{at:Date.now(),hits:0};if(Date.now()-previous.at>3600000){previous.at=Date.now();previous.hits=0;}if(++previous.hits>30)throw new HttpError(429,'Batas ekspor demo tercapai. Coba lagi nanti.');demoLimits.set(key,previous);if(demoLimits.size>5000)demoLimits.clear();
    const data=await body(req,2*1024*1024),route=parseRoute(data.gpxText),s=validateSettings(data.settings,route,data.settings?.activityType),artifact=createArtifact(route,s);required(Buffer.byteLength(artifact.text)<=3*1024*1024,'File terlalu besar untuk demo. Gunakan rute lebih pendek.');return json(res,200,{text:artifact.text});
   }
   if(c.mode==='demo'||!c.authReady)throw new HttpError(503,'Backend akun belum diaktifkan.','backend_not_configured');
   let runtime=dependencies;
   if(!runtime.repo){if(!cached){const admin=adminClient(c),repo=new SupabaseRepository(admin),storage=new SupabaseStorage(admin),gateway=new MidtransGateway(c);cached={admin,repo,storage,gateway,service:new Service({repo,storage,gateway,config:c})};}runtime=cached;}
   const {repo,storage,gateway}=runtime,service=runtime.service||new Service({repo,storage,gateway,config:c});
   if(method==='POST'&&path==='/v1/payments/midtrans'){const data=await body(req,32768);return json(res,200,await service.webhook(data));}
   if(method==='GET'&&path==='/v1/jobs/cleanup'){if(c.cronSecret.length<32||!sameSecret(req.headers.authorization,'Bearer '+c.cronSecret))throw new HttpError(403,'Tidak diizinkan.');return json(res,200,await service.cleanup());}
   if(['POST','PUT','PATCH','DELETE'].includes(method))csrf(req,c);
   const ip=process.env.VERCEL?String(req.headers['x-forwarded-for']||'').split(',')[0]:req.socket?.remoteAddress||'local';
   const rate=async(subject,limit=60,seconds=60)=>{const key=createHmac('sha256',c.rateSecret).update(subject).digest('hex');if(!await repo.rate(key,limit,seconds))throw new HttpError(429,'Terlalu banyak permintaan. Coba lagi sebentar.');};
   const auth=runtime.authFactory?runtime.authFactory(req,res):authFor(req,res,c,repo,runtime.admin);
   if(path.startsWith('/v1/auth/')){
    await rate('auth-ip:'+ip,30,600);
    if(method==='GET'&&path==='/v1/auth/session'){try{const user=await auth.user();const proof=cookies(req.headers.cookie).find(x=>x.name==='pns-recovery')?.value;return json(res,200,{user,recoveryReady:recoveryValid(c,proof||'',user.id)});}catch(e){if(e.status===401)return json(res,200,{user:null});throw e;}}
    if(method==='POST'&&path==='/v1/auth/login'){const d=await body(req);await rate('identity:'+String(d.identity).trim().toLowerCase(),15,600);return json(res,200,{user:await auth.login(d.identity,d.password)});}
    if(method==='POST'&&path==='/v1/auth/register')return json(res,200,await auth.register(await body(req)));
    if(method==='POST'&&path==='/v1/auth/forgot'){const d=await body(req);await rate('email:'+String(d.email).toLowerCase(),5,3600);return json(res,200,await auth.forgot(d.email));}
    if(method==='POST'&&path==='/v1/auth/password'){const d=await body(req);return json(res,200,await auth.password(d.current,d.password));}
    if(method==='POST'&&path==='/v1/auth/logout')return json(res,200,await auth.logout());
    if(method==='GET'&&path==='/v1/auth/google'){setCookie(res,'pns-next',safeNext(url.searchParams.get('next')),{secure:c.origin.startsWith('https:'),maxAge:600});return redirect(res,await auth.google());}
    if(method==='GET'&&path==='/v1/auth/callback'){
     if(url.searchParams.get('error'))return redirect(res,'/login.html?error=oauth');await auth.callback(url.searchParams.get('code'));const next=cookies(req.headers.cookie).find(x=>x.name==='pns-next')?.value;setCookie(res,'pns-next','',{secure:c.origin.startsWith('https:'),maxAge:0});return redirect(res,safeNext(next));
    }
    if(method==='GET'&&path==='/v1/auth/confirm'){const type=url.searchParams.get('type');await auth.confirm(url.searchParams.get('token_hash'),type);return redirect(res,type==='recovery'?'/reset.html':'/profil.html');}
    throw new HttpError(404,'Layanan akun tidak ditemukan.');
   }
   const user=await auth.user();await rate('user:'+user.id,90,60);
   if(method==='PATCH'&&path==='/v1/profile'){const d=await body(req);required(typeof d.name==='string'&&d.name.trim().length>0&&d.name.trim().length<=60,'Nama harus 1–60 karakter.');await repo.updateName(user.id,d.name.trim());return json(res,200,{user:await auth.user()});}
   if(method==='GET'&&path==='/v1/history')return json(res,200,await service.history(user.id));
   if(method==='POST'&&path==='/v1/routes/uploads'){await rate('upload:'+user.id,30,3600);return json(res,201,await service.upload(user.id,await body(req)));}
   let match;
   if(method==='POST'&&(match=path.match(/^\/v1\/routes\/([^/]+)\/complete$/)))return json(res,200,await service.completeRoute(user.id,match[1]));
   if(method==='GET'&&(match=path.match(/^\/v1\/(routes|downloads)\/([^/]+)\/file$/)))return json(res,200,await service.file(user.id,match[1]==='routes'?'route':'download',match[2]));
   if(method==='DELETE'&&(match=path.match(/^\/v1\/(routes|downloads)\/([^/]+)$/)))return json(res,200,await service.deleteHistory(user.id,match[1]==='routes'?'route':'download',match[2]));
   if(method==='POST'&&path==='/v1/orders')return json(res,201,await service.createOrder(user.id,await body(req),req.headers['idempotency-key']));
   if(method==='GET'&&(match=path.match(/^\/v1\/orders\/([^/]+)$/)))return json(res,200,await service.status(user.id,match[1]));
   if(method==='POST'&&(match=path.match(/^\/v1\/orders\/([^/]+)\/qr$/)))return json(res,200,await service.qr(user.id,match[1]));
   if(method==='GET'&&(match=path.match(/^\/v1\/orders\/([^/]+)\/qr-image$/))){const image=await service.qrImage(user.id,match[1]);res.setHeader('Content-Type',image.type);res.statusCode=200;return res.end(image.bytes);}
   if(method==='POST'&&(match=path.match(/^\/v1\/orders\/([^/]+)\/voucher$/))){const d=await body(req);return json(res,200,await service.voucher(user.id,match[1],d.code));}
   if(method==='POST'&&(match=path.match(/^\/v1\/orders\/([^/]+)\/cancel$/)))return json(res,200,await service.cancel(user.id,match[1]));
   if(path.startsWith('/v1/admin/')){
    if(!user.isAdmin)throw new HttpError(403,'Akses admin diperlukan.');await rate('admin:'+user.id,60,60);
    if(method==='GET'&&path==='/v1/admin/orders'){const page=Number(url.searchParams.get('page')||0);required(Number.isInteger(page)&&page>=0&&page<=10000,'Halaman tidak valid.');return json(res,200,{orders:(await repo.adminOrders((url.searchParams.get('q')||'').slice(0,64),page)).map(o=>({...orderView(o),customer:o.profile,reviewReason:o.review_reason}))});}
    if(method==='POST'&&(match=path.match(/^\/v1\/admin\/orders\/([^/]+)\/sync$/))){const o=await repo.order(uuid(match[1]));if(!o)throw new HttpError(404,'Pesanan tidak ditemukan.');const result=await service.reconcile(o,{force:!!o.charge_attempted_at});await repo.audit(user.id,'payment.synced',o.id);return json(res,200,orderView(result));}
    if(method==='GET'&&path==='/v1/admin/vouchers')return json(res,200,{vouchers:await repo.vouchers()});
    if(method==='POST'&&path==='/v1/admin/vouchers')return json(res,201,await service.createVoucher(user.id,await body(req)));
    if(method==='POST'&&(match=path.match(/^\/v1\/admin\/vouchers\/([^/]+)\/revoke$/))){await repo.revokeVoucher(uuid(match[1]));await repo.audit(user.id,'voucher.revoked',match[1]);return json(res,200,{ok:true});}
    if(method==='POST'&&path==='/v1/admin/cleanup'){await repo.audit(user.id,'cleanup.requested',null);return json(res,200,await service.cleanup());}
   }
   throw new HttpError(404,'Layanan tidak ditemukan.');
  }catch(error){
   const status=error instanceof HttpError?error.status:503;const message=error instanceof HttpError?error.message:'Layanan belum dapat memproses permintaan. Coba lagi sebentar.';
   if(status>=500)console.error(JSON.stringify({event:'request.failed',requestId,code:error.code||'internal_error'}));
   if(!res.headersSent)json(res,status,{error:message,code:error.code||'request_failed',requestId});else res.end();
  }
 };
}
