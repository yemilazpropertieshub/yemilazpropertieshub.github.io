create table public.workspace_preferences (
 user_id uuid primary key references auth.users(id) on delete cascade,
 notification_email boolean not null default true,
 notification_in_app boolean not null default true,
 categories text[] not null default array['payments','tenancy','messages','system'],
 updated_at timestamptz not null default now()
);
alter table public.workspace_preferences enable row level security;
revoke all on public.workspace_preferences from anon,authenticated;
grant select,insert,update on public.workspace_preferences to authenticated;
create policy own_preferences on public.workspace_preferences for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());

create table public.workspace_support_tickets (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 subject text not null check(length(subject) between 4 and 160),
 description text not null check(length(description) between 10 and 4000),
 status text not null default 'open' check(status in ('open','reviewing','resolved')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
alter table public.workspace_support_tickets enable row level security;
revoke all on public.workspace_support_tickets from anon,authenticated;
grant select on public.workspace_support_tickets to authenticated;
create policy ticket_read on public.workspace_support_tickets for select to authenticated
 using(user_id=auth.uid() or public.is_platform_admin());
create function public.create_support_ticket(p_subject text,p_description text) returns uuid
language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
 if auth.uid() is null then raise exception 'Sign in required'; end if;
 insert into public.workspace_support_tickets(user_id,subject,description)
 values(auth.uid(),trim(p_subject),trim(p_description)) returning id into result;
 return result;
end $$;
create function public.review_support_ticket(p_id uuid,p_status text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if not public.is_platform_admin() then raise exception 'Administrator required'; end if;
 update public.workspace_support_tickets set status=p_status,updated_at=now() where id=p_id;
end $$;
revoke all on function public.create_support_ticket(text,text),public.review_support_ticket(uuid,text) from public,anon;
grant execute on function public.create_support_ticket(text,text),public.review_support_ticket(uuid,text) to authenticated;

create table public.workspace_form_drafts (
 user_id uuid not null references auth.users(id) on delete cascade,
 form_key text not null check(length(form_key)<=160), fields jsonb not null,
 updated_at timestamptz not null default now(), primary key(user_id,form_key)
);
alter table public.workspace_form_drafts enable row level security;
revoke all on public.workspace_form_drafts from anon,authenticated;
grant select,insert,update,delete on public.workspace_form_drafts to authenticated;
create policy own_drafts on public.workspace_form_drafts for all to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
