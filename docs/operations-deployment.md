# Operations and deployment

Apply migrations 20270102, 20270103 and 20270104 in order after earlier migrations.

## Scheduled reminders

Set REMINDER_CRON_SECRET to a random secret of at least 32 characters on Render. Configure a trusted scheduler to POST to /api/jobs/reminders with Authorization: Bearer <secret> daily. Set RESEND_API_KEY and RESEND_FROM_EMAIL to a verified sender. Landlords must opt in under Landlord profile. The worker rechecks eligibility before sending and retries failed jobs up to three times.

## Payments

Rent checkout is limited to Paystack test keys. Configure the Paystack test webhook to /api/paystack/webhook. The dispatcher routes rent and commercial events to their respective verified handlers. Pending failed initializations require administrator reconciliation. Live payment processing and recurring debit authorization are not enabled.

## Mobile and domains

The responsive site includes an installable web manifest. Native App Store and Play Store applications require separate packaging and publication. Custom domains require DNS verification, hosting configuration and Supabase redirect allowlisting.

## Reporting and security

Monthly statements export recorded paid charges. Inspection reports can be printed to PDF from the browser. The platform health page checks connectivity and configuration. Session events are recorded after the app obtains a session and provide a basic activity signal. They do not provide comprehensive fraud detection or automatic blocking.

Keep all service keys on the server. Deploy both frontend and server after applying migrations and testing in staging.
