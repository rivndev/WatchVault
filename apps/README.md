# WatchVault application architecture

WatchVault is a movie and TV tracking app. The repository has two independently configured applications: an Expo mobile client and a Cloudflare Worker API. The root [`README.md`](../README.md) is the user-facing project introduction; detailed agent references are in [`api/README.md`](./api/README.md) and [`mobile/README.md`](./mobile/README.md).

## Components and responsibilities

| Component | Responsibility |
| --- | --- |
| [`api/`](./api/) | Cloudflare Worker using Hono. Keeps the TMDB API credential server-side, validates and shapes catalog responses, and exposes a D1-backed change lookup. |
| [`mobile/`](./mobile/) | Expo / React Native client. Implements navigation and UI, caches remote query results, and stores watchlist, watched dates, settings, and derived statistics in local SQLite. |
| Root `.github/workflows/releases.yml` | On version-bump commits on `main` or `master`, creates grouped release notes, builds an Android preview APK with EAS, and attaches it to a GitHub Release. |

Each app has its own `package.json`; there is no root package/workspace command. Run package scripts from `apps/api` or `apps/mobile`.

## Request and data flow

```mermaid
flowchart LR
  UI[Expo Router screens] --> Q[TanStack Query / typed Hono client]
  Q --> W[Cloudflare Worker routes]
  W --> T[TMDB API v3]
  T --> W --> Q --> UI
  UI <--> DB[Local SQLite via Drizzle]
  DB --> UI
  W --> D1[D1 media_changes]
  UI --> IMG[TMDB image CDN]
```

- Mobile JSON requests use `hc<AppType>` from Hono. The client imports `AppType` directly from `apps/api/src/main.ts`; this compile-time coupling means API route changes should be checked against mobile call sites.
- The Worker obtains TMDB authorization from the `TMDB_API_KEY` binding and handles catalog endpoints such as search, discovery, genres, movie/TV/person details, and TV episode data. A scheduled Worker job indexes TMDB movie/TV changes in D1; the mobile client uses `POST /sync` to refresh locally tracked catalog rows. The mobile app passes locale and region from local settings where supported.
- Watchlist entries, watched dates, settings, and stats are local to the device. `POST /sync` receives only catalog IDs and per-type checkpoints; it does not synchronize personal watchlists or watched history between devices.
- Artwork URLs are built in the mobile app and requested directly from TMDB's image CDN, rather than through the Worker.

## Cross-app change guide

- **API contract:** Update or add a route and its validation schema under `apps/api/src/routes/`; keep `AppType` exported from `src/main.ts` and update mobile callers when needed.
- **TMDB credentials:** Keep `TMDB_API_KEY` in the Worker secret configuration. Never move it into Expo's `EXPO_PUBLIC_*` environment or commit secret values.
- **Mobile API base URL:** Set `EXPO_PUBLIC_TMDB_API_URL` in the Expo environment to the Worker origin. It is public configuration, not an API key.
- **Local tracking model:** Changes to watchlist behavior belong in the mobile Drizzle schema and migration history under `apps/mobile/`; they do not imply server-side persistence or account sync.
- **D1 sync behavior:** Apply the migration under `apps/api/migrations/` to the bound D1 database before deploying the scheduled change collector or sync endpoint.
- **Releases:** The checked-in GitHub workflow builds the mobile Android preview APK on version-bump commits. API deployment is configured as an `apps/api` package script (`npm run deploy`) and has no corresponding workflow in the repository.
