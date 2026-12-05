/**
 * MyJournal+ client activity tracker
 *
 * Drop into the main web app (e.g. after Firebase auth is ready).
 * - Updates users/{uid}.lastActiveAt (throttled)
 * - Appends lightweight rows to analytics_events (throttled per event type)
 *
 * Does NOT send journal text. Only event names + optional coarse metadata.
 *
 * Usage:
 *   import { initActivityTracker, trackEvent } from './activity-tracker.js';
 *   // after auth.currentUser is available:
 *   initActivityTracker(firebase.auth(), firebase.firestore());
 *   trackEvent('journal_created');
 *   trackEvent('ai_insight_opened');
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.MyJournalActivity = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var auth = null;
  var db = null;
  var lastHeartbeat = 0;
  var lastEventAt = Object.create(null);

  var HEARTBEAT_MS = 5 * 60 * 1000; // lastActiveAt at most every 5 minutes
  var EVENT_THROTTLE_MS = 30 * 1000; // same event name at most every 30s

  /** Allowed event names — keep this list short and privacy-safe */
  var ALLOWED = {
    session_start: true,
    journal_created: true,
    journal_opened: true,
    journal_edited: true,
    ai_insight_opened: true,
    ai_insight_completed: true,
    premium_viewed: true,
    payment_started: true,
    settings_opened: true,
    export_requested: true,
  };

  function uid() {
    return auth && auth.currentUser ? auth.currentUser.uid : null;
  }

  function initActivityTracker(firebaseAuth, firestore) {
    auth = firebaseAuth;
    db = firestore;
    if (!auth || !db) return;

    auth.onAuthStateChanged(function (user) {
      if (user) {
        heartbeat('session_start');
        trackEvent('session_start');
      }
    });

    // Visibility / focus heartbeats
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState === 'visible') heartbeat();
      });
    }
  }

  function heartbeat(reason) {
    var id = uid();
    if (!id || !db) return Promise.resolve();
    var now = Date.now();
    if (now - lastHeartbeat < HEARTBEAT_MS && reason !== 'session_start') {
      return Promise.resolve();
    }
    lastHeartbeat = now;
    return db
      .collection('users')
      .doc(id)
      .set(
        {
          lastActiveAt: firebase.firestore.FieldValue.serverTimestamp(),
          lastActiveReason: reason || 'heartbeat',
        },
        { merge: true }
      )
      .catch(function () {
        /* non-fatal */
      });
  }

  function trackEvent(name, meta) {
    var id = uid();
    if (!id || !db) return Promise.resolve();
    if (!ALLOWED[name]) return Promise.resolve();

    var now = Date.now();
    if (lastEventAt[name] && now - lastEventAt[name] < EVENT_THROTTLE_MS) {
      return heartbeat();
    }
    lastEventAt[name] = now;

    var payload = {
      uid: id,
      name: name,
      day: new Date().toISOString().slice(0, 10),
      createdAt: firebase.firestore.FieldValue.serverTimestamp(),
    };
    if (meta && typeof meta === 'object') {
      // Only allow string/number/boolean scalars
      var clean = {};
      Object.keys(meta).slice(0, 8).forEach(function (k) {
        var v = meta[k];
        if (typeof v === 'string' && v.length < 64) clean[k] = v;
        else if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
        else if (typeof v === 'boolean') clean[k] = v;
      });
      payload.meta = clean;
    }

    return Promise.all([
      heartbeat(name),
      db.collection('analytics_events').add(payload).catch(function () {}),
    ]);
  }

  return {
    initActivityTracker: initActivityTracker,
    trackEvent: trackEvent,
    heartbeat: heartbeat,
    ALLOWED_EVENTS: Object.keys(ALLOWED),
  };
});
