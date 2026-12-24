# Landlord branding and reminders

Apply the new Supabase migrations in order after all earlier migrations.

- 20261228_brand_centre_domains.sql adds brand colours, logo URL, and domain verification.
- 20261229_landlord_reminders.sql creates in-app payment and lease reminders when a landlord opens their workspace. Reminders are deduplicated per record and date.

In Landlord Profile, set the business name, colours and an HTTPS logo URL. The document service uses the colours in generated PDFs and the name, colours and logo in email. PDF logo embedding is not supported by the current PDF renderer.

Custom domains are optional. Save the hostname in the domain centre, add the displayed DNS TXT record, then check DNS. The platform administrator must separately add the hostname to the hosting provider and Supabase Auth redirect allowlist. DNS verification alone does not provision hosting or certificates. The main Yemilaz sign-in remains available.

Existing document templates and agreement signatures are available in the landlord workspace. Typed signatures record a snapshot and timestamp. They are not certified digital signatures. Existing delivery history and retry controls are available under Email delivery. Email delivery events require the Resend webhook configuration. Portfolio insights and CSV export are available under Property insights.

Keep service-role and Resend keys on the server. Never put secrets in VITE_ variables.
