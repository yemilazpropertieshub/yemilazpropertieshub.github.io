-- Role-specific free signup controls. Professional roles remain invitation-linked.
create table public.role_registration_settings (
 role text primary key check(role in ('landlord','property_developer','tenant','agent','caretaker','lawyer','property_seeker','complainant')),
 free_enabled boolean not null,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
insert into public.role_registration_settings(role,free_enabled) values
 ('landlord',true),('property_developer',false),('tenant',true),('agent',true),
 ('caretaker',true),('lawyer',true),('property_seeker',true),('complainant',true);
alter table public.role_registration_settings enable row level security;
revoke all on public.role_registration_settings from anon,authenticated;

create function public.role_free_registration_open(p_role text) returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select free_enabled from public.role_registration_settings where role=p_role),false)
 and (p_role not in ('landlord','property_developer') or public.landlord_registration_open());
$$;
revoke all on function public.role_free_registration_open(text) from public;
grant execute on function public.role_free_registration_open(text) to anon,authenticated;

create function public.registration_options() returns table(role text,free_enabled boolean)
language sql stable security definer set search_path='' as $$
 select r.role,public.role_free_registration_open(r.role) from public.role_registration_settings r order by r.role;
$$;
revoke all on function public.registration_options() from public;
grant execute on function public.registration_options() to anon,authenticated;

create function public.admin_registration_settings() returns setof public.role_registration_settings
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 return query select * from public.role_registration_settings order by role;
end $$;
create function public.admin_set_role_registration(p_role text,p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if p_enabled is null then raise exception 'Setting required'; end if;
 update public.role_registration_settings set free_enabled=p_enabled,updated_at=now(),updated_by=auth.uid() where role=p_role;
 if not found then raise exception 'Unknown role'; end if;
end $$;
revoke all on function public.admin_registration_settings(),public.admin_set_role_registration(text,boolean) from public,anon;
grant execute on function public.admin_registration_settings(),public.admin_set_role_registration(text,boolean) to authenticated;

-- Check before Auth creates a user, including requests made directly to Auth.
create function public.check_free_signup_role() returns trigger
language plpgsql security definer set search_path='' as $$
declare account_type text:=coalesce(new.raw_user_meta_data->>'account_role','landlord');
 kind text:=coalesce(new.raw_user_meta_data->>'stakeholder_kind','stakeholder'); r text;
begin
 if account_type='landlord' then
  r:=case when kind in ('property_developer','shortlet_host') then 'property_developer' else 'landlord' end;
  if not public.landlord_registration_open() then raise exception 'Landlord registration is paused'; end if;
  -- An administrator invitation remains available when free registration is off.
  if nullif(trim(new.raw_user_meta_data->>'invite_code'),'') is not null then return new; end if;
 elsif account_type='stakeholder' then
  r:=case when kind in ('tenant','agent','caretaker','lawyer','property_seeker') then kind
          when kind in ('stakeholder','complainant') then 'complainant' else null end;
 else raise exception 'Unsupported account type'; end if;
 perform 1 from public.role_registration_settings where role=r and free_enabled for share;
 if not found then raise exception 'Free registration for this role is paused'; end if;
 return new;
end $$;
revoke all on function public.check_free_signup_role() from public,anon,authenticated;
create trigger check_free_signup_role before insert on auth.users for each row execute function public.check_free_signup_role();

create or replace function public.create_landlord_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_invite_code text := nullif(lower(trim(new.raw_user_meta_data->>'invite_code')), '');
  v_account_role text := coalesce(new.raw_user_meta_data->>'account_role', 'landlord');
  v_stakeholder_role text := lower(coalesce(new.raw_user_meta_data->>'stakeholder_kind', 'stakeholder'));
  v_tenant_id uuid;
  v_staff_id uuid;
begin
  if v_account_role = 'stakeholder' then
    if v_stakeholder_role = 'tenant' then
      select t.id into v_tenant_id from public.tenants t where lower(t.email)=lower(new.email) order by t.created_at desc limit 1;
      if v_tenant_id is null then raise exception 'No tenant record uses this email address. Ask the landlord to add your email first.'; end if;
      update public.tenants set phone=coalesce(nullif(new.raw_user_meta_data->>'phone',''),phone), permanent_address=nullif(new.raw_user_meta_data->>'permanent_address','') where id=v_tenant_id;
    elsif v_stakeholder_role in ('agent','caretaker','lawyer') then
      select s.id into v_staff_id from public.staff s where lower(s.email)=lower(new.email) and s.role=v_stakeholder_role order by s.created_at desc limit 1;
      if v_staff_id is null then raise exception 'No matching staff invitation exists for this email. Ask the landlord to register your email.'; end if;
      update public.staff set phone=coalesce(nullif(new.raw_user_meta_data->>'phone',''),phone), permanent_address=nullif(new.raw_user_meta_data->>'permanent_address','') where id=v_staff_id;
    else v_stakeholder_role := 'stakeholder';
    end if;
    insert into public.stakeholder_profiles(user_id,full_name,role,tenant_id,staff_id,phone,permanent_address)
    values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),v_stakeholder_role,v_tenant_id,v_staff_id,nullif(new.raw_user_meta_data->>'phone',''),nullif(new.raw_user_meta_data->>'permanent_address',''))
    on conflict(user_id) do update set role=excluded.role,tenant_id=excluded.tenant_id,staff_id=excluded.staff_id,full_name=excluded.full_name,phone=excluded.phone,permanent_address=excluded.permanent_address;
    update public.property_complaints c set authenticated_reporter_id=new.id
      where c.authenticated_reporter_id is null and lower(c.email)=lower(new.email) and c.stakeholder_role<>'Landlord'
        and (c.landlord_id is null or exists(select 1 from public.tenants t where t.id=v_tenant_id and t.owner_id=c.landlord_id and (c.property_id is null or t.property_id=c.property_id)));
    update public.property_complaints c set other_participant_id=new.id
      where c.other_participant_id is null and lower(c.other_participant_email)=lower(new.email)
        and (exists(select 1 from public.tenants t where t.owner_id=c.landlord_id and lower(t.email)=lower(new.email))
          or exists(select 1 from public.staff s where s.id=v_staff_id and s.owner_id=c.landlord_id and lower(s.email)=lower(new.email)));
    return new;
  end if;
  if v_invite_code is not null then
    update public.landlord_invite_codes set redeemed_by=new.id,redeemed_at=now()
    where invite_code=v_invite_code and redeemed_at is null and revoked_at is null and expires_at>now();
    if not found then raise exception 'Invalid or expired landlord access code'; end if;
  elsif not public.role_free_registration_open(case when new.raw_user_meta_data->>'stakeholder_kind' in ('property_developer','shortlet_host') then 'property_developer' else 'landlord' end) then
    raise exception 'Free landlord registration is paused';
  end if;
  insert into public.landlord_profiles(user_id,full_name,business_name,brand_template,brand_logo,phone,permanent_address)
  values(new.id,coalesce(new.raw_user_meta_data->>'full_name',''),coalesce(nullif(new.raw_user_meta_data->>'business_name',''),'Yemilaz Properties'),
    case when new.raw_user_meta_data->>'brand_template' in ('jade','midnight','terracotta','plum') then new.raw_user_meta_data->>'brand_template' else 'jade' end,
    case when new.raw_user_meta_data->>'brand_logo' in ('estate','keystone','monogram','horizon','doorway') then new.raw_user_meta_data->>'brand_logo' else 'horizon' end,
    nullif(new.raw_user_meta_data->>'phone',''),nullif(new.raw_user_meta_data->>'permanent_address','')) on conflict(user_id) do nothing;
  return new;
end; $$;
