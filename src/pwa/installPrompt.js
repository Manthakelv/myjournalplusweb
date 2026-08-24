export const PWA_INSTALLED_KEY = 'myjournalplus.pwa.installed';

export function isPwaInstalled({ storage, isStandaloneMode }) {
  if (storage?.getItem(PWA_INSTALLED_KEY) === 'true') {
    return true;
  }

  return Boolean(isStandaloneMode);
}

export function shouldShowInstallPrompt({ storage, isStandaloneMode, hasDeferredPrompt }) {
  return !isPwaInstalled({ storage, isStandaloneMode }) && Boolean(hasDeferredPrompt);
}

export function markPwaInstalled(storage) {
  storage?.setItem(PWA_INSTALLED_KEY, 'true');
}

export function bindPwaInstallLifecycle({ win = window, storage = window.localStorage, onStateChange = () => {} } = {}) {
  let deferredPrompt = null;

  const refresh = () => {
    onStateChange(
      shouldShowInstallPrompt({
        storage,
        isStandaloneMode: win.matchMedia?.('(display-mode: standalone)')?.matches,
        hasDeferredPrompt: Boolean(deferredPrompt)
      })
    );
  };

  win.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredPrompt = event;
    refresh();
  });

  win.addEventListener('appinstalled', () => {
    markPwaInstalled(storage);
    deferredPrompt = null;
    refresh();
  });

  refresh();

  return {
    prompt: async () => {
      if (!deferredPrompt) {
        return { shown: false };
      }

      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      return { shown: true, outcome: choice?.outcome || 'unknown' };
    }
  };
}
