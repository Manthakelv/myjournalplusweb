# myjournal+ Marketer & Admin Dashboards (HTML / CSS / JS)

Pure HTML + CSS + JavaScript. No React, no build step, no Cloud Functions, no custom claims.

## Files

```
index.html          → Login page
marketer.html       → Marketer dashboard
admin.html          → Admin dashboard
css/style.css       → Glassmorphism styles (mobile responsive)
js/firebase-config.js → Put your Firebase keys here
js/auth.js          → Auth + role helpers
js/marketer.js      → Marketer dashboard logic
js/admin.js         → Admin dashboard logic
firestore.rules     → Secure role-based rules
```

## Setup

1. Open `js/firebase-config.js` and paste your Firebase config.
2. Enable **Email/Password** auth + **Firestore** in Firebase Console.
3. Deploy the rules (`firestore.rules`) or paste them in Firebase Console → Firestore → Rules.
4. Host the folder (Firebase Hosting, Netlify, or just open the files).
5. Create the first admin:
   - Sign up a user
   - In Firestore → `users/{uid}` set `role: "admin"`

## How roles work

- Role is stored only in `users/{uid}.role` (no custom claims).
- Admin promotes users from the **All Users** tab → sets role + creates `marketers/{uid}`.
- Client listens to the user document and redirects to the correct dashboard.

## Features

### Marketer
- Referral link + code
- Stats, 7-day chart, milestone progress
- Referral history, earnings, campaigns, resources, profile
- Real-time updates

### Admin
- Edit marketers (name, referral code, assigned amount)
- Approve / reject / mark-paid commissions
- Promote users to marketer
- Fraud scan (self-referral, duplicates, rapid signups, repeated devices)
- Manage marketing resources

## No Cloud Functions / No Custom Claims
Everything is client-side + Firestore security rules.
