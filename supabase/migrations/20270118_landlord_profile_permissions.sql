-- Restore authenticated profile access while retaining row-level ownership checks.
alter table public.landlord_profiles enable row level security;
grant select, insert, update on public.landlord_profiles to authenticated;
drop policy if exists "Landlords manage their profile" on public.landlord_profiles;
create policy "Landlords manage their profile" on public.landlord_profiles
 for all to authenticated using (user_id = (select auth.uid()))
 with check (user_id = (select auth.uid()));
