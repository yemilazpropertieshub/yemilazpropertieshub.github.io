insert into public.commercial_products(code,label,kind,amount_kobo,interval_months,enabled)
values ('landlord_free','Landlord Free','subscription',0,1,false),
 ('landlord_enterprise','Landlord Enterprise','subscription',0,1,false)
on conflict(code) do nothing;

create function public.reminder_still_eligible(p_job uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select exists (
  select 1 from public.scheduled_reminder_jobs j
  join public.landlord_profiles p on p.user_id=j.owner_id
  where j.id=p_job and p.scheduled_email_reminders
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
revoke all on function public.reminder_still_eligible(uuid) from public,anon,authenticated;
grant execute on function public.reminder_still_eligible(uuid) to service_role;
