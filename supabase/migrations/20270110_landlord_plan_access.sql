alter table public.commercial_products add column entitlements text[] not null default '{}';
alter table public.commercial_products add column property_limit integer check(property_limit>=0);
alter table public.commercial_products add column tenant_limit integer check(tenant_limit>=0);
alter table public.commercial_products add column staff_limit integer check(staff_limit>=0);
alter table public.commercial_products add column annual_amount_kobo bigint check(annual_amount_kobo>0);
grant update(entitlements,property_limit,tenant_limit,staff_limit,annual_amount_kobo) on public.commercial_products to authenticated;
insert into public.commercial_products(code,label,kind,amount_kobo,interval_months,enabled)
values ('landlord_free','Landlord Free','subscription',0,1,false),
 ('landlord_enterprise','Landlord Enterprise','subscription',0,1,false)
on conflict(code) do nothing;

update public.commercial_products set property_limit=3,tenant_limit=5,staff_limit=0
 where code='landlord_free';
update public.commercial_products set property_limit=50,tenant_limit=100,staff_limit=5,
 entitlements=array['custom_documents','scheduled_reminders','advanced_reports','custom_branding']
 where code='landlord_pro';
update public.commercial_products set entitlements=array['custom_documents','scheduled_reminders','advanced_reports','custom_branding','custom_domain'],
 property_limit=null,tenant_limit=null,staff_limit=null where code='landlord_enterprise';

create table public.landlord_plan_grants (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 product_code text not null references public.commercial_products(code)
  check(product_code in ('landlord_free','landlord_pro','landlord_enterprise')),
 expires_at timestamptz not null, reason text not null,
 assigned_by uuid not null references auth.users(id),
 created_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index landlord_one_active_grant on public.landlord_plan_grants(owner_id) where revoked_at is null;
alter table public.landlord_plan_grants enable row level security;
revoke all on public.landlord_plan_grants from anon,authenticated;
grant select on public.landlord_plan_grants to authenticated;
create policy landlord_grant_read on public.landlord_plan_grants for select to authenticated
 using(owner_id=auth.uid() or public.is_platform_admin());

create function public.admin_grant_landlord_plan(p_owner uuid,p_code text,p_expires timestamptz,p_reason text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if not exists(select 1 from public.account_role_memberships where user_id=p_owner and role in ('landlord','property_developer')) then raise exception 'Landlord profile required'; end if;
 if p_code not in ('landlord_free','landlord_pro','landlord_enterprise') or p_code is null or p_expires is null or p_expires<=now() or length(trim(coalesce(p_reason,'')))<8 then raise exception 'Valid plan, future expiry and reason required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,1));
 update public.landlord_plan_grants set revoked_at=now() where owner_id=p_owner and revoked_at is null;
 insert into public.landlord_plan_grants(owner_id,product_code,expires_at,reason,assigned_by)
 values(p_owner,p_code,p_expires,trim(p_reason),auth.uid());
end $$;
create function public.admin_revoke_landlord_plan(p_owner uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text,1));
 update public.landlord_plan_grants set revoked_at=now() where owner_id=p_owner and revoked_at is null;
end $$;
revoke all on function public.admin_grant_landlord_plan(uuid,text,timestamptz,text),public.admin_revoke_landlord_plan(uuid) from public,anon;
grant execute on function public.admin_grant_landlord_plan(uuid,text,timestamptz,text),public.admin_revoke_landlord_plan(uuid) to authenticated;

create function public.landlord_plan(p_owner uuid)
returns public.commercial_products language plpgsql stable security definer set search_path='' as $$
declare p public.commercial_products;
begin
 select cp.* into p from public.landlord_plan_grants g join public.commercial_products cp on cp.code=g.product_code
 where g.owner_id=p_owner and g.revoked_at is null and g.expires_at>now();
 if found then return p; end if;
 select cp.* into p from public.commercial_orders o join public.commercial_products cp on cp.code=o.product_code
 where o.user_id=p_owner and o.status='paid' and o.expires_at>now()
 and cp.code in ('landlord_pro','landlord_enterprise')
 order by (cp.code='landlord_enterprise') desc,o.expires_at desc limit 1;
 if not found then select * into p from public.commercial_products where code='landlord_free'; end if;
 return p;
end $$;
revoke all on function public.landlord_plan(uuid) from public,anon,authenticated;
grant execute on function public.landlord_plan(uuid) to service_role;

create function public.my_landlord_plan() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare p public.commercial_products;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 p:=public.landlord_plan(auth.uid());
 return jsonb_build_object('code',p.code,'label',p.label,'entitlements',p.entitlements,
 'property_limit',p.property_limit,'tenant_limit',p.tenant_limit,'staff_limit',p.staff_limit);
end $$;
revoke all on function public.my_landlord_plan() from public,anon;
grant execute on function public.my_landlord_plan() to authenticated;

create function public.enforce_landlord_record_limit() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products; lim integer; n bigint;
begin
 -- Serialize inserts for the same landlord and resource.
 perform pg_advisory_xact_lock(hashtextextended(new.owner_id::text||':'||tg_table_name,0));
 p:=public.landlord_plan(new.owner_id);
 if tg_table_name='properties' then lim:=p.property_limit;
 elsif tg_table_name='tenants' then lim:=p.tenant_limit;
 else lim:=p.staff_limit; end if;
 if lim is null then return new; end if;
 execute format('select count(*) from public.%I where owner_id=$1',tg_table_name) into n using new.owner_id;
 if n>=lim then raise exception 'Your plan limit for % has been reached. Upgrade your plan to add more.',tg_table_name; end if;
 return new;
end $$;
revoke all on function public.enforce_landlord_record_limit() from public,anon,authenticated;
create trigger plan_property_limit before insert on public.properties for each row execute function public.enforce_landlord_record_limit();
create trigger plan_tenant_limit before insert on public.tenants for each row execute function public.enforce_landlord_record_limit();
create trigger plan_staff_limit before insert on public.staff for each row execute function public.enforce_landlord_record_limit();

create function public.enforce_scheduled_reminder_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products;
begin
 if new.scheduled_email_reminders and (tg_op='INSERT' or not old.scheduled_email_reminders) then
  p:=public.landlord_plan(new.user_id);
  if not ('scheduled_reminders'=any(p.entitlements)) then raise exception 'Scheduled reminders require an eligible plan'; end if;
 end if;
 return new;
end $$;
revoke all on function public.enforce_scheduled_reminder_plan() from public,anon,authenticated;
create trigger plan_reminder_access before insert or update of scheduled_email_reminders on public.landlord_profiles
 for each row execute function public.enforce_scheduled_reminder_plan();
update public.commercial_products set enabled=true where code='landlord_free';

create function public.request_landlord_annual_plan(p_code text) returns uuid
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products; result uuid;
begin
 if auth.uid() is null or not exists(select 1 from public.account_role_memberships where user_id=auth.uid() and role in ('landlord','property_developer')) then raise exception 'Landlord profile required'; end if;
 select * into p from public.commercial_products where code=p_code and enabled and code in ('landlord_pro','landlord_enterprise');
 if not found or p.annual_amount_kobo is null then raise exception 'Annual plan unavailable'; end if;
 insert into public.commercial_orders(user_id,product_code,amount_kobo,interval_months)
 values(auth.uid(),p.code,p.annual_amount_kobo,12) returning id into result;
 return result;
end $$;
revoke all on function public.request_landlord_annual_plan(text) from public,anon;
grant execute on function public.request_landlord_annual_plan(text) to authenticated;

create or replace function public.my_commercial_entitlements()
returns table(product_code text,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
 select o.product_code,max(o.expires_at) from public.commercial_orders o
 where o.user_id=auth.uid() and o.status='paid' and o.expires_at>now()
 and o.product_code in ('agent_premium','landlord_pro','landlord_enterprise') group by o.product_code;
$$;

create function public.enforce_custom_document_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products;
begin
 if new.document_templates <> '{}'::jsonb and (tg_op='INSERT' or new.document_templates is distinct from old.document_templates) then
  p:=public.landlord_plan(new.user_id);
  if not ('custom_documents'=any(p.entitlements)) then raise exception 'Custom document templates require an eligible plan'; end if;
 end if;
 return new;
end $$;
revoke all on function public.enforce_custom_document_plan() from public,anon,authenticated;
create trigger plan_document_access before insert or update of document_templates on public.landlord_profiles
 for each row execute function public.enforce_custom_document_plan();

create function public.enforce_custom_domain_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products;
begin
 if tg_op='UPDATE' and new.hostname is not distinct from old.hostname then return new; end if;
 p:=public.landlord_plan(new.owner_id);
 if not ('custom_domain'=any(p.entitlements)) then raise exception 'Custom domains require an eligible plan'; end if;
 return new;
end $$;
revoke all on function public.enforce_custom_domain_plan() from public,anon,authenticated;
create trigger plan_domain_access before insert or update of hostname on public.landlord_domains
 for each row execute function public.enforce_custom_domain_plan();
create function public.guard_landlord_plan_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.product_code='landlord_free' or (new.product_code in ('landlord_pro','landlord_enterprise') and new.amount_kobo<=0) then raise exception 'A paid plan with a positive price is required'; end if;
 if new.product_code in ('landlord_free','landlord_pro','landlord_enterprise') and
 not exists(select 1 from public.account_role_memberships where user_id=new.user_id and role in ('landlord','property_developer'))
 then raise exception 'Landlord profile required'; end if;
 return new;
end $$;
revoke all on function public.guard_landlord_plan_order() from public,anon,authenticated;
create trigger landlord_plan_order_guard before insert on public.commercial_orders for each row execute function public.guard_landlord_plan_order();

create function public.reminder_plan_eligible(p_owner uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select 'scheduled_reminders'=any((public.landlord_plan(p_owner)).entitlements);
$$;
revoke all on function public.reminder_plan_eligible(uuid) from public,anon,authenticated;
grant execute on function public.reminder_plan_eligible(uuid) to service_role;

create or replace function public.reminder_still_eligible(p_job uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.scheduled_reminder_jobs j
  join public.landlord_profiles p on p.user_id=j.owner_id
  where j.id=p_job and p.scheduled_email_reminders and public.reminder_plan_eligible(j.owner_id)
   and (
    exists (
     select 1 from public.service_charges c
     join public.tenants t on t.id=c.tenant_id and t.owner_id=c.owner_id
     where j.dedupe_key='rent:'||c.id::text||':'||c.due_date::text
      and c.owner_id=j.owner_id and c.status='unpaid'
      and lower(t.email)=lower(j.recipient)
      and c.due_date between current_date and current_date+3
    )
    or exists (
     select 1 from public.tenants t
     where j.dedupe_key='lease:'||t.id::text||':'||t.lease_end::text
      and t.owner_id=j.owner_id and t.status='active'
      and lower(t.email)=lower(j.recipient)
      and t.lease_end between current_date and current_date+30
    )
   )
 );
$$;

create or replace function public.enqueue_workspace_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer; m integer;
begin
 insert into public.scheduled_reminder_jobs(owner_id,recipient,subject,body,dedupe_key)
 select t.owner_id,t.email,'Rent payment reminder',
 'Your recorded rent payment is due '||c.due_date::text||'. Please contact your property manager if anything needs correction.',
 'rent:'||c.id::text||':'||c.due_date::text
 from public.service_charges c join public.tenants t on t.id=c.tenant_id and t.owner_id=c.owner_id
 join public.landlord_profiles p on p.user_id=t.owner_id
 where p.scheduled_email_reminders and public.reminder_plan_eligible(t.owner_id) and c.status='unpaid' and lower(c.category)='rent'
 and c.due_date between current_date and current_date+3 and nullif(trim(t.email),'') is not null
 on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count;
 insert into public.scheduled_reminder_jobs(owner_id,recipient,subject,body,dedupe_key)
 select t.owner_id,t.email,'Lease renewal reminder',
 'Your recorded lease ends '||t.lease_end::text||'. Please contact your property manager to discuss next steps.',
 'lease:'||t.id::text||':'||t.lease_end::text
 from public.tenants t join public.landlord_profiles p on p.user_id=t.owner_id
 where p.scheduled_email_reminders and public.reminder_plan_eligible(t.owner_id) and t.status='active' and t.lease_end between current_date and current_date+30
 and nullif(trim(t.email),'') is not null on conflict(dedupe_key) do nothing;
 get diagnostics m=row_count;
 return n+m;
end $$;

create function public.enforce_branding_plan() returns trigger
language plpgsql security definer set search_path='' as $$
declare p public.commercial_products;
begin
 if tg_op='UPDATE' and
 (new.brand_primary is distinct from old.brand_primary or new.brand_accent is distinct from old.brand_accent
 or new.brand_image_url is distinct from old.brand_image_url or new.brand_logo is distinct from old.brand_logo
 or new.brand_template is distinct from old.brand_template) then
  p:=public.landlord_plan(new.user_id);
  if not ('custom_branding'=any(p.entitlements)) then raise exception 'Custom branding requires an eligible plan'; end if;
 end if;
 return new;
end $$;
revoke all on function public.enforce_branding_plan() from public,anon,authenticated;
create trigger plan_branding_access before update on public.landlord_profiles
 for each row execute function public.enforce_branding_plan();
