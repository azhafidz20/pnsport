-- Run once in the Supabase SQL editor as postgres. No API keys belong in this file.
begin;
create table public.profiles (
 id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null check(char_length(display_name) between 1 and 60),
 username text not null unique check(username ~ '^[a-z0-9][a-z0-9_.-]{2,23}$'),
 created_at timestamptz not null default now()
);
create table public.admin_users(user_id uuid primary key references auth.users(id) on delete cascade);
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path='' as $$
declare requested text; label text;
begin
 requested:=lower(trim(coalesce(new.raw_user_meta_data->>'username','')));
 if requested='' then requested:='pns_'||substr(replace(new.id::text,'-',''),1,16); end if;
 if requested !~ '^[a-z0-9][a-z0-9_.-]{2,23}$' then raise exception 'invalid_username'; end if;
 label:=left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'),''),nullif(trim(new.raw_user_meta_data->>'full_name'),''),'Pegawai PNS'),60);
 insert into public.profiles(id,display_name,username) values(new.id,label,requested);return new;
end $$;
create trigger pns_new_user after insert on auth.users for each row execute function public.handle_new_user();
create table public.routes (
 id uuid primary key,owner_id uuid not null references auth.users(id) on delete cascade,
 activity_type text not null check(activity_type in ('lari','jalan','sepeda')),
 filename text not null check(char_length(filename) between 1 and 160),
 byte_size bigint not null check(byte_size between 1 and 10485760),
 object_path text unique,sha256 text,distance double precision,points integer,
 file_state text not null default 'uploading' check(file_state in ('uploading','ready','invalid','expired','deleted')),
 created_at timestamptz not null default now(),uploaded_at timestamptz,
 upload_deadline timestamptz not null default now()+interval '2 hours',
 file_expires_at timestamptz not null default now()+interval '2 hours',history_deleted_at timestamptz
);
create index routes_owner_date on public.routes(owner_id,created_at desc);
create index routes_cleanup on public.routes(file_expires_at) where object_path is not null;
create table public.orders (
 id uuid primary key,public_id text not null unique,owner_id uuid not null references auth.users(id) on delete cascade,
 route_id uuid not null references public.routes(id),client_key uuid not null,
 activity_type text not null check(activity_type in ('lari','jalan','sepeda')),
 name text not null,filename text not null,settings jsonb not null,fingerprint text not null,
 pace double precision not null check(pace>0),duration double precision not null check(duration>0 and duration<=86400),distance double precision not null check(distance>0),
 amount integer not null default 5000 check(amount=5000),currency text not null default 'IDR' check(currency='IDR'),
 status text not null default 'preparing' check(status in ('preparing','pending','paid','expired','canceled','failed','refunded')),
 file_state text not null default 'missing' check(file_state in ('missing','ready','deleted')),
 object_path text unique,file_expires_at timestamptz not null default now()+interval '24 hours',
 paid_at timestamptz,paid_method text check(paid_method in ('qris','voucher')),review_reason text,
 gateway_id text unique,qr_url text,charge_attempted_at timestamptz,payment_expires_at timestamptz,last_payment_check timestamptz,
 operation_token uuid,operation_until timestamptz,
 created_at timestamptz not null default now(),updated_at timestamptz not null default now(),history_deleted_at timestamptz,
 unique(owner_id,client_key)
);
create index orders_owner_date on public.orders(owner_id,created_at desc);
create index orders_cleanup on public.orders(file_expires_at) where object_path is not null;
create table public.payments (
 provider_id text primary key,order_id uuid not null references public.orders(id),amount integer not null,
 verified_status text not null,settled_at timestamptz,updated_at timestamptz not null default now()
);
create table public.vouchers (
 id uuid primary key,code_hash text not null unique,code_hint text not null,
 max_uses integer not null check(max_uses between 1 and 100000),uses integer not null default 0 check(uses>=0),
 per_user_limit integer not null default 1 check(per_user_limit between 1 and 1000),
 expires_at timestamptz not null,revoked_at timestamptz,created_by uuid references auth.users(id),created_at timestamptz not null default now()
);
create table public.voucher_redemptions (
 id uuid primary key default gen_random_uuid(),voucher_id uuid not null references public.vouchers(id),owner_id uuid not null references auth.users(id),
 order_id uuid not null unique references public.orders(id),created_at timestamptz not null default now()
);
create table public.audit_events(id bigint generated always as identity primary key,actor_id uuid,event text not null,target_id text,created_at timestamptz not null default now());
create table public.api_rate_limits(key text primary key,window_start timestamptz not null,hits integer not null);

-- All data access is owner-scoped; writes go through the backend, never browser service keys.
alter table public.profiles enable row level security;
alter table public.admin_users enable row level security;
alter table public.routes enable row level security;
alter table public.orders enable row level security;
alter table public.payments enable row level security;
alter table public.vouchers enable row level security;
alter table public.voucher_redemptions enable row level security;
alter table public.audit_events enable row level security;
alter table public.api_rate_limits enable row level security;
create policy own_profile on public.profiles for select to authenticated using(id=auth.uid());
create policy own_routes on public.routes for select to authenticated using(owner_id=auth.uid() and history_deleted_at is null);
create policy own_orders on public.orders for select to authenticated using(owner_id=auth.uid() and history_deleted_at is null);
revoke all on public.profiles,public.admin_users,public.routes,public.orders,public.payments,public.vouchers,public.voucher_redemptions,public.audit_events,public.api_rate_limits from anon,authenticated;
grant select on public.profiles,public.routes,public.orders to authenticated;
grant all on public.profiles,public.admin_users,public.routes,public.orders,public.payments,public.vouchers,public.voucher_redemptions,public.audit_events,public.api_rate_limits to service_role;
grant usage,select on sequence public.audit_events_id_seq to service_role;

create function public.reserve_route(p_id uuid,p_owner uuid,p_type text,p_filename text,p_size bigint) returns public.routes language plpgsql security definer set search_path='' as $$
declare result public.routes;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_owner::text));
 if (select count(*) from public.routes where owner_id=p_owner and created_at>now()-interval '1 hour')>=30 then raise exception 'route_rate_limit'; end if;
 if (select count(*) from public.routes where owner_id=p_owner and history_deleted_at is null and file_expires_at>now() and file_state in ('uploading','ready'))>=100 then raise exception 'route_storage_limit'; end if;
 insert into public.routes(id,owner_id,activity_type,filename,byte_size,object_path) values(p_id,p_owner,p_type,p_filename,p_size,p_owner::text||'/'||p_id::text||'.gpx') returning * into result;return result;
end $$;
create function public.complete_route(p_id uuid,p_owner uuid,p_hash text,p_distance double precision,p_points integer) returns public.routes language plpgsql security definer set search_path='' as $$
declare result public.routes;
begin
 select * into result from public.routes where id=p_id and owner_id=p_owner for update;
 if not found or result.history_deleted_at is not null then raise exception 'route_missing'; end if;
 if result.file_state='ready' then return result;end if;
 if result.file_state!='uploading' or result.upload_deadline<=now() then raise exception 'route_expired';end if;
 update public.routes set sha256=p_hash,distance=p_distance,points=p_points,file_state='ready',uploaded_at=now(),file_expires_at=now()+interval '1 month' where id=p_id returning * into result;return result;
end $$;
create function public.begin_order(p_id uuid,p_owner uuid,p_key uuid,p_route uuid,p_settings jsonb,p_fingerprint text,p_name text,p_filename text,p_pace double precision,p_duration double precision) returns public.orders language plpgsql security definer set search_path='' as $$
declare existing public.orders; r public.routes;result public.orders;
begin
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(p_owner::text));
 select * into existing from public.orders where owner_id=p_owner and client_key=p_key;
 if found then if existing.fingerprint!=p_fingerprint then raise exception 'idempotency_conflict';end if;return existing;end if;
 select * into r from public.routes where id=p_route and owner_id=p_owner and file_state='ready' and file_expires_at>now() and history_deleted_at is null;
 if not found then raise exception 'route_missing';end if;
 if (select count(*) from public.orders where owner_id=p_owner and created_at>now()-interval '1 hour')>=20 then raise exception 'order_rate_limit';end if;
 if (select count(*) from public.orders where owner_id=p_owner and status in ('preparing','pending') and file_expires_at>now())>=5 then raise exception 'pending_order_limit';end if;
 insert into public.orders(id,public_id,owner_id,route_id,client_key,activity_type,name,filename,settings,fingerprint,pace,duration,distance,object_path)
 values(p_id,'PNS-'||to_char(now() at time zone 'Asia/Jakarta','YYYYMMDD')||'-'||replace(p_id::text,'-',''),p_owner,p_route,p_key,r.activity_type,p_name,p_filename,p_settings,p_fingerprint,p_pace,p_duration,r.distance,p_owner::text||'/'||p_id::text||'.tcx') returning * into result;return result;
end $$;
create function public.acquire_order(p_id uuid,p_owner uuid,p_token uuid) returns public.orders language plpgsql security definer set search_path='' as $$
declare result public.orders;
begin
 update public.orders set operation_token=p_token,operation_until=now()+interval '90 seconds' where id=p_id and (p_owner is null or owner_id=p_owner) and (operation_until is null or operation_until<now()) returning * into result;
 if not found then raise exception 'order_busy';end if;return result;
end $$;
create function public.release_order(p_id uuid,p_token uuid) returns void language sql security definer set search_path='' as $$update public.orders set operation_token=null,operation_until=null where id=p_id and operation_token=p_token$$;
create function public.apply_payment(p_public_id text,p_provider_id text,p_amount integer,p_status text,p_paid_at timestamptz) returns public.orders language plpgsql security definer set search_path='' as $$
declare result public.orders;
begin
 select * into result from public.orders where public_id=p_public_id for update;if not found then raise exception 'order_missing';end if;
 if p_amount!=result.amount then raise exception 'payment_amount_mismatch';end if;
 if result.gateway_id is not null and result.gateway_id!=p_provider_id then raise exception 'payment_id_mismatch';end if;
 if exists(select 1 from public.payments where provider_id=p_provider_id and order_id!=result.id) then raise exception 'payment_id_mismatch';end if;
 insert into public.payments(provider_id,order_id,amount,verified_status,settled_at) values(p_provider_id,result.id,p_amount,p_status,p_paid_at)
 on conflict(provider_id) do update set verified_status=case when public.payments.verified_status in ('settlement','refund','partial_refund') and excluded.verified_status not in ('refund','partial_refund') then public.payments.verified_status else excluded.verified_status end,updated_at=now();
 if p_status='settlement' then
  if result.paid_method='voucher' then update public.orders set review_reason='QRIS dibayar setelah voucher digunakan',gateway_id=p_provider_id,updated_at=now() where id=result.id returning * into result;
  elsif result.status not in ('paid','refunded') then
   update public.orders set status='paid',paid_method='qris',paid_at=coalesce(p_paid_at,now()),file_expires_at=coalesce(p_paid_at,now())+interval '24 hours',gateway_id=p_provider_id,updated_at=now(),review_reason=case when file_state!='ready' or history_deleted_at is not null then 'Pembayaran berhasil; arsip perlu ditangani admin' else review_reason end where id=result.id returning * into result;
  end if;
 elsif p_status in ('refund','partial_refund') then update public.orders set status='refunded',updated_at=now() where id=result.id returning * into result;
 elsif result.status not in ('paid','refunded') then
  update public.orders set status=case when p_status='expire' then 'expired' when p_status in ('deny','cancel') then 'canceled' else status end,gateway_id=p_provider_id,updated_at=now() where id=result.id returning * into result;
 end if;return result;
end $$;
create function public.redeem_voucher(p_order uuid,p_owner uuid,p_hash text) returns public.orders language plpgsql security definer set search_path='' as $$
declare o public.orders;v public.vouchers;
begin
 select * into o from public.orders where id=p_order and owner_id=p_owner for update;
 if not found or o.history_deleted_at is not null then raise exception 'order_missing';end if;
 if o.status='paid' then return o;end if;
 if o.status not in ('pending','expired','canceled') or o.file_state!='ready' or o.file_expires_at<=now() then raise exception 'order_not_payable';end if;
 select * into v from public.vouchers where code_hash=p_hash for update;
 if not found or v.revoked_at is not null or v.expires_at<=now() or v.uses>=v.max_uses then raise exception 'voucher_invalid';end if;
 if (select count(*) from public.voucher_redemptions where voucher_id=v.id and owner_id=p_owner)>=v.per_user_limit then raise exception 'voucher_used';end if;
 insert into public.voucher_redemptions(voucher_id,owner_id,order_id) values(v.id,p_owner,p_order);
 update public.vouchers set uses=uses+1 where id=v.id;
 update public.orders set status='paid',paid_method='voucher',paid_at=now(),file_expires_at=now()+interval '24 hours',updated_at=now() where id=p_order returning * into o;return o;
end $$;
create function public.take_rate_limit(p_key text,p_limit integer,p_seconds integer) returns boolean language plpgsql security definer set search_path='' as $$
declare stamp timestamptz;counted integer;
begin
 stamp:=to_timestamp(floor(extract(epoch from now())/p_seconds)*p_seconds);
 insert into public.api_rate_limits(key,window_start,hits) values(p_key,stamp,1)
 on conflict(key) do update set window_start=stamp,hits=case when public.api_rate_limits.window_start=stamp then public.api_rate_limits.hits+1 else 1 end returning hits into counted;
 return counted<=p_limit;
end $$;
-- Explicit allowlist: no authenticated client may execute money/file state transitions.
revoke all on function public.handle_new_user() from public,anon,authenticated;
revoke all on function public.reserve_route(uuid,uuid,text,text,bigint),public.complete_route(uuid,uuid,text,double precision,integer),public.begin_order(uuid,uuid,uuid,uuid,jsonb,text,text,text,double precision,double precision),public.acquire_order(uuid,uuid,uuid),public.release_order(uuid,uuid),public.apply_payment(text,text,integer,text,timestamptz),public.redeem_voucher(uuid,uuid,text),public.take_rate_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.reserve_route(uuid,uuid,text,text,bigint),public.complete_route(uuid,uuid,text,double precision,integer),public.begin_order(uuid,uuid,uuid,uuid,jsonb,text,text,text,double precision,double precision),public.acquire_order(uuid,uuid,uuid),public.release_order(uuid,uuid),public.apply_payment(text,text,integer,text,timestamptz),public.redeem_voucher(uuid,uuid,text),public.take_rate_limit(text,integer,integer) to service_role;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values
 ('pns-gpx','pns-gpx',false,10485760,array['application/gpx+xml','application/xml','text/xml']),
 ('pns-tcx','pns-tcx',false,52428800,array['application/xml','application/vnd.garmin.tcx+xml'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy pns_private_files on storage.objects as restrictive for all to anon,authenticated
using (bucket_id not in ('pns-gpx','pns-tcx')) with check (bucket_id not in ('pns-gpx','pns-tcx'));
commit;
