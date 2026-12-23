-- Optional roommate profiles and room adverts. All access goes through scoped RPCs.
begin;
create table public.roommate_posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('seeker','room')),
  display_name text not null check (char_length(display_name) between 2 and 80),
  city text not null check (char_length(city) between 2 and 80),
  state text not null check (char_length(state) between 2 and 80),
  budget_min integer not null check (budget_min >= 0),
  budget_max integer not null check (budget_max >= budget_min and budget_max <= 2000000000),
  move_date date,
  preferences text not null default '' check (char_length(preferences) <= 160),
  introduction text not null check (char_length(introduction) between 20 and 1200),
  visible boolean not null default false,
  updated_at timestamptz not null default now(),
  unique(user_id,kind)
);
create table public.roommate_messages (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.roommate_posts(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 10 and 2000),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);
create table public.roommate_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  primary key (blocker_id,blocked_id), check (blocker_id <> blocked_id)
);
create table public.roommate_reports (
  id uuid primary key default gen_random_uuid(),
  post_id uuid references public.roommate_posts(id) on delete set null,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (reason in ('misleading','unsafe','spam','other')),
  details text not null check (char_length(details) between 10 and 1000),
  created_at timestamptz not null default now()
);
alter table public.roommate_posts enable row level security;
alter table public.roommate_messages enable row level security;
alter table public.roommate_blocks enable row level security;
alter table public.roommate_reports enable row level security;
revoke all on public.roommate_posts, public.roommate_messages, public.roommate_blocks, public.roommate_reports from public, anon, authenticated;
create index on public.roommate_messages(recipient_id,created_at);
create index on public.roommate_messages(sender_id,created_at);
create index on public.roommate_posts(kind,visible,state,city);

create function public.browse_roommate_posts()
returns table(id uuid,kind text,display_name text,city text,state text,budget_min integer,budget_max integer,move_date date,preferences text,introduction text,is_mine boolean)
language sql stable security definer set search_path = '' as $$
 select p.id,p.kind,p.display_name,p.city,p.state,p.budget_min,p.budget_max,p.move_date,p.preferences,p.introduction,coalesce(p.user_id=auth.uid(),false)
 from public.roommate_posts p
 where p.visible and not exists (
   select 1 from public.roommate_blocks b where
   (b.blocker_id=auth.uid() and b.blocked_id=p.user_id) or
   (b.blocked_id=auth.uid() and b.blocker_id=p.user_id))
 order by p.updated_at desc limit 200;
$$;
create function public.my_roommate_posts() returns setof public.roommate_posts
language sql stable security definer set search_path = '' as $$
 select p.* from public.roommate_posts p where p.user_id=auth.uid();
$$;
create function public.save_roommate_post(p_kind text,p_name text,p_city text,p_state text,p_min integer,p_max integer,p_date date,p_preferences text,p_intro text,p_visible boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 insert into public.roommate_posts(user_id,kind,display_name,city,state,budget_min,budget_max,move_date,preferences,introduction,visible)
 values(auth.uid(),p_kind,btrim(p_name),btrim(p_city),btrim(p_state),p_min,p_max,p_date,btrim(coalesce(p_preferences,'')),btrim(p_intro),coalesce(p_visible,false))
 on conflict(user_id,kind) do update set display_name=excluded.display_name,city=excluded.city,state=excluded.state,
 budget_min=excluded.budget_min,budget_max=excluded.budget_max,move_date=excluded.move_date,
 preferences=excluded.preferences,introduction=excluded.introduction,visible=excluded.visible,updated_at=now();
end; $$;
create function public.send_roommate_message(p_post uuid,p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 select user_id into target from public.roommate_posts where id=p_post and visible;
 if target is null or target=auth.uid() then raise exception 'Post unavailable'; end if;
 if exists(select 1 from public.roommate_blocks where (blocker_id=auth.uid() and blocked_id=target) or (blocker_id=target and blocked_id=auth.uid())) then raise exception 'Contact unavailable'; end if;
 if (select count(*) from public.roommate_messages where sender_id=auth.uid() and created_at>now()-interval '1 hour') >= 30 then raise exception 'Message limit reached. Try later.'; end if;
 insert into public.roommate_messages(post_id,sender_id,recipient_id,body) values(p_post,auth.uid(),target,btrim(p_body));
end; $$;
create function public.my_roommate_messages()
returns table(id uuid,post_id uuid,peer_post_id uuid,peer_name text,body text,created_at timestamptz,is_mine boolean)
language sql stable security definer set search_path = '' as $$
 select m.id,m.post_id,(select p.id from public.roommate_posts p where p.user_id=case when m.sender_id=auth.uid() then m.recipient_id else m.sender_id end and p.visible order by p.updated_at desc limit 1),
 coalesce((select p.display_name from public.roommate_posts p where p.user_id=case when m.sender_id=auth.uid() then m.recipient_id else m.sender_id end and p.visible order by p.updated_at desc limit 1),'Member'),
 m.body,m.created_at,m.sender_id=auth.uid()
 from public.roommate_messages m where auth.uid() in (m.sender_id,m.recipient_id)
 order by m.created_at desc limit 200;
$$;
create function public.block_roommate(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare target uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 select user_id into target from public.roommate_posts where id=p_post and visible;
 if target is null or target=auth.uid() then raise exception 'Post unavailable'; end if;
 insert into public.roommate_blocks values(auth.uid(),target) on conflict do nothing;
end; $$;
create function public.unblock_roommate(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 delete from public.roommate_blocks where blocker_id=auth.uid() and blocked_id in (select user_id from public.roommate_posts where id=p_post);
end; $$;
create function public.my_blocked_roommates()
returns table(post_id uuid,display_name text) language sql stable security definer set search_path = '' as $$
 select distinct on (p.user_id) p.id,p.display_name from public.roommate_blocks b join public.roommate_posts p on p.user_id=b.blocked_id where b.blocker_id=auth.uid() order by p.user_id,p.updated_at desc;
$$;
create function public.report_roommate_post(p_post uuid,p_reason text,p_details text)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 if not exists(select 1 from public.roommate_posts where id=p_post and visible and user_id<>auth.uid()) then raise exception 'Post unavailable'; end if;
 insert into public.roommate_reports(post_id,reporter_id,reason,details) values(p_post,auth.uid(),p_reason,btrim(p_details));
end; $$;
create function public.review_roommate_reports()
returns table(id uuid,post_id uuid,reason text,details text,created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
 if not public.is_platform_admin() then raise exception 'Access denied'; end if;
 return query select r.id,r.post_id,r.reason,r.details,r.created_at from public.roommate_reports r order by r.created_at desc limit 200;
end; $$;
create function public.reply_roommate_message(p_message uuid,p_body text)
returns void language plpgsql security definer set search_path = '' as $$
declare target uuid; post uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first'; end if;
 select case when sender_id=auth.uid() then recipient_id else sender_id end,post_id
 into target,post from public.roommate_messages where id=p_message and auth.uid() in (sender_id,recipient_id);
 if target is null then raise exception 'Message unavailable'; end if;
 if exists(select 1 from public.roommate_blocks where (blocker_id=auth.uid() and blocked_id=target) or (blocker_id=target and blocked_id=auth.uid())) then raise exception 'Contact unavailable'; end if;
 if (select count(*) from public.roommate_messages where sender_id=auth.uid() and created_at>now()-interval '1 hour') >= 30 then raise exception 'Message limit reached. Try later.'; end if;
 insert into public.roommate_messages(post_id,sender_id,recipient_id,body) values(post,auth.uid(),target,btrim(p_body));
end; $$;
revoke all on function public.reply_roommate_message(uuid,text) from public, anon, authenticated;
grant execute on function public.reply_roommate_message(uuid,text) to authenticated;
create function public.hide_roommate_post(p_post uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
 if not public.is_platform_admin() then raise exception 'Access denied'; end if;
 update public.roommate_posts set visible=false,updated_at=now() where id=p_post;
end; $$;
revoke all on function public.hide_roommate_post(uuid) from public, anon, authenticated;
grant execute on function public.hide_roommate_post(uuid) to authenticated;
revoke all on function public.browse_roommate_posts(), public.my_roommate_posts(), public.save_roommate_post(text,text,text,text,integer,integer,date,text,text,boolean), public.send_roommate_message(uuid,text), public.my_roommate_messages(), public.block_roommate(uuid), public.unblock_roommate(uuid), public.my_blocked_roommates(), public.report_roommate_post(uuid,text,text), public.review_roommate_reports() from public, anon, authenticated;
grant execute on function public.browse_roommate_posts() to anon, authenticated;
grant execute on function public.my_roommate_posts(), public.save_roommate_post(text,text,text,text,integer,integer,date,text,text,boolean), public.send_roommate_message(uuid,text), public.my_roommate_messages(), public.block_roommate(uuid), public.unblock_roommate(uuid), public.my_blocked_roommates(), public.report_roommate_post(uuid,text,text), public.review_roommate_reports() to authenticated;
commit;
