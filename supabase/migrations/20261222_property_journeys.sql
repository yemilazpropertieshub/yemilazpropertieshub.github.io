begin;
-- Private workspace records for the owner of each listing enquiry.
create table public.property_journeys (
  enquiry_id uuid primary key references public.property_enquiries(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  stage text not null default 'contact' check (stage in ('contact','viewing','offer','agreement','payment','handover','complete','closed')),
  offer_amount numeric check (offer_amount >= 0),
  next_action text not null default '',
  due_date date,
  checklist jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.property_journeys enable row level security;
revoke all on public.property_journeys from public, anon, authenticated;
create function public.my_property_journeys()
returns table(enquiry_id uuid, property_name text, listing_type text, stage text, offer_amount numeric, next_action text, due_date date, checklist jsonb)
language sql stable security definer set search_path = '' as $$
  select e.id, p.name::text, p.listing_type::text,
    coalesce(j.stage,case when e.message like 'PURCHASE OFFER (non-binding)%' then 'offer' else 'contact' end),
    coalesce(j.offer_amount, case when e.message ~ '^PURCHASE OFFER [(]non-binding[)]' then
      substring(e.message from 'Amount: ₦([0-9]+([.][0-9]+)?)')::numeric end),
    coalesce(j.next_action,''), j.due_date, coalesce(j.checklist,'{}'::jsonb)
  from public.property_enquiries e
  join public.properties p on p.id=e.property_id and p.owner_id=e.owner_id
  left join public.property_journeys j on j.enquiry_id=e.id and j.owner_id=e.owner_id
  where auth.uid() is not null and e.owner_id=auth.uid()
  order by e.created_at desc;
$$;
create function public.save_property_journey(p_id uuid,p_stage text,p_offer numeric,p_action text,p_due date,p_checklist jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.property_enquiries e join public.properties p on p.id=e.property_id
    where e.id=p_id and e.owner_id=auth.uid() and p.owner_id=auth.uid()
  ) then raise exception 'Listing owner access required'; end if;
  if p_checklist is null or jsonb_typeof(p_checklist) <> 'object' or length(p_checklist::text)>2000
    or length(coalesce(p_action,''))>500 then raise exception 'Invalid journey details'; end if;
  insert into public.property_journeys(enquiry_id,owner_id,stage,offer_amount,next_action,due_date,checklist)
  values(p_id,auth.uid(),p_stage,p_offer,coalesce(p_action,''),p_due,p_checklist)
  on conflict(enquiry_id) do update set stage=excluded.stage, offer_amount=excluded.offer_amount,
    next_action=excluded.next_action,due_date=excluded.due_date,checklist=excluded.checklist,updated_at=now()
  where public.property_journeys.owner_id=auth.uid();
end;
$$;
revoke all on function public.my_property_journeys(), public.save_property_journey(uuid,text,numeric,text,date,jsonb) from public, anon;
grant execute on function public.my_property_journeys(), public.save_property_journey(uuid,text,numeric,text,date,jsonb) to authenticated;
commit;
