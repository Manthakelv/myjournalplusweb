/* MyJournal+ service worker
 * Intentionally network-first/no-cache: public SEO HTML must remain fresh and crawlable.
 * Add explicit caching strategies only after testing update/version behavior.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
