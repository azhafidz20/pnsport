-- Optional Supabase Cron schedule. Run AFTER migration and after creating the two
-- Vault secrets pns_app_origin and pns_cron_secret in the Supabase dashboard.
-- pns_app_origin = https://pnsport.web.id (no trailing slash)
-- pns_cron_secret = same CRON_SECRET configured privately in Vercel.
-- Do not paste secrets into this tracked file. Enable pg_cron and pg_net first.
select cron.schedule(
  'pns-file-cleanup',
  '*/15 * * * *',
  $job$
  select net.http_get(
    url := (select decrypted_secret from vault.decrypted_secrets where name='pns_app_origin') || '/api/v1/jobs/cleanup',
    headers := jsonb_build_object('Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='pns_cron_secret')),
    timeout_milliseconds := 60000
  );
  $job$
);
-- Inspect: select * from cron.job where jobname='pns-file-cleanup';
-- Disable: select cron.unschedule('pns-file-cleanup');
