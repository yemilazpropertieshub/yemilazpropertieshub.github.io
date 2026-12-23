begin;
alter table public.roommate_reports add column review_status text not null default 'open'
 check(review_status in ('open','dismissed','hidden'));
alter table public.roommate_reports add column reviewed_at timestamptz;
alter table public.roommate_reports add column reviewed_by uuid references auth.users(id) on delete set null;
create function public.resolve_roommate_report(p_report uuid,p_action text) returns void
 language plpgsql security definer set search_path='' as $$
declare v_post uuid;
begin
 if not public.is_platform_admin() then raise exception 'Access denied'; end if;
 if p_action not in ('dismissed','hidden') or p_action is null then raise exception 'Invalid action'; end if;
 select post_id into v_post from public.roommate_reports where id=p_report and review_status='open' for update;
 if not found then raise exception 'Report unavailable'; end if;
 if p_action='hidden' then update public.roommate_posts set visible=false,updated_at=now() where id=v_post; end if;
 update public.roommate_reports set review_status=p_action,reviewed_at=now(),reviewed_by=auth.uid() where id=p_report;
end; $$;
create function public.open_roommate_reports() returns table(id uuid,post_id uuid,reason text,details text,created_at timestamptz)
 language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Access denied'; end if;
 return query select r.id,r.post_id,r.reason,r.details,r.created_at from public.roommate_reports r
 where r.review_status='open' order by r.created_at desc limit 200;
end; $$;
revoke all on function public.resolve_roommate_report(uuid,text),public.open_roommate_reports() from public,anon;
grant execute on function public.resolve_roommate_report(uuid,text),public.open_roommate_reports() to authenticated;
commit;
