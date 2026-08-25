/**
 * Call this from your MAIN myjournal+ signup page after a new user is created.
 *
 * Example:
 *   // after firebase.auth().createUserWithEmailAndPassword(...)
 *   await trackReferralSignup(newUser.uid, newUser.email);
 *
 * Reads ?ref=CODE from the URL, finds the specialist, writes to referrals/
 * so both specialist + admin dashboards update in real time.
 */
async function trackReferralSignup(newUserId, newUserEmail) {
  const params = new URLSearchParams(window.location.search);
  const code = (params.get('ref') || params.get('referral') || '').trim().toLowerCase();
  if (!code) return null;

  // Find specialist by referralCode
  const snap = await db.collection('marketers')
    .where('referralCode', '==', code)
    .limit(1)
    .get();

  if (snap.empty) {
    console.warn('Referral code not found:', code);
    return null;
  }

  const specialistId = snap.docs[0].id;

  // Prevent self-referral
  if (specialistId === newUserId) return null;

  const existing = await db.collection('referrals')
    .where('marketerId', '==', specialistId)
    .where('referredUserId', '==', newUserId)
    .limit(1)
    .get();
  if (!existing.empty) return specialistId;

  await db.collection('referrals').add({
    marketerId: specialistId,
    referredUserId: newUserId,
    referredUserEmail: newUserEmail || '',
    status: 'pending',
    premium: false,
    retained: false,
    campaign: code,
    signupDate: firebase.firestore.FieldValue.serverTimestamp(),
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });

  await db.collection('users').doc(newUserId).set({
    referredByMarketerId: specialistId,
    referredByMarketerCode: code
  }, { merge: true });

  // Optional: increment campaign signups
  // You can also store ref code on the user doc for later premium tracking

  return specialistId;
}

/**
 * Call when a referred user becomes Premium (e.g. after successful payment).
 * Looks up their referral row and sets premium: true.
 */
async function markReferralPremium(userId) {
  const snap = await db.collection('referrals')
    .where('referredUserId', '==', userId)
    .limit(1)
    .get();
  if (snap.empty) return;
  await snap.docs[0].ref.update({ premium: true });
}

/**
 * Call when a referred user is considered "qualified"
 * (e.g. completed onboarding). After 7 days they count as retained.
 */
async function markReferralQualified(userId) {
  const snap = await db.collection('referrals')
    .where('referredUserId', '==', userId)
    .limit(1)
    .get();
  if (snap.empty) return;
  await snap.docs[0].ref.update({
    status: 'qualified',
    qualifiedDate: firebase.firestore.FieldValue.serverTimestamp()
  });
}
