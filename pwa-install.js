(() => {
  'use strict';
  let deferredPrompt = null;
  const BANNER_ID = 'mj-pwa-install-banner';

  const standalone = () =>
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent);
  const installed = () => standalone() || localStorage.getItem('mj_pwa_installed') === '1';

  function removeBanner() {
    document.getElementById(BANNER_ID)?.remove();
  }

  function installNow() {
    if (!deferredPrompt) return false;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.then(choice => {
      if (choice.outcome === 'accepted') localStorage.setItem('mj_pwa_installed', '1');
      deferredPrompt = null;
      removeBanner();
    });
    return true;
  }

  function showBanner(mode) {
    if (installed() || document.getElementById(BANNER_ID)) return;

    const el = document.createElement('section');
    el.id = BANNER_ID;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Install MyJournal+');
    el.innerHTML = `
      <div class="mj-pwa-content">
        <img src="/icons/icon-192.png" alt="" width="48" height="48">
        <div class="mj-pwa-copy">
          <strong>Install MyJournal+</strong>
          <span>${mode === 'ios'
            ? 'Tap Share, then “Add to Home Screen”.'
            : mode === 'browser'
              ? 'Use your browser’s Install App option to add MyJournal+ to your device.'
              : 'Install the app for faster access and an app-like experience.'}</span>
        </div>
      </div>
      <div class="mj-pwa-actions">
        <button type="button" data-pwa="close">Not now</button>
        <button type="button" class="mj-pwa-primary" data-pwa="install">${mode === 'ios' || mode === 'browser' ? 'Got it' : 'Install'}</button>
      </div>`;

    const style = document.createElement('style');
    style.textContent = `#${BANNER_ID}{position:fixed;left:16px;right:16px;bottom:16px;z-index:2147483000;max-width:500px;margin:auto;padding:14px;border-radius:18px;background:#10182deF;color:#eef2ff;border:1px solid rgba(123,108,255,.45);box-shadow:0 18px 50px rgba(0,0,0,.4);font-family:system-ui,sans-serif}#${BANNER_ID} .mj-pwa-content{display:flex;gap:12px;align-items:center}#${BANNER_ID} img{border-radius:12px}#${BANNER_ID} .mj-pwa-copy{display:grid;gap:4px}#${BANNER_ID} .mj-pwa-copy span{font-size:13px;color:#b9c3d9}#${BANNER_ID} .mj-pwa-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}#${BANNER_ID} button{border:0;border-radius:10px;padding:9px 14px;cursor:pointer;background:#27324a;color:#fff;font-weight:600}#${BANNER_ID} .mj-pwa-primary{background:linear-gradient(135deg,#7b6cff,#4dd3ff);color:#061020}`;
    document.head.append(style);
    document.body.append(el);

    el.querySelector('[data-pwa="close"]').onclick = () => {
      localStorage.setItem('mj_pwa_dismissed_until', String(Date.now() + 12 * 3600e3));
      removeBanner();
    };
    el.querySelector('[data-pwa="install"]').onclick = () => {
      if (mode === 'native') installNow(); else removeBanner();
    };
  }

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferredPrompt = event;
    if (!installed() && Number(localStorage.getItem('mj_pwa_dismissed_until') || 0) < Date.now()) {
      showBanner('native');
    }
  });

  window.addEventListener('appinstalled', () => {
    localStorage.setItem('mj_pwa_installed', '1');
    deferredPrompt = null;
    removeBanner();
  });

  window.mjPromptPwaInstall = () => {
    localStorage.removeItem('mj_pwa_dismissed_until');
    if (deferredPrompt) return installNow();
    if (ios()) return showBanner('ios');
    showBanner('browser');
    return false;
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(console.error);
    });
  }

  window.addEventListener('load', () => {
    if (installed() || deferredPrompt) return;
    if (Number(localStorage.getItem('mj_pwa_dismissed_until') || 0) >= Date.now()) return;
    setTimeout(() => {
      if (!deferredPrompt) showBanner(ios() ? 'ios' : 'browser');
    }, 2500);
  });
})();
