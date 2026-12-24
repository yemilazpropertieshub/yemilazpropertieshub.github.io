# Paystack setup

The server defaults to test mode. Checkout requires a matching key and mode.

## Test on Render

In the yemilaz-properties web service Environment settings set PAYSTACK_MODE to test and PAYSTACK_SECRET_KEY to your Paystack test secret key or restricted key. Save and redeploy. For a restricted key, also generate a webhook signing secret (whsec_...) in the same Paystack mode and set PAYSTACK_WEBHOOK_SECRET on Render. Grant the restricted key transaction initialization and verification permissions. Keep both values on Render only.

In Paystack Developer settings, set the test webhook URL to https://yemilaz-properties.onrender.com/api/paystack/webhook . Complete a test rent checkout and check the charge and Paystack webhook delivery logs. Commercial orders can also use this endpoint.

## Live activation

After confirming your Paystack business is approved and test payments work, configure the separate live webhook URL to the same endpoint. Set PAYSTACK_MODE to live and PAYSTACK_SECRET_KEY to your live secret key on Render, then redeploy. Verify a small authorized live payment and its recorded status.

Payments currently settle to the configured Paystack account. Landlord-specific payouts or split settlements require a separate integration and approval before use. Keep secret keys out of GitHub, Cloudflare frontend variables and chat.

The Service health page reports the configured mode. The browser never receives the secret key.

Restricted keys cannot verify webhook signatures. Configure the separate signing secret before enabling checkout. Confirm the restricted key belongs to the selected mode.
