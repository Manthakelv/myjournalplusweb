# MyJournal+ Security — Phase 1

## Threat model (summary)

| Threat | Mitigation |
|--------|------------|
| User sets own `isPremium` / expiry | Firestore rules block privilege fields for non-admins |
| User sets own `isAdmin` / `roles` | Same; admin gated by `config/admins` UID list |
| Stolen browser session uses AI | AI backend verifies Firebase ID token + re-reads entitlement |
| Payment redirect faked | Phase 3: server verifies provider capture; never trust query params alone |
| Cross-origin AI abuse | AI backend CORS allowlist + origin checks |
| Secrets in frontend | No service accounts or Gemini keys in browser; only public Firebase web config |
| Admin SDK bypass of rules | Every privileged backend must re-check admin allowlist independently |

## Firestore rules deployment

1. Open [Firebase Console](https://console.firebase.google.com/) → project `myjournal-plus`.
2. Firestore → **Rules**.
3. Paste contents of `rules/firestore.rules`.
4. Publish.
5. Create document `config/admins` with field:
   ```
   uids: ["<your-admin-uid>"]
   ```
   Get UID from Authentication → Users.

CLI alternative (if Firebase CLI is installed):

```bash
firebase use myjournal-plus
firebase deploy --only firestore:rules
```

## Admin allowlist

- **Source of truth:** `config/admins.uids[]`
- Frontend role fields (`isAdmin`, `role`, `roles`) are convenience only.
- Any Node backend using Admin SDK **must** load this document (or an env-based allowlist mirror) and reject non-listed UIDs before writing entitlement or admin data.

## Client-side hard rules

1. Never put `FIREBASE_SERVICE_ACCOUNT`, PayPal secrets, or `GEMINI_API_KEY` in HTML/JS.
2. Never authorize premium features solely from `localStorage.mj_is_premium`.
3. Never write `isPremium`, `premiumExpiryDate`, `roles`, or `isAdmin` from ordinary user sessions.

## Observed Phase-0 issues addressed in Phase 1

| Issue | Status |
|-------|--------|
| No checked-in Firestore rules | Fixed: `rules/firestore.rules` |
| Client could write `isPremium` (e.g. referral reward path) | Blocked by rules; migration notes provided |
| Admin check based only on user doc fields | Rules now require allowlist; UI still uses fields |
| Mixed `premium` vs `isPremium` | Documented; dual-write guidance |
| No expiry model | Schema standardized; enforcement in later phases |
| AI backend already verifies token + isPremium | Retained; Phase 2 adds expiry + safer logging |

## Environment variables (backends)

### AI Insights (`backend/ai/ai-insights.js`)

| Variable | Required | Notes |
|----------|----------|-------|
| `GEMINI_API_KEY` | yes | Server only |
| `FIREBASE_WEB_API_KEY` | yes | For Identity Toolkit token lookup |
| `FIREBASE_PROJECT_ID` | yes | `myjournal-plus` |
| `GEMINI_MODEL` | no | default `gemini-2.0-flash` |
| `RATE_LIMIT_PER_MINUTE` | no | default `8` |
| `ALLOWED_ORIGINS` | no | Extra CORS origins |

### PayPal (`backend/payments/`)

| Variable | Required |
|----------|----------|
| `PAYPAL_CLIENT_ID` | yes |
| `PAYPAL_CLIENT_SECRET` | yes |
| `PAYPAL_MODE` / API base | as implemented |
| `FIREBASE_SERVICE_ACCOUNT` | yes (JSON string) |
| `FIREBASE_PROJECT_ID` | yes |

Use Vercel / host env dashboards. Provide `.env.example` files without real secrets.

## Logging

- Prefer request IDs.
- Do not log full journal prompts or Gemini prompts in production.
- Provider errors may appear in server logs; never surface raw provider names to end users (Phase 2 hardens AI messages).

## Residual risks (tracked for later phases)

- Expiry auto-revoke needs an external cron/job (Phase 3).
- PayChangu verification path still needs server-side hardening (Phase 3).
- Multiple admin UIs increase surface area (Phase 2 consolidation of permissions).
- Device fingerprint collection should remain proportional and privacy-aware.
