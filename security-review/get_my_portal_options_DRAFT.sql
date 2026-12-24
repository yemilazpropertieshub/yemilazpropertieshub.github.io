-- Staging draft only. Does not backfill or modify memberships.
-- Existing profile links must have been established by trusted workflows.
create or replace function public.get_my_portal_options()
returns table(role text, tenant_id uuid, staff_id uuid)
language sql stable security definer set search_path = '' as $$
  with caller as (
    select u.id, u.email from auth.users u
    where u.id=auth.uid() and u.email_confirmed_at is not null
  ), candidates as (
    select m.role,m.tenant_id,m.staff_id,1 as priority
    from public.account_role_memberships m join caller c on c.id=m.user_id
    union all
    select sp.role,sp.tenant_id,sp.staff_id,2
    from public.stakeholder_profiles sp join caller c on c.id=sp.user_id
    union all
    select 'landlord'::text,null::uuid,null::uuid,3
    from public.landlord_profiles lp join caller c on c.id=lp.user_id
    where not exists (
      select 1 from public.account_role_memberships m
      where m.user_id=c.id and m.role in ('landlord','property_developer')
    )
  ), valid as (
    select x.* from candidates x cross join caller c
    where
      (x.role in ('landlord','property_developer') and exists (
        select 1 from public.landlord_profiles lp where lp.user_id=c.id
      ))
      or (x.role='tenant' and exists (
        select 1 from public.tenants t where t.id=x.tenant_id and lower(t.email)=lower(c.email)
      ))
      or (x.role in ('agent','caretaker','lawyer') and exists (
        select 1 from public.staff s where s.id=x.staff_id and s.role=x.role and lower(s.email)=lower(c.email)
      ))
      or x.role='stakeholder'
      or (x.role in ('property_seeker','complainant') and x.priority=1)
  )
  select distinct on (v.role) v.role,v.tenant_id,v.staff_id
  from valid v order by v.role,v.priority,v.tenant_id nulls last,v.staff_id nulls last;
$$;
revoke all on function public.get_my_portal_options() from public,anon;
grant execute on function public.get_my_portal_options() to authenticated;
