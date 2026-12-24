-- Portal discovery synchronizes legacy memberships with INSERT/UPDATE.
-- PostgreSQL requires a VOLATILE function for those writes.
alter function public.get_my_portal_options() volatile;
alter function public.quote_my_subscription(text,boolean) volatile;
