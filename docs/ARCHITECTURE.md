# MyJournal+ System Architecture — Phase 1

## Product

- **Name:** MyJournal+
- **Site:** https://myjournalplus.com
- **Org:** Celma Tech
- **Support:** support@myjournalplus.com
- **Firebase project:** `myjournal-plus`

## High-level architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Browser (static site: HTML / CSS / JS / PWA)               │
│  - Auth (Firebase Auth client SDK)                          │
│  - Journal CRUD (Firestore client, rules-enforced)          │
│  - UI entitlement display (read-only)                       │
│  - Calls backend APIs with Firebase ID token                │
└───────────────┬─────────────────────────────┬───────────────┘
                │                             │
                ▼                             ▼
┌───────────────────────────┐   ┌─────────────────────────────┐
│  Firebase                 │   │  Node.js backends (Vercel)  │
│  - Auth                   │   │  - AI Insights              │
│  - Firestore (+ rules)    │   │  - PayPal create/verify     │
│  - Hosting / static       │   │  - (future) PayChangu       │
│  - No Cloud Functions req │   │  Uses Firebase Admin SDK    │
└───────────────────────────┘   └─────────────────────────────┘
```

## Source layout (Phase 1 package)

```
MyJournalPlus/
├── index.html, home.html, login.html, signup.html, ...
├── js/
│   ├── firebase-config.js      # public web config only
│   ├── auth.js
│   ├── admin.js
│   ├── subscription-config.js
│   └── entitlement.js          # NEW: read-only helpers
├── styles.css, stylesindex.css
├── ai-insights.html / .js      # frontend AI UI
├── payment.html
├── admin.html, icons/admin.*, Manthalu.html
├── rules/firestore.rules       # NEW: deploy to Firebase
├── backend/
│   ├── ai/ai-insights.js       # Vercel serverless (authoritative AI)
│   └── payments/               # PayPal helpers from kelssy (reference)
├── docs/                       # architecture, security, subscription, deploy
└── scripts/                    # migration / validation helpers
```

## Firebase

- **Auth:** Email/password (and any other providers already configured).
- **Firestore:** Primary data store. Free-plan compatible; **no Cloud Functions required**.
- **Security:** All sensitive writes protected by `rules/firestore.rules` + server-side Admin SDK checks.

### Collections (observed / standardized)

| Collection | Purpose |
|------------|---------|
| `users/{uid}` | Profile + entitlement fields |
| `users/{uid}/entries` | Journal entries |
| `users/{uid}/moods` | Mood data |
| `users/{uid}/messages` | In-app messages |
| `payments` | Verified payment records (backend only) |
| `config/admins` | Admin UID allowlist |
| `deviceFingerprints` | Abuse signals |
| `admins/.../logs` | Admin audit |
| `marketers` | Growth specialist data |

## Authentication flow

1. User signs up / signs in via Firebase Auth.
2. Client ensures a `users/{uid}` document exists (non-privilege fields only).
3. Protected pages use `auth.onAuthStateChanged` + optional role checks.
4. Admin pages additionally require membership in `config/admins` (Phase 1 rules) and UI role fields.

## Premium / payments (foundation only in Phase 1)

- Canonical fields defined in `docs/SUBSCRIPTION_MODEL.md`.
- **PayPal** reference implementation lives under `backend/payments/` (from kelssy). Phase 3 will harden end-to-end.
- **PayChangu** remains in the frontend payment page; Phase 3 will add secure verification.
- Clients must not set `isPremium` / expiry. Rules block those fields for non-admins.

## AI Insights

- Frontend: `ai-insights.html` + `ai-insights.js` (browser).
- Backend: `backend/ai/ai-insights.js` (Vercel). Verifies ID token, reads Firestore profile, checks premium, proxies to Gemini.
- Gemini API key stays server-side only.
- Phase 2 will improve plain-text responses, expiry checks, and user-facing error messages.

## Admin surfaces

Three existing admin-related UIs are preserved:

1. `admin.html` + `js/admin.js`
2. `icons/admin.html` + `icons/admin.js`
3. `Manthalu.html`

Phase 1 does not merge them. Phase 2 will improve dashboards while keeping workflows.

## Deployment targets

| Component | Target |
|-----------|--------|
| Static site | Firebase Hosting / GitHub Pages / existing host |
| AI backend | Vercel serverless function |
| Payment backends | Vercel serverless (same or separate project) |
| Rules | Firebase Console or Firebase CLI |

## Known limitations (Phase 1)

- No scheduled expiry sweeper yet (Phase 3).
- Payment verification not fully hardened end-to-end (Phase 3).
- AI plain-text / error sanitization incomplete (Phase 2).
- Admin allowlist must be seeded manually in `config/admins`.
- Referral flows that previously wrote `isPremium: true` from the client are blocked by rules; those grants must go through admin or a trusted backend.
