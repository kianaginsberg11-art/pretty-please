# Stripe stand-in (tests only)

A small local imitation of the parts of the Stripe API that Pretty Please uses: Connect Express
accounts and onboarding links, Checkout (payment, subscription and setup modes) with a hosted test
page, payment intents, refunds, customers, subscriptions, invoices and payouts. It keeps everything in
memory and sends signed webhooks in Stripe's format, so the app's real Stripe SDK and webhook
signature checks run unchanged.

It exists for automated end-to-end tests in environments that can't reach Stripe. It is not Stripe:
never point a real deployment at it, and do your payment testing against Stripe's own test mode
(see docs/setup.md → Payments).

```bash
WEBHOOK_URL=http://localhost:3000/api/stripe/webhook WEBHOOK_SECRET=whsec_local \
CONNECT_WEBHOOK_SECRET=whsec_local_connect node tools/stripe-stand-in/server.mjs
```

Then run the app with `STRIPE_SECRET_KEY=sk_test_anything`, the two webhook secrets above, and
`STRIPE_API_BASE=http://127.0.0.1:12111`.

Test controls with no Stripe equivalent: `GET /_test/state`, and `POST` to
`/_test/subscriptions/<id>/renew|fail|recover|end`, `/_test/accounts/<id>/enable|disable|payout`,
`/_test/sessions/<id>/pay|decline`.
