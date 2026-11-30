begin;

create function public.remove_store_with_pin(p_active_store_id text, p_pin text, p_store_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (auth.jwt()->'app_metadata'->>'merchant_store_id') is distinct from 'admin'
    or p_active_store_id is distinct from 'admin'
    or public.verify_merchant_pin('admin', p_pin) is not true then
    raise exception 'Unlock with the Pilot Admin account and PIN.' using errcode = '42501';
  end if;

  delete from public.products where store_id = p_store_id;
  delete from public.store_status where store_id = p_store_id;
  delete from public.stores where id = p_store_id;
  if not found then raise exception 'Merchant not found.'; end if;
end $$;

revoke all on function public.remove_store_with_pin(text,text,text) from public, anon;
grant execute on function public.remove_store_with_pin(text,text,text) to authenticated;
commit;