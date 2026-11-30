const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={document:{getElementById(){return{addEventListener(){}}},addEventListener(){}},window:{addEventListener(){}},console,Math,Date,Float64Array,setTimeout,clearTimeout};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/app.js','utf8'),c);
const catalog=vm.runInContext('DEVICE_PROFILES',c);
assert.equal(catalog.length,31);assert.equal(new Set(catalog.map(p=>p.id)).size,31);assert.equal(catalog.filter(p=>p.brand==='amazfit').length,11);assert.equal(catalog.filter(p=>p.brand==='garmin').length,9);assert.equal(catalog.filter(p=>p.brand==='coros').length,11);
const garminIds={'garmin-fr55':3869,'garmin-fr165':4432,'garmin-fr255':3992,'garmin-fr265':4257,'garmin-fr955':4024,'garmin-fr965':4315,'garmin-fenix-7':3906,'garmin-fenix-8':4536,'garmin-enduro-3':4575};
const opts={weightKg:70,age:30,sex:'',startUtcMs:Date.UTC(2026,10,30,0,30),avgPaceSecPerKm:420,variancePct:8,splitPct:-10,hrEnabled:true,cadEnabled:true,hrMin:110,hrAvg:158,hrMax:175,hrStart:120,hrWarmupKm:1,hrSplitPct:10,cadAvg:165,seed:.42,runName:'Uji <Perangkat>',runDesc:'Data & sintetis'};
const route={totalDist:1000,allPts:[{lat:-6.2,lon:106.8,ele:10,cumDist:0,segmentIndex:0},{lat:-6.19,lon:106.8,ele:20,cumDist:1000,segmentIndex:0}]};
const sim=c.runSimulation(route,opts),out=process.env.PNS_TEST_OUTPUT;if(out)fs.mkdirSync(out,{recursive:true});
for(const profile of catalog){
 assert.equal(c.resolveDeviceProfile(profile.id).creatorName,profile.creatorName);assert(Object.isFrozen(profile));assert(Number.isInteger(profile.productId)&&profile.productId>=0&&profile.productId<=65535);
 if(profile.brand==='garmin')assert.equal(profile.productId,garminIds[profile.id]);else assert.equal(profile.productId,0,'Unknown manufacturer ProductIDs must remain 0');
 const settings={...opts,device:profile.id,includeDevice:true},xml=c.generateTCX(sim,settings);
 assert.equal((xml.match(/<Creator /g)||[]).length,1);assert(xml.includes('<Name>'+profile.creatorName+'</Name>'));assert(xml.includes('<ProductID>'+profile.productId+'</ProductID>'));assert(xml.includes('<UnitId>0</UnitId>'));assert(xml.includes('PNS — Pegawai Negeri Strava – Simulated Activity Generator'));assert(xml.includes('Data simulasi PNS; bukan rekaman perangkat nyata.'));assert(xml.includes('Uji &lt;Perangkat&gt;'));assert(xml.includes('<Value>120</Value>'));assert(xml.includes('<DistanceMeters>1000.000</DistanceMeters>'));assert(!xml.includes('undefined'));
 const omitted=c.generateTCX(sim,{...settings,includeDevice:false});assert(!omitted.includes('<Creator'));assert(omitted.includes('<Author'));
 assert.equal(c.validateSettings(settings,route).length,0);assert.deepEqual(c.runSimulation(route,settings).trackpoints,sim.trackpoints,'Device metadata must not change sensor/route data');
 if(out)fs.writeFileSync(require('node:path').join(out,profile.id+'.tcx'),xml);
}
assert.equal(c.resolveDeviceProfile().id,'amazfit-active-edge');assert.equal(c.resolveDeviceProfile('amazfit').id,'amazfit-active-edge');assert.throws(()=>c.resolveDeviceProfile('garmin'),/Pilih model/);assert.throws(()=>c.generateTCX(sim,{...opts,device:'not-a-model'}),/Pilih model/);assert(c.validateSettings({...opts,device:'not-a-model'},route).length);assert.equal(c.validateSettings({...opts,device:'not-a-model',includeDevice:false},route).length,0);assert(!c.generateTCX(sim,{...opts,device:'not-a-model',includeDevice:false}).includes('<Creator'));
console.log('PASS: 31 Garmin/Amazfit/COROS profiles, official Garmin product IDs, safe Amazfit/COROS IDs, actual TCX Creator export, preserved synthetic attribution, no-device export, unknown-model rejection and unchanged activity data.');
