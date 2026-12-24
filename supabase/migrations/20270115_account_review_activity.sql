-- Private, read-only account review for platform administrators.
create or replace function public.admin_account_review(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; standing jsonb; plan jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Account not found.'; end if;
 select to_jsonb(s) into standing from public.profile_standing_data(p_user_id) s;
 if exists(select 1 from public.account_role_memberships where user_id=p_user_id and role in ('landlord','property_developer')) then
  select jsonb_build_object('code',p.code,'label',p.label,'entitlements',p.entitlements,'property_limit',p.property_limit,'tenant_limit',p.tenant_limit,'staff_limit',p.staff_limit) into plan from public.landlord_plan(p_user_id) p;
 end if;
 select jsonb_build_object(
 'user_id',u.id,'email',u.email,'created_at',u.created_at,'email_verified',u.email_confirmed_at is not null,
 'standing',standing,'landlord_plan',plan,
 'possible_duplicates',coalesce((select jsonb_agg(jsonb_build_object('user_id',other.user_id,'name',other.full_name)) from public.account_profile_details own join public.account_profile_details other on regexp_replace(other.phone,'[^0-9]','','g')=regexp_replace(own.phone,'[^0-9]','','g') where own.user_id=u.id and other.user_id<>u.id and length(regexp_replace(own.phone,'[^0-9]','','g'))>=8),'[]'::jsonb),
 'plan_orders',coalesce((select jsonb_agg(jsonb_build_object('product',c.label,'status',o.status,'created_at',o.created_at,'expires_at',o.expires_at) order by o.created_at desc) from public.commercial_orders o join public.commercial_products c on c.code=o.product_code where o.user_id=u.id and c.kind='subscription'),'[]'::jsonb),
 'roles',coalesce((select jsonb_agg(jsonb_build_object('role',r.role,'added_at',r.added_at) order by r.added_at) from public.account_role_memberships r where r.user_id=u.id),'[]'::jsonb),
 'profile',(select jsonb_build_object('full_name',d.full_name,'phone',d.phone,'occupation',d.occupation,'organization',d.organization_name,'professional_title',d.professional_title,'city',d.city,'state',d.state,'country',d.country) from public.account_profile_details d where d.user_id=u.id),
 'identity_status',(select v.status from public.account_identity_verifications v where v.user_id=u.id),
 'requests',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'target_role',r.target_role,'status',r.status,'created_at',r.created_at,'reviewed_at',r.reviewed_at,'reviewer_notes',r.reviewer_notes) order by r.created_at desc) from public.account_upgrade_requests r where r.user_id=u.id),'[]'::jsonb)
 ) into result from auth.users u where u.id=p_user_id;
 return result;
end $$;
revoke all on function public.admin_account_review(uuid) from public,anon;
grant execute on function public.admin_account_review(uuid) to authenticated;


-- Account review activity is written by database triggers.
create table public.account_review_activity (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 event text not null, detail text not null, created_at timestamptz not null default now()
);
alter table public.account_review_activity enable row level security;
revoke all on public.account_review_activity from anon,authenticated;
grant select on public.account_review_activity to authenticated;
create policy review_activity_read on public.account_review_activity for select to authenticated
 using(user_id=auth.uid() or public.is_platform_admin());
create index on public.account_review_activity(user_id,created_at desc);

create function public.record_account_review_activity() returns trigger
language plpgsql security definer set search_path='' as $$
declare recipient uuid;
begin
 if tg_op='INSERT' then
  insert into public.account_review_activity(user_id,actor_id,event,detail)
   values(new.user_id,auth.uid(),'role_requested',new.target_role);
  for recipient in select user_id from public.platform_admins union select user_id from public.platform_account_reviewers where active loop
   insert into public.user_notifications(user_id,title,message,category,target_path)
    values(recipient,'New role request','A role upgrade is awaiting review.','account_review','?portal=review');
  end loop;
 elsif new.status is distinct from old.status then
  insert into public.account_review_activity(user_id,actor_id,event,detail)
   values(new.user_id,auth.uid(),'role_'||new.status,new.target_role);
  insert into public.user_notifications(user_id,title,message,category,target_path)
   values(new.user_id,'Role request updated','Your role request is now '||new.status||'.','account_review','?portal=account');
 end if;
 return new;
end $$;
revoke all on function public.record_account_review_activity() from public,anon,authenticated;
create trigger account_review_activity_trigger after insert or update of status on public.account_upgrade_requests
 for each row execute function public.record_account_review_activity();

create function public.admin_account_review_activity(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('event',a.event,'detail',a.detail,'created_at',a.created_at,'actor',u.email) order by a.created_at desc)
 from public.account_review_activity a left join auth.users u on u.id=a.actor_id where a.user_id=p_user_id),'[]'::jsonb);
end $$;
revoke all on function public.admin_account_review_activity(uuid) from public,anon;
grant execute on function public.admin_account_review_activity(uuid) to authenticated;

create function public.record_plan_review_activity() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' or new.status is distinct from old.status then
  insert into public.account_review_activity(user_id,actor_id,event,detail)
   values(new.user_id,auth.uid(),'plan_'||new.status,new.product_code);
  if new.status='paid' then
   insert into public.user_notifications(user_id,title,message,category,target_path)
    values(new.user_id,'Plan activated','Your subscription payment has been recorded.','plan','?portal=account');
  end if;
 end if;
 return new;
end $$;
revoke all on function public.record_plan_review_activity() from public,anon,authenticated;
create trigger plan_review_activity_trigger after insert or update of status on public.commercial_orders
 for each row execute function public.record_plan_review_activity();

-- Invoke from an authorized scheduled job to send one reminder per expiry.
create table public.plan_expiry_reminders (
 order_id uuid primary key references public.commercial_orders(id) on delete cascade,
 sent_at timestamptz not null default now()
);
alter table public.plan_expiry_reminders enable row level security;
revoke all on public.plan_expiry_reminders from anon,authenticated;
create function public.send_plan_expiry_reminders() returns integer
language plpgsql security definer set search_path='' as $$
declare r record; n integer:=0;
begin
 for r in select o.id,o.user_id,c.label from public.commercial_orders o
 join public.commercial_products c on c.code=o.product_code
 where o.status='paid' and c.kind='subscription' and o.expires_at>now()
 and o.expires_at<=now()+interval '7 days'
 and not exists(select 1 from public.plan_expiry_reminders x where x.order_id=o.id)
 loop
  insert into public.plan_expiry_reminders(order_id) values(r.id) on conflict do nothing;
  if found then
   insert into public.user_notifications(user_id,title,message,category,target_path)
    values(r.user_id,'Plan expiring soon',r.label||' expires within seven days.','plan','?portal=account');
   n:=n+1;
  end if;
 end loop;
 return n;
end $$;
revoke all on function public.send_plan_expiry_reminders() from public,anon,authenticated;
grant execute on function public.send_plan_expiry_reminders() to service_role;

-- Daily in-app subscription expiry reminders.
select cron.schedule('account-plan-expiry-reminders','15 2 * * *','select public.send_plan_expiry_reminders();');
