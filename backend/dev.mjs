import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {createHandler} from './src/http.mjs';
const root=resolve('dist');
const useFixtures=process.argv.includes('--fixtures')||process.env.PNS_LOCAL_FIXTURES==='1';
if(useFixtures&&process.env.VERCEL)throw Error('Local fixtures cannot run on Vercel');
process.env.APP_ORIGIN||='http://127.0.0.1:4173';
const fixtures=useFixtures?await (await import('./testing/runtime.mjs')).createTestRuntime(process.env.APP_ORIGIN||'http://127.0.0.1:4173'):null;
const handler=createHandler(fixtures||{});
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg'};
createServer(async(req,res)=>{
 if(fixtures&&req.url.startsWith('/__fixtures/'))return fixtures.fixtureHandler(req,res);
 if(req.url.startsWith('/api/'))return handler(req,res);
 try{const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname);const file=resolve(root,'.'+(path==='/'?'/index.html':path));if(!file.startsWith(root+'/')){res.statusCode=403;return res.end();}res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(await readFile(file));}catch{res.statusCode=404;res.end('Not found');}
}).listen(Number(process.env.PORT||4173),'0.0.0.0',()=>console.log('PNS development server ready'));
