create table public.offline_payment_reports (
 id uuid primary key default gen_random_uuid(),
 charge_id uuid not null references public.service_charges(id) on delete cascade,
 owner_id uuid not null references auth.users(id) on delete cascade,
 reporter_id uuid not null references auth.users(id) on delete cascade,
 note text not null check(length(trim(note)) between 3 and 500),
 status text not null default 'pending' check(status in ('pending','confirmed','rejected')),
 created_at timestamptz not null default now(), reviewed_at timestamptz
);
create unique index offline_one_pending on public.offline_payment_reports(charge_id) where status='pending';
alter table public.offline_payment_reports enable row level security;
revoke all on public.offline_payment_reports from anon,authenticated;
grant select on public.offline_payment_reports to authenticated;
create policy offline_report_read on public.offline_payment_reports for select to authenticated using(owner_id=auth.uid() or reporter_id=auth.uid());
create function public.report_offline_payment(p_charge uuid,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare c public.service_charges;
begin
 select sc.* into c from public.service_charges sc join public.tenants t on t.id=sc.tenant_id and t.owner_id=sc.owner_id
 where sc.id=p_charge and sc.status='unpaid' and lower(t.email)=lower((select email from auth.users where id=auth.uid()));
 if auth.uid() is null or not found then raise exception 'Eligible charge required'; end if;
 insert into public.offline_payment_reports(charge_id,owner_id,reporter_id,note) values(c.id,c.owner_id,auth.uid(),p_note);
end $$;
revoke all on function public.report_offline_payment(uuid,text) from public,anon;
grant execute on function public.report_offline_payment(uuid,text) to authenticated;
create function public.review_offline_payment(p_report uuid,p_confirm boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r public.offline_payment_reports;
begin
 select * into r from public.offline_payment_reports where id=p_report and owner_id=auth.uid() and status='pending' for update;
 if not found then raise exception 'Pending report unavailable'; end if;
 if p_confirm then
  update public.service_charges set status='paid',paid_at=current_date,edited_at=now(),edited_by=auth.uid()
  where id=r.charge_id and owner_id=auth.uid() and status='unpaid';
  if not found then raise exception 'Charge already changed'; end if;
 end if;
 update public.offline_payment_reports set status=case when p_confirm then 'confirmed' else 'rejected' end,reviewed_at=now() where id=r.id;
end $$;
revoke all on function public.review_offline_payment(uuid,boolean) from public,anon;
grant execute on function public.review_offline_payment(uuid,boolean) to authenticated;
create or replace function public.report_offline_payment(p_charge uuid,p_note text) returns void
language plpgsql security definer set search_path='' as $$
declare c public.service_charges;
begin
 select sc.* into c from public.service_charges sc join public.tenants t on t.id=sc.tenant_id and t.owner_id=sc.owner_id
 where sc.id=p_charge and sc.status='unpaid' and lower(t.email)=lower((select email from auth.users where id=auth.uid())) for update of sc;
 if auth.uid() is null or not found then raise exception 'Eligible charge required'; end if;
 if exists(select 1 from public.rent_payment_intents where charge_id=p_charge and status='pending') then raise exception 'An online payment is pending; reconcile it first'; end if;
 insert into public.offline_payment_reports(charge_id,owner_id,reporter_id,note) values(c.id,c.owner_id,auth.uid(),p_note);
end $$;
create or replace function public.review_offline_payment(p_report uuid,p_confirm boolean) returns void
language plpgsql security definer set search_path='' as $$
declare r public.offline_payment_reports; c public.service_charges;
begin
 select * into r from public.offline_payment_reports where id=p_report and owner_id=auth.uid() and status='pending' for update;
 if not found then raise exception 'Pending report unavailable'; end if;
 if p_confirm then
  select * into c from public.service_charges where id=r.charge_id and owner_id=auth.uid() and status='unpaid' for update;
  if not found then raise exception 'Charge already changed'; end if;
  if c.category='rent' and lower(c.description) like 'renewal rent%' then raise exception 'Use the rent schedule to record renewal payments with the agreed lease duration'; end if;
  if exists(select 1 from public.rent_payment_intents where charge_id=c.id and status='pending') then raise exception 'Reconcile pending online payment first'; end if;
  update public.service_charges set status='paid',paid_at=current_date,edited_at=now(),edited_by=auth.uid() where id=c.id and owner_id=auth.uid();
 end if;
 update public.offline_payment_reports set status=case when p_confirm then 'confirmed' else 'rejected' end,reviewed_at=now() where id=r.id;
end $$;
