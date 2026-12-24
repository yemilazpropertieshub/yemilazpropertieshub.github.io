create table public.landlord_settlement_accounts (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 subaccount_code text not null check(subaccount_code ~ '^ACCT_[a-zA-Z0-9]+$'),
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 commission_bps integer not null default 0 check(commission_bps between 0 and 10000),
 bank_label text, approved_mode text check(approved_mode in ('test','live')), reviewed_by uuid references auth.users(id), reviewed_at timestamptz,
 updated_at timestamptz not null default now()
);
create unique index settlement_approved_code on public.landlord_settlement_accounts(subaccount_code) where status='approved';
create table public.settlement_audit (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid not null references auth.users(id), action text not null, created_at timestamptz not null default now()
);
alter table public.landlord_settlement_accounts enable row level security;
alter table public.settlement_audit enable row level security;
revoke all on public.landlord_settlement_accounts, public.settlement_audit from anon,authenticated;
grant select on public.landlord_settlement_accounts, public.settlement_audit to authenticated;
create policy settlement_read on public.landlord_settlement_accounts for select to authenticated using(owner_id=auth.uid() or public.is_platform_admin());
create policy settlement_audit_read on public.settlement_audit for select to authenticated using(owner_id=auth.uid() or public.is_platform_admin());
alter table public.rent_payment_intents add column settlement_code text;
alter table public.rent_payment_intents add column commission_bps integer;

create function public.request_landlord_settlement(p_code text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.landlord_profiles where user_id=auth.uid()) then raise exception 'Landlord access required'; end if;
 if p_code !~ '^ACCT_[a-zA-Z0-9]+$' then raise exception 'Invalid subaccount code'; end if;
 insert into public.landlord_settlement_accounts(owner_id,subaccount_code) values(auth.uid(),p_code)
 on conflict(owner_id) do update set subaccount_code=excluded.subaccount_code,status='pending',bank_label=null,approved_mode=null,reviewed_by=null,reviewed_at=null,updated_at=now();
 insert into public.settlement_audit(owner_id,actor_id,action) values(auth.uid(),auth.uid(),'approval_requested');
end $$;
revoke all on function public.request_landlord_settlement(text) from public,anon;
grant execute on function public.request_landlord_settlement(text) to authenticated;

create function public.review_landlord_settlement(p_owner uuid,p_code text,p_approved boolean,p_bps integer,p_bank_label text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Admin required'; end if;
 if p_bps<0 or p_bps>10000 then raise exception 'Invalid commission'; end if;
 update public.landlord_settlement_accounts set status=case when p_approved then 'approved' else 'rejected' end,
 commission_bps=p_bps,bank_label=left(p_bank_label,120),reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
 where owner_id=p_owner and subaccount_code=p_code and status='pending';
 if not found then raise exception 'Request changed; refresh first'; end if;
 insert into public.settlement_audit(owner_id,actor_id,action) values(p_owner,auth.uid(),case when p_approved then 'approved' else 'rejected' end);
end $$;
revoke all on function public.review_landlord_settlement(uuid,text,boolean,integer,text) from public,anon;
grant execute on function public.review_landlord_settlement(uuid,text,boolean,integer,text) to authenticated;

create function public.create_split_rent_intent(p_charge uuid,p_reference text,p_user uuid,p_mode text)
returns public.rent_payment_intents language plpgsql security definer set search_path='' as $$
declare i public.rent_payment_intents; a public.landlord_settlement_accounts;
begin
 select s.* into a from public.landlord_settlement_accounts s join public.service_charges c on c.owner_id=s.owner_id
 where c.id=p_charge and s.status='approved' and s.approved_mode=p_mode for share of s;
 if not found then raise exception 'Landlord settlement approval required'; end if;
 i:=public.create_rent_payment_intent(p_charge,p_reference,p_user);
 update public.rent_payment_intents set settlement_code=a.subaccount_code,commission_bps=a.commission_bps where id=i.id returning * into i;
 return i;
end $$;
revoke all on function public.create_split_rent_intent(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.create_split_rent_intent(uuid,text,uuid,text) to service_role;
revoke execute on function public.review_landlord_settlement(uuid,text,boolean,integer,text) from authenticated;
create function public.approve_settlement_from_server(p_actor uuid,p_owner uuid,p_code text,p_approved boolean,p_bps integer,p_bank_label text,p_mode text)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.platform_admins where user_id=p_actor) then raise exception 'Admin required'; end if;
 if p_bps<0 or p_bps>10000 then raise exception 'Invalid commission'; end if;
 update public.landlord_settlement_accounts set status=case when p_approved then 'approved' else 'rejected' end,
 commission_bps=p_bps,bank_label=left(p_bank_label,120),approved_mode=p_mode,reviewed_by=p_actor,reviewed_at=now(),updated_at=now()
 where owner_id=p_owner and subaccount_code=p_code and status='pending';
 if not found then raise exception 'Request changed'; end if;
 insert into public.settlement_audit(owner_id,actor_id,action) values(p_owner,p_actor,case when p_approved then 'approved' else 'rejected' end);
end $$;
revoke all on function public.approve_settlement_from_server(uuid,uuid,text,boolean,integer,text,text) from public,anon,authenticated;
grant execute on function public.approve_settlement_from_server(uuid,uuid,text,boolean,integer,text,text) to service_role;
revoke execute on function public.request_landlord_settlement(text) from authenticated;
create function public.request_settlement_from_server(p_owner uuid,p_code text,p_label text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.landlord_profiles where user_id=p_owner) or p_code !~ '^ACCT_[a-zA-Z0-9]+$' then raise exception 'Invalid landlord or subaccount'; end if;
 insert into public.landlord_settlement_accounts(owner_id,subaccount_code,bank_label) values(p_owner,p_code,left(p_label,120))
 on conflict(owner_id) do update set subaccount_code=excluded.subaccount_code,status='pending',bank_label=excluded.bank_label,approved_mode=null,reviewed_by=null,reviewed_at=null,updated_at=now();
 insert into public.settlement_audit(owner_id,actor_id,action) values(p_owner,p_owner,'approval_requested');
end $$;
revoke all on function public.request_settlement_from_server(uuid,text,text) from public,anon,authenticated;
grant execute on function public.request_settlement_from_server(uuid,text,text) to service_role;
create policy admin_split_payment_read on public.rent_payment_intents for select to authenticated
 using(settlement_code is not null and public.is_platform_admin());
