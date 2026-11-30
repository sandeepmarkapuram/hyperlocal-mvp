begin;

create function public.get_merchants_directory_with_pin(p_active_store_id text, p_pin text)
returns table(id text, name text, category text, rating numeric, delivery_time text, distance text,
  address text, image text, tags text[], owner_name text, phone text, upi_id text, pin text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_active_store_id is distinct from 'admin' or public.verify_merchant_pin('admin', p_pin) is not true then
    raise exception 'Unlock with the correct Pilot Admin PIN.' using errcode = '42501';
  end if;

  return query select s.id, s.name, s.category, s.rating, s.delivery_time, s.distance,
    s.address, s.image, s.tags, s.owner_name, s.phone, s.upi_id, s.pin
    from public.stores s order by s.id;
end $$;

revoke all on function public.get_merchants_directory_with_pin(text,text) from public;
grant execute on function public.get_merchants_directory_with_pin(text,text) to anon, authenticated;
commit;