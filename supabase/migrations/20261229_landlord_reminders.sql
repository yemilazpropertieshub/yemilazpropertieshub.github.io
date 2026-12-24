create table public.landlord_reminder_log (
 owner_id uuid not null references auth.users(id) on delete cascade,
 reminder_key text not null,
 created_at timestamptz not null default now(),
 primary key(owner_id,reminder_key)
);
alter table public.landlord_reminder_log enable row level security;
revoke all on public.landlord_reminder_log from anon,authenticated;

create function public.refresh_landlord_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare item record; inserted integer; total integer:=0; uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.landlord_profiles where user_id=uid) then
  raise exception 'Landlord access required';
 end if;
 for item in
  select 'charge:'||id::text||':'||due_date::text||':'||case when due_date<current_date then 'overdue' else 'upcoming' end as key,
   case when due_date<current_date then 'Payment overdue' else 'Payment due soon' end as title,
   description||' is due '||due_date::text||'. Review the payment record.' as message,
   'Payments & charges' as path
  from public.service_charges where owner_id=uid and status='unpaid' and due_date<=current_date+7
  union all
  select 'lease:'||id::text||':'||lease_end::text, 'Lease renewal review',
   'Review the lease for '||full_name||', ending '||lease_end::text||'.','Tenants'
  from public.tenants where owner_id=uid and status='active' and lease_end between current_date and current_date+30
 loop
  insert into public.landlord_reminder_log(owner_id,reminder_key) values(uid,item.key) on conflict do nothing;
  get diagnostics inserted=row_count;
  if inserted=1 then
   insert into public.user_notifications(user_id,title,message,category,target_path)
   values(uid,item.title,item.message,'reminder',item.path);
   total:=total+1;
  end if;
 end loop;
 return total;
end $$;
revoke all on function public.refresh_landlord_reminders() from public,anon;
grant execute on function public.refresh_landlord_reminders() to authenticated;
