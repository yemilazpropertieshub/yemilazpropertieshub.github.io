# Landlord rent settlements

Apply supabase/migrations/20270106_landlord_settlements.sql in Supabase SQL Editor before deploying the updated server and frontend. Existing pending rent payments need reconciliation before retrying.

In Paystack, grant the server restricted key the permissions required to list banks, resolve bank accounts, create/read subaccounts and initialize/verify transactions. Keep the webhook signing secret configured for the same mode. Confirm Paystack has enabled split payments for your business.

Landlords submit a Nigerian bank account under Landlord profile. Paystack resolves the account and creates a subaccount. Platform administrators review the request in Service health. Independently confirm the account belongs to the landlord and the agreed platform commission before approving. Name resolution alone does not establish ownership.

An approved account is bound to the current Paystack mode. Changing bank details creates a new pending request and blocks new rent checkouts until reviewed. Existing payments retain their recorded split. Paystack processing fees are borne by the platform account. Commission is a percentage of gross rent, rounded to kobo.

The dashboard shows payment status and estimated shares before processing fees. Paid confirms verified charge success, and does not establish bank settlement. Check Paystack settlements and resolve exceptions manually. Tenant and landlord can download a receipt for verified paid rent. Verify test-mode onboarding, a split payment, webhook delivery, receipt access and actual Paystack settlement before enabling live mode.

Bank account numbers are sent to Paystack and are not stored in the application database. Admin approval records and account labels are retained. Never send keys or bank details in chat.


## Optional payments
Apply 20270107_optional_online_rent.sql and 20270108_offline_payment_reports.sql after 20270106. Offline payment remains available for all parties by agreement. Tenants can report an offline payment in Rent checkout; the landlord confirms receipt in Payment reconciliation. No platform commission is collected automatically on offline payments.

Landlords may enable Paystack rent in Landlord profile after settlement approval. The admin sets the agreed commission during approval. Paystack remains available for configured platform commercial fees and role-upgrade charges where a payable order exists. Existing manual ledger recording remains available. Test each role and payment path before live use.
