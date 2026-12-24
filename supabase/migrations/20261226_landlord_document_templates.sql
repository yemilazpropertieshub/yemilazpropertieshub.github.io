-- Each landlord can maintain their own document wording.
alter table public.landlord_profiles
  add column if not exists document_templates jsonb not null default '{}'::jsonb;
