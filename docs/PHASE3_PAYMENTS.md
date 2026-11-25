# Phase 3 — Payment architecture & expiry

## Providers

| Provider | Create | Verify |
|----------|--------|--------|
| PayPal | `POST /api/payments/create-paypal` | `POST /api/payments/verify-paypal` |
| PayChangu | `POST /api/payments/create-paychangu` | `POST /api/payments/verify-paychangu` |

All require `Authorization: Bearer <Firebase ID token>`.

## Server authority

- Plan amounts come only from `lib/plans.js` (never from the browser).
- PayPal: capture response amount/currency/custom_id validated against plan + uid.
- PayChangu: initiate with server amount; verify via `GET https://api.paychangu.com/verify-payment/{txRef}`; ownership via pending payment row.
- Premium activation is **idempotent** on `paymentReference` (duplicate capture does not double-extend incorrectly; already-completed refs return success without re-writing).
- Promo plan `promo_monthly` ($0.99): blocked if `users/{uid}.discountUsed === true`. Redemption sets `discountUsed` + `discountUsedAt` only on successful activation.

## Expiry model

| Plan | Expiry |
|------|--------|
| monthly / promo_monthly | +1 calendar month from activation (or from existing future expiry on renewal) |
| yearly | +12 calendar months |
| lifetime | no expiry (`premiumExpiryDate` null, status `lifetime`) |
| manual admin | default +1 month (Phase 2) |

Activation writes: `isPremium`, `premium`, `subscriptionPlan`, `subscriptionStatus`, `premiumSince`, `premiumExpiryDate`, payment metadata.

## Scheduled expiry job

`POST /api/payments/expire-subscriptions`

- Header: `Authorization: Bearer <CRON_SECRET>` or `x-cron-secret`
- Finds `isPremium == true` with `premiumExpiryDate <= now` (excludes lifetime)
- Sets `isPremium/premium false`, `subscriptionStatus: expired`
- Vercel cron example: hourly in `backend/payments/vercel.json`

AI backend (Phase 2) already denies expired entitlements on each request.

## Introductory $0.99

- Plan id: `promo_monthly`
- Eligibility: `GET/POST /api/payments/promo-eligibility`
- UI shows intro card only when eligible
- Failed/cancelled checkout does **not** set `discountUsed`

## Environment variables

See `backend/payments/.env.example`.

Critical:

- `FIREBASE_SERVICE_ACCOUNT` (JSON string)
- `PAYPAL_CLIENT_ID` / `PAYPAL_CLIENT_SECRET` / `PAYPAL_MODE`
- `PAYCHANGU_SECRET_KEY`
- `CRON_SECRET`
- `APP_ORIGIN` / `ALLOWED_ORIGINS`

## Frontend

- `payment.html` uses `API_BASE` (existing Vercel host)
- Never trusts query-string success alone; always calls verify endpoints
- `js/subscription-config.js` includes promo plan catalog for display

## Testing guidance

1. Sandbox PayPal: create → approve → return → verify → check Firestore fields + payments doc.
2. Attempt verify twice with same orderId → second returns alreadyProcessed.
3. Promo eligible user sees $0.99; after success, eligibility false.
4. Manipulated client amount ignored (server plan amount used).
5. Cron with wrong secret → 401; with secret → expired users revoked.
6. AI call after forced past expiry → premium_required.
