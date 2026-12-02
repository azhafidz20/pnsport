import {readFile,readdir,access} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
for(const directory of ['backend/src','api'])for(const file of await readdir(directory))if(/\.(mjs|js)$/.test(file))execFileSync(process.execPath,['--check',directory+'/'+file],{stdio:'inherit'});
for(const file of ['dist/app.js','dist/portal.js','dist/portal-live.js','dist/portal-demo.js','dist/activity-core.js'])execFileSync(process.execPath,['--check',file],{stdio:'inherit'});
for(const file of ['dist/index.html','dist/pelayanan.html','dist/payment-panel.html','backend/migrations/001_initial.sql'])await access(file);
const publicEngine=await readFile('dist/activity-core.js','utf8'),ui=await readFile('dist/app.js','utf8');
if(/function generateTCX/.test(publicEngine+ui))throw Error('TCX serialization must stay in backend/src/tcx.mjs');
const config=JSON.parse(await readFile('vercel.json','utf8'));if(config.outputDirectory!=='dist'||!config.rewrites.some(r=>r.source==='/api/:path*'))throw Error('Missing static output/API routing');
console.log('PASS: frontend/backend syntax, server export boundary, Vercel routing and required files.');
