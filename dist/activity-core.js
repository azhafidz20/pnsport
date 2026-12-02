const terrainModels=new WeakMap();
/* Shared deterministic preview/simulation engine. TCX writing is server-only. */
const DEVICE_PROFILES=Object.freeze([
  {id:'amazfit-active-edge',brand:'amazfit',group:'Active',model:'Active Edge',creatorName:'Amazfit Active Edge',productId:0},
  {id:'amazfit-active',brand:'amazfit',group:'Active',model:'Active',creatorName:'Amazfit Active',productId:0},
  {id:'amazfit-active-2',brand:'amazfit',group:'Active',model:'Active 2 (Round)',creatorName:'Amazfit Active 2',productId:0},
  {id:'amazfit-active-2-square',brand:'amazfit',group:'Active',model:'Active 2 (Square)',creatorName:'Amazfit Active 2 Square',productId:0},
  {id:'amazfit-active-max',brand:'amazfit',group:'Active',model:'Active Max',creatorName:'Amazfit Active Max',productId:0},
  {id:'amazfit-bip-max',brand:'amazfit',group:'Bip',model:'Bip Max',creatorName:'Amazfit Bip Max',productId:0},
  {id:'amazfit-bip-6',brand:'amazfit',group:'Bip',model:'Bip 6',creatorName:'Amazfit Bip 6',productId:0},
  {id:'amazfit-bip-5',brand:'amazfit',group:'Bip',model:'Bip 5',creatorName:'Amazfit Bip 5',productId:0},
  {id:'amazfit-balance-2',brand:'amazfit',group:'Performance & outdoor',model:'Balance 2',creatorName:'Amazfit Balance 2',productId:0},
  {id:'amazfit-t-rex-3',brand:'amazfit',group:'Performance & outdoor',model:'T-Rex 3',creatorName:'Amazfit T-Rex 3',productId:0},
  {id:'amazfit-cheetah-pro',brand:'amazfit',group:'Performance & outdoor',model:'Cheetah Pro',creatorName:'Amazfit Cheetah Pro',productId:0},
  {id:'garmin-fr55',brand:'garmin',group:'Forerunner',model:'Forerunner 55',creatorName:'Garmin Forerunner 55',productId:3869},
  {id:'garmin-fr165',brand:'garmin',group:'Forerunner',model:'Forerunner 165',creatorName:'Garmin Forerunner 165',productId:4432},
  {id:'garmin-fr255',brand:'garmin',group:'Forerunner',model:'Forerunner 255',creatorName:'Garmin Forerunner 255',productId:3992},
  {id:'garmin-fr265',brand:'garmin',group:'Forerunner',model:'Forerunner 265',creatorName:'Garmin Forerunner 265',productId:4257},
  {id:'garmin-fr955',brand:'garmin',group:'Forerunner',model:'Forerunner 955',creatorName:'Garmin Forerunner 955',productId:4024},
  {id:'garmin-fr965',brand:'garmin',group:'Forerunner',model:'Forerunner 965',creatorName:'Garmin Forerunner 965',productId:4315},
  {id:'garmin-fenix-7',brand:'garmin',group:'Premium',model:'fēnix 7',creatorName:'Garmin fenix 7',productId:3906},
  {id:'garmin-fenix-8',brand:'garmin',group:'Premium',model:'fēnix 8 (AMOLED)',creatorName:'Garmin fenix 8',productId:4536},
  {id:'garmin-enduro-3',brand:'garmin',group:'Premium',model:'Enduro 3',creatorName:'Garmin Enduro 3',productId:4575},
  {id:'coros-pace-2',brand:'coros',group:'PACE',model:'PACE 2',creatorName:'COROS PACE 2',productId:0},
  {id:'coros-pace-3',brand:'coros',group:'PACE',model:'PACE 3',creatorName:'COROS PACE 3',productId:0},
  {id:'coros-pace-4',brand:'coros',group:'PACE',model:'PACE 4',creatorName:'COROS PACE 4',productId:0},
  {id:'coros-pace-pro',brand:'coros',group:'PACE',model:'PACE Pro',creatorName:'COROS PACE Pro',productId:0},
  {id:'coros-pace-4-pro',brand:'coros',group:'PACE',model:'PACE 4 Pro',creatorName:'COROS PACE 4 Pro',productId:0},
  {id:'coros-apex-2',brand:'coros',group:'APEX',model:'APEX 2',creatorName:'COROS APEX 2',productId:0},
  {id:'coros-apex-2-pro',brand:'coros',group:'APEX',model:'APEX 2 Pro',creatorName:'COROS APEX 2 Pro',productId:0},
  {id:'coros-apex-4',brand:'coros',group:'APEX',model:'APEX 4',creatorName:'COROS APEX 4',productId:0},
  {id:'coros-vertix-2',brand:'coros',group:'VERTIX',model:'VERTIX 2',creatorName:'COROS VERTIX 2',productId:0},
  {id:'coros-vertix-2s',brand:'coros',group:'VERTIX',model:'VERTIX 2S',creatorName:'COROS VERTIX 2S',productId:0},
  {id:'coros-nomad',brand:'coros',group:'Outdoor',model:'NOMAD',creatorName:'COROS NOMAD',productId:0},
].map(profile=>Object.freeze(profile)));

const DEFAULT_DEVICE_ID='amazfit-active-edge';

function resolveDeviceProfile(id=DEFAULT_DEVICE_ID){
  const key=id==='amazfit'?DEFAULT_DEVICE_ID:id;
  const profile=DEVICE_PROFILES.find(p=>p.id===key);
  if(!profile)throw new Error('Pilih model perangkat yang tersedia.');
  return profile;
}

const ACTIVITY_PROFILES=Object.freeze({
  lari:Object.freeze({id:'lari',label:'Lari',sport:'Running',name:'Lari Pagi',pace:445,paceMin:180,paceMax:1259,cad:165,cadMin:100,cadMax:250,cadUnit:'spm',hrMin:110,hrAvg:158,hrMax:175,hrStart:120,warmup:1,hrSplit:10}),
  jalan:Object.freeze({id:'jalan',label:'Jalan Kaki',sport:'Walking',name:'Jalan Pagi',pace:840,paceMin:420,paceMax:2159,cad:105,cadMin:40,cadMax:200,cadUnit:'spm',hrMin:80,hrAvg:110,hrMax:145,hrStart:90,warmup:.4,hrSplit:6}),
  sepeda:Object.freeze({id:'sepeda',label:'Sepeda',sport:'Biking',name:'Gowes Pagi',pace:180,paceMin:45,paceMax:1200,cad:75,cadMin:20,cadMax:200,cadUnit:'rpm',hrMin:85,hrAvg:135,hrMax:175,hrStart:95,warmup:1,hrSplit:8}),
});

function activityProfile(id='lari'){
  if(!Object.hasOwn(ACTIVITY_PROFILES,id))throw Error('Pilih Lari, Jalan Kaki, atau Sepeda.');
  return ACTIVITY_PROFILES[id];
}

function haversine([lat1, lon1], [lat2, lon2]) {
  const R = 6371000;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2
    + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

function fmtPace(secPerKm) {
  if (!Number.isFinite(secPerKm) || secPerKm <= 0) return '—';
  const secs = Math.round(secPerKm);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
}

function fmtDur(secs) {
  secs = Math.round(secs);
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function fmtDateWIB(utcMs) {
  return new Date(utcMs).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit', minute: '2-digit',
    day: '2-digit', month: 'short', year: 'numeric',
    hour12: false,
  });
}

function fmtTimeWIB(utcMs) {
  const t = new Date(utcMs).toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
  const d = new Date(utcMs).toLocaleDateString('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: '2-digit', month: 'short',
  });
  return `${t} WIB, ${d}`;
}

function xmlEsc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function seededRng(seed) {
  let x=((Math.floor(seed*1e6)^0x9e3779b9)>>>0)||0x6d2b79f5;
  return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function parseGPX(text, Parser = globalThis.DOMParser) {
  if(typeof text!=='string'||/<!DOCTYPE|<!ENTITY/i.test(text))return {ok:false,error:'Deklarasi DTD/entity tidak diizinkan pada GPX.'};
  const errors = [];

  // Validasi XML
  let doc;
  try {
    const parser = new Parser();
    doc = parser.parseFromString(text, 'application/xml');
    const parseErr = doc.getElementsByTagName('parsererror')[0];
    if (parseErr) throw new Error('XML tidak valid');
  } catch (e) {
    return { ok: false, error: 'File bukan XML yang valid.' };
  }

  // Namespace
  const ns = doc.documentElement.namespaceURI || '';
  const nsMap = ns ? { ns: ns } : null;

  function qs(el, sel) {
    // coba dengan namespace dan tanpa
    return el.querySelector(sel) ||
      el.getElementsByTagNameNS(ns, sel.replace(/^[^:]+:/, '').replace(/\[.*\]/, '')) ||
      el.getElementsByTagName(sel.split(':').pop())[0];
  }

  function qsAll(el, tag) {
    if (ns) {
      const r = Array.from(el.getElementsByTagNameNS(ns, tag));
      if (r.length) return r;
    }
    return Array.from(el.getElementsByTagName(tag));
  }

  // Ambil semua trkseg
  const segs = qsAll(doc, 'trkseg');
  if (!segs.length) {
    // Coba wpt
    const wpts = qsAll(doc, 'wpt');
    if (!wpts.length) return { ok: false, error: 'File GPX tidak mengandung data rute (trkseg/trkpt).' };
    // Jadikan satu segmen dari wpt
    segs.push({ _wpts: wpts });
  }

  const segments = [];
  let totalDist = 0;
  let totalPts = 0;

  for (const seg of segs) {
    const trkpts = seg._wpts
      ? seg._wpts
      : qsAll(seg, 'trkpt');

    if (!trkpts.length) continue;

    const pts = [];
    for (const tp of trkpts) {
      const lat = parseFloat(tp.getAttribute('lat'));
      const lon = parseFloat(tp.getAttribute('lon'));
      if (isNaN(lat) || isNaN(lon)) continue;
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;

      // Elevasi opsional
      const eleEl = tp.getElementsByTagNameNS(ns,'ele')[0] || tp.getElementsByTagName('ele')[0];
      const ele = eleEl ? parseFloat(eleEl.textContent) : null;

      pts.push({ lat, lon, ele: (ele !== null && !isNaN(ele)) ? ele : null });
    }

    if (pts.length < 2) continue;

    // Hitung jarak segmen (skip titik duplikat persis)
    let segDist = 0;
    const ptsWithDist = [{ ...pts[0], cumDist: 0 }];
    for (let i = 1; i < pts.length; i++) {
      const d = haversine([pts[i - 1].lat, pts[i - 1].lon], [pts[i].lat, pts[i].lon]);
      if (d < 0.01 && i > 0) continue; // skip duplikat <1cm
      segDist += d;
      ptsWithDist.push({ ...pts[i], cumDist: segDist });
    }

    segments.push({ pts: ptsWithDist, dist: segDist });
    totalDist += segDist;
    totalPts += ptsWithDist.length;
  }

  if (!segments.length) return { ok: false, error: 'Tidak ada data koordinat yang valid dalam file GPX.' };
  if (totalDist < 10) return { ok: false, error: 'Jarak rute terlalu pendek (< 10 meter). Periksa file GPX.' };
  if (totalDist > 500000) return { ok: false, error: 'Jarak rute terlalu jauh (> 500 km). Periksa file GPX.' };

  // Flatten semua titik dengan cumDist absolut
  const allPts = [];
  let baseD = 0;
  for (const [segmentIndex, seg] of segments.entries()) {
    for (const p of seg.pts) {
      allPts.push({ ...p, segmentIndex, cumDist: baseD + p.cumDist });
    }
    baseD += seg.dist;
  }

  return {
    ok: true,
    segments,
    totalDist,
    totalPts,
    allPts,
    segmentCount: segments.length,
  };
}

function simulateSpeeds(totalDist, avgPaceSecPerKm, variancePct, splitPct, seed) {
  const targetSpeed = 1000 / avgPaceSecPerKm; // m/s
  const rng = seededRng(seed * 1e9 | 0);

  // Jumlah sampel: satu per ~5 meter
  const N = Math.max(50, Math.ceil(totalDist / 5));
  const speeds = new Float64Array(N);

  // Buat noise bertahap (moving-average dari random)
  const noiseRaw = new Float64Array(N);
  for (let i = 0; i < N; i++) noiseRaw[i] = rng() * 2 - 1;

  // Smooth noise dengan window
  const winSize = Math.max(10, Math.round(N * 0.04));
  const noise = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    let sum = 0, cnt = 0;
    for (let j = Math.max(0, i - winSize); j <= Math.min(N - 1, i + winSize); j++) {
      sum += noiseRaw[j]; cnt++;
    }
    noise[i] = sum / cnt;
  }

  // Normalisasi noise ke [-1, 1]
  let noiseMax = 0;
  for (let i = 0; i < N; i++) noiseMax = Math.max(noiseMax, Math.abs(noise[i]));
  if (noiseMax > 0) for (let i = 0; i < N; i++) noise[i] /= noiseMax;

  // Faktor split: linier dari (1 + splitHalf) di awal ke (1 - splitHalf) di akhir
  // splitPct negatif → akhir lebih cepat
  const splitHalf = splitPct / 100 * 0.5;

  // Hitung speeds raw
  let sumW = 0;
  for (let i = 0; i < N; i++) {
    const t = i / (N - 1); // 0..1
    const splitFactor = 1 + splitHalf * (1 - 2 * t); // awal lebih lambat jika split<0
    // Note: negatif split → akhir lebih cepat → faktor kecepatan lebih besar di akhir
    const varFactor = 1 + (variancePct / 100) * noise[i];
    speeds[i] = targetSpeed * splitFactor * varFactor;
    sumW += speeds[i];
  }

  // Normalisasi untuk mempertahankan rata-rata
  const avgActual = sumW / N;
  const scale = targetSpeed / avgActual;
  let sum2 = 0;
  for (let i = 0; i < N; i++) {
    speeds[i] = Math.max(0.5, speeds[i] * scale); // min 0.5 m/s
    sum2 += speeds[i];
  }
  // Normalisasi kedua (karena clamp)
  const avg2 = sum2 / N;
  const scale2 = targetSpeed / avg2;
  for (let i = 0; i < N; i++) speeds[i] *= scale2;

  return speeds; // per-indeks, bukan per-meter
}

function buildTerrainModel(gpx) {
  if(!gpx)return {runs:[],hasElevation:false,complete:false};
  if(terrainModels.has(gpx))return terrainModels.get(gpx);
  const runs=[];let run=null,covered=0;
  for(const point of gpx.allPts){
    if(!Number.isFinite(point.ele)){run=null;continue;}
    const last=run&&run.at(-1);
    if(!last||point.segmentIndex!==last.segmentIndex||point.cumDist<=last.cumDist){run=[];runs.push(run);}
    if(run.length)covered+=point.cumDist-run.at(-1).cumDist;
    run.push(point);
  }
  const model={runs:runs.filter(r=>r.length>=2),hasElevation:covered>0,complete:covered>=gpx.totalDist-.01};
  terrainModels.set(gpx,model);return model;
}

function terrainGradeAtDistance(model,distance) {
  if(!model||!model.runs.length)return null;
  const runs=model.runs;let lo=0,hi=runs.length;
  while(lo<hi){const mid=(lo+hi)>>1;if(runs[mid][0].cumDist<=distance)lo=mid+1;else hi=mid;}
  const run=runs[Math.max(0,lo-1)];
  if(distance<run[0].cumDist||distance>run.at(-1).cumDist)return null;
  const from=Math.max(run[0].cumDist,distance-30),to=Math.min(run.at(-1).cumDist,distance+30);
  if(to-from<1)return null;
  function elevation(d){
    let l=0,h=run.length-1;while(l<h-1){const m=(l+h)>>1;if(run[m].cumDist<=d)l=m;else h=m;}
    const a=run[l],b=run[h],t=(d-a.cumDist)/(b.cumDist-a.cumDist);return a.ele+(b.ele-a.ele)*t;
  }
  return clamp((elevation(to)-elevation(from))/(to-from),-.25,.25);
}

function applyTerrainToSpeeds(speeds,totalDist,avgPaceSecPerKm,terrain) {
  if(!terrain.hasElevation)return speeds;
  const result=new Float64Array(speeds.length);let inverseSum=0;
  for(let i=0;i<speeds.length;i++){
    const grade=terrainGradeAtDistance(terrain,(i+.5)*totalDist/speeds.length);
    const factor=grade===null?1:clamp(Math.exp(-3.5*grade),.65,1.3);
    result[i]=Math.max(.3,speeds[i]*factor);inverseSum+=1/result[i];
  }
  // Equal-distance samples use the harmonic mean: preserve the user's total duration and average pace.
  const scale=(1000/avgPaceSecPerKm)*inverseSum/result.length;
  for(let i=0;i<result.length;i++)result[i]*=scale;
  return result;
}

function calibrateSignal(values,target,min,max,weights,timeWeights) {
  const mean=offset=>{
    let sum=0,time=0;
    for(let i=0;i<values.length;i++){const w=timeWeights[i];sum+=clamp(values[i]+offset*weights[i],min,max)*w;time+=w;}
    return sum/Math.max(time,1e-9);
  };
  let lo=-1000,hi=1000;
  for(let j=0;j<40;j++){const mid=(lo+hi)/2;if(mean(mid)<target)lo=mid;else hi=mid;}
  const offset=(lo+hi)/2;
  return values.map((v,i)=>Math.round(clamp(v+offset*weights[i],min,max)));
}

function hrPattern(settings,totalDist) {
  const configured=Number.isFinite(settings.hrStart);
  const start=configured?settings.hrStart:settings.hrMin+(settings.hrMax-settings.hrMin)*.07;
  const warmupM=Math.min((Number.isFinite(settings.hrWarmupKm)?settings.hrWarmupKm:1)*1000,totalDist*.3);
  const plateauM=settings.hrPlateauEnabled===true?settings.hrPlateauKm*1000:null;
  return {configured,start,warmupM,plateauM,trendEndM:plateauM??totalDist,splitPct:settings.hrSplitPct??0};
}

function generateSensorSignals(points,settings,terrain) {
  const cycling=settings.activityType==='sepeda';
  const followPace=settings.hrFollowPace===true,followElevation=settings.hrFollowElevation===true&&!!terrain?.hasElevation;
  const hrOn=settings.hrEnabled!==false,cadOn=settings.cadEnabled!==false;
  if(!hrOn&&!cadOn)return;
  const rng=seededRng(settings.seed+17.031),rngCad=seededRng(settings.seed+39.127);
  const duration=points.at(-1).sec||1,baseSpeed=1000/settings.avgPaceSecPerKm;
  const range=Math.max(0,settings.hrMax-settings.hrMin),warmTime=Math.min(85,Math.max(15,duration*.14));
  const pattern=hrPattern(settings,points.at(-1).dist);
  const variationRange=pattern.configured?Math.min(range,35):range;
  const hrRaw=[],cadRaw=[],weights=[],timeWeights=[];
  let hr=pattern.start,hrSlow=0,hrShort=0,cadSlow=0,cadShort=0,slope=0,hrSlope=0,effort=0;
  let regime=0,cadRegime=0,nextRegime=0,nextCadRegime=0;
  const noise=random=>(random()+random()+random()-1.5)*1.4;
  for(let i=0;i<points.length;i++){
    const p=points[i],prev=points[Math.max(0,i-1)],dt=i?Math.max(.001,p.sec-prev.sec):1;
    const next=points[Math.min(points.length-1,i+1)];
    timeWeights.push(Math.max(.0001,(next.sec-prev.sec)/2));
    if(p.sec>=nextRegime){regime=(rng()*2-1);nextRegime=p.sec+35+rng()*80;}
    if(p.sec>=nextCadRegime){cadRegime=(rngCad()*2-1)*2.8;nextCadRegime=p.sec+20+rngCad()*60;}
    const rawGrade=Number.isFinite(p.ele)&&Number.isFinite(prev.ele)&&p.dist>prev.dist
      ?clamp((p.ele-prev.ele)/(p.dist-prev.dist),-.12,.12):0;
    slope+=(rawGrade-slope)*(1-Math.exp(-dt/12));
    effort+=((p.speed/baseSpeed-1)-effort)*(1-Math.exp(-dt/8));
    const hrGrade=followElevation?(terrainGradeAtDistance(terrain,p.dist)??0):0;
    hrSlope+=(hrGrade-hrSlope)*(1-Math.exp(-dt/12));
    const hs=Math.exp(-dt/20),hf=Math.exp(-dt/2.5),cs=Math.exp(-dt/13),cf=Math.exp(-dt/1.8);
    hrSlow=hs*hrSlow+Math.sqrt(1-hs*hs)*noise(rng);
    hrShort=hf*hrShort+Math.sqrt(1-hf*hf)*noise(rng);
    cadSlow=cs*cadSlow+Math.sqrt(1-cs*cs)*noise(rngCad);
    cadShort=cf*cadShort+Math.sqrt(1-cf*cf)*noise(rngCad);
    const progress=clamp(p.dist/Math.max(pattern.trendEndM,1e-9),0,1);
    const drift=pattern.configured?settings.hrAvg*pattern.splitPct/200*(2*progress-1):range*.07*(p.sec/duration-.4);
    const ramp=clamp(p.dist/Math.max(pattern.warmupM,1e-9),0,1);
    const warmMix=ramp*ramp*(3-2*ramp);
    const target=settings.hrAvg+(followPace?effort*23:0)+(followElevation?hrSlope*160:0)+regime*variationRange*.12+hrSlow*variationRange*.09+drift;
    hr+=(target-hr)*(1-Math.exp(-dt/(24+warmTime*.15)));
    const movingHr=hr+hrShort*variationRange*.045;
    hrRaw.push(clamp(pattern.configured?pattern.start*(1-warmMix)+movingHr*warmMix:movingHr,settings.hrMin,settings.hrMax));
    cadRaw.push(settings.cadAvg+(p.speed/baseSpeed-1)*(cycling?8:24)+slope*(cycling?15:38)+cadRegime+cadSlow*1.9+cadShort*1.8);
    // Zero calibration weight at the start keeps HR awal exact, even when matching the requested mean.
    weights.push(pattern.configured?warmMix:.2+.8*(1-Math.exp(-p.sec/warmTime)));
  }
  const hrs=hrOn?calibrateSignal(hrRaw,settings.hrAvg,settings.hrMin,settings.hrMax,weights,timeWeights):null;
  const cads=cadOn?calibrateSignal(cadRaw,settings.cadAvg,Math.max(cycling?0:20,settings.cadAvg*.83),Math.min(cycling?255:300,settings.cadAvg*1.17),points.map(()=>1),timeWeights):null;
  points.forEach((p,i)=>{p.hr=hrOn?hrs[i]:null;p.cad=cadOn?cads[i]:null;});
}

function timeWeightedMean(points,key) {
  let sum=0,time=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dt=b.sec-a.sec;
    if(Number.isFinite(a[key])&&Number.isFinite(b[key])){sum+=(a[key]+b[key])/2*dt;time+=dt;}
  }
  return time>0?sum/time:0;
}

function positionAtDistance(gpx, distance) {
  const pts = gpx.allPts;
  const dist = clamp(distance, 0, gpx.totalDist);
  let lo = 0, hi = pts.length - 1;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (pts[m].cumDist <= dist) lo = m; else hi = m; }
  const a = pts[lo], b = pts[hi], span = b.cumDist - a.cumDist;
  if (Math.abs(dist - a.cumDist) < 1e-7) return {lat:a.lat, lon:a.lon, ele:Number.isFinite(a.ele)?a.ele:null};
  if (Math.abs(dist - b.cumDist) < 1e-7) return {lat:b.lat, lon:b.lon, ele:Number.isFinite(b.ele)?b.ele:null};
  const t = span > 0 ? clamp((dist - a.cumDist) / span, 0, 1) : 0;
  const sameSegment = a.segmentIndex === b.segmentIndex;
  return {lat:a.lat+(b.lat-a.lat)*t,lon:a.lon+(b.lon-a.lon)*t,
    ele:sameSegment && Number.isFinite(a.ele) && Number.isFinite(b.ele) ? a.ele+(b.ele-a.ele)*t : null};
}

function elevationStats(gpx, start=0, end=gpx.totalDist) {
  let gain=0,loss=0,covered=0;
  const pts=gpx.allPts;
  for(let i=1;i<pts.length;i++) {
    const a=pts[i-1],b=pts[i],span=b.cumDist-a.cumDist;
    if(a.segmentIndex!==b.segmentIndex || span<=0 || !Number.isFinite(a.ele) || !Number.isFinite(b.ele)) continue;
    const overlap=Math.max(0,Math.min(end,b.cumDist)-Math.max(start,a.cumDist));
    const delta=(b.ele-a.ele)*overlap/span;
    covered+=overlap; if(delta>0)gain+=delta;else loss-=delta;
  }
  const length=Math.max(0,end-start),hasElevation=covered>0;
  const a=positionAtDistance(gpx,start).ele,b=positionAtDistance(gpx,end).ele;
  return {gain:hasElevation?gain:null,loss:hasElevation?loss:null,hasElevation,
    complete:hasElevation && covered>=length-0.01,
    delta:hasElevation && Number.isFinite(a)&&Number.isFinite(b)?b-a:null};
}

function runningMET(paceSecPerKm) {
  const mph=3600/paceSecPerKm/1.609344;
  const anchors=[[3.15,3.3],[4.1,6.5],[4.55,7.8],[5.1,8.5],[5.65,9],[6.15,9.3],[6.7,10.5],[7,11],[7.5,11.8],[8,12],[8.6,12.5],[9,13],[9.45,14.8],[10,14.8],[11,16.8],[12,18.5],[13,19.8],[14,23]];
  if(mph<=anchors[0][0])return anchors[0][1];
  for(let i=1;i<anchors.length;i++){const [speed,met]=anchors[i],[prev,prevMet]=anchors[i-1];if(mph<=speed)return prevMet+(met-prevMet)*(mph-prev)/(speed-prev);}
  return anchors[anchors.length-1][1];
}

function estimateActivityCalories(stats,settings) {
  const type=activityProfile(settings.activityType).id;
  const kg=Number.isFinite(settings.weightKg)?settings.weightKg:70;
  const age=Number.isFinite(settings.age)?settings.age:30;
  if(type==='lari' && settings.hrEnabled!==false && ['m','f'].includes(settings.sex) && Number.isFinite(stats.avgHr)) {
    const kcal=estimateCalories(stats.avgHr,stats.totalDurSec/60,kg,settings.sex,age);
    if(kcal>0)return {kcal,method:'HR + profil (Keytel)'};
  }
  const met=type==='lari'?runningMET(stats.avgPaceSecPerKm):movementMET(type,3600/stats.avgPaceSecPerKm);
  const kcal=Math.max(1,Math.round(met*3.5*kg/200*stats.totalDurSec/60));
  return {kcal,method:type==='lari'?'MET · pace, berat & durasi':`MET ${type==='jalan'?'jalan kaki':'sepeda'} · kecepatan, berat & durasi`};
}

function movementMET(type,kmh){
  const mph=kmh/1.609344;
  const anchors=type==='jalan'?[[1.9,2.3],[2.2,2.8],[2.5,3],[3.1,3.8],[3.7,4.8],[4.2,5.5],[4.7,7],[5.25,8.5]]:
    [[5.5,3.5],[8,4],[9.4,5.8],[11,6.8],[13,8],[15,10],[17.5,12],[20.5,16.8]];
  if(mph<=anchors[0][0])return anchors[0][1];
  for(let i=1;i<anchors.length;i++){const [v,met]=anchors[i],[p,previous]=anchors[i-1];if(mph<=v)return previous+(met-previous)*(mph-p)/(v-p);}
  return anchors.at(-1)[1];
}

function runSimulation(gpx, settings) {
  const profile=activityProfile(settings.activityType);
  const {
    avgPaceSecPerKm, variancePct, splitPct,
    hrMin, hrAvg, hrMax, cadAvg,
    startUtcMs, seed,
  } = settings;

  const totalDist = gpx.totalDist;
  const allPts = gpx.allPts;

  // Buat fungsi interpolasi posisi berdasarkan jarak kumulatif
  // Input: dist 0..totalDist → {lat, lon}
  function interpolatePos(dist) { return positionAtDistance(gpx,dist); }
  const hrEnabled=settings.hrEnabled!==false,cadEnabled=settings.cadEnabled!==false;

  // Simulasikan kecepatan
  const terrain=buildTerrainModel(gpx);
  let speedProfile = simulateSpeeds(totalDist, avgPaceSecPerKm, variancePct, splitPct, seed);
  if(settings.paceFollowElevation===true) speedProfile=applyTerrainToSpeeds(speedProfile,totalDist,avgPaceSecPerKm,terrain);
  const N = speedProfile.length;

  // Simulasikan HR & cadence
  // HR and cadence are generated after time-based trackpoints exist.

  // Bangun trackpoints per-detik
  // Mapping indeks N → jarak via kecepatan kumulatif
  // Total durasi = totalDist / targetSpeed = totalDist * avgPaceSecPerKm / 1000
  const totalDurSec = totalDist * avgPaceSecPerKm / 1000;

  // Hitung timestamp per sampel (sampel berbasis jarak)
  // Setiap sampel i mewakili segmen jarak = totalDist/N
  const distPerSample = totalDist / N;

  // Konversi kecepatan ke waktu per sampel
  const timePerSample = new Float64Array(N);
  let totalTime = 0;
  for (let i = 0; i < N; i++) {
    timePerSample[i] = distPerSample / speedProfile[i];
    totalTime += timePerSample[i];
  }

  // Skala agar total waktu tepat
  const timeScale = totalDurSec / totalTime;

  // Buat trackpoints pada interval waktu 1 detik
  const totalSecs = totalDurSec;
  const trackpoints = [];

  // Buat kurva waktu→jarak
  // cumTime[i] = waktu kumulatif pada akhir sampel i
  const cumTime = new Float64Array(N + 1);
  cumTime[0] = 0;
  for (let i = 0; i < N; i++) {
    cumTime[i + 1] = cumTime[i] + timePerSample[i] * timeScale;
  }

  // Untuk setiap detik, interpolasi posisi & atribut
  function sampleAtTime(tSec) {
    tSec = clamp(tSec, 0, totalDurSec);
    // Binary search indeks sampel
    let lo = 0, hi = N;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (cumTime[mid] <= tSec) lo = mid;
      else hi = mid;
    }
    const lo2 = clamp(lo, 0, N - 1);
    const t = cumTime[lo2 + 1] > cumTime[lo2]
      ? (tSec - cumTime[lo2]) / (cumTime[lo2 + 1] - cumTime[lo2])
      : 0;
    const idx = clamp(Math.floor(lo2 + t), 0, N - 1);

    const dist = tSec >= totalDurSec - 1e-9 ? totalDist : clamp(lo2 * distPerSample + t * distPerSample, 0, totalDist);
    const pos = interpolatePos(dist);
    const speed = speedProfile[idx];
    const hr = null;
    const cad = null;
    return { dist, pos, speed, hr, cad };
  }

  // Buat titik per detik (atau setiap N detik untuk rute panjang)
  // Max ~6000 trackpoint untuk performa & ukuran file
  const stepSec = Math.max(1, Math.ceil(totalSecs / 5000));

  for (let sec = 0; sec <= totalSecs; sec += stepSec) {
    const s = Math.min(sec, totalSecs);
    const { dist, pos, speed, hr, cad } = sampleAtTime(s);
    const utcMs = startUtcMs + s * 1000;
    trackpoints.push({ sec: s, utcMs, dist, lat: pos.lat, lon: pos.lon, ele: pos.ele, speed, hr, cad });
  }

  // Pastikan titik terakhir ada persis di akhir
  if (trackpoints[trackpoints.length - 1].sec < totalSecs) {
    const { dist, pos, speed, hr, cad } = sampleAtTime(totalSecs);
    trackpoints.push({ sec: totalSecs, utcMs: startUtcMs + totalSecs * 1000, dist, lat: pos.lat, lon: pos.lon, ele: pos.ele, speed, hr, cad });
  }

  generateSensorSignals(trackpoints,settings,terrain);

  // Hitung split per km
  const splits = [];
  const kmStep = 1000; // 1 km per split
  let kmIdx = 1;
  let prevSplitSec = 0;
  let prevSplitDist = 0;

  for (const tp of trackpoints) {
    while (tp.dist >= kmIdx * kmStep && kmIdx * kmStep <= totalDist) {
      // Interpolasi waktu persis di batas km
      const targetDist = kmIdx * kmStep;
      // Sudah melewati, interpolasi
      const prevTp = trackpoints[trackpoints.indexOf(tp) - 1] || tp;
      const frac = prevTp.dist < tp.dist
        ? (targetDist - prevTp.dist) / (tp.dist - prevTp.dist)
        : 0;
      const splitSec = prevTp.sec + (tp.sec - prevTp.sec) * frac;
      const durSec = splitSec - prevSplitSec;
      const distKm = (targetDist - prevSplitDist) / 1000;
      const paceSecPerKm = durSec / distKm;

      splits.push({
        km: kmIdx,
        distM: targetDist - prevSplitDist,
        durSec,
        paceSecPerKm,
      });

      prevSplitSec = splitSec;
      prevSplitDist = targetDist;
      kmIdx++;
    }
  }

  // Sisa setelah km terakhir
  const lastDist = totalDist;
  if (lastDist > prevSplitDist + 1) {
    const durSec = totalSecs - prevSplitSec;
    const distKm = (lastDist - prevSplitDist) / 1000;
    const paceSecPerKm = distKm > 0 ? durSec / distKm : 0;
    splits.push({
      km: `${(prevSplitDist / 1000).toFixed(1)}–${(lastDist / 1000).toFixed(2)}`,
      distM: lastDist - prevSplitDist,
      durSec,
      paceSecPerKm,
      isPartial: true,
    });
  }

  // Statistik aktual
  let hrSum = 0, hrMin2 = Infinity, hrMax2 = -Infinity, cadSum = 0;
  for (const tp of trackpoints) {
    hrSum += tp.hr; hrMin2 = Math.min(hrMin2, tp.hr); hrMax2 = Math.max(hrMax2, tp.hr);
    cadSum += tp.cad;
  }
  const stats = {
    activityType:profile.id,
    totalDist,
    totalDurSec,
    avgPaceSecPerKm,
    avgHr: hrEnabled ? Math.round(timeWeightedMean(trackpoints,'hr')) : null,
    minHr: hrEnabled ? hrMin2 : null,
    maxHr: hrEnabled ? hrMax2 : null,
    avgCad: cadEnabled ? Math.round(timeWeightedMean(trackpoints,'cad')) : null,
    maxCad: cadEnabled ? trackpoints.reduce((maximum,p)=>Math.max(maximum,p.cad),0) : null,
    hrEnabled,cadEnabled,
    elevation: elevationStats(gpx),
  };

  stats.calories=estimateActivityCalories(stats,settings);
  let from=0;
  for(const split of splits){
    split.elevation=elevationStats(gpx,from,from+split.distM);
    const points=trackpoints.filter(p=>p.dist>=from && p.dist<=from+split.distM);
    split.avgHr=hrEnabled && points.length ? Math.round(points.reduce((n,p)=>n+p.hr,0)/points.length) : null;
    from+=split.distM;
  }
  return { trackpoints, splits, stats };
}

function estimateCalories(avgHr, durationMin, weightKg, sex, age = 30) {
  let kcalPerMin;
  if (sex === 'f') {
    kcalPerMin = (-20.4022 + 0.4472 * avgHr - 0.1263 * weightKg + 0.0740 * age) / 4.184;
  } else {
    kcalPerMin = (-55.0969 + 0.6309 * avgHr + 0.1988 * weightKg + 0.2017 * age) / 4.184;
  }
  return Math.round(Math.max(0, kcalPerMin) * durationMin);
}

export { DEVICE_PROFILES, DEFAULT_DEVICE_ID, ACTIVITY_PROFILES, resolveDeviceProfile, activityProfile, haversine, fmtPace, fmtDur, fmtDateWIB, fmtTimeWIB, xmlEsc, seededRng, clamp, parseGPX, simulateSpeeds, buildTerrainModel, terrainGradeAtDistance, applyTerrainToSpeeds, calibrateSignal, hrPattern, generateSensorSignals, timeWeightedMean, positionAtDistance, elevationStats, runningMET, movementMET, estimateActivityCalories, runSimulation, estimateCalories };
