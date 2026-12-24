create function public.refresh_workspace_followups() returns integer
language plpgsql security definer set search_path='' as $$
declare item record; n integer; total integer:=0; uid uuid:=auth.uid();
begin
 if uid is null or not exists(select 1 from public.landlord_profiles where user_id=uid) then
  raise exception 'Landlord access required';
 end if;
 for item in
  select 'maintenance:'||id::text||':'||due_date::text as key,'Maintenance follow-up' as title,
   title||' is due '||due_date::text as message,'Maintenance' as path
  from public.maintenance_requests where owner_id=uid and status not in ('completed','cancelled') and due_date<=current_date
  union all
  select 'signature:'||s.id::text,'Agreement awaiting tenant signature',
   'Review the signature status for '||t.full_name||'.','Documents & signatures'
  from public.tenancy_signatures s join public.tenants t on t.id=s.tenant_id
  where s.owner_id=uid and s.signer_role='landlord'
   and not exists(select 1 from public.tenancy_signatures x where x.tenant_id=s.tenant_id and x.document_type=s.document_type
    and x.document_version=s.document_version and x.signer_role='tenant')
   and not exists(select 1 from public.tenancy_signatures x where x.tenant_id=s.tenant_id and x.document_type=s.document_type
    and x.signer_role='landlord' and x.document_version>s.document_version)
 loop
  insert into public.landlord_reminder_log(owner_id,reminder_key) values(uid,item.key) on conflict do nothing;
  get diagnostics n=row_count;
  if n=1 then
   insert into public.user_notifications(user_id,title,message,category,target_path) values(uid,item.title,item.message,'reminder',item.path);
   total:=total+1;
  end if;
 end loop;
 return total;
end $$;
revoke all on function public.refresh_workspace_followups() from public,anon;
grant execute on function public.refresh_workspace_followups() to authenticated;
