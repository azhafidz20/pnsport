import {DOMParser} from '@xmldom/xmldom';
import {parseGPX,runSimulation,activityProfile,resolveDeviceProfile} from '../../dist/activity-core.js';
import {generateTCX} from './tcx.mjs';
import {HttpError,required} from './errors.mjs';
import {MAX_GPX,MAX_TCX} from './config.mjs';
export function parseRoute(text){
 required(typeof text==='string'&&Buffer.byteLength(text)>0&&Buffer.byteLength(text)<=MAX_GPX,'GPX harus berukuran 1 byte–10 MB.');
 required(!/<!DOCTYPE|<!ENTITY/i.test(text),'DTD/entity tidak diizinkan.');
 class StrictParser{parseFromString(xml,type){return new DOMParser({onError:(level,message)=>{if(level!=='warning')throw Error(message);}}).parseFromString(xml,type);}}
 const route=parseGPX(text,StrictParser);required(route.ok,route.error);required(route.totalPts<=200000,'GPX memiliki terlalu banyak titik.');return route;
}
const numeric=['avgPaceSecPerKm','weightKg','age','variancePct','splitPct','hrMin','hrAvg','hrMax','hrStart','hrWarmupKm','hrSplitPct','hrPlateauKm','cadAvg','startUtcMs','seed'];
const boolean=['hrEnabled','cadEnabled','hrFollowPace','hrFollowElevation','paceFollowElevation','hrPlateauEnabled','includeDevice'];
export function validateSettings(raw,route,type){
 required(raw&&typeof raw==='object'&&!Array.isArray(raw),'Pengaturan aktivitas tidak valid.');
 let p;try{p=activityProfile(type);required(raw.activityType===p.id,'Jenis aktivitas tidak cocok dengan rute.');}catch(e){if(e instanceof HttpError)throw e;throw new HttpError(400,'Jenis aktivitas tidak tersedia.');}
 const s={activityType:type};for(const key of numeric){if(raw[key]!==undefined){required(typeof raw[key]==='number'&&Number.isFinite(raw[key]),'Angka pengaturan tidak valid: '+key);s[key]=raw[key];}}
 for(const key of boolean){required(raw[key]===undefined||typeof raw[key]==='boolean','Opsi pengaturan tidak valid.');s[key]=raw[key]??!['hrFollowPace','hrFollowElevation','paceFollowElevation','hrPlateauEnabled'].includes(key);}
 s.age??=30;s.hrPlateauKm??=3;s.sex=['','m','f'].includes(raw.sex)?raw.sex:'';s.device=raw.device;
 s.runName=String(raw.runName||p.name).trim().slice(0,100);s.runDesc=String(raw.runDesc||'').trim().slice(0,500);
 const range=(key,min,max)=>required(s[key]>=min&&s[key]<=max,'Pengaturan di luar rentang: '+key);
 range('avgPaceSecPerKm',p.paceMin,p.paceMax);range('weightKg',25,300);range('age',18,100);range('variancePct',0,30);range('splitPct',-30,30);range('seed',0,1);range('startUtcMs',0,8640000000000000-86400000);
 required(route.totalDist*s.avgPaceSecPerKm/1000<=86400,'Durasi ekspor maksimal 24 jam.');
 if(s.includeDevice)try{resolveDeviceProfile(s.device);}catch{throw new HttpError(400,'Model perangkat tidak valid.');}
 if(s.hrEnabled){for(const k of ['hrMin','hrAvg','hrMax','hrStart'])range(k,40,220);required(s.hrMin<=s.hrStart&&s.hrStart<=s.hrMax&&s.hrMin<=s.hrAvg&&s.hrAvg<=s.hrMax,'Batas HR tidak konsisten.');range('hrWarmupKm',.1,5);range('hrSplitPct',-30,30);if(s.hrPlateauEnabled)required(s.hrPlateauKm*1000>Math.min(s.hrWarmupKm*1000,route.totalDist*.3)&&s.hrPlateauKm*1000<route.totalDist,'Kilometer HR stabil tidak valid.');}
 if(s.cadEnabled)range('cadAvg',p.cadMin,p.cadMax);return s;
}
export function createArtifact(route,s){const simulation=runSimulation(route,s),text=generateTCX(simulation,s);required(Buffer.byteLength(text)<=MAX_TCX,'File TCX terlalu besar. Kurangi durasi atau jarak.');return {text,stats:simulation.stats};}
