create table public.landlord_document_versions (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 document_key text not null,
 content text not null,
 created_at timestamptz not null default now()
);
alter table public.landlord_document_versions enable row level security;
revoke all on public.landlord_document_versions from anon,authenticated;
grant select on public.landlord_document_versions to authenticated;
create policy version_owner_read on public.landlord_document_versions for select to authenticated using(owner_id=auth.uid());
create index on public.landlord_document_versions(owner_id,created_at desc);

create function public.capture_landlord_templates() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text; v text; previous text;
begin
 for k,v in select key,value from jsonb_each_text(coalesce(new.document_templates,'{}'::jsonb))
 loop
  if tg_op='UPDATE' then previous:=old.document_templates->>k; else previous:=null; end if;
  if nullif(trim(v),'') is not null and v is distinct from previous then
   insert into public.landlord_document_versions(owner_id,document_key,content) values(new.user_id,k,v);
  end if;
 end loop;
 return new;
end $$;
create trigger landlord_template_versions after insert or update of document_templates on public.landlord_profiles
for each row execute function public.capture_landlord_templates();

create trigger audit_landlord_profile after insert or update or delete on public.landlord_profiles
for each row execute function public.capture_audit_event();
