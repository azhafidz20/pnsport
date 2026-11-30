const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const c={document:{getElementById(){return{addEventListener(){}}},addEventListener(){}},window:{addEventListener(){}},console,Math,Date,Float64Array,setTimeout,clearTimeout};vm.createContext(c);vm.runInContext(fs.readFileSync('dist/app.js','utf8'),c);
const route={totalDist:10000,allPts:[{lat:0,lon:0,ele:0,cumDist:0,segmentIndex:0},{lat:.1,lon:0,ele:0,cumDist:10000,segmentIndex:0}]};
const options={avgPaceSecPerKm:420,variancePct:0,splitPct:0,hrMin:110,hrAvg:158,hrMax:185,hrStart:120,hrWarmupKm:1,hrSplitPct:20,hrPlateauEnabled:false,hrPlateauKm:3,cadAvg:165,seed:.5,weightKg:70,age:30,sex:'',hrEnabled:true,cadEnabled:true,startUtcMs:0,runName:'Uji HR',runDesc:'Sintetis'};
const mean=(r,a,b)=>{const p=r.trackpoints.filter(p=>p.dist>=a&&p.dist<b);return p.reduce((s,p)=>s+p.hr,0)/p.length;};
for(const seed of [.1,.3,.5,.7,.9]){
 const base={...options,seed},up=c.runSimulation(route,base),down=c.runSimulation(route,{...base,hrSplitPct:-20}),flat=c.runSimulation(route,{...base,hrSplitPct:0}),plateau=c.runSimulation(route,{...base,hrPlateauEnabled:true});
 assert.deepEqual(up.trackpoints,c.runSimulation(route,base).trackpoints,'Same seed reproduces the full HR curve');
 for(const result of [up,down,flat,plateau]){
  assert.equal(result.trackpoints[0].hr,120,'Initial HR must survive mean calibration');
  assert.equal(result.stats.avgHr,158);assert.equal(result.stats.totalDurSec,4200);assert.equal(result.trackpoints.at(-1).dist,10000);
  assert(result.trackpoints.every(p=>p.hr>=110&&p.hr<=185));
  assert(mean(result,0,250)<135,'Early warmup should stay near starting HR');
  assert(result.trackpoints.every((p,i)=>!i||Math.abs(p.hr-result.trackpoints[i-1].hr)<=5),'No abrupt sample-to-sample HR jump');
  assert.equal(c.runSimulation(route,{...base,hrSplitPct:result===down?-20:result===flat?0:20,hrPlateauEnabled:result===plateau}).stats.avgHr,158);
 }
 assert(mean(up,8000,10000)>mean(up,1500,3000)+12,'Positive split raises the mature HR trend');
 assert(mean(down,8000,10000)<mean(down,1500,3000)-12,'Negative split lowers the mature HR trend after warmup');
 assert(Math.abs(mean(flat,8000,10000)-mean(flat,1500,3000))<5,'Zero split is stable after warmup');
 assert(Math.abs(mean(plateau,8000,10000)-mean(plateau,4000,6000))<5,'Plateau stops the long-term trend');
 assert.deepEqual(up.trackpoints.map(p=>p.cad),down.trackpoints.map(p=>p.cad),'HR pattern must not alter cadence');
 const xml=c.generateTCX(up,base);assert(xml.includes('<HeartRateBpm><Value>120</Value></HeartRateBpm>'));assert(!xml.includes('NaN'));
}
const defaults=c.runSimulation({...route,totalDist:5000,allPts:[route.allPts[0],{...route.allPts[1],cumDist:5000}]},{...options,hrMax:175,hrSplitPct:10});assert.equal(defaults.trackpoints[0].hr,120);assert.equal(defaults.stats.avgHr,158);assert(defaults.trackpoints.every(p=>p.hr<=175));
const custom=c.runSimulation(route,{...options,hrStart:105,hrMin:100});assert.equal(custom.trackpoints[0].hr,105);
const maxed=c.runSimulation(route,{...options,hrAvg:185});assert.equal(maxed.trackpoints[0].hr,120);assert(maxed.stats.avgHr<185,'Unreachable mean must not overwrite starting HR');
const short={totalDist:10.5,allPts:[{lat:0,lon:0,cumDist:0},{lat:.0001,lon:0,cumDist:10.5}]};const tiny=c.runSimulation(short,options);assert.equal(tiny.trackpoints[0].hr,120);assert(tiny.trackpoints.every(p=>Number.isFinite(p.hr)&&p.hr>=110&&p.hr<=185));assert.equal(c.hrPattern(options,10.5).warmupM,3.15);
assert.equal(c.validateSettings(options,route).length,0);
for(const bad of [{hrStart:99},{hrWarmupKm:0},{hrSplitPct:31},{hrPlateauEnabled:true,hrPlateauKm:.5},{hrPlateauEnabled:true,hrPlateauKm:10}])assert(c.validateSettings({...options,...bad},route).length,'Reject invalid pattern '+JSON.stringify(bad));
assert.equal(c.validateSettings({...options,hrEnabled:false,hrStart:NaN,hrWarmupKm:NaN,hrSplitPct:NaN,hrPlateauEnabled:true,hrPlateauKm:NaN},route).length,0);
const off=c.runSimulation(route,{...options,hrEnabled:false});assert(off.trackpoints.every(p=>p.hr===null));assert(!c.generateTCX(off,{...options,hrEnabled:false}).includes('<HeartRateBpm>'));
const terrain={totalDist:6000,allPts:[{lat:0,lon:0,ele:0,cumDist:0,segmentIndex:0},{lat:.01,lon:0,ele:0,cumDist:1000,segmentIndex:0},{lat:.02,lon:0,ele:70,cumDist:2000,segmentIndex:0},{lat:.03,lon:0,ele:70,cumDist:3000,segmentIndex:0},{lat:.04,lon:0,ele:0,cumDist:4000,segmentIndex:0},{lat:.06,lon:0,ele:0,cumDist:6000,segmentIndex:0}]};
for(const paceFollowElevation of [false,true])for(const hrFollowPace of [false,true])for(const hrFollowElevation of [false,true]){
 const settings={...options,hrSplitPct:0,paceFollowElevation,hrFollowPace,hrFollowElevation},r=c.runSimulation(terrain,settings);
 assert.equal(r.trackpoints[0].hr,120);assert.equal(r.stats.avgHr,158);assert.equal(r.stats.totalDurSec,2520);
 if(hrFollowElevation)assert(mean(r,1400,1900)>mean(r,3400,3900),'Terrain HR influence remains active with new pattern');
}
console.log('PASS: exact custom start, gradual warmup, positive/negative/zero HR split, km plateau, repeatability, time-weighted average, bounds, short routes, TCX HR and unchanged cadence.');
console.log('PASS: disabled-HR validation, unreachable-average safeguard, invalid plateau validation and all 8 pace/elevation combinations.');
