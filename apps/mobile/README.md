# WatchVault mobile app

WatchVault is an Expo / React Native app for tracking movies and TV shows, discovering titles, and viewing personal watch statistics. The app keeps watchlist and settings data in a local SQLite database. TMDB supplies catalog information through the sibling Cloudflare Worker in [`../api/README.md`](../api/README.md). For the system-level data flow, see the [apps architecture overview](../README.md).

## App structure

- `src/app/` defines Expo Router routes. Most route files are thin wrappers that render screens from `src/screens/`.
- `src/screens/(tabs)/` contains the Watchlist, Explore/Discover, and Stats experiences. The shared tab layout owns the current movie/TV selection.
- `src/screens/(media)/` contains movie, TV, and season detail screens; `src/screens/Person.tsx`, `src/screens/Search/`, and `src/screens/Settings.tsx` implement the other top-level flows.
- `src/components/` holds reusable UI such as cast lists, loading indicators, search controls, and modals.
- `src/contexts/` and `src/constants/` provide settings/theme state and shared UI constants.
- `src/db/` defines the SQLite schema, relations, database setup, and migration lifecycle.
- `src/utils/` contains the typed API client, date and image helpers, and focused utility tests.

The root layout (`src/screens/_layout.tsx`) initializes the local database, settings, and TanStack Query client before rendering themed Expo Router screens. The database provider runs Drizzle migrations and reports migration errors in the app. Query data uses a five-minute default `staleTime`; SQLite screens use Drizzle `useLiveQuery` so local changes update the UI.

## Routes and features

| Route | Feature |
| --- | --- |
| `app/(tabs)/index.tsx` | Watchlist; switches between local movie and TV lists. |
| `app/(tabs)/discover.tsx` | Paginated TMDB discovery with media type, genre, provider, and sort filters. |
| `app/(tabs)/stats.tsx` | Watched counts, viewing time, and genre charts derived from local data. |
| `app/search.tsx` | Multi-search for movies, TV, and people. |
| `app/(media)/movie/[id].tsx` | Movie details, recommendations, providers, and watched-date tracking. |
| `app/(media)/tv/[id].tsx` | TV details, seasons, runtime, recommendations, providers, and cast. |
| `app/(media)/tv/season/[id].tsx` | Season and episode list with episode watch tracking. |
| `app/person/[id].tsx` | Person details and combined credits. |
| `app/settings.tsx` | Locale, region, and theme preferences. |

`src/app/_layout.tsx` delegates to the screen root layout. Shared UI components are used by the feature screens; feature-specific query and presentation code lives alongside each screen under `src/screens/`.

## Data and state

`src/db/schema.ts` is the canonical local schema. The SQLite database is named `db.db`; `DatabaseProvider` enables WAL journaling and foreign keys. Drizzle migrations are stored under `drizzle/` and loaded from `drizzle/migrations.js`.

| Tables / view | Purpose |
| --- | --- |
| `settings` | One local record for locale, region, and theme name. |
| `movies`, `movies_genres`, `movie_to_genre` | Saved movie details, localized genres, and the movie/genre join. `watched_date` records the watched state/date. |
| `tv`, `tv_genres`, `tv_to_genres` | Saved TV show details and its genres. |
| `tv_seasons`, `tv_episodes` | Saved seasons and episodes; episode `watched_date` records viewing progress. |
| `media_sync_state` | Per-device movie and TV catalog checkpoints; it contains no watchlist or watched-history data. |
| `tv_show_status_view` | Aggregates episode counts, watched counts, total runtime, and planned/watching/watched status. |

The local database is the source of truth for personal watchlist and watched-date state; it is not uploaded to the Worker. Catalog details are fetched as needed and merged with saved local records on detail screens. TV shows can be expanded into their seasons and episodes through the API's `to-local-db` route before local tracking.

Catalog sync runs when the app launches or returns to the foreground and can also be started from Settings. It refreshes only locally saved movie and TV catalog records, commits independent per-type checkpoints after successful refreshes, and preserves movie and episode watched dates. It is not account or cross-device watchlist synchronization.

`UtilsProvider` reads settings from SQLite, initializes device locale/region defaults, and fetches localized movie/TV genres when needed. Theme and media type are shared through React context. TanStack Query caches remote responses; Drizzle live queries observe local state. Movie/TV posters and backdrops use the TMDB image CDN through `src/utils/images.ts`.

## API integration and configuration

`src/utils/apiClient.ts` creates a typed Hono client:

```ts
hc<AppType>(process.env.EXPO_PUBLIC_TMDB_API_URL!)
```

`AppType` is imported from `apps/api/src/main.ts`, so mobile API calls get compile-time route and payload types from the Worker source. This is a direct source-level dependency rather than a separately published API package. Keep the route contract and mobile usage in sync when changing endpoint paths, query fields, or response shapes.

Set `EXPO_PUBLIC_TMDB_API_URL` to the base URL of the Worker (for example, `http://localhost:8787` when the app can reach a local Wrangler instance). Expo public variables are bundled into the app; this value must only be the API URL, never a TMDB credential. The mobile app does not call TMDB's catalog JSON API directly. It does call the TMDB image CDN for artwork.

The mobile sync service uses the Worker's `POST /sync` endpoint to find changed catalog IDs, then refreshes catalog data through existing movie and TV routes. It does not send watched dates or personal history.

## Development, testing, and builds

Run commands from `apps/mobile`:

```sh
npm install
npm start
npm run android
npm run ios
npm run web
npm run lint
npm test
```

`npm test` runs Jest in watch mode. Utility tests live under `src/utils/__tests__/`. A local Android preview build is available with `npm run build:local`; EAS build profiles are in `eas.json`. The `preview` profile produces an internal Android APK, while `production` uses EAS remote versioning and auto-increment.

The app's dependencies and scripts are in `package.json`; Expo app identity, plugins, and platform settings are in `app.json`; TypeScript path aliases are in `tsconfig.json`. There is no root-level npm workspace, so install and run commands from the relevant app directory.
