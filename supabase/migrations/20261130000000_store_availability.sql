-- Apply to the pilot project before deploying the storefront.
create table if not exists public.store_status (
  store_id text primary key,
  is_active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.store_status enable row level security;
grant select on public.store_status to anon, authenticated;
grant insert, update on public.store_status to authenticated;
create policy availability_read on public.store_status for select using (true);

-- Assign merchant_store_id (a store id or 'admin') in server-managed Auth
-- app_metadata. The demo PIN is a UI gate, not a database credential.
create policy availability_insert on public.store_status for insert to authenticated
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' in (store_id, 'admin'));
create policy availability_update on public.store_status for update to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' in (store_id, 'admin'))
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' in (store_id, 'admin'));

do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime'
                 and schemaname = 'public' and tablename = 'store_status') then
    alter publication supabase_realtime add table public.store_status;
  end if;
end $$;

create or replace function public.check_order_store_active() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.store_status where store_id = new.store_id and not is_active) then
    raise exception 'Merchant is busy and not accepting orders';
  end if;
  return new;
end $$;

create trigger require_active_store before insert on public.orders
for each row execute function public.check_order_store_active();