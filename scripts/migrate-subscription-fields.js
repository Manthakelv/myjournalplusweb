/**
 * Offline migration helper — DO NOT run in the browser.
 *
 * Usage (Node + firebase-admin, service account):
 *   export GOOGLE_APPLICATION_CREDENTIALS=./serviceAccount.json
 *   node scripts/migrate-subscription-fields.js --dry-run
 *   node scripts/migrate-subscription-fields.js --apply
 *
 * Behaviour:
 * - Does not delete fields.
 * - Dual-writes isPremium / premium where needed.
 * - For isPremium users without expiry:
 *     - plan lifetime → subscriptionStatus = lifetime
 *     - otherwise leaves expiry empty and sets subscriptionStatus = active
 *       (admin should review or set expiry in Phase 3 tools)
 */

const admin = require('firebase-admin');

const APPLY = process.argv.includes('--apply');
const DRY = !APPLY;

if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: process.env.FIREBASE_PROJECT_ID || 'myjournal-plus',
  });
}

const db = admin.firestore();

async function main() {
  console.log(DRY ? 'DRY RUN — no writes' : 'APPLY — writing updates');
  const snap = await db.collection('users').get();
  let scanned = 0;
  let updated = 0;

  for (const doc of snap.docs) {
    scanned += 1;
    const d = doc.data() || {};
    const patch = {};

    const isPrem = d.isPremium === true || d.premium === true;
    if (isPrem && d.isPremium !== true) patch.isPremium = true;
    if (isPrem && d.premium !== true) patch.premium = true;

    if (!d.subscriptionPlan && d.plan) patch.subscriptionPlan = d.plan;
    if (!d.subscriptionPlan && !d.plan && isPrem) patch.subscriptionPlan = 'monthly';

    if (!d.subscriptionStatus) {
      if (d.subscriptionPlan === 'lifetime' || d.plan === 'lifetime' || patch.subscriptionPlan === 'lifetime') {
        patch.subscriptionStatus = 'lifetime';
      } else if (isPrem) {
        patch.subscriptionStatus = 'active';
      } else {
        patch.subscriptionStatus = 'none';
      }
    }

    if (Object.keys(patch).length === 0) continue;

    patch.updatedAt = admin.firestore.FieldValue.serverTimestamp();
    console.log(doc.id, patch);

    if (APPLY) {
      await doc.ref.set(patch, { merge: true });
      updated += 1;
    }
  }

  console.log({ scanned, updated: APPLY ? updated : 0, dryRun: DRY });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
