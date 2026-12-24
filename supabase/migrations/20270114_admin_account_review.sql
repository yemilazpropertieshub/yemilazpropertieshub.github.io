-- Private, read-only account review for platform administrators.
create or replace function public.admin_account_review(p_user_id uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb; standing jsonb; plan jsonb;
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 if not exists(select 1 from auth.users where id=p_user_id) then raise exception 'Account not found.'; end if;
 select to_jsonb(s) into standing from public.profile_standing_data(p_user_id) s;
 if exists(select 1 from public.account_role_memberships where user_id=p_user_id and role in ('landlord','property_developer')) then
  select jsonb_build_object('code',p.code,'label',p.label) into plan from public.landlord_plan(p_user_id) p;
 end if;
 select jsonb_build_object(
 'user_id',u.id,'email',u.email,'created_at',u.created_at,'email_verified',u.email_confirmed_at is not null,
 'standing',standing,'landlord_plan',plan,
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

-- Include newly registered accounts even when no property contact record exists.
create or replace function public.admin_registered_accounts() returns table(
 user_id uuid, email text, full_name text, roles text[], created_at timestamptz
) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Platform administrator access required.'; end if;
 return query select u.id,u.email::text,coalesce(nullif(d.full_name,''),u.raw_user_meta_data->>'full_name',u.email::text),
 coalesce((select array_agg(r.role order by r.added_at) from public.account_role_memberships r where r.user_id=u.id),array[]::text[]),u.created_at
 from auth.users u left join public.account_profile_details d on d.user_id=u.id order by u.created_at desc;
end $$;
revoke all on function public.admin_registered_accounts() from public,anon;
grant execute on function public.admin_registered_accounts() to authenticated;
