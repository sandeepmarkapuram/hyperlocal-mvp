begin;
alter table public.stores add column if not exists owner_name text,
  add column if not exists phone text, add column if not exists upi_id text,
  add column if not exists pin text check (pin ~ '^[0-9]{4}$'),
  add column if not exists min_order numeric not null default 0;
update public.stores set pin = repeat(right(id, 1), 4) where pin is null and id in ('s1','s2','s3');
-- Align older catalog installations with the image_url used by the app.
do $$ begin
  if not exists (select from information_schema.columns where table_schema='public' and table_name='products' and column_name='image_url') then
    alter table public.products rename column image to image_url;
  end if;
end $$;
revoke select on public.stores from public, anon, authenticated;
grant select (id,name,category,rating,delivery_time,distance,min_order,address,image,tags) on public.stores to anon, authenticated;
grant update (pin) on public.stores to authenticated;
create policy admin_reset_pin on public.stores for update to authenticated
  using ((select auth.jwt())->'app_metadata'->>'merchant_store_id' = 'admin');

create or replace function public.verify_merchant_pin(p_store_id text, p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_pin ~ '^[0-9]{4}$' and case when p_store_id = 'admin' then p_pin = '9999'
    else exists(select from public.stores where id = p_store_id and pin = p_pin) end, false);
$$;
revoke all on function public.verify_merchant_pin(text,text) from public;
grant execute on function public.verify_merchant_pin(text,text) to anon, authenticated;

create function public.merchant_directory() returns table(id text, owner_name text, phone text, upi_id text, pin text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if ((select auth.jwt())->'app_metadata'->>'merchant_store_id') is distinct from 'admin' then
    raise exception 'Sign in with a Pilot Admin account.' using errcode='42501';
  end if;
  return query select s.id,s.owner_name,s.phone,s.upi_id,s.pin from public.stores s;
end $$;
revoke all on function public.merchant_directory() from public, anon;
grant execute on function public.merchant_directory() to authenticated;

-- Both writes use the caller's existing RLS policies and roll back together.
create function public.onboard_store(p_id text, p_name text, p_category text, p_owner_name text, p_phone text,
  p_upi_id text, p_delivery_time text, p_distance text, p_min_order numeric, p_pin text) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if p_pin is null or p_pin !~ '^[0-9]{4}$' or p_min_order < 0 then raise exception 'Invalid merchant details'; end if;
  insert into public.stores(id,name,category,owner_name,phone,upi_id,delivery_time,distance,min_order,pin,rating,address,image,tags)
    values(p_id,p_name,p_category,p_owner_name,p_phone,p_upi_id,p_delivery_time,p_distance,p_min_order,p_pin,4.6,'','🏪','{}');
  insert into public.store_status(store_id,is_active,updated_at) values(p_id,true,now())
    on conflict(store_id) do update set is_active=true,updated_at=excluded.updated_at;
end $$;
revoke all on function public.onboard_store(text,text,text,text,text,text,text,text,numeric,text) from public, anon;
grant execute on function public.onboard_store(text,text,text,text,text,text,text,text,numeric,text) to authenticated;
commit;