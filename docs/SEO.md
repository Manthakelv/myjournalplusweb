# MyJournal+ SEO Architecture

## Canonical public pages
The production canonical domain is `https://myjournalplus.com/`.

Current indexable pages:
- `/`
- `/about`
- `/updates`
- `/privacy`
- `/terms`

These pages must have a unique title, description, canonical URL, Open Graph metadata, Twitter metadata, semantic headings, and appropriate JSON-LD.

## Non-indexable application pages
Authenticated, administrative, transaction, and system pages use `noindex,follow`. They include login/signup, dashboard, home, edit, mood, AI Insights, settings, PIN, preview, payment, confirmation, admin, marketer, specialist, Mpamba and offline pages.

Do not expose journal entries or user-generated content to search engines.

## Sitemap
Update `sitemap.xml` only when a public, canonical, HTTP 200 page becomes indexable. Do not add redirects, noindex pages, authenticated pages, or 404 pages.

## Robots
`robots.txt` allows public resources and references the sitemap. It disallows unnecessary private/application paths. Robots rules are not a substitute for `noindex`.

## Adding a public page
1. Create the page using semantic HTML.
2. Add one descriptive H1.
3. Add a unique title and meta description.
4. Add a self-referencing canonical URL.
5. Add OG and Twitter metadata.
6. Add suitable JSON-LD only when the schema is truthful.
7. Link to the page from an existing public page.
8. Add its canonical URL to `sitemap.xml`.
9. Confirm the page is not blocked by robots.txt.
10. Run `python scripts/validate_seo.py`.

## Private pages
Add:
`<meta name="robots" content="noindex,follow">`
and do not place private URLs in the sitemap. Do not rely only on robots.txt.

## Developer attribution
Use the truthful wording:
"Developed by Kelvin Manthalu under Celma Tech Foundation."
Do not add unsupported awards, partnerships, ratings, user counts, certifications, or other claims.

## PWA
The service worker deliberately does not cache HTML. This prevents stale SEO content from persisting after deployment. If caching is added later, version the cache and use an update-safe strategy.

## Search Console
Verify that these endpoints are reachable after deployment:
- `https://myjournalplus.com/robots.txt`
- `https://myjournalplus.com/sitemap.xml`

Submit the sitemap in Google Search Console and inspect the public URLs individually.
