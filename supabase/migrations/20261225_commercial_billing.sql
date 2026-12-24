begin;
create table public.commercial_products (
 code text primary key, label text not null, kind text not null check(kind in ('subscription','promotion','commission','referral')),
 amount_kobo bigint not null default 0 check(amount_kobo>=0), percent_bps integer not null default 0 check(percent_bps between 0 and 10000),
 interval_months integer not null default 0 check(interval_months between 0 and 24), duration_days integer not null default 0 check(duration_days between 0 and 730),
 enabled boolean not null default false, updated_at timestamptz not null default now()
);
insert into public.commercial_products(code,label,kind,amount_kobo,percent_bps,interval_months,duration_days) values
 ('agent_premium','Premium agent','subscription',1000000,0,1,0),
 ('landlord_pro','Landlord Pro','subscription',1500000,0,1,0),
 ('sponsor_week','Sponsored listing · 7 days','promotion',200000,0,0,7),
 ('sponsor_month','Sponsored listing · 30 days','promotion',600000,0,0,30),
 ('short_stay','Short-let commission','commission',0,800,0,0),
 ('referral','Agreed referral fee','referral',0,0,0,0);
alter table public.properties add column sponsored_until timestamptz;
create table public.commercial_price_overrides (
 product_code text references public.commercial_products(code) on delete cascade,
 user_id uuid references auth.users(id) on delete cascade, amount_kobo bigint not null check(amount_kobo>=0),
 percent_bps integer not null check(percent_bps between 0 and 10000), primary key(product_code,user_id)
);
create table public.commercial_orders (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id),
 product_code text not null references public.commercial_products(code), property_id uuid references public.properties(id) on delete set null,
 amount_kobo bigint not null check(amount_kobo>=0), percent_bps integer not null default 0,
 interval_months integer not null default 0, duration_days integer not null default 0,
 status text not null default 'pending' check(status in ('pending','paid','cancelled','refunded')),
 provider_reference text unique, agreement text, created_at timestamptz not null default now(), paid_at timestamptz, expires_at timestamptz
);
alter table public.commercial_products enable row level security;
alter table public.commercial_price_overrides enable row level security;
alter table public.commercial_orders enable row level security;
revoke all on public.commercial_products,public.commercial_price_overrides,public.commercial_orders from anon,authenticated;
grant select on public.commercial_products,public.commercial_price_overrides,public.commercial_orders to authenticated;
grant update(label,amount_kobo,percent_bps,interval_months,duration_days,enabled,updated_at) on public.commercial_products to authenticated;
grant insert,update,delete on public.commercial_price_overrides to authenticated;
create policy product_read on public.commercial_products for select to authenticated using (enabled or public.is_platform_admin());
create policy product_admin on public.commercial_products for update to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy override_read on public.commercial_price_overrides for select to authenticated using (user_id=auth.uid() or public.is_platform_admin());
create policy override_admin on public.commercial_price_overrides for all to authenticated using (public.is_platform_admin()) with check (public.is_platform_admin());
create policy order_read on public.commercial_orders for select to authenticated using (user_id=auth.uid() or public.is_platform_admin());
create function public.request_commercial_order(p_code text,p_property uuid default null,p_agreement text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.commercial_products%rowtype; o public.commercial_price_overrides%rowtype; result uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 select * into p from public.commercial_products where code=p_code and enabled;
 if not found or p.kind not in ('subscription','promotion') then raise exception 'Product unavailable'; end if;
 if p.kind='promotion' and not exists(select 1 from public.properties where id=p_property and owner_id=auth.uid() and is_advertised) then raise exception 'An owned advertised property is required'; end if;
 if p.kind='subscription' and p_property is not null then raise exception 'Unexpected property'; end if;
 if p_code='agent_premium' and not exists(select 1 from public.account_role_memberships where user_id=auth.uid() and role='agent') then raise exception 'Agent profile required'; end if;
 if p_code='landlord_pro' and not exists(select 1 from public.account_role_memberships where user_id=auth.uid() and role in ('landlord','property_developer')) then raise exception 'Landlord profile required'; end if;
 select * into o from public.commercial_price_overrides where product_code=p_code and user_id=auth.uid();
 insert into public.commercial_orders(user_id,product_code,property_id,amount_kobo,percent_bps,interval_months,duration_days,agreement)
 values(auth.uid(),p.code,p_property,coalesce(o.amount_kobo,p.amount_kobo),coalesce(o.percent_bps,p.percent_bps),p.interval_months,p.duration_days,p_agreement) returning id into result;
 return result;
end; $$;
create function public.admin_confirm_commercial_order(p_id uuid,p_status text)
returns void language plpgsql security definer set search_path='' as $$
declare o public.commercial_orders%rowtype; k text;
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if p_status not in ('paid','cancelled','refunded') then raise exception 'Invalid status'; end if;
 select * into o from public.commercial_orders where id=p_id for update;
 if not found then raise exception 'Order not found'; end if;
 if (p_status='refunded' and o.status<>'paid') or (p_status<>'refunded' and o.status<>'pending') then raise exception 'Invalid transition'; end if;
 update public.commercial_orders set status=p_status,
 paid_at=case when p_status='paid' then now() else paid_at end,
 expires_at=case when p_status='paid' then greatest(now()+make_interval(months=>o.interval_months,days=>o.duration_days),now()) else expires_at end
 where id=p_id;
 if o.product_code in ('sponsor_week','sponsor_month') and o.property_id is not null then
   update public.properties set sponsored_until=case when p_status='paid' then greatest(coalesce(sponsored_until,now()),now())+make_interval(days=>o.duration_days) when p_status='refunded' then now() else sponsored_until end
   where id=o.property_id;
 end if;
end; $$;
revoke all on function public.request_commercial_order(text,uuid,text),public.admin_confirm_commercial_order(uuid,text) from public,anon;
grant execute on function public.request_commercial_order(text,uuid,text),public.admin_confirm_commercial_order(uuid,text) to authenticated;
commit;
create or replace function public.admin_find_billing_users(p_query text)
returns table(user_id uuid,email text,display_name text) language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 return query select u.id,u.email,coalesce(u.raw_user_meta_data->>'full_name',u.email)
 from auth.users u where p_query is not null and length(btrim(p_query))>=3
 and (u.email ilike '%'||btrim(p_query)||'%' or coalesce(u.raw_user_meta_data->>'full_name','') ilike '%'||btrim(p_query)||'%')
 order by u.created_at desc limit 20;
end; $$;
create or replace function public.admin_set_commercial_override(p_code text,p_user uuid,p_amount bigint,p_percent integer)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if not exists(select 1 from public.commercial_products where code=p_code) then raise exception 'Product not found'; end if;
 insert into public.commercial_price_overrides(product_code,user_id,amount_kobo,percent_bps)
 values(p_code,p_user,p_amount,p_percent)
 on conflict(product_code,user_id) do update set amount_kobo=excluded.amount_kobo,percent_bps=excluded.percent_bps;
end; $$;
create or replace function public.admin_create_commission_order(p_code text,p_user uuid,p_base_kobo bigint,p_agreement text)
returns uuid language plpgsql security definer set search_path='' as $$
declare p public.commercial_products%rowtype; o public.commercial_price_overrides%rowtype; amount bigint; result uuid;
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if p_code not in ('short_stay','referral') or p_base_kobo<0 or length(btrim(coalesce(p_agreement,'')))<8 then raise exception 'Commission agreement and amount required'; end if;
 select * into p from public.commercial_products where code=p_code;
 if not found then raise exception 'Product not found'; end if;
 select * into o from public.commercial_price_overrides where product_code=p_code and user_id=p_user;
 amount:=case when p_code='referral' then coalesce(o.amount_kobo,p.amount_kobo) else round(p_base_kobo*coalesce(o.percent_bps,p.percent_bps)/10000.0)::bigint end;
 if amount<=0 then raise exception 'Set a fee or percentage first'; end if;
 insert into public.commercial_orders(user_id,product_code,amount_kobo,percent_bps,agreement)
 values(p_user,p_code,amount,coalesce(o.percent_bps,p.percent_bps),btrim(p_agreement)) returning id into result;
 return result;
end; $$;
revoke all on function public.admin_find_billing_users(text),public.admin_set_commercial_override(text,uuid,bigint,integer),public.admin_create_commission_order(text,uuid,bigint,text) from public,anon;
grant execute on function public.admin_find_billing_users(text),public.admin_set_commercial_override(text,uuid,bigint,integer),public.admin_create_commission_order(text,uuid,bigint,text) to authenticated;

create function public.my_commercial_entitlements()
returns table(product_code text,expires_at timestamptz)
language sql stable security definer set search_path='' as $$
 select o.product_code,max(o.expires_at) from public.commercial_orders o
 where o.user_id=auth.uid() and o.status='paid' and (o.expires_at is null or o.expires_at>now())
 and o.product_code in ('agent_premium','landlord_pro')
 group by o.product_code;
$$;
revoke all on function public.my_commercial_entitlements() from public,anon;
grant execute on function public.my_commercial_entitlements() to authenticated;

create function public.settle_commercial_order_payment(p_order uuid,p_reference text,p_amount_kobo bigint)
returns boolean language plpgsql security definer set search_path='' as $$
declare o public.commercial_orders%rowtype;
begin
 select * into o from public.commercial_orders where id=p_order for update;
 if not found then raise exception 'Billing request not found'; end if;
 if o.status='paid' and o.provider_reference=p_reference then return true; end if;
 if o.status<>'pending' or o.amount_kobo<>p_amount_kobo then raise exception 'Payment status or amount does not match'; end if;
 if o.provider_reference is not null and o.provider_reference<>p_reference then raise exception 'Payment reference mismatch'; end if;
 update public.commercial_orders set status='paid',provider_reference=p_reference,paid_at=now(),
 expires_at=case when interval_months>0 or duration_days>0 then now()+make_interval(months=>interval_months,days=>duration_days) else null end
 where id=p_order;
 if o.product_code in ('sponsor_week','sponsor_month') and o.property_id is not null then
  update public.properties set sponsored_until=greatest(coalesce(sponsored_until,now()),now())+make_interval(days=>o.duration_days)
  where id=o.property_id;
 end if;
 return true;
end; $$;
revoke all on function public.settle_commercial_order_payment(uuid,text,bigint) from public,anon,authenticated;
grant execute on function public.settle_commercial_order_payment(uuid,text,bigint) to service_role;
