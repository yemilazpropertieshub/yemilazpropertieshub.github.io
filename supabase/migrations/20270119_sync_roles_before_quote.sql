create or replace function public.quote_my_subscription(p_code text, p_annual boolean default false)
returns bigint language plpgsql security definer set search_path='' as $$
declare p public.commercial_products%rowtype; amount bigint;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 -- Synchronize legacy profiles through the same portal discovery used at sign-in.
 perform public.get_my_portal_options();
 select * into p from public.commercial_products where code=p_code and enabled and kind='subscription';
 if not found then raise exception 'Plan unavailable'; end if;
 if p_code like 'landlord_%' then
  if not exists(select 1 from public.account_role_memberships where user_id=auth.uid() and role in ('landlord','property_developer')) then raise exception 'Landlord profile required'; end if;
 elsif p_code='agent_premium' then
  if not exists(select 1 from public.account_role_memberships where user_id=auth.uid() and role='agent') then raise exception 'Agent profile required'; end if;
 else raise exception 'Plan unavailable'; end if;
 if p_annual then
  if p_code not in ('landlord_pro','landlord_enterprise') or p.annual_amount_kobo is null then raise exception 'Annual plan unavailable'; end if;
  return p.annual_amount_kobo;
 end if;
 select amount_kobo into amount from public.commercial_price_overrides where user_id=auth.uid() and product_code=p_code;
 return coalesce(amount,p.amount_kobo);
end $$;
revoke all on function public.quote_my_subscription(text,boolean) from public,anon;
grant execute on function public.quote_my_subscription(text,boolean) to authenticated;
