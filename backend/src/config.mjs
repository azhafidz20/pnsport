import { createHash } from 'node:crypto';
export const PRICE=5000,MAX_GPX=10*1024*1024,MAX_TCX=50*1024*1024;
export function readConfig(env=process.env){
 const mode=env.APP_MODE||'demo';if(!['demo','sandbox','production'].includes(mode))throw Error('APP_MODE must be demo, sandbox or production');
 const origin=env.APP_ORIGIN||(env.VERCEL?'https://pnsport.web.id':'http://localhost:4173');const parsed=new URL(origin);
 if(parsed.origin!==origin||!['http:','https:'].includes(parsed.protocol))throw Error('APP_ORIGIN must be an origin without trailing slash');
 if(mode!=='demo'&&parsed.protocol!=='https:'&&!['localhost','127.0.0.1'].includes(parsed.hostname))throw Error('HTTPS is required');
 const config={mode,origin,supabaseUrl:env.SUPABASE_URL||'',anonKey:env.SUPABASE_ANON_KEY||'',serviceKey:env.SUPABASE_SERVICE_ROLE_KEY||'',midtransKey:env.MIDTRANS_SERVER_KEY||'',signatureKey:env.MIDTRANS_SIGNATURE_KEY||env.MIDTRANS_SERVER_KEY||'',cronSecret:env.CRON_SECRET||'',rateSecret:env.RATE_LIMIT_SECRET||'',supportEmail:env.SUPPORT_EMAIL||'',gatewayOrigin:mode==='production'?'https://api.midtrans.com':'https://api.sandbox.midtrans.com'};
 config.authReady=!!(config.supabaseUrl&&config.anonKey&&config.serviceKey&&config.rateSecret.length>=32);
 config.paymentReady=config.authReady&&!!config.midtransKey;
 if(config.supabaseUrl&&!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.supabaseUrl))throw Error('SUPABASE_URL must be the project HTTPS URL');
 config.fingerprint=createHash('sha256').update([mode,origin,config.supabaseUrl].join('|')).digest('hex').slice(0,16);return config;
}
export function publicConfig(c){return {mode:c.mode,enabled:c.mode!=='demo',configured:c.authReady,paymentsReady:c.paymentReady,price:PRICE,supportEmail:c.supportEmail,storageOrigin:c.supabaseUrl||null};}
