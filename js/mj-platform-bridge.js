/**
 * MyJournal+ platform bridge — drop into home.html / settings pages AFTER main.js
 *
 * Fixes:
 *  - lastActiveAt + lastLoginAt written on session (aliases lastActive)
 *  - analytics_events for DAU
 *  - FCM permission prompt (can re-ask from settings; registers token for admin push)
 *  - In-app admin messages without composite index requirement
 *  - Feature flags / maintenance / discount popups from config/features
 *  - Blocks signup/login when flags disabled
 */
(function () {
  'use strict';

  function db() {
    return window.db || (window.firebase && firebase.firestore && firebase.firestore());
  }
  function auth() {
    return window.auth || (window.firebase && firebase.auth && firebase.auth());
  }

  function touchActivity(reason) {
    var a = auth();
    var d = db();
    if (!a || !a.currentUser || !d) return Promise.resolve();
    var uid = a.currentUser.uid;
    var payload = {
      lastActiveAt: firebase.firestore.FieldValue.serverTimestamp(),
      lastActive: firebase.firestore.FieldValue.serverTimestamp(),
      lastActiveReason: reason || 'session',
    };
    if (reason === 'login' || reason === 'session_start') {
      payload.lastLoginAt = firebase.firestore.FieldValue.serverTimestamp();
    }
    return d
      .collection('users')
      .doc(uid)
      .set(payload, { merge: true })
      .catch(function () {});
  }

  function trackEvent(name) {
    var a = auth();
    var d = db();
    if (!a || !a.currentUser || !d) return;
    var uid = a.currentUser.uid;
    var allowed = {
      session_start: 1,
      journal_created: 1,
      journal_opened: 1,
      journal_edited: 1,
      ai_insight_opened: 1,
      ai_insight_completed: 1,
      premium_viewed: 1,
      payment_started: 1,
      settings_opened: 1,
      export_requested: 1,
    };
    if (!allowed[name]) return;
    d.collection('analytics_events')
      .add({
        uid: uid,
        name: name,
        day: new Date().toISOString().slice(0, 10),
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
      })
      .catch(function () {});
    touchActivity(name);
  }

  /** FCM: request permission and save token — works with admin FCM centre */
  async function enablePushNotifications(force) {
    if (!window.firebase || !firebase.messaging) {
      console.warn('[mj-bridge] messaging SDK missing');
      return { ok: false, reason: 'no_messaging' };
    }
    var a = auth();
    if (!a || !a.currentUser) return { ok: false, reason: 'not_signed_in' };

    if (typeof Notification === 'undefined') {
      return { ok: false, reason: 'unsupported' };
    }

    if (Notification.permission === 'denied') {
      alert('Notifications are blocked in browser settings. Enable them for this site to receive updates.');
      return { ok: false, reason: 'denied' };
    }

    if (Notification.permission !== 'granted') {
      var perm = await Notification.requestPermission();
      if (perm !== 'granted') return { ok: false, reason: 'not_granted' };
    }

    var messaging;
    try {
      messaging = firebase.messaging();
    } catch (e) {
      return { ok: false, reason: 'messaging_init' };
    }

    var vapid =
      (window.VAPID_KEY ||
        'BLH2E5pI_45jlSWs9nJMIE1IfwLcQwxuKGXL4n7ZAhLR9OI30EjWhcO66weIzZgrLlIpzkmq0c-pwyJ_JO4eMw8');

    var swReg = null;
    try {
      if ('serviceWorker' in navigator) {
        // Prefer existing registration (firebase-messaging-sw.js at root)
        swReg = await navigator.serviceWorker.register('/firebase-messaging-sw.js').catch(function () {
          return navigator.serviceWorker.ready;
        });
        if (swReg && swReg instanceof ServiceWorkerRegistration === false) {
          swReg = await navigator.serviceWorker.ready;
        }
      }
    } catch (e) {
      console.warn('[mj-bridge] SW', e);
    }

    var tokenOpts = swReg
      ? { vapidKey: vapid, serviceWorkerRegistration: swReg }
      : { vapidKey: vapid };

    var token = null;
    try {
      token = await messaging.getToken(tokenOpts);
    } catch (e) {
      console.warn('[mj-bridge] getToken', e);
      try {
        token = await messaging.getToken({ vapidKey: vapid });
      } catch (e2) {
        return { ok: false, reason: 'token_failed', error: String(e2) };
      }
    }
    if (!token) return { ok: false, reason: 'empty_token' };

    try {
      await db()
        .collection('users')
        .doc(a.currentUser.uid)
        .set(
          {
            fcmTokens: firebase.firestore.FieldValue.arrayUnion(token),
            fcmToken: token,
            fcmTokenDate: firebase.firestore.FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
    } catch (e) {
      console.warn('[mj-bridge] save token', e);
    }

    try {
      messaging.onMessage(function (payload) {
        var title = (payload.notification && payload.notification.title) || 'MyJournal+';
        var body = (payload.notification && payload.notification.body) || '';
        if (Notification.permission === 'granted') {
          try {
            new Notification(title, { body: body, icon: '/logo.png' });
          } catch (e) {}
        }
        // Also soft in-app toast if available
        if (typeof toast === 'function') toast(title + (body ? ': ' + body : ''));
      });
    } catch (e) {}

    try {
      localStorage.setItem('mj_notif_enabled_' + a.currentUser.uid, '1');
    } catch (e) {}

    return { ok: true, token: token.slice(0, 12) + '…' };
  }

  /** In-app messages: no composite index required */
  function listenMessages(uid) {
    var d = db();
    if (!d || !uid) return;
    d.collection('users')
      .doc(uid)
      .collection('messages')
      .orderBy('createdAt', 'desc')
      .limit(10)
      .onSnapshot(
        function (snap) {
          snap.docChanges().forEach(function (change) {
            if (change.type !== 'added') return;
            var msg = change.doc.data() || {};
            if (msg.read === true) return;
            showMessage(change.doc.id, msg);
          });
        },
        function (err) {
          console.warn('[mj-bridge] messages', err);
          // Fallback without orderBy
          d.collection('users')
            .doc(uid)
            .collection('messages')
            .limit(10)
            .get()
            .then(function (snap) {
              snap.forEach(function (doc) {
                var msg = doc.data() || {};
                if (msg.read) return;
                showMessage(doc.id, msg);
              });
            })
            .catch(function () {});
        }
      );
  }

  function showMessage(msgId, msg) {
    if (document.getElementById('mj-bridge-msg-' + msgId)) return;
    var ov = document.createElement('div');
    ov.id = 'mj-bridge-msg-' + msgId;
    ov.setAttribute(
      'style',
      'position:fixed;inset:0;z-index:10050;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px'
    );
    ov.innerHTML =
      '<div style="max-width:420px;width:100%;background:#1c1917;color:#fafaf9;border-radius:16px;padding:20px;box-shadow:0 20px 50px rgba(0,0,0,.4)">' +
      '<div style="font-size:13px;color:#a8a29e;margin-bottom:6px">MyJournal+</div>' +
      '<h3 style="margin:0 0 10px;font-size:18px">' +
      escapeHtml(msg.title || 'Message') +
      '</h3>' +
      '<div style="line-height:1.55;margin-bottom:16px;white-space:pre-wrap">' +
      escapeHtml(msg.body || msg.text || '') +
      '</div>' +
      '<button type="button" id="mj-bridge-msg-ok-' +
      msgId +
      '" style="width:100%;padding:12px;border:0;border-radius:10px;background:#c2410c;color:#fff;font-weight:600;cursor:pointer">Got it</button>' +
      '</div>';
    document.body.appendChild(ov);
    document.getElementById('mj-bridge-msg-ok-' + msgId).onclick = function () {
      ov.remove();
      try {
        db()
          .collection('users')
          .doc(auth().currentUser.uid)
          .collection('messages')
          .doc(msgId)
          .update({ read: true });
      } catch (e) {}
    };
  }

  function escapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyFeatures(f) {
    window.__mjFlags = f || {};
    if (f.maintenance) {
      showBlockingBanner(f.maintenanceMessage || 'MyJournal+ is under maintenance.');
    }
    if (f.ai === false) {
      document.querySelectorAll('a[href*="ai-insights"]').forEach(function (a) {
        a.style.display = 'none';
      });
    }
    if (f.mood === false) {
      document.querySelectorAll('a[href*="mood"]').forEach(function (a) {
        a.style.display = 'none';
      });
    }
    if (f.signup === false && /signup/i.test(location.pathname + location.href)) {
      showBlockingBanner('New signups are temporarily closed.');
    }
    if (f.login === false && /login/i.test(location.pathname + location.href)) {
      showBlockingBanner('Login is temporarily unavailable. Please try later.');
    }
    if (f.homePopupEnabled && (location.pathname.indexOf('home') >= 0 || location.pathname.endsWith('/'))) {
      maybePopup('home', f.homePopupTitle, f.homePopupBody, f.homePopupCtaLabel, f.homePopupCtaUrl);
    }
    if (f.discountPopupEnabled) {
      maybePopup('discount', f.discountPopupTitle, f.discountPopupBody, 'View offer', f.homePopupCtaUrl || '/payment.html');
    }
    if (f.settingsBannerEnabled && location.pathname.indexOf('settings') >= 0 && f.settingsBannerText) {
      var bar = document.createElement('div');
      bar.style.cssText =
        'padding:10px 14px;background:#44403c;color:#fafaf9;font-size:13px;text-align:center';
      bar.textContent = f.settingsBannerText;
      document.body.insertBefore(bar, document.body.firstChild);
    }
  }

  function showBlockingBanner(text) {
    if (document.getElementById('mj-maint-banner')) return;
    var el = document.createElement('div');
    el.id = 'mj-maint-banner';
    el.style.cssText =
      'position:fixed;inset:0;z-index:10060;background:#0c0a09;color:#fafaf9;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;font-size:16px';
    el.innerHTML = '<div><div style="font-size:28px;margin-bottom:12px">🛠️</div><div>' + escapeHtml(text) + '</div></div>';
    document.body.appendChild(el);
  }

  function maybePopup(key, title, body, cta, url) {
    if (!title && !body) return;
    try {
      if (sessionStorage.getItem('mj_pop_' + key)) return;
      sessionStorage.setItem('mj_pop_' + key, '1');
    } catch (e) {}
    showMessage('pop-' + key, {
      title: title || 'MyJournal+',
      body: body || '',
      read: false,
    });
  }

  function loadFeatures() {
    var d = db();
    if (!d) return;
    d.collection('config')
      .doc('features')
      .get()
      .then(function (snap) {
        if (snap.exists) applyFeatures(snap.data() || {});
      })
      .catch(function () {});
  }

  function boot() {
    loadFeatures();
    var a = auth();
    if (!a) return;
    a.onAuthStateChanged(function (user) {
      if (!user) return;
      touchActivity('session_start');
      trackEvent('session_start');
      listenMessages(user.uid);

      // Auto-enable FCM if already granted; otherwise soft prompt once per session
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        enablePushNotifications(false);
      } else if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try {
          if (!sessionStorage.getItem('mj_fcm_soft_prompt')) {
            sessionStorage.setItem('mj_fcm_soft_prompt', '1');
            setTimeout(function () {
              if (confirm('Enable notifications for reminders and updates from MyJournal+?')) {
                enablePushNotifications(true);
              }
            }, 2500);
          }
        } catch (e) {}
      }
    });
  }

  // Public API for settings page button
  window.MyJournalPlatform = {
    enablePushNotifications: enablePushNotifications,
    trackEvent: trackEvent,
    touchActivity: touchActivity,
    loadFeatures: loadFeatures,
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
