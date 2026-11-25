# MyJournal+ Subscription Data Model (Phase 1)

## Goal

One consistent entitlement model used by:

- Frontend (read-only display)
- AI Insights backend
- Payment backends (PayPal / PayChangu)
- Admin tools
- Firestore Security Rules

Clients **must never** be able to grant themselves premium by writing these fields.

## Canonical user document fields (`users/{uid}`)

| Field | Type | Description |
|-------|------|-------------|
| `isPremium` | boolean | Convenience flag. **Must** be kept in sync with expiry by server/backends. Rules block client writes. |
| `premium` | boolean | Legacy alias used by some payment code. Prefer `isPremium`. Backends should write both during transition. |
| `subscriptionStatus` | string | `none` \| `active` \| `expired` \| `revoked` \| `lifetime` |
| `subscriptionPlan` | string | `monthly` \| `yearly` \| `lifetime` \| `promo_monthly` \| `manual` \| `null` |
| `premiumSince` | timestamp | When premium was most recently activated. |
| `premiumExpiryDate` | timestamp \| null | When access ends. `null` only for lifetime. |
| `paymentProvider` | string \| null | `paypal` \| `paychangu` \| `manual` \| `promo` |
| `paymentReference` | string \| null | Provider order / transaction id. |
| `lastPaymentId` | string \| null | Last successful payment id. |
| `lastPaymentAmount` | string/number \| null | Amount charged. |
| `lastPaymentCurrency` | string \| null | Usually `USD`. |
| `discountUsed` | boolean | Whether the $0.99 intro offer was redeemed. |
| `discountUsedAt` | timestamp \| null | When intro offer was redeemed. |
| `updatedAt` | timestamp | Last entitlement change. |

### Entitlement evaluation (authoritative)

```
function isEntitled(user):
  if user.subscriptionStatus == 'revoked': return false
  if user.subscriptionPlan == 'lifetime' and user.isPremium: return true
  if not user.isPremium: return false
  if user.premiumExpiryDate is null: return false   # non-lifetime must have expiry
  return now < user.premiumExpiryDate
```

Firestore rules **cannot** run scheduled jobs. They can still deny premium-gated *data* if you store an `entitledUntil` field and compare with `request.time`, but UI/feature gates and AI must re-check via backend or by reading the expiry field.

## Payment records (`payments/{id}`)

Written **only** by trusted backends (Firebase Admin SDK).

| Field | Type |
|-------|------|
| `uid` | string |
| `provider` | string |
| `orderId` / `transactionId` | string |
| `plan` | string |
| `amount` | string/number |
| `currency` | string |
| `status` | `completed` \| `pending` \| `failed` \| `refunded` |
| `createdAt` | timestamp |
| `verifiedAt` | timestamp |
| `raw` | optional map (provider response summary, no secrets) |

## Admin allowlist

Document: `config/admins`

```
{
  "uids": ["ADMIN_UID_1", "ADMIN_UID_2"]
}
```

- Maintained via Firebase Console or by an existing listed admin.
- All privileged operations (manual premium, role changes) must verify against this list **on the server** when using Admin SDK.
- Client `isAdmin` / `roles` fields are UI convenience only and are protected by rules.

## Migration notes (existing users)

Existing documents may only have `isPremium: true/false` and possibly `plan` / `premium`.

Recommended one-time Console / script approach (Phase 1):

1. For users with `isPremium == true` and no `premiumExpiryDate`:
   - If `plan == 'lifetime'` or `subscriptionPlan == 'lifetime'` → set `subscriptionStatus = 'lifetime'`, keep expiry null.
   - Otherwise treat as monthly and set `premiumExpiryDate = premiumSince + 30 days` (or leave for admin review).
2. Set `subscriptionStatus = 'active'` or `'expired'` based on expiry.
3. Do **not** delete existing fields; backends should write both legacy and new names during transition.

A non-destructive helper script is provided under `scripts/migrate-subscription-fields.js` (run with Admin SDK offline / Cloud Shell — never in the browser).

## Client responsibilities

- Read entitlement for UI only.
- Never write `isPremium`, `premiumExpiryDate`, `roles`, `isAdmin`, etc.
- On premium feature use, prefer re-fetching the user doc (or calling a backend that verifies).
- localStorage cache (`mj_is_premium`) is UX only and must not authorize access.

## Server responsibilities

- Payment verify endpoints: validate amount, plan, ownership, capture status, then set all canonical fields + write `payments` record.
- AI Insights: verify ID token + re-read user doc + check expiry before calling Gemini.
- Admin actions: verify caller UID is in `config/admins` allowlist before writing entitlement fields; write audit log.
