import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createTestRuntime} from '../testing/runtime.mjs';
import {createHandler,safeNext} from '../src/http.mjs';
import {authFor,recoveryProof,recoveryValid} from '../src/supabase.mjs';
import {parseRoute,validateSettings} from '../src/engine.mjs';
let handler;
const server=createServer((req,res)=>handler(req,res));await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin='http://127.0.0.1:'+server.address().port;
const runtime=await createTestRuntime(origin);handler=createHandler(runtime);
const cookie=i=>'fixture-user='+runtime.users[i].id;
async function request(path,{method='GET',body,user=0,headers={},raw=false}={}){
 const response=await fetch(origin+'/api/v1'+path,{method,headers:{Origin:origin,'X-PNS-Client':'1',...(user!==null?{Cookie:cookie(user)}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{}),...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})});return {status:response.status,data:raw?await response.text():await response.json(),response};
}
const gpx=await readFile(new URL('../../tests/route-hills.gpx',import.meta.url),'utf8');
const settings={activityType:'lari',weightKg:70,age:30,sex:'',startUtcMs:Date.now()-10000,avgPaceSecPerKm:445,variancePct:8,splitPct:-10,hrEnabled:true,cadEnabled:true,hrMin:110,hrAvg:158,hrMax:175,hrStart:120,hrWarmupKm:1,hrSplitPct:10,hrPlateauEnabled:false,cadAvg:165,includeDevice:false,runName:'Backend Test',runDesc:'Data sintetis',seed:.42};
async function upload(){const a=await request('/routes/uploads',{method:'POST',body:{filename:'test.gpx',activityType:'lari',size:Buffer.byteLength(gpx)}});assert.equal(a.status,201);const token=a.data.uploadUrl.split('/').pop(),file=runtime.tokens.get(token);runtime.objects.set(file.bucket+':'+file.path,gpx);const b=await request('/routes/'+a.data.id+'/complete',{method:'POST',body:{}});assert.equal(b.status,200);return a.data.id;}
async function order(routeId,key=randomUUID(),opts=settings){return request('/orders',{method:'POST',body:{routeId,settings:opts,amount:1},headers:{'Idempotency-Key':key}});}
test('sessions, CSRF, ownership, server-priced orders and immutable paid exports',async()=>{
 const config=await request('/config',{user:null});assert.equal(config.data.mode,'sandbox');assert(!JSON.stringify(config.data).includes('test-only-server-key'));
 assert.equal((await request('/history',{user:null})).status,401);
 assert.equal((await request('/routes/uploads',{method:'POST',body:{},headers:{Origin:'https://evil.example'}})).status,403);
 assert.equal((await request('/admin/orders',{user:1})).status,403);
 const routeId=await upload(),key=randomUUID(),first=await order(routeId,key);assert.equal(first.status,201);assert.equal(first.data.price,5000);const id=first.data.id;
 const again=await order(routeId,key);assert.equal(again.data.id,id);assert.equal((await order(routeId,key,{...settings,runName:'Changed'})).status,409);
 assert.equal((await request('/orders/'+id,{user:1})).status,404);assert.equal((await request('/downloads/'+id+'/file')).status,410);
 const charge=await request('/orders/'+id+'/qr',{method:'POST',body:{}});assert.equal(charge.status,200);assert(charge.data.qrUrl);
 const unpaid=runtime.payments.get(first.data.reference);const forged={...runtime.webhook(unpaid),transaction_status:'settlement'};
 assert.equal((await request('/payments/midtrans',{method:'POST',body:forged,user:null})).status,200);assert.equal((await runtime.repo.order(id)).status,'pending','A signed pending message cannot be turned into settlement by changing an unsigned field');
 const settled=runtime.settle(first.data.reference);const event=runtime.webhook(settled);assert.equal((await request('/payments/midtrans',{method:'POST',body:{...event,signature_key:'bad'},user:null})).status,403);
 assert.equal((await request('/payments/midtrans',{method:'POST',body:event,user:null})).status,200);
 const snapshot=await runtime.repo.order(id);assert.equal(snapshot.status,'paid');await request('/payments/midtrans',{method:'POST',body:event,user:null});assert.equal((await runtime.repo.order(id)).file_expires_at,snapshot.file_expires_at);
 const link=await request('/downloads/'+id+'/file');assert.equal(link.status,200);assert.equal(link.data.activityType,'lari');// Fixture file bytes are checked directly below.
 const contents=await runtime.storage.text('pns-tcx',snapshot.object_path);assert(contents.text.includes('<Activity Sport="Running">'));assert(!contents.text.includes('<Creator'));assert(contents.text.includes('Data simulasi PNS; bukan rekaman perangkat nyata.'));
 await request('/routes/'+routeId,{method:'DELETE'});assert.equal((await request('/routes/'+routeId+'/file')).status,404);assert.equal((await request('/downloads/'+id+'/file')).status,200,'Deleting GPX history must not remove the paid TCX snapshot');
 await runtime.repo.patchOrder(id,{file_expires_at:new Date(Date.now()-1).toISOString()});assert.equal((await request('/downloads/'+id+'/file')).status,410);assert((await request('/history')).data.downloads.some(x=>x.id===id));
});
test('vouchers, paid-QR race, failed artifact creation and cleanup authorization',async()=>{
 const routeId=await upload(),created=await order(routeId);const id=created.data.id;
 const issue=await request('/admin/vouchers',{method:'POST',body:{maxUses:1,perUserLimit:1,expiresAt:new Date(Date.now()+86400000).toISOString()}});assert.equal(issue.status,201);assert(issue.data.code.startsWith('PNS-'));
 const used=await request('/orders/'+id+'/voucher',{method:'POST',body:{code:issue.data.code}});assert.equal(used.status,200);assert.equal(used.data.status,'paid');assert.equal(used.data.method,'voucher');
 const id2=(await order(routeId)).data.id;assert.equal((await request('/orders/'+id2+'/voucher',{method:'POST',body:{code:issue.data.code}})).status,400);
 const q=await request('/orders/'+id2+'/qr',{method:'POST',body:{}});runtime.settle(q.data.reference);
 const v2=await request('/admin/vouchers',{method:'POST',body:{maxUses:1,perUserLimit:1,expiresAt:new Date(Date.now()+86400000).toISOString()}});
 const race=await request('/orders/'+id2+'/voucher',{method:'POST',body:{code:v2.data.code}});assert.equal(race.data.method,'qris');assert.equal((await runtime.repo.vouchers()).find(v=>v.id===v2.data.id).uses,0,'A settled QR must not consume a voucher');
 runtime.storage.failPut=true;const fail=await order(routeId);assert.equal(fail.status,503);runtime.storage.failPut=false;assert((await runtime.repo.history(runtime.users[0].id)).orders.some(o=>o.status==='failed'));
 assert.equal((await request('/jobs/cleanup',{user:null})).status,403);assert.equal((await request('/jobs/cleanup',{user:null,headers:{Authorization:'Bearer '+runtime.config.cronSecret}})).status,200);
 assert.equal((await request('/admin/vouchers/'+v2.data.id+'/revoke',{method:'POST',body:{}})).status,200);
});
test('real SDK OAuth PKCE cookies, reset proof, input validation and safe redirects',async()=>{
 for(const url of ['https://evil.example','//evil.example','javascript:alert(1)','/admin.html/../other'])assert.equal(safeNext(url),'/pelayanan.html');assert.equal(safeNext('/pelayanan.html?olahraga=jalan'),'/pelayanan.html?olahraga=jalan');
 const config={...runtime.config,origin:'https://pns.example',supabaseUrl:'https://testproject.supabase.co',anonKey:'test-only-public-key'};const headers=new Map();const response={getHeader:key=>headers.get(key),setHeader:(key,value)=>headers.set(key,value)};
 const auth=authFor({headers:{}},response,config,runtime.repo,{});const url=new URL(await auth.google());assert.equal(url.origin,config.supabaseUrl);assert.equal(url.searchParams.get('provider'),'google');assert(url.searchParams.has('code_challenge'));const set=headers.get('Set-Cookie');assert(set.length&&set.every(c=>c.includes('HttpOnly')&&c.includes('Secure')&&c.includes('SameSite=Lax')));
 const proof=recoveryProof(config,runtime.users[0].id);assert(recoveryValid(config,proof,runtime.users[0].id));assert(!recoveryValid(config,proof+'x',runtime.users[0].id));assert(!recoveryValid(config,proof,runtime.users[1].id));
 assert.throws(()=>parseRoute('<!DOCTYPE gpx [<!ENTITY bad SYSTEM "file:///etc/passwd">]><gpx/>'),/DTD/);assert.throws(()=>parseRoute('<gpx><trk></gpx>'),/XML/);const route=parseRoute(gpx);assert.throws(()=>validateSettings({...settings,seed:NaN},route,'lari'));assert.throws(()=>validateSettings({...settings,activityType:'sepeda'},route,'lari'));assert.throws(()=>validateSettings({...settings,avgPaceSecPerKm:1},route,'lari'));
});
test.after(async()=>{await new Promise(resolve=>server.close(resolve));await runtime.db.close();});
