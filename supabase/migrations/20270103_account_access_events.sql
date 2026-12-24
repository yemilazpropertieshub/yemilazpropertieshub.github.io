create table public.account_access_events (
 id bigint generated always as identity primary key,
 user_id uuid not null references auth.users(id) on delete cascade,
 event text not null check(event='session_verified'),
 created_at timestamptz not null default now()
);
alter table public.account_access_events enable row level security;
revoke all on public.account_access_events from anon,authenticated;
grant select on public.account_access_events to authenticated;
create policy access_event_read on public.account_access_events for select to authenticated using(user_id=auth.uid() or public.is_platform_admin());
create function public.record_verified_session() returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,1));
 if not exists(select 1 from public.account_access_events where user_id=auth.uid() and created_at>now()-interval '10 minutes') then
  insert into public.account_access_events(user_id,event) values(auth.uid(),'session_verified');
 end if;
end $$;
revoke all on function public.record_verified_session() from public,anon;
grant execute on function public.record_verified_session() to authenticated;
