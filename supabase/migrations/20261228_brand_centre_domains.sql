alter table public.landlord_profiles add column if not exists brand_primary text check (brand_primary ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists brand_accent text check (brand_accent ~ '^#[0-9A-Fa-f]{6}$'),
  add column if not exists brand_image_url text check (brand_image_url is null or brand_image_url ~ '^https://');
create table public.landlord_domains (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  hostname text unique not null check (hostname ~ '^[a-z0-9]([a-z0-9.-]*[a-z0-9])$' and length(hostname)<=253),
  verification_token uuid not null default gen_random_uuid(),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.landlord_domains enable row level security;
revoke all on public.landlord_domains from anon,authenticated;
grant select on public.landlord_domains to authenticated;
create policy domain_owner_read on public.landlord_domains for select to authenticated using(owner_id=auth.uid());
create function public.set_landlord_domain(p_hostname text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.landlord_profiles where user_id=auth.uid()) then raise exception 'Landlord access required'; end if;
 if coalesce(trim(p_hostname),'')='' then delete from public.landlord_domains where owner_id=auth.uid(); return; end if;
 if lower(trim(p_hostname)) !~ '^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$' then raise exception 'Enter a valid hostname'; end if;
 insert into public.landlord_domains(owner_id,hostname) values(auth.uid(),lower(trim(p_hostname)))
 on conflict(owner_id) do update set hostname=excluded.hostname,verification_token=gen_random_uuid(),verified_at=null
 where public.landlord_domains.hostname<>excluded.hostname;
end $$;
revoke all on function public.set_landlord_domain(text) from public,anon;
grant execute on function public.set_landlord_domain(text) to authenticated;
drop function public.my_linked_property_brand(text);
create function public.my_linked_property_brand(p_role text)
returns table(business_name text,brand_template text,brand_logo text,brand_primary text,brand_accent text,brand_image_url text)
language sql stable security definer set search_path='' as $$
 select coalesce(nullif(lp.business_name,''),'Property management'),lp.brand_template::text,lp.brand_logo::text,
 lp.brand_primary,lp.brand_accent,lp.brand_image_url
 from public.landlord_profiles lp where auth.uid() is not null and (
 (p_role='tenant' and exists(select 1 from public.tenants t where t.owner_id=lp.user_id and lower(t.email)=lower(auth.jwt()->>'email')))
 or (p_role in ('agent','caretaker','lawyer') and exists(select 1 from public.staff s where s.owner_id=lp.user_id and s.role=p_role and lower(s.email)=lower(auth.jwt()->>'email'))))
 order by lp.user_id limit 1
$$;
revoke all on function public.my_linked_property_brand(text) from public,anon;
grant execute on function public.my_linked_property_brand(text) to authenticated;
create function public.public_domain_brand(p_hostname text)
returns table(business_name text,brand_primary text,brand_accent text,brand_image_url text)
language sql stable security definer set search_path='' as $$
 select lp.business_name,lp.brand_primary,lp.brand_accent,lp.brand_image_url
 from public.landlord_domains d join public.landlord_profiles lp on lp.user_id=d.owner_id
 where d.hostname=lower(p_hostname) and d.verified_at is not null limit 1
$$;
revoke all on function public.public_domain_brand(text) from public;
grant execute on function public.public_domain_brand(text) to anon,authenticated;
