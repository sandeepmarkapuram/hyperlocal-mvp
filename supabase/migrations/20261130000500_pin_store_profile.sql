begin;

-- The legacy admin PIN shipped in the client. Do not use that public value
-- to authorize private contact/payment data. Provision a new PIN server-side.
create schema if not exists merchant_private;
revoke all on schema merchant_private from public, anon, authenticated;
create table merchant_private.admin_pin (
  singleton boolean primary key default true check (singleton),
  pin text not null check (pin ~ '^[0-9]{4}$' and pin <> '9999')
);
revoke all on merchant_private.admin_pin from public, anon, authenticated;

create or replace function public.verify_merchant_pin(p_store_id text, p_pin text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_pin ~ '^[0-9]{4}$' and case when p_store_id = 'admin' then
    exists(select from merchant_private.admin_pin a where a.pin = p_pin)
    else exists(select from public.stores s where s.id = p_store_id and s.pin = p_pin) end, false);
$$;

create function merchant_private.require_profile_pin(p_active_store_id text, p_store_id text, p_pin text)
returns void language plpgsql stable set search_path = '' as $$
begin
  if (p_active_store_id in ('admin', p_store_id) and public.verify_merchant_pin(p_active_store_id, p_pin)) is not true then
    raise exception 'Unlock with the correct store or Pilot Admin PIN.' using errcode = '42501';
  end if;
end $$;

create function public.get_store_profile_with_pin(p_active_store_id text, p_pin text, p_store_id text)
returns table(name text, owner_name text, phone text, upi_id text, delivery_time text, min_order numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform merchant_private.require_profile_pin(p_active_store_id, p_store_id, p_pin);
  return query select s.name, s.owner_name, s.phone, s.upi_id, s.delivery_time, s.min_order
    from public.stores s where s.id = p_store_id;
end $$;

create function public.update_store_profile_with_pin(p_active_store_id text, p_pin text, p_store_id text,
  p_name text, p_owner_name text, p_phone text, p_upi_id text, p_delivery_time text, p_min_order numeric)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform merchant_private.require_profile_pin(p_active_store_id, p_store_id, p_pin);
  if nullif(trim(p_name), '') is null or nullif(trim(p_owner_name), '') is null
    or nullif(trim(p_phone), '') is null or nullif(trim(p_delivery_time), '') is null
    or p_min_order is null or p_min_order < 0 then raise exception 'Invalid store details'; end if;
  update public.stores set name = p_name, owner_name = p_owner_name, phone = p_phone,
    upi_id = nullif(p_upi_id, ''), delivery_time = p_delivery_time, min_order = p_min_order where id = p_store_id;
  if not found then raise exception 'Store profile unavailable'; end if;
end $$;

revoke all on function public.get_store_profile_with_pin(text,text,text),
  public.update_store_profile_with_pin(text,text,text,text,text,text,text,text,numeric) from public;
grant execute on function public.get_store_profile_with_pin(text,text,text),
  public.update_store_profile_with_pin(text,text,text,text,text,text,text,text,numeric) to anon, authenticated;
commit;