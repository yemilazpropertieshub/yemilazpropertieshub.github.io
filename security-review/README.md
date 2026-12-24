# Multi-role review

The current archive contains the multi-role portal switcher and upgrade workflow. The local frontend changes remove metadata-based fallback and require a linked tenant ID. The frontend release check passed using dependencies from the archive.

The SQL draft is untested on PostgreSQL. It reads existing memberships and profile links without creating any. It assumes existing links and memberships are trustworthy, validates linked emails against confirmed Auth email, and returns one record per role. Review historical links and decide how multiple tenancies or staff records of the same role should be handled.

The draft is one part of a coordinated change. Signup, upgrade approval, RLS, and privileged routines still need review. In particular, the current upgrade function can select the latest email match without an explicit invitation ID. The frontend build does not verify database authorization. Test the SQL and application together in a separate Supabase project. Do not apply the older migration or this draft to production.

The archive's existing migration checksums were left unchanged. No live database changes were made.
