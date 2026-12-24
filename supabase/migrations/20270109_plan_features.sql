alter table public.commercial_products add column plan_features text[] not null default '{}';
alter table public.commercial_products add constraint plan_features_limit check(cardinality(plan_features)<=30);
grant update(plan_features) on public.commercial_products to authenticated;
