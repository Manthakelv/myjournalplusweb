# Phase 2 Changes — AI, Auth, Admin, Account

## AI backend (`backend/ai/ai-insights.js`)

- Verifies Firebase ID token (unchanged pattern).
- Evaluates **entitlement + expiry** (`isPremium` / `premium`, `subscriptionPlan`, `premiumExpiryDate`, `subscriptionStatus`).
- Rejects expired and non-premium accounts with safe messages.
- Instructs the model to answer as **MyJournal+ AI** in **plain text** (no Markdown).
- **Strips Markdown** from model output before returning.
- User-facing errors never mention Gemini / Google.
- Logs only metadata (uid prefix, plan, prompt length, requestId) — not full journal text.
- Rate limiting retained; CORS allowlist retained.

## AI frontend (`ai-insights.js` + `ai-insights.html`)

- Plain-text safe renderer (`stripMarkdownClient` + escaped line breaks).
- Error codes mapped to MyJournal+ AI friendly copy via `mapAiErrorMessage`.
- Premium gate uses `js/entitlement.js` when available (expiry-aware).
- Conversation guidelines request plain text and MyJournal+ AI identity.
- Loads `js/entitlement.js` before the AI script.

## Authentication / password reset

- New page: **`reset-password.html`**
  - Validates `oobCode` via `verifyPasswordResetCode`
  - Confirms matching passwords
  - Calls `confirmPasswordReset`
  - Handles expired / invalid / weak password
  - Redirects to `home.html` on success
- Login forgot-password flow sends reset email with `actionCodeSettings.url` pointing at `/reset-password.html`
- Login reset email placeholder: `you@example.com`
- Desktop/laptop form sizing improved on login and signup (min heights, max card width)

## Administration (`icons/admin.js`)

- `verifyAdmin` checks **`config/admins.uids`** allowlist first, then legacy role fields.
- Grant premium sets canonical fields + **1-month** `premiumExpiryDate` by default.
- Revoke sets `subscriptionStatus: revoked` and clears expiry.
- Bulk grant applies the same canonical + 1-month model.
- Audit log continues via `logAdmin`.

## Unchanged intentionally

- `admin.html` / `js/admin.js` specialist console preserved.
- `Manthalu.html` preserved.
- Payment providers (Phase 3).
- Journal editor formatting (Phase 4).

## Deploy notes

1. Redeploy Vercel AI function from `backend/ai/ai-insights.js`.
2. Ensure Firebase Console → Authentication → Templates → Password reset action URL can land on `https://myjournalplus.com/reset-password.html` (continue URL is set in code; also configure authorized domains).
3. Confirm `config/admins` document exists (Phase 1).
4. Deploy static site including `reset-password.html` and updated scripts.

## Testing checklist

- [ ] Non-premium user blocked on AI (UI + API).
- [ ] Expired premium blocked on AI API.
- [ ] AI response has no `**`, `#`, or backticks.
- [ ] Forced provider error surfaces MyJournal+ AI wording only.
- [ ] Password reset email → open link → set password → lands on home.
- [ ] Invalid/expired oobCode shows graceful message.
- [ ] Admin allowlisted UID can grant 1-month premium; user doc shows expiry.
- [ ] Non-admin cannot open icons admin after rules deploy.
