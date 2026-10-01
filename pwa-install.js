/* MyJournal+ PWA install helper. Safe enhancement: no redirects and no data access. */
(() => {
  let deferredPrompt = null;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferredPrompt = event;
    document.querySelectorAll("[data-install-app]").forEach((button) => {
      button.hidden = false;
      button.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try { await deferredPrompt.userChoice; } finally { deferredPrompt = null; }
      }, { once: true });
    });
  });
})();
