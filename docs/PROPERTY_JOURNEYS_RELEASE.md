# Property journeys release

Run the existing migrations in order first. For an installation already through
20261221, apply `supabase/migrations/20261222_property_journeys.sql` and then
`supabase/migrations/20261223_short_stay_calendar.sql` in the Supabase SQL
Editor before deploying the updated frontend.

The tracker is available in the property manager workspace under Property
journeys. It uses listing enquiries belonging to the signed-in listing owner.
Stages, offer amounts, next actions and checklists are private workspace notes.
They do not change payment, tenancy, ownership or booking records.

After applying the migration, verify with two separate test owner accounts
that each sees only their own enquiries. Save a stage and follow-up date,
reload, and confirm the values persist. Test a sale offer, rent estimate,
land conversion and short-stay date validation on a test listing.

Purchase offers are non-binding enquiries delivered to the listing inbox.
Short-stay requests require host confirmation. Confirmed calendar entries block
overlapping requests for the same listing. Older short-stay enquiries remain
in the original inbox and need manual review before confirming dates.
The site does not process payments or refunds.
