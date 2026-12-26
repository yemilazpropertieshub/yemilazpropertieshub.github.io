begin;
create table if not exists public.site_celebrations (
  id uuid primary key default gen_random_uuid(),
  theme text not null check (theme in ('christmas','newyear','eid','ramadan','easter','independence','custom')),
  greeting text not null check (char_length(btrim(greeting)) between 1 and 100),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  enabled boolean not null default true,
  check (ends_at > starts_at),
  exclude using gist (tstzrange(starts_at,ends_at,'[)') with &&) where (enabled)
);
alter table public.site_celebrations enable row level security;
revoke all on public.site_celebrations from public, anon, authenticated;
grant select,insert,update,delete on public.site_celebrations to authenticated;
drop policy if exists "Manage celebrations" on public.site_celebrations;
create policy "Manage celebrations" on public.site_celebrations for all to authenticated
  using ((select public.is_platform_admin())) with check ((select public.is_platform_admin()));

-- Return only the live greeting and timing for the next refresh.
create or replace function public.current_site_celebration()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'live', (select jsonb_build_object('theme',theme,'greeting',greeting,'ends_at',ends_at)
             from public.site_celebrations where enabled and starts_at <= now() and now() < ends_at limit 1),
    'next', (select min(starts_at) from public.site_celebrations where enabled and starts_at > now()),
    'clock',now()
  );
$$;
revoke all on function public.current_site_celebration() from public;
grant execute on function public.current_site_celebration() to anon,authenticated;
commit;
