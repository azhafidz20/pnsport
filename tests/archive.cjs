const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const {webcrypto}=require('node:crypto'),{IDBFactory,IDBKeyRange}=require('fake-indexeddb');
const local=new Map(),session=new Map();let clock=Date.parse('2026-11-30T03:00:00Z'),failWrites=false;
class ClockDate extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
const storage=(map,fail=false)=>({getItem:k=>map.get(k)||null,setItem(k,v){if(fail&&failWrites)throw Error('quota');map.set(k,String(v));},removeItem:k=>map.delete(k)});
const context={window:{indexedDB:new IDBFactory(),addEventListener(){}},IDBKeyRange,document:{documentElement:{hasAttribute(){return false;}},addEventListener(){}},location:{search:'',pathname:'/login.html',replace(){throw Error('Unexpected redirect');}},localStorage:storage(local,true),sessionStorage:storage(session),crypto:webcrypto,Date:ClockDate,TextEncoder,Uint8Array,URLSearchParams,structuredClone,Intl,console};
vm.createContext(context);for(const name of ['archive','portal-demo'])vm.runInContext(fs.readFileSync('dist/'+name+'.js','utf8'),context);
const api=context.window.PNSPortal,archive=context.window.PNSArchive;
const meta={filename:'Synthetic.tcx',name:'Synthetic archive test',distance:5000,pace:420,duration:2100,routeName:'route.gpx'};
const gpx='<gpx><trk><name>Rute café &amp; uji</name><trkseg><trkpt lat="-6" lon="106"/></trkseg></trk></gpx>';
const tcx='<TrainingCenterDatabase><Notes>Data simulasi PNS; bukan rekaman perangkat nyata.</Notes></TrainingCenterDatabase>';
(async()=>{
 await api.ready;await api.login('pelari','PnsDemo123!');const owner=api.user().id;
 const routeMeta={filename:'route.gpx',distance:5000,points:200};
 const id=await api.saveRoute(routeMeta,gpx),first=api.history().routes[0];
 assert.equal(first.fileExpiresAt,'2026-12-30T03:00:00.000Z');assert.equal((await api.historyFile('route',id)).text,gpx);
 clock+=86400000;assert.equal(await api.saveRoute(routeMeta,gpx),id);assert.equal(api.history().routes[0].fileExpiresAt,first.fileExpiresAt);
 const different=await api.saveRoute(routeMeta,gpx+'\n');assert.notEqual(different,id,'Same filename/stats with different content must not collide');
 const concurrent=await Promise.all([api.saveRoute({...routeMeta,filename:'concurrent.gpx'},gpx),api.saveRoute({...routeMeta,filename:'concurrent.gpx'},gpx)]);assert.equal(concurrent[0],concurrent[1]);assert.equal((await archive.list(owner)).filter(f=>f.kind==='route').length,3);
 const legacy=await api.saveRoute({...routeMeta,filename:'old.gpx'});await assert.rejects(api.historyFile('route',legacy),/riwayat lama/);
 assert.equal(api.routeExpiry(Date.parse('2027-01-31T23:45:00Z')),Date.parse('2027-02-28T23:45:00Z'));
 assert.equal(api.routeExpiry(Date.parse('2028-01-31T23:45:00Z')),Date.parse('2028-02-29T23:45:00Z'));
 assert.equal(api.routeExpiry(Date.parse('2026-12-31T23:45:00Z')),Date.parse('2027-01-31T23:45:00Z'));
 let order=api.createCheckout(meta);await assert.rejects(api.checkoutWithFile(order.id,'voucher','WRONG',tcx),/belum valid/);assert.equal(await archive.get(owner,'download',order.id),null);api.cancelCheckout(order.id);
 order=api.createCheckout(meta);failWrites=true;await assert.rejects(api.checkoutWithFile(order.id,'voucher','PNSCOBA5000',tcx),/belum tersimpan/);failWrites=false;assert.equal(await archive.get(owner,'download',order.id),null);assert.equal(api.history().downloads.length,0);
 const receipt=await api.checkoutWithFile(order.id,'voucher','PNSCOBA5000',tcx);assert.equal(Date.parse(receipt.fileExpiresAt)-Date.parse(receipt.paidAt),86400000);
 const before=JSON.stringify(api.history());assert.equal((await api.historyFile('download',receipt.id)).text,tcx);assert.equal((await api.historyFile('download',receipt.id)).text,tcx);assert.equal(JSON.stringify(api.history()),before,'Redownload must not create orders, charge or extend expiry');
 assert(!local.get('pns-demo-portal-v1').includes(tcx));assert(!local.get('pns-demo-portal-v1').includes(gpx));
 order=api.createCheckout(meta);const realArchive=context.window.PNSArchive;context.window.PNSArchive={...realArchive,put:async()=>{throw Error('Arsip penuh');}};
 await assert.rejects(api.checkoutWithFile(order.id,'voucher','PNSSAHABAT',tcx),/penuh/);context.window.PNSArchive=realArchive;
 const paid=await api.checkoutWithFile(order.id,'voucher','PNSSAHABAT',tcx);assert.equal((await api.historyFile('download',paid.id)).text,tcx);
 order=api.createCheckout(meta);const twins=await Promise.allSettled([api.checkoutWithFile(order.id,'qr-demo','',tcx),api.checkoutWithFile(order.id,'qr-demo','',tcx)]);assert.equal(twins.filter(r=>r.status==='fulfilled').length,1);assert.equal(api.history().downloads.length,3);
 await api.login('sahabat','PnsDemo456!');await assert.rejects(api.historyFile('download',receipt.id),/akun ini/);await assert.rejects(api.historyFile('route',id),/akun ini/);await assert.rejects(api.deleteHistory('route',id),/akun ini/);assert.equal(api.history().routes.length,0);
 await api.login('pelari','PnsDemo123!');
 // A canceled checkout or account switch during the asynchronous file write cannot consume payment.
 for(const mode of ['cancel','switch']){
  order=api.createCheckout(meta);let release,started;const writing=new Promise(resolve=>{started=resolve;});
  context.window.PNSArchive={...realArchive,put:async values=>{await realArchive.put(values);started();await new Promise(resolve=>{release=resolve;});}};
  const result=api.checkoutWithFile(order.id,'qr-demo','',tcx);await writing;
  if(mode==='cancel')api.cancelCheckout(order.id);else await api.login('sahabat','PnsDemo456!');
  release();await assert.rejects(result,/dibatalkan|Sesi akun/);context.window.PNSArchive=realArchive;assert.equal(await archive.get(owner,'download',order.id),null);await api.login('pelari','PnsDemo123!');
 }
 assert.equal(api.history().downloads.length,3);
 // Delete archive bytes and metadata together; other histories and voucher usage remain independent.
 await api.deleteHistory('download',paid.id);assert(!api.history().downloads.some(r=>r.id===paid.id));assert.equal(await archive.get(owner,'download',paid.id),null);assert(await api.historyFile('route',id));
 await api.deleteHistory('route',different);assert(!api.history().routes.some(r=>r.id===different));assert.equal(await archive.get(owner,'route',different),null);assert(await api.historyFile('download',receipt.id));
 order=api.createCheckout(meta);await assert.rejects(api.checkoutWithFile(order.id,'voucher','PNSSAHABAT',tcx),/sudah dipakai/);api.cancelCheckout(order.id);
 clock=Date.parse(receipt.fileExpiresAt)-1;assert(await api.historyFile('download',receipt.id));clock++;await assert.rejects(api.historyFile('download',receipt.id),/Masa simpan/);assert.equal(await archive.get(owner,'download',receipt.id),null);assert(api.history().downloads.some(r=>r.id===receipt.id));assert(await api.historyFile('route',id));
 clock=Date.parse(first.fileExpiresAt)-1;assert(await api.historyFile('route',id));clock++;await archive.cleanup();await assert.rejects(api.historyFile('route',id),/Masa simpan/);assert.equal(await archive.get(owner,'route',id),null);assert(api.history().routes.some(r=>r.id===id));
 // Re-uploading an expired GPX starts a new retention period and preserves its old summary.
 const replacement=await api.saveRoute(routeMeta,gpx);assert.notEqual(replacement,id);assert(api.history().routes.some(r=>r.id===id));assert(await api.historyFile('route',replacement));
 // Reloaded code shares the same actual IndexedDB state, not an in-memory file map.
 const context2={...context,window:{indexedDB:context.window.indexedDB,addEventListener(){}}};vm.createContext(context2);for(const name of ['archive','portal-demo'])vm.runInContext(fs.readFileSync('dist/'+name+'.js','utf8'),context2);await context2.window.PNSPortal.ready;
 assert.equal((await context2.window.PNSPortal.historyFile('route',replacement)).text,gpx);
 for(const activityType of ['jalan','sepeda']){
  const routeId=await api.saveRoute({...routeMeta,activityType},gpx);assert.notEqual(routeId,replacement);assert.equal((await api.historyFile('route',routeId)).activityType,activityType);
  const item=api.createCheckout({...meta,activityType});const result=await api.checkoutWithFile(item.id,'qr-demo','',tcx);assert.equal(result.activityType,activityType);assert.equal((await api.historyFile('download',result.id)).activityType,activityType);
 }
 assert.throws(()=>api.createCheckout({...meta,activityType:'__proto__'}),/Jenis aktivitas/);await assert.rejects(api.saveRoute({...routeMeta,activityType:'swim'},gpx),/Jenis aktivitas/);
 const countBefore=(await archive.list(owner)).length;failWrites=true;await assert.rejects(api.saveRoute({...routeMeta,filename:'quota.gpx'},gpx),/belum tersimpan/);failWrites=false;assert.equal((await archive.list(owner)).length,countBefore,'Failed metadata writes must not leave archived GPX files');
 for(let i=0;i<101;i++)await api.saveRoute({...routeMeta,filename:'bounded-'+i+'.gpx'},gpx);
 assert.equal(api.history().routes.length,100);assert.equal((await archive.list(owner)).filter(f=>f.kind==='route').length,100,'Evicted route summaries must release their archived bytes');
 for(let i=0;i<101;i++){const item=api.createCheckout({...meta,name:'Bounded '+i});await api.checkoutWithFile(item.id,'qr-demo','',tcx);}
 assert.equal(api.history().downloads.length,100);assert.equal((await archive.list(owner)).filter(f=>f.kind==='download').length,100,'Evicted downloads must release their archived bytes');
 console.log('PASS: real IndexedDB archive, exact TCX snapshots, free repeat downloads, calendar-month GPX reuse, deduplication, legacy histories, cross-account isolation, deletion, byte cleanup and persistence across reloads.');
 console.log('PASS: exact expiry boundaries, retained summaries, unchanged deadlines, quota/write rollback without voucher loss, concurrent/canceled checkouts, session switching and bounded file storage.');
})().catch(error=>{console.error(error);process.exitCode=1;});
