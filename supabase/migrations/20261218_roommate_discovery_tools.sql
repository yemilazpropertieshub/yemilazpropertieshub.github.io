begin;
create table public.roommate_listing_details (
 post_id uuid primary key references public.roommate_posts(id) on delete cascade,
 status text not null default 'available' check(status in ('available','reserved','occupied')),
 amenities text[] not null default '{}',
 deposit integer check(deposit >= 0),
 photo_paths text[] not null default '{}' check(cardinality(photo_paths)<=4),
 updated_at timestamptz not null default now()
);
create table public.roommate_favourites (
 user_id uuid not null references auth.users(id) on delete cascade,
 post_id uuid not null references public.roommate_posts(id) on delete cascade,
 created_at timestamptz not null default now(), primary key(user_id,post_id)
);
create table public.roommate_viewings (
 id uuid primary key default gen_random_uuid(),
 post_id uuid not null references public.roommate_posts(id) on delete cascade,
 requester_id uuid not null references auth.users(id) on delete cascade,
 proposed_at timestamptz not null,
 status text not null default 'requested' check(status in ('requested','confirmed','declined','cancelled')),
 created_at timestamptz not null default now()
);
create table public.roommate_inbox_reads (
 user_id uuid primary key references auth.users(id) on delete cascade,
 read_at timestamptz not null default now()
);
alter table public.roommate_listing_details enable row level security;
alter table public.roommate_favourites enable row level security;
alter table public.roommate_viewings enable row level security;
alter table public.roommate_inbox_reads enable row level security;
revoke all on public.roommate_listing_details,public.roommate_favourites,public.roommate_viewings,public.roommate_inbox_reads from public,anon,authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('roommate-photos','roommate-photos',false,5242880,array['image/jpeg','image/png','image/webp'])
 on conflict(id) do nothing;
create policy "Roommate owners upload photos" on storage.objects for insert to authenticated
 with check(bucket_id='roommate-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Roommate owners delete photos" on storage.objects for delete to authenticated
 using(bucket_id='roommate-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create policy "Roommate owners read photos" on storage.objects for select to authenticated
 using(bucket_id='roommate-photos' and (storage.foldername(name))[1]=auth.uid()::text);
create function public.roommate_photo_public(p_path text) returns boolean
 language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.roommate_listing_details d join public.roommate_posts p on p.id=d.post_id
 where p.visible and p_path=any(d.photo_paths) and not exists (
 select 1 from public.roommate_blocks b where
 (b.blocker_id=auth.uid() and b.blocked_id=p.user_id) or (b.blocked_id=auth.uid() and b.blocker_id=p.user_id)));
$$;
revoke all on function public.roommate_photo_public(text) from public;
grant execute on function public.roommate_photo_public(text) to anon,authenticated;
create policy "Published roommate photos readable" on storage.objects for select to anon,authenticated
 using(bucket_id='roommate-photos' and public.roommate_photo_public(name));

create function public.roommate_extras() returns table(post_id uuid,status text,amenities text[],deposit integer,photo_paths text[],verified boolean,favourite boolean)
 language sql stable security definer set search_path='' as $$
 select p.id,coalesce(d.status,'available'),coalesce(d.amenities,'{}'::text[]),d.deposit,coalesce(d.photo_paths,'{}'::text[]),
 exists(select 1 from public.account_identity_verifications v where v.user_id=p.user_id and v.status='verified'),
 exists(select 1 from public.roommate_favourites f where f.user_id=auth.uid() and f.post_id=p.id)
 from public.roommate_posts p left join public.roommate_listing_details d on d.post_id=p.id
 where (p.visible or p.user_id=auth.uid()) and not exists(select 1 from public.roommate_blocks b
 where (b.blocker_id=auth.uid() and b.blocked_id=p.user_id) or (b.blocked_id=auth.uid() and b.blocker_id=p.user_id));
$$;
create function public.save_roommate_extras(p_post uuid,p_status text,p_amenities text[],p_deposit integer,p_photos text[])
 returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.roommate_posts where id=p_post and user_id=auth.uid() and kind='room') then raise exception 'Room ownership required'; end if;
 if cardinality(coalesce(p_photos,'{}'::text[]))>4 or cardinality(coalesce(p_amenities,'{}'::text[]))>20
 or exists(select 1 from unnest(coalesce(p_photos,'{}'::text[])) x where split_part(x,'/',1)<>auth.uid()::text
 or not exists(select 1 from storage.objects o where o.bucket_id='roommate-photos' and o.name=x)) then raise exception 'Invalid photos or amenities'; end if;
 insert into public.roommate_listing_details(post_id,status,amenities,deposit,photo_paths)
 values(p_post,p_status,coalesce(p_amenities,'{}'),p_deposit,coalesce(p_photos,'{}'))
 on conflict(post_id) do update set status=excluded.status,amenities=excluded.amenities,deposit=excluded.deposit,photo_paths=excluded.photo_paths,updated_at=now();
end; $$;
create function public.toggle_roommate_favourite(p_post uuid,p_saved boolean) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 if p_saved then
 if not exists(select 1 from public.roommate_posts where id=p_post and visible and user_id<>auth.uid()) then raise exception 'Post unavailable'; end if;
 insert into public.roommate_favourites values(auth.uid(),p_post,now()) on conflict do nothing;
 else delete from public.roommate_favourites where user_id=auth.uid() and post_id=p_post; end if;
end; $$;
create function public.request_roommate_viewing(p_post uuid,p_time timestamptz) returns void
 language plpgsql security definer set search_path='' as $$
declare target uuid;
begin
 select user_id into target from public.roommate_posts where id=p_post and visible and kind='room';
 if auth.uid() is null or target is null or target=auth.uid() or p_time<=now()
 or exists(select 1 from public.roommate_blocks where (blocker_id=auth.uid() and blocked_id=target) or (blocker_id=target and blocked_id=auth.uid()))
 or exists(select 1 from public.roommate_listing_details where post_id=p_post and status<>'available') then raise exception 'Viewing unavailable'; end if;
 if (select count(*) from public.roommate_viewings where requester_id=auth.uid() and created_at>now()-interval '1 day')>=10 then raise exception 'Daily request limit reached'; end if;
 insert into public.roommate_viewings(post_id,requester_id,proposed_at) values(p_post,auth.uid(),p_time);
end; $$;
create function public.my_roommate_viewings() returns table(id uuid,post_id uuid,proposed_at timestamptz,status text,is_host boolean)
 language sql stable security definer set search_path='' as $$
 select v.id,v.post_id,v.proposed_at,v.status,p.user_id=auth.uid() from public.roommate_viewings v
 join public.roommate_posts p on p.id=v.post_id where auth.uid() in (v.requester_id,p.user_id) order by v.proposed_at desc;
$$;
create function public.respond_roommate_viewing(p_id uuid,p_status text) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('confirmed','declined','cancelled') or auth.uid() is null then raise exception 'Invalid action'; end if;
 update public.roommate_viewings v set status=p_status from public.roommate_posts p
 where v.id=p_id and p.id=v.post_id and v.status in ('requested','confirmed')
 and ((p_status in ('confirmed','declined') and p.user_id=auth.uid() and v.status='requested')
 or (p_status='cancelled' and auth.uid() in (v.requester_id,p.user_id)));
 if not found then raise exception 'Viewing unavailable'; end if;
end; $$;
create function public.roommate_unread() returns bigint language sql stable security definer set search_path='' as $$
 select count(*) from public.roommate_messages m where m.recipient_id=auth.uid()
 and m.created_at>coalesce((select read_at from public.roommate_inbox_reads where user_id=auth.uid()),'-infinity'::timestamptz);
$$;
create function public.mark_roommate_read() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.roommate_inbox_reads values(auth.uid(),now()) on conflict(user_id) do update set read_at=excluded.read_at;
end; $$;
revoke all on function public.roommate_extras(),public.save_roommate_extras(uuid,text,text[],integer,text[]),
 public.toggle_roommate_favourite(uuid,boolean),public.request_roommate_viewing(uuid,timestamptz),
 public.my_roommate_viewings(),public.respond_roommate_viewing(uuid,text),public.roommate_unread(),public.mark_roommate_read() from public,anon,authenticated;
grant execute on function public.roommate_extras() to anon,authenticated;
grant execute on function public.save_roommate_extras(uuid,text,text[],integer,text[]),
 public.toggle_roommate_favourite(uuid,boolean),public.request_roommate_viewing(uuid,timestamptz),
 public.my_roommate_viewings(),public.respond_roommate_viewing(uuid,text),public.roommate_unread(),public.mark_roommate_read() to authenticated;
commit;
