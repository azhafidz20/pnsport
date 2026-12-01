const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={document:{getElementById(){return{addEventListener(){}}},addEventListener(){}},window:{addEventListener(){}},console,Math,Date,Float64Array,setTimeout,clearTimeout};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/app.js','utf8'),c);
const profiles=vm.runInContext('ACTIVITY_PROFILES',c);
const base={weightKg:70,age:30,sex:'',startUtcMs:Date.UTC(2026,11,1,0,30),variancePct:8,splitPct:-10,hrEnabled:true,cadEnabled:true,hrPlateauEnabled:false,device:'amazfit-active-edge',includeDevice:true,seed:.375,runDesc:'Simulasi & pengujian'};
const route={totalDist:1600.3,allPts:[{lat:-6,lon:106,ele:10,cumDist:0,segmentIndex:0},{lat:-5.995,lon:106,ele:38,cumDist:800,segmentIndex:0},{lat:-5.99,lon:106,ele:8,cumDist:1600.3,segmentIndex:0}]};
const options=p=>({...base,activityType:p.id,runName:p.name,avgPaceSecPerKm:p.pace,hrMin:p.hrMin,hrAvg:p.hrAvg,hrMax:p.hrMax,hrStart:p.hrStart,hrWarmupKm:p.warmup,hrSplitPct:p.hrSplit,cadAvg:p.cad});
const out=process.env.PNS_ACTIVITY_OUTPUT;if(out)fs.mkdirSync(out,{recursive:true});
for(const p of Object.values(profiles)){
 const settings=options(p);assert.equal(c.validateSettings(settings,route).length,0);
 for(let mask=0;mask<8;mask++){
  const s={...settings,paceFollowElevation:!!(mask&1),hrFollowPace:!!(mask&2),hrFollowElevation:!!(mask&4)};
  const sim=c.runSimulation(route,s),xml=c.generateTCX(sim,s);
  assert.equal(sim.stats.activityType,p.id);assert(Math.abs(sim.stats.totalDurSec-route.totalDist*p.pace/1000)<1e-8);assert.equal(sim.trackpoints.at(-1).dist,route.totalDist);
  assert(Math.abs(sim.stats.avgHr-p.hrAvg)<=1);assert(Math.abs(sim.stats.avgCad-p.cad)<=1);assert.equal(sim.trackpoints[0].hr,p.hrStart);assert(sim.stats.calories.kcal>0);
  assert(xml.includes('<Activity Sport="'+p.sport+'">'));assert(xml.includes('Data simulasi PNS; bukan rekaman perangkat nyata.'));assert(xml.includes('<Name>Amazfit Active Edge</Name>'));
  const cadence=Number(xml.match(/<Cadence>(\d+)<\/Cadence>/)[1]);assert.equal(cadence,Math.round(sim.stats.avgCad/(p.id==='sepeda'?1:2)));
  assert.equal(xml.includes('<ae:RunCadence>'),p.id!=='sepeda');assert.equal(xml.includes('<ae:AvgRunCadence>'),p.id!=='sepeda');
  if(mask===0&&out)fs.writeFileSync(out+'/'+p.id+'.tcx',xml);
 }
 for(const [hrEnabled,cadEnabled] of [[false,false],[true,false],[false,true]]){
  const s={...settings,hrEnabled,cadEnabled},sim=c.runSimulation(route,s),xml=c.generateTCX(sim,s);
  assert(sim.stats.calories.kcal>0);assert.equal(xml.includes('<HeartRateBpm>'),hrEnabled);assert.equal(xml.includes('<Cadence>'),cadEnabled);
  assert(!c.generateTCX(sim,{...s,includeDevice:false}).includes('<Creator'));
 }
 assert(c.validateSettings({...settings,avgPaceSecPerKm:p.paceMin-1},route).length);assert(c.validateSettings({...settings,avgPaceSecPerKm:p.paceMax+1},route).length);
 assert(c.validateSettings({...settings,cadAvg:p.cadMin-1},route).length);assert(c.validateSettings({...settings,cadAvg:p.cadMax+1},route).length);
}
const run=options(profiles.lari),legacy={...run};delete legacy.activityType;assert.deepEqual(c.runSimulation(route,legacy),c.runSimulation(route,run),'Existing running settings must behave identically');
assert.throws(()=>c.activityProfile('__proto__'),/Pilih/);assert.throws(()=>c.runSimulation(route,{...run,activityType:'swim'}),/Pilih/);assert(c.validateSettings({...run,activityType:'swim'},route).length);
assert(c.movementMET('jalan',5)<c.movementMET('sepeda',20));
for(const type of ['jalan','sepeda']){const s=options(profiles[type]),sim=c.runSimulation(route,s);assert.equal(c.estimateActivityCalories(sim.stats,{...s,sex:'f',age:65}).kcal,sim.stats.calories.kcal,'New modes use activity MET, not the running HR formula');}
const html=fs.readFileSync('dist/pelayanan.html','utf8');for(const id of ['lari','jalan','sepeda'])assert(html.includes('pelayanan.html?olahraga='+id));assert(html.includes('id="serviceTool" hidden'));assert(html.includes('id="serviceChooser"'));assert(html.includes('id="avgSpeedKmh"'));
console.log('PASS: three activities, eight terrain/HR combinations each, target duration/distance, sensor toggles, cadence steps vs pedal rpm, activity-specific calories/ranges, synthetic attribution and unchanged legacy running.');
