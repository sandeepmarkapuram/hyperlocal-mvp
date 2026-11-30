begin;

-- Keep owner contact and payment details off the public catalog endpoint.
create function public.get_store_profile(p_store_id text)
returns table(name text, owner_name text, phone text, upi_id text, delivery_time text, min_order numeric)
language sql stable security definer set search_path = '' as $$
  select s.name, s.owner_name, s.phone, s.upi_id, s.delivery_time, s.min_order
  from public.stores s where s.id = p_store_id
    and (select auth.jwt())->'app_metadata'->>'merchant_store_id' in (s.id, 'admin');
$$;

create function public.update_store_profile(p_store_id text, p_name text, p_owner_name text,
  p_phone text, p_upi_id text, p_delivery_time text, p_min_order numeric) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if nullif(trim(p_name), '') is null or nullif(trim(p_owner_name), '') is null
    or nullif(trim(p_phone), '') is null or nullif(trim(p_delivery_time), '') is null
    or p_min_order is null or p_min_order < 0 then raise exception 'Invalid store details'; end if;
  update public.stores s set name = p_name, owner_name = p_owner_name, phone = p_phone,
    upi_id = nullif(p_upi_id, ''), delivery_time = p_delivery_time, min_order = p_min_order
  where s.id = p_store_id and (select auth.jwt())->'app_metadata'->>'merchant_store_id' in (s.id, 'admin');
  if not found then raise exception 'Store profile unavailable' using errcode = '42501'; end if;
end $$;

revoke all on function public.get_store_profile(text), public.update_store_profile(text,text,text,text,text,text,numeric) from public, anon;
grant execute on function public.get_store_profile(text), public.update_store_profile(text,text,text,text,text,text,numeric) to authenticated;
commit;