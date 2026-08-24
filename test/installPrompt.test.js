import test from 'node:test';
import assert from 'node:assert/strict';
import { PWA_INSTALLED_KEY, markPwaInstalled, shouldShowInstallPrompt } from '../src/pwa/installPrompt.js';

function createStorage() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value))
  };
}

test('install prompt only shows for users who have not installed PWA', () => {
  const storage = createStorage();

  assert.equal(
    shouldShowInstallPrompt({ storage, isStandaloneMode: false, hasDeferredPrompt: true }),
    true
  );

  markPwaInstalled(storage);
  assert.equal(storage.getItem(PWA_INSTALLED_KEY), 'true');

  assert.equal(
    shouldShowInstallPrompt({ storage, isStandaloneMode: false, hasDeferredPrompt: true }),
    false
  );
});
