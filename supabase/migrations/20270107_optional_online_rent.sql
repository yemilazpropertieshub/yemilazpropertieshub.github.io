alter table public.landlord_settlement_accounts add column online_rent_enabled boolean not null default false;

create function public.set_online_rent_preference(p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.landlord_profiles where user_id=auth.uid()) then raise exception 'Landlord access required'; end if;
 if p_enabled then
  if not exists(select 1 from public.landlord_settlement_accounts where owner_id=auth.uid() and status='approved') then raise exception 'Approved settlement account required'; end if;

 end if;
 update public.landlord_settlement_accounts set online_rent_enabled=p_enabled,updated_at=now() where owner_id=auth.uid();
 if found then insert into public.settlement_audit(owner_id,actor_id,action) values(auth.uid(),auth.uid(),case when p_enabled then 'online_rent_enabled' else 'online_rent_disabled' end); end if;
end $$;
revoke all on function public.set_online_rent_preference(boolean) from public,anon;
grant execute on function public.set_online_rent_preference(boolean) to authenticated;

create or replace function public.create_split_rent_intent(p_charge uuid,p_reference text,p_user uuid,p_mode text)
returns public.rent_payment_intents language plpgsql security definer set search_path='' as $$
declare i public.rent_payment_intents; a public.landlord_settlement_accounts;
begin
 select s.* into a from public.landlord_settlement_accounts s join public.service_charges c on c.owner_id=s.owner_id
 where c.id=p_charge and s.status='approved' and s.approved_mode=p_mode and s.online_rent_enabled for share of s;
 if not found then raise exception 'Online rent is disabled or settlement approval is required'; end if;
 i:=public.create_rent_payment_intent(p_charge,p_reference,p_user);
 update public.rent_payment_intents set settlement_code=a.subaccount_code,commission_bps=a.commission_bps where id=i.id returning * into i;
 return i;
end $$;
revoke all on function public.create_split_rent_intent(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.create_split_rent_intent(uuid,text,uuid,text) to service_role;

create function public.my_online_rent_options()
returns table(tenant_id uuid,online_enabled boolean)
language sql stable security definer set search_path='' as $$
 select t.id,coalesce(s.online_rent_enabled and s.status='approved',false)
 from public.tenants t left join public.landlord_settlement_accounts s on s.owner_id=t.owner_id
 where auth.uid() is not null and lower(t.email)=lower((select email from auth.users where id=auth.uid()));
$$;
revoke all on function public.my_online_rent_options() from public,anon;
grant execute on function public.my_online_rent_options() to authenticated;
create function public.reset_online_rent_on_account_change() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.subaccount_code is distinct from old.subaccount_code or new.status<>'approved' then new.online_rent_enabled:=false; end if;
 return new;
end $$;
create trigger reset_online_rent_on_account_change before update on public.landlord_settlement_accounts
 for each row execute function public.reset_online_rent_on_account_change();
