-- Expose only display branding for a signed-in person's linked tenancy or staff record.
create function public.my_linked_property_brand(p_role text)
returns table(business_name text, brand_template text, brand_logo text)
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(lp.business_name,''),'Property management'), lp.brand_template::text, lp.brand_logo::text
  from public.landlord_profiles lp
  where auth.uid() is not null and (
    (p_role='tenant' and exists (
      select 1 from public.tenants t where t.owner_id=lp.user_id
      and lower(t.email)=lower(auth.jwt()->>'email')
    )) or
    (p_role in ('agent','caretaker','lawyer') and exists (
      select 1 from public.staff s where s.owner_id=lp.user_id and s.role=p_role
      and lower(s.email)=lower(auth.jwt()->>'email')
    ))
  )
  order by lp.user_id
  limit 1
$$;
revoke all on function public.my_linked_property_brand(text) from public, anon;
grant execute on function public.my_linked_property_brand(text) to authenticated;
