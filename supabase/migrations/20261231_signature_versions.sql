-- Allocate a new immutable version for each landlord submission.
create function public.prepare_signature_version() returns trigger
language plpgsql security definer set search_path='' as $$
declare source public.tenancy_signatures;
begin
 if new.signer_role='landlord' then
  perform pg_advisory_xact_lock(hashtextextended(new.tenant_id::text||':'||new.document_type,0));
  select coalesce(max(document_version),0)+1 into new.document_version
   from public.tenancy_signatures where tenant_id=new.tenant_id and document_type=new.document_type;
 else
  select * into source from public.tenancy_signatures
   where tenant_id=new.tenant_id and owner_id=new.owner_id and document_type=new.document_type
    and document_version=new.document_version and signer_role='landlord' limit 1;
  if not found then raise exception 'Landlord signature required'; end if;
  new.document_text:=source.document_text;
 end if;
 return new;
end $$;
create trigger prepare_signature_version before insert on public.tenancy_signatures
for each row execute function public.prepare_signature_version();

create trigger audit_tenancy_signature after insert or update or delete on public.tenancy_signatures
for each row execute function public.capture_audit_event();
