begin;
create table public.short_stay_calendar (
  enquiry_id uuid primary key references public.property_enquiries(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  check_in date not null,
  check_out date not null check (check_out > check_in),
  guests integer not null check (guests between 1 and 20),
  status text not null default 'requested' check (status in ('requested','confirmed','cancelled','completed')),
  updated_at timestamptz not null default now()
);
alter table public.short_stay_calendar enable row level security;
revoke all on public.short_stay_calendar from public, anon, authenticated;
create function public.request_short_stay(p_property uuid,p_name text,p_email text,p_phone text,
  p_check_in date,p_check_out date,p_guests integer,p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_owner uuid; v_id uuid;
begin
  if p_check_in < current_date or p_check_out <= p_check_in or p_check_in is null or p_check_out is null
    or p_guests is null or p_guests not between 1 and 20 or length(btrim(coalesce(p_name,''))) not between 2 and 120
    or length(coalesce(p_email,'')) > 254 or coalesce(p_email,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or length(coalesce(p_phone,'')) > 40 or length(coalesce(p_note,'')) > 1500
  then raise exception 'Invalid stay request'; end if;
  select owner_id into v_owner from public.properties where id=p_property and is_advertised
    and status='available' and listing_type='rent'
    and (price_period in ('day','week') or property_type ~* 'short.stay|hotel.*/.*guesthouse')
    for update;
  if not found then raise exception 'Short stay unavailable'; end if;
  if exists(select 1 from public.short_stay_calendar where property_id=p_property and status='confirmed'
    and check_in < p_check_out and check_out > p_check_in) then raise exception 'Dates unavailable'; end if;
  insert into public.property_enquiries(property_id,owner_id,name,email,phone,message)
  values(p_property,v_owner,btrim(p_name),btrim(p_email),nullif(btrim(p_phone),''),
    'SHORT-LET BOOKING REQUEST' || E'\n' || 'Check-in: ' || p_check_in || E'\n' ||
    'Check-out: ' || p_check_out || E'\n' || 'Guests: ' || p_guests || E'\n' || coalesce(p_note,''))
  returning id into v_id;
  insert into public.short_stay_calendar(enquiry_id,property_id,owner_id,check_in,check_out,guests)
  values(v_id,p_property,v_owner,p_check_in,p_check_out,p_guests);
end;
$$;
create function public.short_stay_unavailable_dates(p_property uuid)
returns table(check_in date,check_out date) language sql stable security definer set search_path = '' as $$
 select c.check_in,c.check_out from public.short_stay_calendar c join public.properties p on p.id=c.property_id
 where c.property_id=p_property and c.status='confirmed' and c.check_out>=current_date
 and p.is_advertised and p.status='available';
$$;
create function public.my_short_stay_calendar()
returns table(enquiry_id uuid,property_name text,guest_name text,check_in date,check_out date,guests integer,status text)
language sql stable security definer set search_path = '' as $$
 select c.enquiry_id,p.name::text,e.name,c.check_in,c.check_out,c.guests,c.status
 from public.short_stay_calendar c join public.properties p on p.id=c.property_id
 join public.property_enquiries e on e.id=c.enquiry_id
 where c.owner_id=auth.uid() and p.owner_id=auth.uid() order by c.check_in;
$$;
create function public.update_short_stay_status(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.short_stay_calendar%rowtype;
begin
  select c.* into v from public.short_stay_calendar c join public.properties p on p.id=c.property_id
    where c.enquiry_id=p_id and c.owner_id=auth.uid() and p.owner_id=auth.uid();
  if not found then raise exception 'Owner access required'; end if;
  perform 1 from public.properties where id=v.property_id for update;
  select * into v from public.short_stay_calendar where enquiry_id=p_id for update;
  if p_status not in ('confirmed','cancelled','completed') or p_status is null
    or (p_status='confirmed' and (v.status <> 'requested' or v.check_out <= current_date))
    or (p_status='completed' and (v.status <> 'confirmed' or v.check_out > current_date))
    or v.status in ('cancelled','completed') then raise exception 'Invalid status transition'; end if;
  if p_status='confirmed' and exists(select 1 from public.short_stay_calendar c where c.property_id=v.property_id
    and c.enquiry_id<>p_id and c.status='confirmed' and c.check_in<v.check_out and c.check_out>v.check_in)
  then raise exception 'Dates overlap a confirmed stay'; end if;
  update public.short_stay_calendar set status=p_status,updated_at=now() where enquiry_id=p_id;
end;
$$;
revoke all on function public.request_short_stay(uuid,text,text,text,date,date,integer,text),
 public.short_stay_unavailable_dates(uuid),public.my_short_stay_calendar(),public.update_short_stay_status(uuid,text) from public;
grant execute on function public.request_short_stay(uuid,text,text,text,date,date,integer,text),
 public.short_stay_unavailable_dates(uuid) to anon,authenticated;
grant execute on function public.my_short_stay_calendar(),public.update_short_stay_status(uuid,text) to authenticated;
commit;
