# MyJournalPlus
MyJournal+ is a modern digital journaling and personal-growth platform developed by Celma Tech Foundation. It gives people a private space to write about their daily experiences, thoughts, emotions, goals, achievements, and personal reflections. ‎ ‎The idea is simple: Write • Reflect • Grow.

## PWA install tracking + prompt behavior

This repository now includes minimal Node.js and frontend logic for:

- counting installed PWA devices/events per authenticated user (`uid`)
- exposing aggregate install metrics for admin analytics
- showing the install prompt only to users who have **not** installed the PWA
- hiding the prompt automatically once `appinstalled` fires

### Backend endpoints

- `POST /api/devices/register` (register installed PWA device)
- `GET /api/devices/:uid/pwa-status` (user install stats)
- `GET /api/admin/analytics/pwa-installs` (global install analytics)

### Run tests

```bash
npm test
```

### Start backend

```bash
npm run start:backend
```
