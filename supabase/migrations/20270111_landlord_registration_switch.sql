-- Pause new landlord registrations while preserving existing accounts and invitations.
create table public.landlord_registration_settings (
 id boolean primary key default true check(id),
 enabled boolean not null default true,
 updated_at timestamptz not null default now(),
 updated_by uuid references auth.users(id)
);
insert into public.landlord_registration_settings(id,enabled) values(true,true);
alter table public.landlord_registration_settings enable row level security;
revoke all on public.landlord_registration_settings from anon,authenticated;
create function public.landlord_registration_open() returns boolean
language sql stable security definer set search_path='' as $$
 select coalesce((select enabled from public.landlord_registration_settings where id),false);
$$;
revoke all on function public.landlord_registration_open() from public;
grant execute on function public.landlord_registration_open() to anon,authenticated;
create function public.admin_set_landlord_registration(p_enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 if p_enabled is null then raise exception 'Setting required'; end if;
 update public.landlord_registration_settings set enabled=p_enabled,updated_at=now(),updated_by=auth.uid() where id;
end $$;
revoke all on function public.admin_set_landlord_registration(boolean) from public,anon;
grant execute on function public.admin_set_landlord_registration(boolean) to authenticated;
create or replace function public.validate_landlord_invite(p_invite_code text)
returns boolean language sql stable security definer set search_path='' as $$
 select public.landlord_registration_open() and exists (
 select 1 from public.landlord_invite_codes i where i.invite_code=lower(trim(coalesce(p_invite_code,'')))
 and i.redeemed_at is null and i.revoked_at is null and i.expires_at>now());
$$;
-- Enforce at the database boundary, including direct Auth signups.
create function public.guard_landlord_registration() returns trigger
language plpgsql security definer set search_path='' as $$
declare open_now boolean;
begin
 if tg_op='INSERT' or (new.redeemed_at is not null and old.redeemed_at is null) then
  select enabled into open_now from public.landlord_registration_settings where id for share;
  if not coalesce(open_now,false) then raise exception 'Landlord registration is currently paused.'; end if;
 end if;
 return new;
end $$;
revoke all on function public.guard_landlord_registration() from public,anon,authenticated;
create trigger landlord_registration_guard before insert or update of redeemed_at on public.landlord_invite_codes
 for each row execute function public.guard_landlord_registration();
