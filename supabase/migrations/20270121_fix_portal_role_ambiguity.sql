create or replace function public.get_my_portal_options()
returns table(role text, tenant_id uuid, staff_id uuid)
language plpgsql volatile security definer set search_path = '' as $$
declare v_email text; v_meta jsonb; v_profile public.stakeholder_profiles%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to view your account profiles.'; end if;
  select u.email,u.raw_user_meta_data into v_email,v_meta from auth.users u where u.id=auth.uid();
  select * into v_profile from public.stakeholder_profiles sp where sp.user_id=auth.uid();

  -- Bring existing accounts into the multi-role directory without changing their records.
  if v_profile.user_id is not null then
    insert into public.account_role_memberships(user_id,role,tenant_id,staff_id)
    values(auth.uid(),case when v_profile.role='stakeholder' and v_meta->>'stakeholder_kind' in ('property_seeker','complainant') then v_meta->>'stakeholder_kind' else coalesce(nullif(v_profile.role,''),'stakeholder') end,v_profile.tenant_id,v_profile.staff_id)
    on conflict on constraint account_role_memberships_pkey do update set tenant_id=coalesce(excluded.tenant_id,account_role_memberships.tenant_id),staff_id=coalesce(excluded.staff_id,account_role_memberships.staff_id);
  end if;
  if coalesce(v_meta->>'account_role','') in ('landlord','property_developer') or exists(select 1 from public.landlord_profiles lp where lp.user_id=auth.uid()) then
    insert into public.account_role_memberships(user_id,role) values(auth.uid(),case when v_meta->>'stakeholder_kind'='property_developer' then 'property_developer' else 'landlord' end) on conflict do nothing;
  end if;
  if nullif(v_email,'') is not null then
    insert into public.account_role_memberships(user_id,role,tenant_id)
    select auth.uid(),'tenant',t.id from public.tenants t where lower(t.email)=lower(v_email)
    on conflict on constraint account_role_memberships_pkey do update set tenant_id=excluded.tenant_id;
    insert into public.account_role_memberships(user_id,role,staff_id)
    select auth.uid(),s.role,s.id from public.staff s where lower(s.email)=lower(v_email) and s.role in ('agent','caretaker','lawyer')
    on conflict on constraint account_role_memberships_pkey do update set staff_id=excluded.staff_id;
  end if;
  return query
    select m.role,m.tenant_id,m.staff_id from public.account_role_memberships m
    where m.user_id=auth.uid()
    order by case when m.role=coalesce(v_meta->>'account_role',v_profile.role) then 0 else 1 end,
      case m.role when 'landlord' then 1 when 'property_developer' then 2 when 'tenant' then 3 when 'agent' then 4 when 'caretaker' then 5 when 'lawyer' then 6 else 7 end;
end;
$$;
