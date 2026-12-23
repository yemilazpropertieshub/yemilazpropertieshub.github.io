begin;
-- Private assignment and activity history for public property requests.
alter table public.platform_staff_permissions drop constraint if exists platform_staff_permissions_permission_check;
alter table public.platform_staff_permissions add constraint platform_staff_permissions_permission_check
  check (permission in ('account_upgrades','listing_verification','complaints_read','wanted_requests_manage'));

create or replace function public.set_platform_staff_permissions(p_email text, p_permissions text[])
returns void language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid; v_permission text;
begin
  if not public.is_platform_admin() then raise exception 'Administrator access required.'; end if;
  foreach v_permission in array coalesce(p_permissions, '{}'::text[]) loop
    if v_permission is null or v_permission not in ('account_upgrades','listing_verification','complaints_read','wanted_requests_manage') then
      raise exception 'Invalid platform permission.';
    end if;
  end loop;
  select id into v_user_id from auth.users where lower(email)=lower(btrim(coalesce(p_email,''))) limit 1;
  if v_user_id is null then raise exception 'No registered account uses that email.'; end if;
  if v_user_id=auth.uid() then raise exception 'Administrator access is protected.'; end if;
  delete from public.platform_staff_permissions where user_id=v_user_id;
  insert into public.platform_staff_permissions(user_id,permission,granted_by)
    select v_user_id,x,auth.uid() from (select distinct unnest(coalesce(p_permissions,'{}'::text[])) x) q;
end;
$$;
revoke all on function public.set_platform_staff_permissions(text,text[]) from public, anon;
grant execute on function public.set_platform_staff_permissions(text,text[]) to authenticated;

create table public.wanted_request_assignments (
  request_id uuid primary key references public.property_wanted_requests(id) on delete cascade,
  staff_user_id uuid not null references auth.users(id) on delete cascade,
  assigned_by uuid references auth.users(id) on delete set null,
  assigned_at timestamptz not null default now(),
  status text not null default 'assigned' check (status in ('assigned','contacted','closed'))
);
create index on public.wanted_request_assignments(staff_user_id);
create table public.wanted_request_activity (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.property_wanted_requests(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  action text not null check (action in ('assigned','contacted','closed')),
  created_at timestamptz not null default now()
);
alter table public.wanted_request_assignments enable row level security;
alter table public.wanted_request_activity enable row level security;
revoke all on public.wanted_request_assignments, public.wanted_request_activity from public, anon, authenticated;

create function public.list_wanted_request_inbox()
returns table(id uuid, requester_name text, requester_email text, requester_phone text, country text,
 state text, city text, property_type text, listing_type text, budget numeric, bedrooms integer,
 land_size text, details text, created_at timestamptz, staff_user_id uuid, status text)
language sql stable security definer set search_path = '' as $$
 select r.id,r.requester_name,r.requester_email,r.requester_phone,r.country,r.state,r.city,
 r.property_type,r.listing_type,r.budget,r.bedrooms,r.land_size,r.details,r.created_at,a.staff_user_id,a.status
 from public.property_wanted_requests r left join public.wanted_request_assignments a on a.request_id=r.id
 where auth.uid() is not null and (public.has_platform_permission('wanted_requests_manage')
   or (a.staff_user_id=auth.uid() and exists (
     select 1 from public.stakeholder_profiles sp where sp.user_id=auth.uid()
       and sp.role in ('agent','caretaker','lawyer') and sp.staff_id is not null)))
 order by r.created_at desc;
$$;
create function public.assign_wanted_request(p_request_id uuid, p_staff_email text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_user uuid;
begin
 if not public.has_platform_permission('wanted_requests_manage') then raise exception 'Permission required.'; end if;
 select u.id into v_user from auth.users u join public.stakeholder_profiles sp on sp.user_id=u.id
 join public.staff s on s.id=sp.staff_id
 where lower(u.email)=lower(btrim(coalesce(p_staff_email,''))) and sp.role in ('agent','caretaker','lawyer')
 and u.email_confirmed_at is not null and lower(s.email)=lower(u.email) limit 1;
 if v_user is null then raise exception 'A verified, linked staff account is required.'; end if;
 insert into public.wanted_request_assignments(request_id,staff_user_id,assigned_by)
 values(p_request_id,v_user,auth.uid()) on conflict(request_id) do update
 set staff_user_id=excluded.staff_user_id,assigned_by=excluded.assigned_by,assigned_at=now(),status='assigned';
 insert into public.wanted_request_activity(request_id,actor_id,action) values(p_request_id,auth.uid(),'assigned');
end;
$$;
create function public.update_wanted_request_status(p_request_id uuid,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if p_status is null or p_status not in ('contacted','closed') then raise exception 'Invalid status.'; end if;
 update public.wanted_request_assignments a set status=p_status where a.request_id=p_request_id
 and (public.has_platform_permission('wanted_requests_manage') or
 (a.staff_user_id=auth.uid() and exists(select 1 from public.stakeholder_profiles sp
 where sp.user_id=auth.uid() and sp.staff_id is not null and sp.role in ('agent','caretaker','lawyer'))));
 if not found then raise exception 'Assigned request required.'; end if;
 insert into public.wanted_request_activity(request_id,actor_id,action) values(p_request_id,auth.uid(),p_status);
end;
$$;
create function public.wanted_request_history(p_request_id uuid)
returns table(action text,created_at timestamptz)
language sql stable security definer set search_path = '' as $$
 select h.action,h.created_at from public.wanted_request_activity h where h.request_id=p_request_id
 and auth.uid() is not null and (public.has_platform_permission('wanted_requests_manage') or exists (
 select 1 from public.wanted_request_assignments a join public.stakeholder_profiles sp on sp.user_id=a.staff_user_id
 where a.request_id=p_request_id and a.staff_user_id=auth.uid() and sp.staff_id is not null
 and sp.role in ('agent','caretaker','lawyer'))) order by h.created_at desc;
$$;
revoke all on function public.list_wanted_request_inbox(), public.assign_wanted_request(uuid,text),
 public.update_wanted_request_status(uuid,text), public.wanted_request_history(uuid) from public, anon;
grant execute on function public.list_wanted_request_inbox(), public.assign_wanted_request(uuid,text),
 public.update_wanted_request_status(uuid,text), public.wanted_request_history(uuid) to authenticated;

commit;

