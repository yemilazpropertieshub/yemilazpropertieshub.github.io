create table public.property_expenses (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 property_id uuid references public.properties(id) on delete set null,
 description text not null check(length(trim(description)) between 2 and 300),
 category text not null check(category in ('maintenance','utilities','insurance','tax','management','other')),
 amount numeric(14,2) not null check(amount>0),
 expense_date date not null,
 created_at timestamptz not null default now()
);
create index property_expenses_owner_date on public.property_expenses(owner_id,expense_date);
alter table public.property_expenses enable row level security;
revoke all on public.property_expenses from anon,authenticated;
grant select,insert,update,delete on public.property_expenses to authenticated;
create policy expense_owner_read on public.property_expenses for select to authenticated using(owner_id=auth.uid());
create policy expense_owner_insert on public.property_expenses for insert to authenticated with check(
 owner_id=auth.uid() and (property_id is null or exists(select 1 from public.properties p where p.id=property_id and p.owner_id=auth.uid()))
);
create policy expense_owner_update on public.property_expenses for update to authenticated using(owner_id=auth.uid()) with check(
 owner_id=auth.uid() and (property_id is null or exists(select 1 from public.properties p where p.id=property_id and p.owner_id=auth.uid()))
);
create policy expense_owner_delete on public.property_expenses for delete to authenticated using(owner_id=auth.uid());

create function public.my_rent_payment_exceptions()
returns table(reference text,charge_id uuid,intent_status text,reason text,created_at timestamptz)
language sql stable security invoker set search_path='' as $$
 select i.reference,i.charge_id,i.status,
 case when i.status='pending' then 'Pending for over one hour'
 when c.id is null then 'Charge unavailable'
 when c.status<>'paid' then 'Charge is not marked paid'
 else 'Amount differs from charge' end,i.created_at
 from public.rent_payment_intents i
 left join public.service_charges c on c.id=i.charge_id and c.owner_id=i.owner_id
 where i.owner_id=auth.uid() and (
 (i.status='pending' and i.created_at<now()-interval '1 hour')
 or (i.status='paid' and (c.id is null or c.status<>'paid' or round(c.amount*100)::bigint<>i.amount_kobo))
 ) order by i.created_at desc;
$$;
revoke all on function public.my_rent_payment_exceptions() from public,anon;
grant execute on function public.my_rent_payment_exceptions() to authenticated;
