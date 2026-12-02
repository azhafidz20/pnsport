import {createClient} from '@supabase/supabase-js';
import {createServerClient} from '@supabase/ssr';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {HttpError,required} from './errors.mjs';
export function cookies(header=''){return header.split(';').flatMap(part=>{const i=part.indexOf('=');if(i<1)return [];try{return [{name:part.slice(0,i).trim(),value:decodeURIComponent(part.slice(i+1).trim())}];}catch{return [];}});}
export function setCookie(res,name,value,options={}){
 const parts=[`${name}=${encodeURIComponent(value)}`,'Path=/','HttpOnly','SameSite=Lax'];if(options.secure)parts.push('Secure');
 if(options.maxAge!==undefined)parts.push('Max-Age='+Math.floor(options.maxAge));if(options.expires)parts.push('Expires='+new Date(options.expires).toUTCString());
 const current=res.getHeader('Set-Cookie')||[];res.setHeader('Set-Cookie',[...(Array.isArray(current)?current:[current]),parts.join('; ')]);
}
export function adminClient(c){return createClient(c.supabaseUrl,c.serviceKey,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(...args)=>fetch(args[0],{...args[1],signal:AbortSignal.timeout(15000)})}});}
export function publicUser(user,profile,isAdmin=false){return {id:user.id,name:profile.display_name,username:profile.username,email:user.email,isAdmin};}
export function recoveryProof(c,userId){const value=Buffer.from(JSON.stringify({id:userId,until:Date.now()+15*60000})).toString('base64url');return value+'.'+createHmac('sha256',c.rateSecret).update(value).digest('hex');}
export function recoveryValid(c,value,id){try{if(typeof value!=='string'||!/^[-_A-Za-z0-9]+\.[a-f0-9]{64}$/.test(value))return false;const [body,signature]=value.split('.');const expected=createHmac('sha256',c.rateSecret).update(body).digest();const got=Buffer.from(signature,'hex');if(got.length!==expected.length||!timingSafeEqual(got,expected))return false;const data=JSON.parse(Buffer.from(body,'base64url'));return data.id===id&&data.until>Date.now();}catch{return false;}}
export function authFor(req,res,c,repo,admin){
 const incoming=cookies(req.headers.cookie),secure=c.origin.startsWith('https:');
 const client=createServerClient(c.supabaseUrl,c.anonKey,{cookies:{getAll:()=>incoming,setAll:values=>{for(const {name,value,options}of values){const existing=incoming.find(x=>x.name===name);if(existing)existing.value=value;else incoming.push({name,value});setCookie(res,name,value,{...options,secure});}}},cookieOptions:{httpOnly:true,secure,sameSite:'lax',path:'/'},auth:{flowType:'pkce',autoRefreshToken:false,detectSessionInUrl:false}});
 const checked=async()=>{const {data,error}=await client.auth.getUser();if(error||!data.user)throw new HttpError(401,'Silakan masuk untuk melanjutkan.','unauthorized');return data.user;};
 return {
  async user(){const u=await checked();return publicUser(u,await repo.profile(u.id),await repo.admin(u.id));},
  async login(identity,password){
   required(typeof identity==='string'&&identity.length<=254&&typeof password==='string'&&password.length<=128,'Isi username/email dan password.');
   let email=identity.trim().toLowerCase();if(!email.includes('@')){const id=await repo.username(email);const result=id?await admin.auth.admin.getUserById(id):null;email=result?.data?.user?.email||'unknown-user@invalid.invalid';}
   const {error}=await client.auth.signInWithPassword({email,password});if(error)throw new HttpError(401,'Username/email atau password belum cocok. Jika baru daftar, periksa verifikasi email.','invalid_login');return this.user();
  },
  async register({name,username,email,password}){
   required(typeof name==='string'&&name.trim().length>0&&name.trim().length<=60,'Nama harus 1–60 karakter.');required(typeof username==='string'&&/^[a-z0-9][a-z0-9_.-]{2,23}$/.test(username),'Username harus 3–24 karakter.');required(typeof email==='string'&&email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email),'Email tidak valid.');required(typeof password==='string'&&password.length>=10&&password.length<=128,'Password harus 10–128 karakter.');
   const {data,error}=await client.auth.signUp({email:email.toLowerCase(),password,options:{data:{name:name.trim(),username},emailRedirectTo:c.origin+'/api/v1/auth/callback'}});
   if(error)throw new HttpError(400,'Pendaftaran belum berhasil. Coba username lain atau gunakan masuk/lupa password.');
   return {requiresVerification:!data.session,user:data.session?await this.user():null};
  },
  async google(){const {data,error}=await client.auth.signInWithOAuth({provider:'google',options:{redirectTo:c.origin+'/api/v1/auth/callback',skipBrowserRedirect:true}});if(error||!data.url)throw new HttpError(503,'Login Google belum tersedia.');return data.url;},
  async callback(code){required(typeof code==='string'&&code.length<=4096,'Tautan masuk tidak valid.');const {error}=await client.auth.exchangeCodeForSession(code);if(error)throw new HttpError(400,'Tautan masuk sudah kedaluwarsa atau dibuka di browser berbeda. Ulangi masuk.');return this.user();},
  async confirm(hash,type){required(typeof hash==='string'&&hash.length<=4096&&['email','recovery','signup'].includes(type),'Tautan verifikasi tidak valid.');const {error}=await client.auth.verifyOtp({token_hash:hash,type});if(error)throw new HttpError(400,'Tautan verifikasi tidak valid atau kedaluwarsa.');const u=await this.user();if(type==='recovery')setCookie(res,'pns-recovery',recoveryProof(c,u.id),{secure,maxAge:900});return u;},
  async forgot(email){required(typeof email==='string'&&email.length<=254&&email.includes('@'),'Isi email akunmu.');await client.auth.resetPasswordForEmail(email,{redirectTo:c.origin+'/api/v1/auth/callback?recovery=1'});return {message:'Jika email terdaftar, tautan pemulihan akan dikirim. Periksa juga folder spam.'};},
  async password(current,password){
   const u=await checked();required(typeof password==='string'&&password.length>=10&&password.length<=128,'Password baru harus 10–128 karakter.');
   const proof=incoming.find(x=>x.name==='pns-recovery')?.value;
   if(!recoveryValid(c,proof||'',u.id)){
    required(typeof current==='string'&&current.length>0&&current.length<=128,'Isi password saat ini atau gunakan tautan lupa password.');
    const verifier=createClient(c.supabaseUrl,c.anonKey,{auth:{persistSession:false,autoRefreshToken:false}});const {error}=await verifier.auth.signInWithPassword({email:u.email,password:current});if(error)throw new HttpError(400,'Password saat ini belum cocok.');await verifier.auth.signOut({scope:'local'});
   }
   const {error}=await client.auth.updateUser({password});if(error)throw new HttpError(400,'Password belum dapat diperbarui. Gunakan tautan pemulihan baru.');setCookie(res,'pns-recovery','',{secure,maxAge:0});return {ok:true};
  },
  async logout(){await client.auth.signOut({scope:'local'});setCookie(res,'pns-recovery','',{secure,maxAge:0});return {ok:true};}
 };
}
export class SupabaseStorage{
 constructor(client){this.client=client;}
 async uploadUrl(path){const {data,error}=await this.client.storage.from('pns-gpx').createSignedUploadUrl(path,{upsert:false});if(error)throw new HttpError(503,'Unggahan belum dapat disiapkan.');return data.signedUrl;}
 async text(bucket,path){const {data,error}=await this.client.storage.from(bucket).download(path);if(error)throw new HttpError(410,'File tidak lagi tersedia.');return {text:await data.text(),size:data.size};}
 async put(bucket,path,text){const {error}=await this.client.storage.from(bucket).upload(path,text,{contentType:'application/xml',upsert:true});if(error)throw new HttpError(503,'Arsip belum dapat disimpan. Pembayaran belum diproses.');}
 async remove(bucket,path){if(!path)return;const {error}=await this.client.storage.from(bucket).remove([path]);if(error)throw new HttpError(503,'Penghapusan file belum selesai. Coba lagi.');}
 async signed(bucket,path,seconds,filename){const {data,error}=await this.client.storage.from(bucket).createSignedUrl(path,seconds,{download:filename});if(error)throw new HttpError(410,'File tidak lagi tersedia.');return data.signedUrl;}
}
