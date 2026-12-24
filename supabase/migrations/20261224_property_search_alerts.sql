begin;
create table public.property_alert_deliveries (
  alert_id uuid not null references public.property_search_alerts(id) on delete cascade,
  property_id uuid not null references public.properties(id) on delete cascade,
  primary key(alert_id,property_id)
);
alter table public.property_alert_deliveries enable row level security;
revoke all on public.property_alert_deliveries from public,anon,authenticated;
create function public.property_alert_type_matches(actual text, selected text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when coalesce(selected,'')='' then true
    when lower(btrim(actual))=lower(btrim(selected)) then true
    when lower(btrim(selected))='commercial' then
      lower(coalesce(actual,'')) ~ 'commercial|shop|retail|office|warehouse|industrial|store|hotel|guesthouse|mixed.use'
      and lower(coalesce(actual,'')) !~ 'land|farm|plot|acre'
    when lower(btrim(selected))='residential' then
      lower(coalesce(actual,'')) ~ 'residential|house|apartment|duplex|room|flat|bungalow|short.stay'
      and lower(coalesce(actual,'')) !~ 'land|farm|plot|acre'
    when lower(btrim(selected))='land' then lower(coalesce(actual,'')) ~ 'land|farm|plot|acre'
    else false end;
$$;
create function public.property_alert_use_matches(actual text, kind text, selected text)
returns boolean language sql immutable set search_path = '' as $$
  select case
    when coalesce(selected,'')='' then true
    when coalesce(btrim(actual),'')<>'' then exists (
      select 1 from regexp_split_to_table(lower(actual),'[,;/|]') part
      where btrim(part)=lower(btrim(selected))
    ) or lower(btrim(actual))=lower(btrim(selected))
    when lower(coalesce(kind,'')) ~ '^(shop|retail)' then lower(btrim(selected))='retail'
    when lower(coalesce(kind,'')) ~ '^office' then lower(btrim(selected))='office'
    when lower(coalesce(kind,'')) ~ 'warehouse|store / warehouse' then lower(btrim(selected))='warehouse / logistics'
    when lower(coalesce(kind,'')) ~ '^(house|apartment|duplex|room|residential)'
      and lower(coalesce(kind,'')) !~ 'land|farm|plot|acre' then lower(btrim(selected))='residential'
    else false end;
$$;
revoke all on function public.property_alert_type_matches(text,text), public.property_alert_use_matches(text,text,text) from public,anon,authenticated;
create function public.notify_matching_property_searches()
returns trigger language plpgsql security definer set search_path = '' as $$
declare a record; inserted integer;
begin
  if not coalesce(new.is_advertised,false) or new.status is distinct from 'available' then return new; end if;
  if tg_op='UPDATE' and old.is_advertised and old.status='available' then return new; end if;
  for a in select * from public.property_search_alerts where active and user_id is not null loop
    if (coalesce(a.filters->>'country','')='' or lower(a.filters->>'country')=lower(coalesce(new.country,'Nigeria')))
      and (coalesce(a.filters->>'state','')='' or regexp_replace(lower(a.filters->>'state'),' state$','')=regexp_replace(lower(coalesce(new.state,'')),' state$',''))
      and (coalesce(a.filters->>'city','')='' or lower(a.filters->>'city')=lower(coalesce(new.city,'')))
      and (coalesce(a.filters->>'area','')='' or strpos(lower(concat_ws(' ',new.address,new.city,new.state)),lower(a.filters->>'area'))>0)
      and (coalesce(a.filters->>'listing_type','')='' or a.filters->>'listing_type'=new.listing_type::text)
      and public.property_alert_type_matches(new.property_type::text,a.filters->>'property_type')
      and public.property_alert_use_matches(new.intended_use,new.property_type::text,a.filters->>'intended_use')
      and (coalesce(a.filters->>'min','') !~ '^[0-9]+([.][0-9]+)?$' or new.price >= (case when a.filters->>'min' ~ '^[0-9]+([.][0-9]+)?$' then a.filters->>'min' end)::numeric)
      and (coalesce(a.filters->>'max','') !~ '^[0-9]+([.][0-9]+)?$' or new.price <= (case when a.filters->>'max' ~ '^[0-9]+([.][0-9]+)?$' then a.filters->>'max' end)::numeric)
    then
      insert into public.property_alert_deliveries(alert_id,property_id) values(a.id,new.id) on conflict do nothing;
      get diagnostics inserted = row_count;
      if inserted=1 then
        insert into public.user_notifications(user_id,title,message,category,target_path)
        values(a.user_id,'New matching property','A newly advertised property matches your saved search.','property','/?property=' || new.id::text);
      end if;
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.notify_matching_property_searches() from public,anon,authenticated;
create trigger notify_property_search_alert after insert or update of is_advertised,status on public.properties
for each row execute function public.notify_matching_property_searches();
commit;
