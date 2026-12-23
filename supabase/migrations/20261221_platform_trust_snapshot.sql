begin;
create function public.platform_trust_snapshot() returns table(metric text,total bigint)
 language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator access required'; end if;
 return query select 'Pending listing reviews'::text,count(*) from public.properties where verification_status='pending'
 union all select 'Open roommate reports',count(*) from public.roommate_reports where review_status='open'
 union all select 'Open listing reports',count(*) from public.property_listing_reports where status='new';
end; $$;
revoke all on function public.platform_trust_snapshot() from public,anon;
grant execute on function public.platform_trust_snapshot() to authenticated;
commit;
