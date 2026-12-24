create table public.rent_payment_intents (
 id uuid primary key default gen_random_uuid(),
 charge_id uuid not null references public.service_charges(id),
 tenant_user_id uuid not null references auth.users(id),
 owner_id uuid not null references auth.users(id),
 amount_kobo bigint not null check(amount_kobo>0),
 reference text not null unique,
 status text not null default 'pending' check(status in ('pending','paid','failed')),
 created_at timestamptz not null default now(),
 paid_at timestamptz
);
alter table public.rent_payment_intents enable row level security;
revoke all on public.rent_payment_intents from anon,authenticated;
grant select on public.rent_payment_intents to authenticated;
create policy rent_intent_read on public.rent_payment_intents for select to authenticated
 using(tenant_user_id=auth.uid() or owner_id=auth.uid());
create unique index rent_one_pending on public.rent_payment_intents(charge_id) where status='pending';

create function public.create_rent_payment_intent(p_charge uuid,p_reference text,p_user uuid)
returns public.rent_payment_intents language plpgsql security definer set search_path='' as $$
declare c public.service_charges; result public.rent_payment_intents;
begin
 if p_user is null then raise exception 'Sign in required'; end if;
 select sc.* into c from public.service_charges sc join public.tenants t on t.id=sc.tenant_id and t.owner_id=sc.owner_id
 where sc.id=p_charge and lower(t.email)=lower((select email from auth.users where id=p_user)) and sc.status='unpaid'
 and lower(sc.category)='rent' for update of sc;
 if not found or c.amount<=0 then raise exception 'Eligible rent charge not found'; end if;
 insert into public.rent_payment_intents(charge_id,tenant_user_id,owner_id,amount_kobo,reference)
 values(c.id,p_user,c.owner_id,round(c.amount*100)::bigint,p_reference) returning * into result;
 return result;
end $$;
revoke all on function public.create_rent_payment_intent(uuid,text,uuid) from public,anon,authenticated;
grant execute on function public.create_rent_payment_intent(uuid,text,uuid) to service_role;

create function public.settle_rent_payment(p_reference text,p_amount bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare i public.rent_payment_intents;
begin
 select * into i from public.rent_payment_intents where reference=p_reference for update;
 if not found or i.amount_kobo<>p_amount then raise exception 'Payment mismatch'; end if;
 if i.status='paid' then return true; end if;
 update public.service_charges set status='paid',paid_at=now()
 where id=i.charge_id and owner_id=i.owner_id and status='unpaid' and round(amount*100)::bigint=p_amount;
 if not found then raise exception 'Charge requires reconciliation'; end if;
 update public.rent_payment_intents set status='paid',paid_at=now() where id=i.id;
 return true;
end $$;
revoke all on function public.settle_rent_payment(text,bigint) from public,anon,authenticated;
grant execute on function public.settle_rent_payment(text,bigint) to service_role;

create table public.scheduled_reminder_jobs (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 recipient text not null, subject text not null, body text not null,
 dedupe_key text not null unique, status text not null default 'pending' check(status in ('pending','sending','sent','failed')),
 attempts integer not null default 0, updated_at timestamptz not null default now()
);
alter table public.scheduled_reminder_jobs enable row level security;
revoke all on public.scheduled_reminder_jobs from anon,authenticated;
grant select on public.scheduled_reminder_jobs to authenticated;
create policy reminder_owner_read on public.scheduled_reminder_jobs for select to authenticated using(owner_id=auth.uid());
alter table public.landlord_profiles add column if not exists scheduled_email_reminders boolean not null default false;
grant select,update on public.scheduled_reminder_jobs to service_role;

create function public.enqueue_workspace_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare n integer; m integer;
begin
 insert into public.scheduled_reminder_jobs(owner_id,recipient,subject,body,dedupe_key)
 select t.owner_id,t.email,'Rent payment reminder',
 'Your recorded rent payment is due '||c.due_date::text||'. Please contact your property manager if anything needs correction.',
 'rent:'||c.id::text||':'||c.due_date::text
 from public.service_charges c join public.tenants t on t.id=c.tenant_id and t.owner_id=c.owner_id
 join public.landlord_profiles p on p.user_id=t.owner_id
 where p.scheduled_email_reminders and c.status='unpaid' and lower(c.category)='rent'
 and c.due_date between current_date and current_date+3 and nullif(trim(t.email),'') is not null
 on conflict(dedupe_key) do nothing;
 get diagnostics n=row_count;
 insert into public.scheduled_reminder_jobs(owner_id,recipient,subject,body,dedupe_key)
 select t.owner_id,t.email,'Lease renewal reminder',
 'Your recorded lease ends '||t.lease_end::text||'. Please contact your property manager to discuss next steps.',
 'lease:'||t.id::text||':'||t.lease_end::text
 from public.tenants t join public.landlord_profiles p on p.user_id=t.owner_id
 where p.scheduled_email_reminders and t.status='active' and t.lease_end between current_date and current_date+30
 and nullif(trim(t.email),'') is not null on conflict(dedupe_key) do nothing;
 get diagnostics m=row_count;
 return n+m;
end $$;
revoke all on function public.enqueue_workspace_reminders() from public,anon,authenticated;
grant execute on function public.enqueue_workspace_reminders() to service_role;

create function public.claim_workspace_reminders() returns setof public.scheduled_reminder_jobs
language sql security definer set search_path='' as $$
 update public.scheduled_reminder_jobs j set status='sending',attempts=attempts+1,updated_at=now()
 where j.id in (select id from public.scheduled_reminder_jobs
 where (status in ('pending','failed') and attempts<3) or (status='sending' and updated_at<now()-interval '15 minutes' and attempts<3)
 order by updated_at limit 50 for update skip locked) returning j.*;
$$;
revoke all on function public.claim_workspace_reminders() from public,anon,authenticated;
grant execute on function public.claim_workspace_reminders() to service_role;
