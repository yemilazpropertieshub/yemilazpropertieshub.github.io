-- Preserve remaining paid time when renewing the same subscription.
create function public.extend_subscription_renewal() returns trigger
language plpgsql security definer set search_path='' as $$
declare previous_end timestamptz;
begin
 if new.status='paid' and old.status='pending'
 and exists(select 1 from public.commercial_products where code=new.product_code and kind='subscription')
 and (new.interval_months>0 or new.duration_days>0) then
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||':'||new.product_code,0));
  select max(expires_at) into previous_end from public.commercial_orders
   where user_id=new.user_id and product_code=new.product_code and status='paid' and id<>new.id;
  new.expires_at:=greatest(now(),coalesce(previous_end,now()))+make_interval(months=>new.interval_months,days=>new.duration_days);
 end if;
 return new;
end $$;
revoke all on function public.extend_subscription_renewal() from public,anon,authenticated;
create trigger extend_subscription_renewal before update of status on public.commercial_orders
 for each row execute function public.extend_subscription_renewal();
