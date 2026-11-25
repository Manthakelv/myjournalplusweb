# Phase 1 Complete Source Audit

## Files reviewed (primary)

### Application shell
- `index.html`, `home.html`, `login.html`, `signup.html`, `dashboard.html`
- `edit.html`, `preview.html`, `settings.html`, `payment.html`
- `ai-insights.html`, `mood.html`, `pin.html`, `offline.html`
- `admin.html`, `icons/admin.html`, `icons/admin.js`, `Manthalu.html`
- `about.html`, `privacy.html`, `terms.html`, `updates.html`
- `styles.css`, `stylesindex.css`, `css/style.css`
- `manifest.json`, `manifest.webmanifest`, `sw.js`, `pwa-install.js`

### JavaScript core
- `main.js` (~2500 lines) — journaling, premium modal, device sync, word limits
- `js/auth.js` — role helpers, ensureUserDoc, device fingerprint
- `js/firebase-config.js` — public Firebase web config
- `js/subscription-config.js` — plan prices ($2.49 / $20 / $49.99)
- `js/admin.js` — specialist/admin marketing console
- `lock-check.js` — PIN lock timers
- `ai-insights.js` (frontend) — chat UI, Markdown-to-HTML formatting

### Backends (supplied)
- `ai-insights.js` (Vercel) — token verify, Firestore profile, isPremium gate, Gemini proxy
- kelssy: `api/lib/firebase-admin.js`, `api/lib/paypal.js`, `api/payments/create-paypal.js`, `api/payments/verify-paypal.js`

## Architecture findings

1. **Client-heavy SPA-style static site** on Firebase Auth + Firestore.
2. **No Cloud Functions** in tree; compatible with free plan if rules + external backends handle privileged ops.
3. **Premium** currently centered on boolean `isPremium` with localStorage cache.
4. **PayPal verify** (kelssy) writes `premium: true` + plan via Admin SDK — correct pattern, field names diverge from frontend `isPremium`.
5. **Admin** checks are client-side against user document roles; no allowlist document existed.
6. **AI** already has a solid server proxy pattern; frontend still shows Markdown markers as formatting and may surface provider-ish errors.

## Security findings (pre–Phase 1)

| Severity | Finding |
|----------|---------|
| Critical | No repository Firestore rules; unknown production rule strength |
| High | Client code paths update `isPremium: true` (referral) |
| High | Admin gate based on mutable user fields |
| Medium | Inconsistent entitlement field names |
| Medium | No expiry enforcement model |
| Low | Markdown rendering of AI text; provider strings in some error paths |

## Phase 1 remediation map

| Finding | Remediation |
|---------|-------------|
| Missing rules | `rules/firestore.rules` + deploy guide |
| Client privilege writes | Rules deny; migration notes |
| Admin trust | `config/admins` allowlist |
| Field inconsistency | `docs/SUBSCRIPTION_MODEL.md` + dual-write guidance |
| Expiry | Schema defined; runtime enforcement Phase 2/3 |
| Docs gap | Architecture, security, deployment, this audit |

## Regression posture

Phase 1 **does not** rewrite journal editor, payment UI flows, or AI prompt logic beyond packaging. Existing pages remain intact so that deploying rules is the main behavioural change (clients lose ability to self-grant premium).
