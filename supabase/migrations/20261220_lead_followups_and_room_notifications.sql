begin;
-- Private lead follow-up for listing enquiries and general property requests.
create table public.lead_followups (
 source text not null check(source in ('listing','wanted')),
 lead_id uuid not null,
 owner_id uuid not null references auth.users(id) on delete cascade,
 status text not null default 'new' check(status in ('new','contacted','viewing','converted','closed')),
 next_followup date,
 updated_at timestamptz not null default now(),
 primary key(owner_id,source,lead_id)
);
alter table public.lead_followups enable row level security;
revoke all on public.lead_followups from public,anon,authenticated;
create function public.my_lead_pipeline() returns table(source text,lead_id uuid,label text,received_at timestamptz,status text,next_followup date)
 language sql stable security definer set search_path='' as $$
 select 'listing'::text,e.id,coalesce(p.name,'Property enquiry'),e.created_at,coalesce(f.status,'new'),f.next_followup
 from public.property_enquiries e left join public.properties p on p.id=e.property_id
 left join public.lead_followups f on f.source='listing' and f.lead_id=e.id and f.owner_id=auth.uid()
 where e.owner_id=auth.uid()
 union all
 select 'wanted'::text,r.id,coalesce(r.property_type,'Property request'),r.created_at,coalesce(f.status,'new'),f.next_followup
 from public.property_wanted_requests r left join public.lead_followups f on f.source='wanted' and f.lead_id=r.id and f.owner_id=auth.uid()
 where exists(select 1 from public.landlord_profiles lp where lp.user_id=auth.uid() and lp.receive_wanted_requests)
 order by 4 desc;
$$;
create function public.set_lead_followup(p_source text,p_id uuid,p_status text,p_date date) returns void
 language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not exists(select 1 from public.my_lead_pipeline() l where l.source=p_source and l.lead_id=p_id)
 then raise exception 'Lead access required'; end if;
 insert into public.lead_followups(source,lead_id,owner_id,status,next_followup)
 values(p_source,p_id,auth.uid(),p_status,p_date)
 on conflict(owner_id,source,lead_id) do update set owner_id=excluded.owner_id,status=excluded.status,next_followup=excluded.next_followup,updated_at=now()
 where public.lead_followups.owner_id=auth.uid();
end; $$;
-- Notifications contain no message body or contact details.
create function public.notify_roommate_activity() returns trigger language plpgsql security definer set search_path='' as $$
declare host uuid; recipient uuid; title text;
begin
 if tg_table_name='roommate_messages' then recipient:=new.recipient_id; title:='New roommate message';
 elsif tg_table_name='roommate_viewings' then
 select user_id into host from public.roommate_posts where id=new.post_id;
 if tg_op='INSERT' then recipient:=host; title:='New roommate viewing request';
 elsif new.status is distinct from old.status then recipient:=case when auth.uid()=new.requester_id then host else new.requester_id end; title:='Roommate viewing updated';
 else return new; end if;
 end if;
 if recipient is not null and recipient is distinct from auth.uid() then
 insert into public.user_notifications(user_id,title,message,category,target_path)
 values(recipient,title,'Open Roommate Finder to review this activity.','roommate','?view=roommates');
 end if;
 return new;
end; $$;
create trigger notify_roommate_message after insert on public.roommate_messages for each row execute function public.notify_roommate_activity();
create trigger notify_roommate_viewing after insert or update on public.roommate_viewings for each row execute function public.notify_roommate_activity();
revoke all on function public.my_lead_pipeline(),public.set_lead_followup(text,uuid,text,date),public.notify_roommate_activity() from public,anon;
grant execute on function public.my_lead_pipeline(),public.set_lead_followup(text,uuid,text,date) to authenticated;
commit;
