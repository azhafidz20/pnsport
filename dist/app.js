import { DEVICE_PROFILES, DEFAULT_DEVICE_ID, ACTIVITY_PROFILES, resolveDeviceProfile, activityProfile, haversine, fmtPace, fmtDur, fmtDateWIB, fmtTimeWIB, xmlEsc, seededRng, clamp, parseGPX, simulateSpeeds, buildTerrainModel, terrainGradeAtDistance, applyTerrainToSpeeds, calibrateSignal, hrPattern, generateSensorSignals, timeWeightedMean, positionAtDistance, elevationStats, runningMET, movementMET, estimateActivityCalories, runSimulation, estimateCalories } from './activity-core.js';
/**
 * PNS — Pegawai Negeri Strava – app.js
 * Generator file TCX simulasi berbasis rute GPX
 * Data performa adalah simulasi, bukan rekaman perangkat nyata.
 */

'use strict';

// Device metadata presets for synthetic TCX files. Never a claim of a real device recording.
// Garmin product IDs: official FIT SDK Profile 21.222.0, garmin_product enum.
// https://github.com/garmin/fit-python-sdk/blob/main/garmin_fit_sdk/profile.py
// Amazfit model names: https://docs.zepp.com/docs/v2/reference/related-resources/device-list/
// COROS model names: https://support.coros.com/hc/en-us/articles/360040531051-Advanced-Running-Metrics
// Unknown Amazfit/COROS TCX ProductIDs stay 0; do not invent manufacturer IDs.




// Modes share route/HR/export logic; units, cadence semantics and energy models differ.


let activeActivity=ACTIVITY_PROFILES.lari;
const isCycling=()=>activeActivity.id==='sepeda';
const fmtSpeed=kmh=>Number.isFinite(kmh)?kmh.toFixed(1):'—';
const formatMovement=pace=>isCycling()?`${fmtSpeed(3600/pace)} km/jam`:`${fmtPace(pace)} /km`;

/* ============================================================
   STATE GLOBAL
   ============================================================ */
const state = {
  routeId: null,
  routeText: '',      // Original GPX for temporary, per-account reuse.
  gpx: null,          // { segments, totalDist, points } parsed GPX
  sim: null,          // hasil simulasi terakhir
  varianceSeed: Math.random(),
  map: null,
  routeLayer: null,
  mapLoaded: false,
  chartPace: null,
  chartHr: null,
};

/* ============================================================
   UTILITAS
   ============================================================ */

/** Haversine distance antara dua koordinat [lat, lon] dalam meter */


/** Format menit:detik dari detik total */


/** Format durasi HH:MM:SS dari detik */


/** Format tanggal WIB untuk tampilan */


/** Format waktu WIB singkat HH:MM WIB */


/** Escape XML */


/** PRNG sederhana berdasarkan seed untuk reprodusibilitas */


/** Clamp nilai */


/* ============================================================
   PARSER GPX
   ============================================================ */


/* ============================================================
   SIMULASI AKTIVITAS
   ============================================================ */

/**
 * Buat array kecepatan per-meter (m/s) sepanjang rute,
 * dengan variasi acak bertahap dan tren split.
 *
 * Prinsip:
 * - targetSpeed = basePace dalam m/s
 * - split: kecepatan di awal vs akhir berbeda berdasar splitPct
 *   splitPct negatif → akhir lebih cepat (negative split)
 * - variance: perubahan bertahap via noise Perlin-sederhana
 * - rata-rata akhir = targetSpeed dijaga
 */


// Smoothed grades stay within continuous GPX runs; missing elevations and segment gaps stay unknown.




function syncTerrainOptions() {
  const terrain=buildTerrainModel(state.gpx),available=terrain.hasElevation;
  document.getElementById('paceFollowElevation').disabled=!available;
  document.getElementById('hrFollowElevation').disabled=!available;
  const message=!state.gpx?'Unggah GPX dengan elevasi untuk mengaktifkan opsi elevasi.':
    !available?'GPX ini tidak memiliki data elevasi yang dapat digunakan. Pengaturan biasa tetap berlaku.':
    !terrain.complete?'Data elevasi tersedia sebagian. Opsi hanya bekerja pada bagian yang memiliki data.':
    'Data elevasi tersedia. Opsi mengikuti elevasi bisa diaktifkan.';
  document.getElementById('terrainAvailability').textContent=message;
}

// Seeded synthetic signals: shared effort, lagged HR, and cadence with local rhythm variation.
// These curves are an illustration, not a physiological measurement model.





// Elevation always comes from GPX. Null values and segment gaps stay unknown.


// Speed anchors: 2024 Adult Compendium, level running. Interpolate between anchors.



// 2024 Adult Compendium: level walking and outdoor bicycling speed bands.
// https://pacompendium.com/walking/ https://pacompendium.com/bicycling/
// Linear interpolation is a simulation approximation, not a personal measurement.





/**
 * Estimasi kalori menggunakan formula berbasis HR (Keytel et al., 2005).
 * Laki-laki:   kcal/min = (-55.0969 + 0.6309×HR + 0.1988×BB + 0.2017×usia) / 4.184
 * Perempuan:   kcal/min = (-20.4022 + 0.4472×HR − 0.1263×BB + 0.0740×usia) / 4.184
 */

/* ============================================================
   GENERATOR TCX
   ============================================================ */


/* ============================================================
   UI – TEMA
   ============================================================ */
function initTheme() {
  const saved = localStorage.getItem('pns-theme');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('pns-theme', theme);
  const sun = document.getElementById('iconSun');
  const moon = document.getElementById('iconMoon');
  if (theme === 'dark') {
    sun.style.display = 'block';
    moon.style.display = 'none';
  } else {
    sun.style.display = 'none';
    moon.style.display = 'block';
  }
  // Update slider warna setelah tema ganti
  updateSliderBg(document.getElementById('paceVar'));
  updateSliderBg(document.getElementById('paceSplit'));
  if(state.sim)drawCharts(state.sim);
}

document.getElementById('themeToggle').addEventListener('click', () => {
  const cur = document.documentElement.getAttribute('data-theme');
  applyTheme(cur === 'dark' ? 'light' : 'dark');
});

function updateSliderBg(slider) {
  const min = Number(slider.min);
  const max = Number(slider.max);
  const val = Number(slider.value);
  const pct = ((val - min) / (max - min)) * 100;
  slider.style.background = `linear-gradient(to right, #F36C21 0%, #F36C21 ${pct}%, var(--border) ${pct}%, var(--border) 100%)`;
}

/* ============================================================
   UI – SLIDER
   ============================================================ */
function initSliders() {
  const paceVar = document.getElementById('paceVar');
  const paceSplit = document.getElementById('paceSplit');
  const varLabel = document.getElementById('varLabel');
  const splitLabel = document.getElementById('splitLabel');

  function updateVar() {
    varLabel.textContent = `${paceVar.value}%`;
    updateSliderBg(paceVar);
    scheduleUpdate();
  }
  function updateSplit() {
    const v = Number(paceSplit.value);
    splitLabel.textContent = v === 0 ? '0%' : (v < 0 ? `−${Math.abs(v)}%` : `+${v}%`);
    updateSliderBg(paceSplit);
    scheduleUpdate();
  }

  paceVar.addEventListener('input', updateVar);
  paceSplit.addEventListener('input', updateSplit);
  const hrSplit=document.getElementById('hrSplit');
  const updateHrSplit=()=>{const value=Number(hrSplit.value);document.getElementById('hrSplitLabel').textContent=(value>0?'+':value<0?'−':'')+Math.abs(value)+'%';updateSliderBg(hrSplit);scheduleUpdate();};
  hrSplit.addEventListener('input',updateHrSplit);
  updateVar(); updateSplit(); updateHrSplit();
}

/* ============================================================
   UI – DEVICE SELECTOR
   ============================================================ */
function initCardToggles() {
  document.querySelectorAll('.card-toggle').forEach(button => {
    button.addEventListener('click', () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      document.getElementById(button.getAttribute('aria-controls')).hidden = !open;
    });
  });
}

function initDeviceSelector() {
  const brand=document.getElementById('deviceBrand'),model=document.getElementById('deviceModel');
  const remembered={amazfit:DEFAULT_DEVICE_ID,garmin:'garmin-fr165',coros:'coros-pace-3'};
  const syncDevice=()=>{
    const enabled=document.getElementById('deviceEnabled').checked;
    brand.disabled=!enabled;model.disabled=!enabled;
    const profile=resolveDeviceProfile(model.value);
    remembered[brand.value]=profile.id;
    const label=enabled?profile.creatorName:'Tanpa perangkat';
    document.getElementById('deviceChip').textContent=label;
    document.getElementById('previewDeviceName').textContent=label;
    document.getElementById('previewDeviceIcon').hidden=!enabled;
    scheduleUpdate();
  };
  const renderModels=()=>{
    model.replaceChildren();const groups=new Map();
    DEVICE_PROFILES.filter(profile=>profile.brand===brand.value).forEach(profile=>{
      if(!groups.has(profile.group)){const group=document.createElement('optgroup');group.label=profile.group;groups.set(profile.group,group);model.appendChild(group);}
      const option=document.createElement('option');option.value=profile.id;option.textContent=profile.model;groups.get(profile.group).appendChild(option);
    });
    model.value=remembered[brand.value];syncDevice();
  };
  brand.addEventListener('change',renderModels);model.addEventListener('change',syncDevice);
  document.getElementById('deviceEnabled').addEventListener('change',syncDevice);renderModels();
}

/* ============================================================
   UI – DEFAULT DATE
   ============================================================ */
function initDefaults() {
  const today = new Date();
  // Format YYYY-MM-DD
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  document.getElementById('runDate').value = `${yyyy}-${mm}-${dd}`;
}

function initServiceMode(){
  const params=new URLSearchParams(location.search),selected=params.get('olahraga')||(params.has('rute')?'lari':null);
  const valid=selected&&Object.hasOwn(ACTIVITY_PROFILES,selected);
  document.getElementById('serviceChooser').hidden=!!valid;
  document.getElementById('serviceTool').hidden=!valid;
  if(!valid)return false;
  activeActivity=activityProfile(selected);const profile=activeActivity,bike=isCycling();
  document.title=`${profile.label} — Ruang Pelayanan PNS`;
  const put=(selector,text)=>{document.querySelector(selector).textContent=text;};
  put('.tool-heading .breadcrumb','Ruang Pelayanan / '+profile.label);
  put('.tool-heading .eyebrow','SIMULASI '+profile.label.toUpperCase());
  put('.tool-heading h1',bike?'Rute kamu. Kecepatan kamu.':'Rute kamu. Pace kamu.');
  put('#toolDescription',`Unggah GPX, atur simulasi ${profile.label.toLowerCase()}, lalu unduh file TCX.`);
  put('#sectionGpx h2','Rute '+profile.label.toLowerCase());
  put('#paceToggle span',bike?'Kecepatan & split':'Pace & split');
  put('#variationLabel',bike?'Variasi kecepatan':'Variasi pace');
  put('#movementSplitLabel',bike?'Tren kecepatan':'Split pace');
  put('#paceFollowLabel',bike?'Kecepatan mengikuti elevasi':'Pace mengikuti elevasi');
  put('#hrFollowMovementLabel',bike?'HR mengikuti kecepatan':'HR mengikuti pace');
  document.getElementById('paceInputGroup').hidden=bike;document.getElementById('speedInputGroup').hidden=!bike;
  const defaults={paceMin:Math.floor(profile.pace/60),paceSec:profile.pace%60,runName:profile.name,cadAvg:profile.cad,hrMin:profile.hrMin,hrAvg:profile.hrAvg,hrMax:profile.hrMax,hrStart:profile.hrStart,hrWarmupKm:profile.warmup,hrSplit:profile.hrSplit};
  for(const [id,value]of Object.entries(defaults))document.getElementById(id).value=value;
  put('#hrPatternNote',`Contoh awal ${profile.hrStart} bpm; sesuaikan dengan pola simulasi yang kamu inginkan.`);
  document.getElementById('cadAvg').min=profile.cadMin;document.getElementById('cadAvg').max=profile.cadMax;
  document.getElementById('paceMin').min=Math.floor(profile.paceMin/60);document.getElementById('paceMin').max=Math.floor(profile.paceMax/60);
  document.getElementById('paceMin').disabled=bike;document.getElementById('paceSec').disabled=bike;document.getElementById('avgSpeedKmh').disabled=!bike;
  document.getElementById('cadEnabled').checked=!bike;
  document.getElementById('runName').placeholder='Nama aktivitas '+profile.label.toLowerCase();
  put('#previewName',profile.name);put('#previewAthlete',profile.id==='lari'?'Runner':bike?'Pesepeda':'Pejalan kaki');
  put('#cadenceInputUnit',bike?'rpm':'langkah/menit');
  put('#cadenceInputLabel',bike?'Cadence kayuhan rata-rata':'Cadence rata-rata');
  put('#movementSummaryLabel',bike?'Kecepatan rata-rata':'Pace rata-rata');
  put('#movementChartTitle',bike?'KECEPATAN':'PACE');
  put('#movementAverageLabel',bike?'Kecepatan rata-rata':'Pace rata-rata');
  put('#splitMovementHeading',bike?'Km/jam':'Pace');
  document.getElementById('chartPace').setAttribute('aria-label',bike?'Grafik kecepatan menurut jarak':'Grafik pace menurut jarak');
  document.getElementById('chartCadence').setAttribute('aria-label',bike?'Grafik cadence kayuhan dalam rpm':'Grafik cadence langkah per menit');
  if(bike){
    document.getElementById('paceSplit').value=0;
    const hints=document.querySelector('#paceBody .slider-hint-row');hints.firstElementChild.textContent='Negatif · makin pelan';hints.lastElementChild.textContent='Positif · makin cepat';
    put('#movementHelp summary','Penjelasan kecepatan & split');
    put('#movementHelp .help-content','Durasi mengikuti jarak dan kecepatan rata-rata (km/jam). Variasi mengatur perubahan kecepatan. Tren positif makin cepat, negatif makin pelan. Opsi elevasi memperlambat tanjakan dan mempercepat turunan, dengan durasi total tetap sesuai target.');
    put('#sensorHelp .help-content','HR dan cadence kayuhan opsional. HR awal, pemanasan, serta split HR bekerja seperti pada mode lari. Cadence sepeda memakai putaran pedal per menit (rpm), bukan jumlah langkah. Contoh sepeda Zepp tidak berisi cadence, sehingga opsi ini awalnya dimatikan.');
  }
  if(profile.id!=='lari'){
    const age=document.getElementById('age'),sex=document.getElementById('sex');age.closest('.form-group').hidden=true;sex.closest('.form-group').hidden=true;
    age.disabled=true;sex.disabled=true;document.querySelector('#profileBody .form-row').style.gridTemplateColumns='1fr';
    const help=document.querySelector('#profileBody .help-content');help.replaceChildren();
    const p=document.createElement('p');p.textContent=`Estimasi kalori ${profile.label.toLowerCase()} memakai MET sesuai kecepatan, berat badan, dan durasi. Tetap dihitung saat HR dimatikan; usia dan jenis kelamin tidak digunakan pada mode ini. Angka ini estimasi simulasi, bukan pengukuran tubuh.`;
    const a=document.createElement('a');a.href='https://pacompendium.com/'+(bike?'bicycling/':'walking/');a.textContent='Acuan MET '+profile.label.toLowerCase();a.target='_blank';a.rel='noopener';help.append(p,a);
  }
  document.getElementById('walkingFormatHelp').hidden=profile.id!=='jalan';
  return true;
}

/* ============================================================
   UI – GPX UPLOAD
   ============================================================ */
function initGpxUpload() {
  const dropZone = document.getElementById('dropZone');
  const gpxInput = document.getElementById('gpxInput');
  const btnChange = document.getElementById('btnChangeGpx');

  dropZone.addEventListener('click', () => gpxInput.click());
  dropZone.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') gpxInput.click(); });
  gpxInput.addEventListener('change', e => {
    if (e.target.files[0]) loadGpxFile(e.target.files[0]);
  });

  dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
  dropZone.addEventListener('drop', e => {
    e.preventDefault();
    dropZone.classList.remove('drag-over');
    const f = e.dataTransfer.files[0];
    if (f) loadGpxFile(f);
  });

  btnChange.addEventListener('click', e => {
    e.stopPropagation();
    gpxInput.value = '';
    gpxInput.click();
  });
}

function loadGpxFile(file,{saveHistory=true,seed=null,onLoaded=null,routeId=null}={}) {
  const errEl = document.getElementById('gpxError');
  errEl.style.display = 'none';

  if (!file.name.toLowerCase().endsWith('.gpx')) {
    showGpxError('File harus berekstensi .gpx'); return;
  }
  if (file.size === 0) {
    showGpxError('File kosong.'); return;
  }
  if (file.size > 10 * 1024 * 1024) {
    showGpxError('File terlalu besar (maks 10 MB).'); return;
  }

  const reader = new FileReader();
  reader.onload = e => {
    const text = e.target.result;
    const result = parseGPX(text);
    if (!result.ok) {
      showGpxError(result.error);
      return;
    }
    state.gpx = result;
    state.routeText = text;
    state.routeId = routeId;
    showGpxInfo(file.name, result);
    if(saveHistory)window.PNSPortal?.saveRoute({filename:file.name,distance:result.totalDist,points:result.allPts.length,activityType:activeActivity.id},text).catch(error=>{const message=document.getElementById('downloadStatus');message.textContent='Rute siap, tetapi riwayat belum tersimpan: '+error.message;message.hidden=false;});
    renderMap(result);
    state.varianceSeed = seed??Math.random();
    scheduleUpdate();
    onLoaded?.();
  };
  reader.onerror = () => showGpxError('Gagal membaca file.');
  reader.readAsText(file);
}

function showGpxError(msg) {
  const errEl = document.getElementById('gpxError');
  errEl.textContent = `⚠ ${msg}`;
  errEl.style.display = 'block';
  document.getElementById('gpxInfo').style.display = 'none';
  state.gpx = null;state.sim=null;state.routeText='';state.routeId=null;
  document.getElementById('summaryContent').style.display='none';document.getElementById('summaryEmpty').style.display='block';
  document.querySelector('#summaryEmpty p').textContent='Unggah GPX yang valid untuk melihat pratinjau.';
  document.getElementById('map').style.display='none';document.getElementById('mapFallback').style.display='none';document.getElementById('mapEmpty').style.display='flex';
  updateActionButtons();
}

function showGpxInfo(filename, gpx) {
  document.getElementById('gpxFileName').textContent = filename;
  document.getElementById('gpxPoints').textContent = gpx.totalPts.toLocaleString('id-ID');
  document.getElementById('gpxDist').textContent = (gpx.totalDist / 1000).toFixed(3);
  document.getElementById('gpxSegs').textContent = gpx.segmentCount;
  document.getElementById('gpxInfo').style.display = 'block';
  document.getElementById('gpxError').style.display = 'none';
}

/* ============================================================
   PETA
   ============================================================ */
function renderMap(gpx) {
  const mapEl = document.getElementById('map');
  const mapEmpty = document.getElementById('mapEmpty');
  const mapFallback = document.getElementById('mapFallback');

  mapEmpty.style.display = 'none';

  // Ambil semua koordinat
  const latlngs = gpx.allPts.map(p => [p.lat, p.lon]);

  if (typeof L === 'undefined') {
    // Leaflet tidak tersedia, gambar SVG fallback
    renderFallbackMap(gpx, latlngs);
    return;
  }

  mapEl.style.display = 'block';
  mapFallback.style.display = 'none';

  if (state.map) {
    // Reset peta yang sudah ada
    if (state.routeLayer) state.map.removeLayer(state.routeLayer);
    state.routeLayer = L.polyline(latlngs, {
      color: '#F36C21', weight: 4, opacity: .9,
    }).addTo(state.map);
    state.map.fitBounds(state.routeLayer.getBounds(), { padding: [20, 20] });
    return;
  }

  try {
    state.map = L.map('map', { zoomControl: true });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      maxZoom: 19,
    }).addTo(state.map);

    state.routeLayer = L.polyline(latlngs, {
      color: '#F36C21', weight: 4, opacity: .9,
    }).addTo(state.map);
    state.map.fitBounds(state.routeLayer.getBounds(), { padding: [20, 20] });
    state.mapLoaded = true;
  } catch (err) {
    console.warn('Leaflet error, fallback ke canvas:', err);
    renderFallbackMap(gpx, latlngs);
  }
}

function renderFallbackMap(gpx, latlngs) {
  document.getElementById('map').style.display = 'none';
  const fb = document.getElementById('mapFallback');
  fb.style.display = 'block';
  const canvas = document.getElementById('mapCanvas');
  const ctx = canvas.getContext('2d');
  const W = fb.clientWidth || 400;
  const H = 280;
  canvas.width = W;
  canvas.height = H;

  const lats = latlngs.map(p => p[0]);
  const lons = latlngs.map(p => p[1]);
  const minLat = Math.min(...lats), maxLat = Math.max(...lats);
  const minLon = Math.min(...lons), maxLon = Math.max(...lons);
  const pad = 20;

  function toXY([lat, lon]) {
    const x = pad + (lon - minLon) / (maxLon - minLon + 1e-9) * (W - pad * 2);
    const y = H - pad - (lat - minLat) / (maxLat - minLat + 1e-9) * (H - pad * 2);
    return [x, y];
  }

  const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
  ctx.fillStyle = isDark ? '#2A2D2A' : '#E8EAE8';
  ctx.fillRect(0, 0, W, H);

  ctx.beginPath();
  for (let i = 0; i < latlngs.length; i++) {
    const [x, y] = toXY(latlngs[i]);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.strokeStyle = '#F36C21';
  ctx.lineWidth = 3;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // Titik awal
  const [sx, sy] = toXY(latlngs[0]);
  ctx.beginPath();
  ctx.arc(sx, sy, 6, 0, Math.PI * 2);
  ctx.fillStyle = '#F36C21';
  ctx.fill();
  ctx.strokeStyle = 'white';
  ctx.lineWidth = 2;
  ctx.stroke();
}

/* ============================================================
   GRAFIK
   ============================================================ */
function sampleTrackpointAtDistance(sim,distance) {
  const pts=sim.trackpoints,d=clamp(distance,0,sim.stats.totalDist);
  let lo=0,hi=pts.length-1;
  while(lo<hi-1){const m=(lo+hi)>>1;if(pts[m].dist<=d)lo=m;else hi=m;}
  const a=pts[lo],b=pts[hi],t=b.dist>a.dist?clamp((d-a.dist)/(b.dist-a.dist),0,1):0;
  const lerp=k=>Number.isFinite(a[k])&&Number.isFinite(b[k])?a[k]+(b[k]-a[k])*t:null;
  return {dist:d,sec:lerp('sec'),speed:lerp('speed'),hr:lerp('hr'),cad:lerp('cad')};
}
function drawCharts(sim) {
  const pts=sim.trackpoints;
  drawActivityChart('chartPace',pts,p=>p.speed>0?(isCycling()?p.speed*3.6:1000/p.speed):null,'#f36c21',isCycling()?fmtSpeed:fmtPace,!isCycling());
  drawActivityChart('chartElevation',pts,p=>p.ele,'#c9a74e',v=>`${Math.round(v)} m`);
  if(sim.stats.hrEnabled)drawActivityChart('chartHr',pts,p=>p.hr,'#ef6268',v=>`${Math.round(v)}`);
  if(sim.stats.cadEnabled)drawActivityChart('chartCadence',pts,p=>p.cad,'#e589ba',v=>`${Math.round(v)}`);
  updateChartOverlays();
}
function drawActivityChart(id,points,value,color,format,invert=false) {
  const canvas=document.getElementById(id);
  if(!canvas||canvas.closest('[hidden]'))return;
  const ctx=canvas.getContext('2d'),W=Math.max(240,canvas.clientWidth||400),H=150;
  const dpr=Math.min(window.devicePixelRatio||1,2);
  canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);ctx.scale(dpr,dpr);
  const pad={l:37,r:10,t:12,b:25},cW=W-pad.l-pad.r,cH=H-pad.t-pad.b;
  const style=getComputedStyle(canvas.closest('.activity-preview'));
  const grid=style.getPropertyValue('--plot-grid').trim(),muted=style.getPropertyValue('--preview-muted').trim();
  const valid=points.map(value).filter(Number.isFinite);
  ctx.clearRect(0,0,W,H);
  if(!valid.length){canvas._plotGeometry=null;ctx.fillStyle=muted;ctx.font='10px Arial';ctx.textAlign='center';ctx.fillText('GPX tanpa data elevasi',W/2,H/2);return;}
  const low=Math.min(...valid),high=Math.max(...valid),margin=Math.max((high-low)*.12,invert?4:2);
  const min=low-margin,max=high+margin,total=points[points.length-1].dist||1;
  const x=d=>pad.l+d/total*cW;
  const y=v=>pad.t+(invert?(v-min)/(max-min):1-(v-min)/(max-min))*cH;
  ctx.lineWidth=1;ctx.font='10px Arial';ctx.textAlign='right';
  for(let i=0;i<=3;i++){
    const v=min+(max-min)*i/3,yy=y(v);
    ctx.strokeStyle=grid;ctx.beginPath();ctx.moveTo(pad.l,yy);ctx.lineTo(W-pad.r,yy);ctx.stroke();
    ctx.fillStyle=muted;ctx.fillText(format(v),pad.l-7,yy+4);
  }
  const stride=Math.max(1,Math.ceil(points.length/650));
  const sampled=points.filter((p,i)=>i%stride===0||i===points.length-1);
  let group=[];
  function paintGroup(){
    if(!group.length)return;
    ctx.beginPath();group.forEach((p,i)=>i?ctx.lineTo(x(p.dist),y(value(p))):ctx.moveTo(x(p.dist),y(value(p))));
    ctx.strokeStyle=color;ctx.lineWidth=1.6;ctx.stroke();
    ctx.lineTo(x(group[group.length-1].dist),H-pad.b);ctx.lineTo(x(group[0].dist),H-pad.b);ctx.closePath();
    ctx.globalAlpha=.17;ctx.fillStyle=color;ctx.fill();ctx.globalAlpha=1;group=[];
  }
  for(const p of sampled){if(Number.isFinite(value(p)))group.push(p);else paintGroup();}paintGroup();
  ctx.fillStyle=muted;ctx.font='10px Arial';
  const ticks=W<340?3:4;
  for(let i=0;i<=ticks;i++){
    const d=total*i/ticks;ctx.textAlign=i===0?'left':i===ticks?'right':'center';
    ctx.fillText(total<1000?`${Math.round(d)} m`:`${(d/1000).toFixed(1)} km`,x(d),H-7);
  }
  canvas._plotGeometry={pad,W,H,min,max,total,invert,color};
}
let chartDistance=0;
function setChartDistance(distance) {
  if(!state.sim)return;
  chartDistance=clamp(Number(distance)||0,0,state.sim.stats.totalDist);
}
let chartHover=null;
let chartSelectionActive=false;
const chartIds=['chartPace','chartElevation','chartHr','chartCadence'];
function updateChartOverlays() {
  if(!state.sim||!state.gpx)return;
  const distance=chartDistance;
  const point=sampleTrackpointAtDistance(state.sim,distance),ele=positionAtDistance(state.gpx,distance).ele;
  const series={chartPace:{name:isCycling()?'Kecepatan':'Pace',value:isCycling()?point.speed*3.6:1000/point.speed,text:formatMovement(1000/point.speed)},
    chartElevation:{name:'Elevasi',value:ele,text:Number.isFinite(ele)?`${ele.toFixed(1)} m`:'Tidak tersedia'},
    chartHr:{name:'Heart rate',value:point.hr,text:`${Math.round(point.hr)} bpm`},
    chartCadence:{name:'Cadence',value:point.cad,text:`${Math.round(point.cad)} ${activeActivity.cadUnit}`}};
  for(const id of chartIds){
    const canvas=document.getElementById(id),frame=canvas.parentElement,geometry=canvas._plotGeometry;
    const cursor=frame.querySelector('.chart-crosshair'),tooltip=frame.querySelector('.chart-tooltip');
    const active=!!chartHover && chartHover.id===id;
    if(!geometry||canvas.closest('[hidden]')||(!chartSelectionActive&&!chartHover)){cursor.hidden=true;tooltip.hidden=true;continue;}
    const {pad,W,H,min,max,total,invert,color}=geometry;
    const x=pad.l+clamp(distance/total,0,1)*(W-pad.l-pad.r);
    const data=series[id],hasValue=Number.isFinite(data.value);
    const y=hasValue?pad.t+(invert?(data.value-min)/(max-min):1-(data.value-min)/(max-min))*(H-pad.t-pad.b):pad.t+35;
    cursor.hidden=false;cursor.style.left=`${x}px`;cursor.style.setProperty('--series-color',color);
    const dot=cursor.querySelector('i');dot.hidden=!hasValue;dot.style.top=`${clamp(y-pad.t,0,H-pad.t-pad.b)}px`;
    tooltip.hidden=!active;
    if(active){
      const distText=state.sim.stats.totalDist<1000?`${Math.round(distance)} m`:`${(distance/1000).toFixed(2)} km`;
      tooltip.innerHTML=`<span>${data.name}</span><strong>${data.text}</strong><small>${distText} · ${fmtDur(point.sec)}</small>`;
      const tipWidth=tooltip.offsetWidth||130;
      tooltip.style.left=`${clamp(x-tipWidth/2,2,W-tipWidth-2)}px`;
      tooltip.style.top=`${clamp(y-72,3,H-70)}px`;
    }
  }
}
function initPreviewControls() {
  const syncSensors=()=>{
    document.getElementById('hrFields').disabled=!document.getElementById('hrEnabled').checked;
    document.getElementById('cadFields').disabled=!document.getElementById('cadEnabled').checked;
    syncTerrainOptions();
    document.getElementById('hrPlateauKm').disabled=!document.getElementById('hrPlateauEnabled').checked;
    scheduleUpdate();
  };
  ['hrEnabled','cadEnabled','hrPlateauEnabled'].forEach(id=>document.getElementById(id).addEventListener('change',syncSensors));syncSensors();
  ['paceFollowElevation','hrFollowPace','hrFollowElevation'].forEach(id=>document.getElementById(id).addEventListener('change',scheduleUpdate));
  let frame=null,pending=null;
  const fromPointer=(id,e)=>{
    if(!state.sim)return;
    pending={id,x:e.clientX};
    if(frame!==null)return;
    frame=requestAnimationFrame(()=>{
      frame=null;if(!pending||!state.sim)return;
      const {id,x}=pending;pending=null;
      const canvas=document.getElementById(id),rect=canvas.getBoundingClientRect(),g=canvas._plotGeometry;
      if(!g)return;
      const fraction=clamp((x-rect.left-g.pad.l)/(rect.width-g.pad.l-g.pad.r),0,1);
      chartHover={id};chartSelectionActive=true;
      setChartDistance(Math.round(fraction*state.sim.stats.totalDist));updateChartOverlays();
    });
  };
  for(const id of chartIds){
    const canvas=document.getElementById(id);canvas.setAttribute('aria-describedby',id+'Tooltip');
    canvas.addEventListener('pointermove',e=>fromPointer(id,e));
    canvas.addEventListener('pointerdown',e=>fromPointer(id,e));
    const leave=()=>{pending=null;chartHover=null;chartSelectionActive=false;updateChartOverlays();};
    canvas.addEventListener('pointerleave',leave);canvas.addEventListener('pointercancel',leave);canvas.addEventListener('blur',leave);
    canvas.addEventListener('keydown',e=>{
      if(!state.sim)return;
      const step=e.shiftKey?100:1;let distance=chartDistance;
      if(e.key==='ArrowRight')distance+=step;else if(e.key==='ArrowLeft')distance-=step;
      else if(e.key==='Home')distance=0;else if(e.key==='End')distance=state.sim.stats.totalDist;else return;
      e.preventDefault();chartHover={id};chartSelectionActive=true;setChartDistance(distance);updateChartOverlays();
    });
  }
  if(typeof ResizeObserver!=='undefined'){
    let previousWidth=-1;
    const observer=new ResizeObserver(entries=>{
      const width=entries[0].contentRect.width;
      if(width===previousWidth)return;previousWidth=width;
      if(width<=0)return;
      requestAnimationFrame(()=>{
        if(document.getElementById('previewBody').hidden)return;
        if(state.map){state.map.invalidateSize();if(state.routeLayer)state.map.fitBounds(state.routeLayer.getBounds(),{padding:[20,20]});}
        if(state.sim)drawCharts(state.sim);
      });
    });
    observer.observe(document.getElementById('previewBody'));
  }
  document.getElementById('previewToggle').addEventListener('click',()=>{
    const button=document.getElementById('previewToggle'),open=button.getAttribute('aria-expanded')!=='true';
    button.setAttribute('aria-expanded',String(open));document.getElementById('previewBody').hidden=!open;
    chartHover=null;chartSelectionActive=false;
    if(open)requestAnimationFrame(()=>{if(state.map)state.map.invalidateSize();if(state.gpx)renderMap(state.gpx);if(state.sim)drawCharts(state.sim);});
  });
}

function getSettings() {
  const paceMin = Number(document.getElementById('paceMin').value) || 7;
  const paceSec = Number(document.getElementById('paceSec').value);
  const avgPaceSecPerKm = isCycling()?3600/Number(document.getElementById('avgSpeedKmh').value):paceMin * 60 + clamp(paceSec, 0, 59);

  const dateVal = document.getElementById('runDate').value; // YYYY-MM-DD
  const timeVal = document.getElementById('runTime').value || '07:30'; // HH:MM
  const [hh, mm2] = timeVal.split(':').map(Number);

  // Konversi WIB (UTC+7) ke UTC
  let startUtcMs;
  if (dateVal) {
    const [y, mo, d] = dateVal.split('-').map(Number);
    // WIB = UTC+7, jadi UTC = waktu lokal - 7 jam
    const wibMs = Date.UTC(y, mo - 1, d, hh, mm2, 0);
    startUtcMs = wibMs - 7 * 3600 * 1000;
  } else {
    startUtcMs = Date.now() - 7 * 3600 * 1000;
  }

  return {
    activityType:activeActivity.id,
    avgPaceSecPerKm,
    weightKg: Number(document.getElementById('weightKg').value),
    age: Number(document.getElementById('age').value),
    sex: document.getElementById('sex').value,
    hrEnabled: document.getElementById('hrEnabled').checked,
    hrFollowPace: document.getElementById('hrEnabled').checked && document.getElementById('hrFollowPace').checked,
    hrFollowElevation: document.getElementById('hrEnabled').checked && !document.getElementById('hrFollowElevation').disabled && document.getElementById('hrFollowElevation').checked,
    paceFollowElevation: !document.getElementById('paceFollowElevation').disabled && document.getElementById('paceFollowElevation').checked,
    cadEnabled: document.getElementById('cadEnabled').checked,
    variancePct: Number(document.getElementById('paceVar').value),
    splitPct: Number(document.getElementById('paceSplit').value)*(isCycling()?-1:1),
    hrMin: Number(document.getElementById('hrMin').value),
    hrAvg: Number(document.getElementById('hrAvg').value),
    hrMax: Number(document.getElementById('hrMax').value),
    hrStart: Number(document.getElementById('hrStart').value),
    hrWarmupKm: Number(document.getElementById('hrWarmupKm').value),
    hrSplitPct: Number(document.getElementById('hrSplit').value),
    hrPlateauEnabled: document.getElementById('hrPlateauEnabled').checked,
    hrPlateauKm: Number(document.getElementById('hrPlateauKm').value),
    cadAvg: Number(document.getElementById('cadAvg').value),
    device: document.getElementById('deviceModel').value,
    includeDevice: document.getElementById('deviceEnabled').checked,
    runName: document.getElementById('runName').value.trim() || activeActivity.name,
    runDesc: document.getElementById('runDesc').value.trim(),
    startUtcMs,
    seed: state.varianceSeed,
  };
}

function validateSettings(settings,gpx=state.gpx) {
  const e=[];
  let profile;try{profile=activityProfile(settings.activityType);}catch(error){return [error.message];}
  const finite=Number.isFinite;
  if(!finite(settings.weightKg)||settings.weightKg<25||settings.weightKg>300)e.push('Berat badan harus 25–300 kg.');
  if(profile.id==='lari'&&(!finite(settings.age)||settings.age<18||settings.age>100||!Number.isInteger(settings.age)))e.push('Usia harus 18–100 tahun.');
  if(!finite(settings.avgPaceSecPerKm)||settings.avgPaceSecPerKm<profile.paceMin||settings.avgPaceSecPerKm>profile.paceMax)e.push(profile.id==='sepeda'?'Kecepatan harus 3–80 km/jam.':`Pace harus antara ${fmtPace(profile.paceMin)} dan ${fmtPace(profile.paceMax)} /km.`);
  if(!finite(settings.startUtcMs))e.push('Tanggal dan waktu mulai harus valid.');
  if(settings.includeDevice!==false){try{resolveDeviceProfile(settings.device);}catch(error){e.push(error.message);}}
  if(settings.hrEnabled!==false){
    if(![settings.hrMin,settings.hrAvg,settings.hrMax].every(n=>finite(n)&&n>=40&&n<=220))e.push('HR harus 40–220 bpm.');
    if(settings.hrMin>settings.hrAvg||settings.hrAvg>settings.hrMax)e.push('HR minimum ≤ rata-rata ≤ maksimum.');
    if(settings.hrStart!==undefined){
      if(!finite(settings.hrStart)||settings.hrStart<settings.hrMin||settings.hrStart>settings.hrMax)e.push('HR awal harus berada di antara HR minimum dan maksimum.');
      if(!finite(settings.hrWarmupKm)||settings.hrWarmupKm<.1||settings.hrWarmupKm>5)e.push('Pemanasan HR harus 0,1–5 km.');
      if(!finite(settings.hrSplitPct)||settings.hrSplitPct< -30||settings.hrSplitPct>30)e.push('Split HR harus −30% hingga +30%.');
      if(settings.hrPlateauEnabled===true){
        if(!finite(settings.hrPlateauKm)||settings.hrPlateauKm<.1)e.push('Isi kilometer mulai stabil, minimal 0,1 km.');
        else if(gpx&&(settings.hrPlateauKm*1000<=hrPattern(settings,gpx.totalDist).warmupM||settings.hrPlateauKm*1000>=gpx.totalDist))e.push('Kilometer mulai stabil harus setelah pemanasan dan sebelum akhir rute.');
      }
    }
  }
  if(settings.cadEnabled!==false&&(!finite(settings.cadAvg)||settings.cadAvg<profile.cadMin||settings.cadAvg>profile.cadMax))e.push(`Cadence harus ${profile.cadMin}–${profile.cadMax} ${profile.id==='sepeda'?'rpm':'langkah/menit'}.`);
  return e;
}

let _updateTimer = null;
function scheduleUpdate() {
  clearTimeout(_updateTimer);
  _updateTimer = setTimeout(doUpdate, 150);
}

function doUpdate(keepSeed = true) {
  if (!keepSeed) state.varianceSeed = Math.random();

  syncTerrainOptions();
  const settings = getSettings();
  const hrErr = document.getElementById('hrError');

  const valErrors = validateSettings(settings);
  if (valErrors.length) {
    hrErr.textContent = valErrors.join(' ');
    hrErr.style.display = 'block';
  } else {
    hrErr.style.display = 'none';
  }

  if (!state.gpx || valErrors.length) {
    state.sim=null;
    document.getElementById('summaryContent').style.display='none';
    document.getElementById('summaryEmpty').style.display='block';
    document.querySelector('#summaryEmpty p').textContent=valErrors.length?'Perbaiki isian untuk memperbarui pratinjau.':'Unggah GPX untuk melihat pratinjau aktivitas.';
    updateActionButtons();
    return;
  }

  // Jalankan simulasi
  try {
    const sim = runSimulation(state.gpx, settings);
    if(sim.stats.calories.kcal>65535)throw new Error('Estimasi kalori melebihi batas TCX (65.535 kcal). Periksa jarak atau berat badan.');
    state.sim = sim;

    updateSummary(sim, settings);
    updateSplitTable(sim.splits);
    drawCharts(sim);
    updateActionButtons();
  } catch (e) {
    state.sim=null;hrErr.textContent=e.message;hrErr.style.display='block';document.getElementById('summaryContent').style.display='none';document.getElementById('summaryEmpty').style.display='block';document.querySelector('#summaryEmpty p').textContent='Pratinjau belum tersedia. Periksa isian.';updateActionButtons();console.error('Simulasi gagal:',e);
  }
}

function updateActionButtons() {
  const ok = !!state.gpx && !!state.sim;
  document.getElementById('btnDownload').disabled = !ok;
  document.getElementById('btnReshuffle').disabled = !ok;
}

function updateSummary(sim, settings) {
  const {stats,splits}=sim;
  const put=(id,value)=>document.getElementById(id).textContent=value;
  document.getElementById('summaryContent').style.display='block';
  document.getElementById('summaryEmpty').style.display='none';
  document.querySelectorAll('[data-hr]').forEach(el=>el.hidden=!stats.hrEnabled);
  document.querySelectorAll('[data-cad]').forEach(el=>el.hidden=!stats.cadEnabled);
  put('previewName',settings.runName);put('previewDate',fmtDateWIB(settings.startUtcMs)+' WIB · Simulasi '+activeActivity.label.toLowerCase());
  put('sumDist',`${(stats.totalDist/1000).toFixed(2)} km`);
  put('sumPace',formatMovement(stats.avgPaceSecPerKm));
  put('sumDur',fmtDur(stats.totalDurSec));put('sumFinish','Selesai '+fmtTimeWIB(settings.startUtcMs+stats.totalDurSec*1000));
  put('sumCalories',`${stats.calories.kcal} kcal`);put('calorieMethod',`${stats.calories.method} · acuan ${settings.weightKg} kg`);
  const elevation=stats.elevation;
  const gain=elevation.hasElevation?`${Math.round(elevation.gain)} m${elevation.complete?'':'*'}`:'Tidak tersedia';
  const loss=elevation.hasElevation?`${Math.round(elevation.loss)} m${elevation.complete?'':'*'}`:'Tidak tersedia';
  put('sumGain',gain);put('gainDetail',gain);put('lossDetail',loss);
  const pattern=hrPattern(settings,stats.totalDist);
  const patternNote=document.getElementById('hrPatternNote');
  patternNote.textContent=!stats.hrEnabled?'Detak jantung tidak disertakan.':
    `Pemanasan sampai km ${(pattern.warmupM/1000).toFixed(2)}. `+(pattern.plateauM!==null?`Tren dasar stabil mulai km ${(pattern.plateauM/1000).toFixed(2)}. `:'Tren dasar berlangsung sampai akhir rute. ')+
    (Math.abs(stats.avgHr-settings.hrAvg)>1?`HR hasil ${stats.avgHr} bpm; target ${settings.hrAvg} bpm belum tercapai karena batas HR dan angka awal tetap dipertahankan.`:`HR rata-rata hasil ${stats.avgHr} bpm.`);
  put('sumHrAvg',stats.hrEnabled?`${stats.avgHr} bpm`:'');put('hrAvgDetail',stats.hrEnabled?`${stats.avgHr} bpm`:'');put('hrMaxDetail',stats.hrEnabled?`${stats.maxHr} bpm`:'');
  put('sumCad',stats.cadEnabled?`${stats.avgCad} ${activeActivity.cadUnit}`:'');put('cadAvgDetail',stats.cadEnabled?`${stats.avgCad} ${activeActivity.cadUnit}`:'');put('cadMaxDetail',stats.cadEnabled?`${stats.maxCad} ${activeActivity.cadUnit}`:'');
  put('paceAvgDetail',formatMovement(stats.avgPaceSecPerKm));put('movingDetail',fmtDur(stats.totalDurSec));
  const full=splits.filter(s=>!s.isPartial),best=full.length?Math.min(...full.map(s=>s.paceSecPerKm)):null;
  put('fastestSplit',best?formatMovement(best):'Belum 1 km');
  setChartDistance(chartDistance);
}
function updateSplitTable(splits) {
  const tbody=document.getElementById('splitTableBody');tbody.innerHTML='';
  const speeds=splits.map(s=>1000/s.paceSecPerKm),maxSpeed=Math.max(...speeds);
  splits.forEach((s,i)=>{
    const tr=document.createElement('tr'),delta=s.elevation.delta;
    const label=s.isPartial?`${(s.distM/1000).toFixed(2)}*`:`${s.km}`;
    tr.innerHTML=`<td>${label}</td><td class="split-pace">${isCycling()?fmtSpeed(3600/s.paceSecPerKm):fmtPace(s.paceSecPerKm)}</td><td class="split-bar-cell"><span class="split-bar" style="width:${Math.max(15,speeds[i]/maxSpeed*100).toFixed(1)}%"></span></td><td>${Number.isFinite(delta)?`${delta>0?'+':''}${Math.round(delta)}`:'—'}</td><td data-hr ${state.sim.stats.hrEnabled?'':'hidden'}>${s.avgHr===null?'—':s.avgHr}</td>`;
    tbody.appendChild(tr);
  });
  const partial=splits.some(s=>s.isPartial);
  let foot=tbody.parentElement.parentElement.nextElementSibling;
  foot.textContent='Δ elev. = beda ketinggian akhir dan awal split (m).'+(partial?' *Sisa jarak, bukan 1 km penuh.':'');
}

/* ============================================================
   INPUT LISTENERS
   ============================================================ */
function initListeners() {
  const textInputs = ['runDate', 'runTime', 'paceMin', 'paceSec', 'avgSpeedKmh', 'hrMin', 'hrAvg', 'hrMax', 'hrStart', 'hrWarmupKm', 'hrPlateauKm', 'cadAvg','weightKg','age','sex'];
  textInputs.forEach(id => {
    document.getElementById(id).addEventListener('change', scheduleUpdate);
    document.getElementById(id).addEventListener('input', scheduleUpdate);
  });

  // Nama dan deskripsi TIDAK memicu simulasi ulang (seed tetap sama)
  ['runName', 'runDesc'].forEach(id => {
    document.getElementById(id).addEventListener('input', () => {
      document.getElementById('previewName').textContent=document.getElementById('runName').value.trim()||activeActivity.name;
    });
  });


  // Pace detik: validasi 0-59
  document.getElementById('paceSec').addEventListener('blur', () => {
    const el = document.getElementById('paceSec');
    let v = parseInt(el.value) || 0;
    if (v < 0) v = 0;
    if (v > 59) v = 59;
    el.value = v;
  });
}

/* ============================================================
   UNDUH TCX
   ============================================================ */
function initDownload() {
  document.getElementById('btnDownload').addEventListener('click', () => {
    clearTimeout(_updateTimer);doUpdate();
    if (!state.sim || !state.gpx) return;
    const settings = getSettings();
    const safeName = settings.runName.replace(/[^a-zA-Z0-9_\- ]/g, '').trim() || 'PNS — Pegawai Negeri Strava';
    const filename = `${safeName}.tcx`;
    window.PNSPortal.requestDownload({filename,name:settings.runName,activityType:activeActivity.id,distance:state.sim.stats.totalDist,pace:state.sim.stats.avgPaceSecPerKm,duration:state.sim.stats.totalDurSec,routeName:document.getElementById('gpxFileName').textContent,routePoints:state.gpx.allPts.length,gpxText:state.routeText,routeId:state.routeId,settings},null);
  });

  document.getElementById('btnReshuffle').addEventListener('click', () => {
    doUpdate(false); // false = generate seed baru
  });
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/* ============================================================
   RESIZE – redraw canvas jika ukuran berubah
   ============================================================ */
let _resizeTimer = null;
window.addEventListener('resize', () => {
  clearTimeout(_resizeTimer);
  _resizeTimer = setTimeout(() => {
    if (state.sim) {
      drawCharts(state.sim);
      if (state.gpx) {
        const fb = document.getElementById('mapFallback');
        if (fb.style.display !== 'none') {
          renderFallbackMap(state.gpx, state.gpx.allPts.map(p => [p.lat, p.lon]));
        }
      }
    }
  }, 200);
});

async function restoreLoginDraft(){
 try{const meta=await window.PNSPortal.takeDraft?.();if(!meta||meta.activityType!==activeActivity.id)return;const s=meta.settings;
  const fields={weightKg:s.weightKg,age:s.age,sex:s.sex,paceMin:Math.floor(s.avgPaceSecPerKm/60),paceSec:s.avgPaceSecPerKm%60,avgSpeedKmh:3600/s.avgPaceSecPerKm,paceVar:s.variancePct,paceSplit:s.splitPct*(isCycling()?-1:1),hrSplit:s.hrSplitPct,runName:s.runName,runDesc:s.runDesc};
  for(const key of ['hrMin','hrAvg','hrMax','hrStart','hrWarmupKm','hrPlateauKm','cadAvg'])fields[key]=s[key];
  const wib=new Date(s.startUtcMs+7*3600000).toISOString();fields.runDate=wib.slice(0,10);fields.runTime=wib.slice(11,16);
  for(const [id,value]of Object.entries(fields))if(value!==undefined)document.getElementById(id).value=value;
  for(const id of ['hrEnabled','cadEnabled','hrFollowPace','hrFollowElevation','paceFollowElevation','hrPlateauEnabled'])document.getElementById(id).checked=!!s[id];
  document.getElementById('deviceEnabled').checked=s.includeDevice;
  if(s.includeDevice){const model=resolveDeviceProfile(s.device);document.getElementById('deviceBrand').value=model.brand;document.getElementById('deviceBrand').dispatchEvent(new Event('change'));document.getElementById('deviceModel').value=model.id;}
  for(const id of ['deviceEnabled','deviceModel','hrEnabled','cadEnabled','hrPlateauEnabled'])document.getElementById(id).dispatchEvent(new Event('change'));
  for(const id of ['paceVar','paceSplit','hrSplit'])document.getElementById(id).dispatchEvent(new Event('input'));
  loadGpxFile(new File([meta.gpxText],meta.routeName,{type:'application/gpx+xml'}),{seed:s.seed,routeId:meta.routeId,saveHistory:!meta.routeId,onLoaded:()=>{const el=document.getElementById('downloadStatus');el.textContent='Login berhasil. Rute dan pengaturan dipulihkan. Klik unduh untuk melanjutkan.';el.hidden=false;}});
 }catch(error){showGpxError(error.message);}
}

/* ============================================================
   INIT
   ============================================================ */
function init() {
  initTheme();
  if(!initServiceMode())return;
  initDefaults();
  initSliders();
  initCardToggles();
  initDeviceSelector();
  initGpxUpload();
  initListeners();
  initDownload();
  initPreviewControls();
  if(!new URLSearchParams(location.search).has('rute'))restoreLoginDraft();
  const savedRoute=new URLSearchParams(location.search).get('rute');
  if(savedRoute)window.PNSPortal.historyFile('route',savedRoute).then(file=>{
    loadGpxFile(new File([file.text],file.filename,{type:'application/gpx+xml'}),{saveHistory:false,routeId:savedRoute});
  }).catch(error=>showGpxError(error.message));
}

document.addEventListener('DOMContentLoaded', init);
