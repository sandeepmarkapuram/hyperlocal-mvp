create table public.stores (
  id text primary key, name text not null, category text not null,
  distance text not null, delivery_time text not null, rating numeric not null,
  address text not null, image text not null, tags text[] not null
);
create table public.products (
  id text primary key, store_id text not null references public.stores(id),
  name text not null check (trim(name) <> ''), category text not null check (trim(category) <> ''),
  price numeric(12,2) not null check (price >= 0), unit text not null check (trim(unit) <> ''),
  image text not null default '📦', in_stock boolean not null default true,
  updated_at timestamptz not null default now()
);
create index products_store_idx on public.products(store_id);
alter table public.stores enable row level security;
alter table public.products enable row level security;
revoke all on public.stores, public.products from anon, authenticated;
grant select on public.stores, public.products to anon, authenticated;
grant insert on public.stores, public.products to authenticated;
grant update (price,in_stock,updated_at) on public.products to authenticated;
create policy catalog_store_read on public.stores for select using (true);
create policy catalog_product_read on public.products for select using (true);
create policy catalog_store_seed on public.stores for insert to authenticated
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' = 'admin');
create policy catalog_product_insert on public.products for insert to authenticated
  with check ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' in (store_id,'admin'));
create policy catalog_product_update on public.products for update to authenticated
  using ((select auth.jwt()) -> 'app_metadata' ->> 'merchant_store_id' in (store_id,'admin'));

-- One transaction; simultaneous seed requests never overwrite inventory edits.
create function public.seed_catalog(seed_stores jsonb, seed_products jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  insert into public.stores select * from jsonb_populate_recordset(null::public.stores, seed_stores)
    on conflict (id) do nothing;
  insert into public.products (id,store_id,name,category,price,unit,image,in_stock)
    select id,store_id,name,category,price,unit,image,in_stock from jsonb_populate_recordset(null::public.products, seed_products)
    on conflict (id) do nothing;
end $$;
revoke all on function public.seed_catalog(jsonb,jsonb) from public, anon;
grant execute on function public.seed_catalog(jsonb,jsonb) to authenticated;
alter publication supabase_realtime add table public.stores, public.products;