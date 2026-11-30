begin;

alter table public.products add column if not exists stock_qty integer;
update public.products set stock_qty = case when in_stock then 20 else 0 end where stock_qty is null;
update public.products set in_stock = stock_qty > 0 where in_stock is distinct from (stock_qty > 0);
alter table public.products alter column stock_qty set default 20, alter column stock_qty set not null,
  add constraint products_stock_valid check (stock_qty >= 0 and in_stock = (stock_qty > 0));
grant update (stock_qty) on public.products to authenticated;

-- Merchant RPC: existing products RLS determines which rows the caller can edit.
create or replace function public.adjust_product_stock(p_product_id text, p_delta integer) returns integer
language plpgsql security invoker set search_path = '' as $$
declare remaining integer;
begin
  update public.products set stock_qty = stock_qty + p_delta,
    in_stock = stock_qty + p_delta > 0, updated_at = now()
    where id = p_product_id and stock_qty + p_delta >= 0 returning stock_qty into remaining;
  if not found then raise exception 'Stock unavailable for product %', p_product_id; end if;
  return remaining;
end $$;
revoke all on function public.adjust_product_stock(text,integer) from public, anon;
grant execute on function public.adjust_product_stock(text,integer) to authenticated;

-- Order writers may reserve stock, but must not gain arbitrary product UPDATE rights.
-- Run in the order transaction so failed lines roll back prior lines and the order.
create function public.apply_order_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare line jsonb; product_id text; units integer; direction integer;
begin
  if tg_op = 'INSERT' then
    if lower(new.status::text) is distinct from 'received' then raise exception 'Invalid initial order status'; end if;
    direction := -1;
  else
    if to_jsonb(new.items) is distinct from to_jsonb(old.items) or new.store_id is distinct from old.store_id then
      raise exception 'Cannot change reserved order items';
    end if;
    if lower(old.status::text) = 'cancelled' and lower(new.status::text) is distinct from 'cancelled' then
      raise exception 'Cannot reopen a cancelled order';
    end if;
    if lower(new.status::text) is distinct from 'cancelled' or lower(old.status::text) = 'cancelled' then return new; end if;
    direction := 1;
  end if;
  if jsonb_typeof(to_jsonb(new.items)) is distinct from 'array' or jsonb_array_length(to_jsonb(new.items)) = 0 then
    raise exception 'Expected order items';
  end if;
  -- Stable lock order for concurrent multi-product checkouts.
  for line in select value from jsonb_array_elements(to_jsonb(new.items)) order by value->>'productId' loop
    product_id := line->>'productId';
    -- Legacy lines had no product ID and never reserved inventory.
    if direction = 1 and product_id is null then continue; end if;
    units := (line->>'qty')::integer;
    if units is null or units <= 0 or not exists (
      select 1 from public.products where id = product_id and store_id = new.store_id
    ) then raise exception 'Invalid order item'; end if;
    perform public.adjust_product_stock(product_id, direction * units);
  end loop;
  return new;
end $$;
revoke all on function public.apply_order_stock() from public, anon, authenticated;
create trigger maintain_order_stock after insert or update on public.orders
for each row execute function public.apply_order_stock();

commit;