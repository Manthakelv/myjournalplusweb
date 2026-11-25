/**
 * MyJournal+ entitlement helpers (client-side, read-only)
 * -------------------------------------------------------
 * Does NOT grant access. Use for UI only.
 * Authoritative checks belong on backends + Firestore rules.
 */
(function (global) {
  'use strict';

  /**
   * @param {object|null} data - users/{uid} document data
   * @param {Date} [now]
   * @returns {{ entitled: boolean, reason: string, plan: string|null, expiresAt: Date|null }}
   */
  function evaluateEntitlement(data, now) {
    const n = now || new Date();
    if (!data || typeof data !== 'object') {
      return { entitled: false, reason: 'no_profile', plan: null, expiresAt: null };
    }

    const plan = data.subscriptionPlan || data.plan || null;
    const status = data.subscriptionStatus || null;
    const isPremFlag = data.isPremium === true || data.premium === true;

    if (status === 'revoked') {
      return { entitled: false, reason: 'revoked', plan, expiresAt: null };
    }

    if (plan === 'lifetime' || status === 'lifetime') {
      if (isPremFlag) {
        return { entitled: true, reason: 'lifetime', plan: 'lifetime', expiresAt: null };
      }
      return { entitled: false, reason: 'lifetime_flag_off', plan: 'lifetime', expiresAt: null };
    }

    if (!isPremFlag) {
      return { entitled: false, reason: 'not_premium', plan, expiresAt: null };
    }

    let expiresAt = null;
    const raw = data.premiumExpiryDate;
    if (raw) {
      if (typeof raw.toDate === 'function') expiresAt = raw.toDate();
      else if (raw instanceof Date) expiresAt = raw;
      else if (typeof raw === 'string' || typeof raw === 'number') expiresAt = new Date(raw);
      else if (raw.seconds) expiresAt = new Date(raw.seconds * 1000);
    }

    if (!expiresAt || Number.isNaN(expiresAt.getTime())) {
      // Legacy premium without expiry: treat as active but mark for migration
      return { entitled: true, reason: 'legacy_no_expiry', plan, expiresAt: null };
    }

    if (n.getTime() >= expiresAt.getTime()) {
      return { entitled: false, reason: 'expired', plan, expiresAt };
    }

    return { entitled: true, reason: 'active', plan, expiresAt };
  }

  function cachePremiumFlag(isPrem) {
    try {
      localStorage.setItem('mj_is_premium', isPrem ? '1' : '0');
    } catch (e) { /* ignore */ }
  }

  function readCachedPremium() {
    try {
      return localStorage.getItem('mj_is_premium') === '1';
    } catch (e) {
      return false;
    }
  }

  global.MJEntitlement = {
    evaluateEntitlement,
    cachePremiumFlag,
    readCachedPremium,
  };
})(typeof window !== 'undefined' ? window : globalThis);
