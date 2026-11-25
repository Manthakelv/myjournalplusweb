# Deployment — Phase 1

## 1. Firestore rules (required)

1. Firebase Console → project **myjournal-plus** → Firestore → Rules.
2. Replace with the full contents of `rules/firestore.rules`.
3. Publish.
4. Create document **`config/admins`**:
   - Field `uids` (array of strings): your admin Firebase Auth UIDs.
5. Confirm an admin account can still open admin tools; a normal user cannot write `isPremium`.

## 2. Static website

Deploy the repository root (HTML/CSS/JS) with your existing pipeline:

- Firebase Hosting, or
- GitHub Pages (repo already has workflows), or
- Any static host pointing at the project root.

Ensure `js/firebase-config.js` still matches the live Firebase web app.

Include the new file `js/entitlement.js` when you start using it from pages (optional in Phase 1; not yet wired into every page to avoid breaking changes).

## 3. AI Insights backend (Vercel)

Source: `backend/ai/ai-insights.js`

1. Create/import a Vercel project for the AI function (or existing MyJournal+ API project).
2. Set environment variables (see `docs/SECURITY.md`).
3. Map the serverless entry so the frontend continues to call the same URL it already uses.
4. Confirm CORS origins include production domains listed in the file.

Phase 1 keeps the supplied backend largely as-is (token + `isPremium` check). Phase 2 adds expiry and safer user-facing errors.

## 4. Payment backends (reference only in Phase 1)

Files under `backend/payments/` are copied from the kelssy payment implementation for continuity.  
**Do not** expose service-account JSON in the browser.  
Full PayPal / PayChangu hardening is Phase 3.

## 5. Post-deploy checks

- [ ] Anonymous user cannot read other users’ journals.
- [ ] Signed-in user cannot update own `isPremium` or `roles` via client SDK.
- [ ] Admin UID in `config/admins` can update user entitlement from Console / future admin tools.
- [ ] AI endpoint rejects missing Authorization header.
- [ ] AI endpoint rejects non-premium (current boolean check).
- [ ] Login / signup / journal create still work.

## 6. Rollback

Rules: publish previous rules from Firebase Console version history.  
Static: redeploy previous site artifact.  
Backend: redeploy previous Vercel deployment.
