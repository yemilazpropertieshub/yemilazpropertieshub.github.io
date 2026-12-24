# Workspace improvements

The landlord profile contains branding controls and saved document version history. The workspace navigation includes Tenant onboarding. Agreements and signatures retain immutable text snapshots and allocate a new version on each landlord submission. Tenant signatures use the landlord's saved text.

Email delivery shows a summary of the latest 250 document attempts and provider events. Configure the Resend webhook for delivery confirmations. Portfolio overview includes recorded maintenance costs. Audit history records landlord profile and signature changes alongside existing audited records.

In-app payment, renewal, maintenance and unsigned-document reminders are refreshed when a landlord opens the workspace. Scheduled email reminders require a separate scheduler and email delivery configuration.

Apply migrations 20261230 through 20270101 in order after earlier migrations. Deploy the frontend and document service after testing. Custom domain hosting and Supabase Auth redirect allowlists still require configuration. Typed signatures are not certified digital signatures.
