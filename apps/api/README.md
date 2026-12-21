# WatchVault API

The API is a small Cloudflare Worker that keeps the TMDB API credential off the mobile client and presents a typed, app-oriented HTTP interface. It also exposes a D1-backed endpoint for checking which tracked TMDB records have changed. The Worker does not store a user's watchlist or provide user accounts.

For the API/mobile boundary and repository-wide data flow, see the [apps architecture overview](../README.md).

## Architecture

- `src/main.ts` creates the Hono app, mounts the route modules, and exports `AppType`. The mobile app imports that type for its Hono RPC client.
- `src/routes/` contains the public endpoint handlers and Valibot schemas. Most route handlers validate incoming parameters and queries with `@hono/standard-validator`, then validate or shape TMDB responses.
- `src/utils/fetchTMDB.ts` sends GET requests to TMDB API v3 and adds the bearer token from the Worker binding `TMDB_API_KEY`.
- `src/utils/groupWatchProviders.ts` combines a region's stream, rent, and buy provider lists into the app's display format.
- `wrangler.jsonc` configures the Worker entry point and the `TMDB_SYNC_DB` D1 binding.

Typical catalog request:

```text
Expo screen -> typed Hono client -> Cloudflare Worker route -> TMDB API
                                                -> validate/shape response -> Expo screen
```

The mobile app makes image requests directly to TMDB's image CDN; catalog JSON requests go through this Worker.

## HTTP API

All paths below are relative to the Worker origin. Unless noted, language defaults to `en-US`; region defaults to `US`.

| Method and path | Purpose and request options |
| --- | --- |
| `GET /configuration` | TMDB image configuration used by the app. |
| `GET /configuration/languages` | Available TMDB languages. |
| `GET /configuration/regions?language=...` | Watch-provider regions, optionally localized. |
| `GET /configuration/watch-providers/:mediaType?language=...&region=...` | Providers for `movie` or `tv` and a region. |
| `GET /genres/:mediaType?language=...` | Genre list for `movie` or `tv`. |
| `GET /discover/:mediaType?page=...` | Discover `movie` or `tv`; accepts `sortBy=popularity|rating`, `genres`, `watchProviders`, `region`, and `language`. `page` is required. Genre and provider filters accept one or more string IDs. |
| `GET /search?q=...&language=...` | Multi-search results, including movies, TV, and people. `q` is required. |
| `GET /person/:id?language=...` | Person details with combined cast credits. |
| `GET /movie/:id?language=...&region=...` | Movie details, credits, recommendations, and region-specific watch providers. |
| `GET /tv/:id?language=...&region=...` | TV details, seasons, aggregate credits, recommendations, and region-specific watch providers. |
| `GET /tv/:id/to-local-db?language=...` | TV show, season, and episode data shaped for insertion into the mobile local database. Season requests are batched in groups of up to 20 appended resources. |
| `GET /tv/:id/total-runtime` | Total runtime calculated from episode runtimes across the show's seasons. |
| `GET /tv/:id/season/:seasonNumber?language=...` | Season details and episodes, with an `episode_count` added to the response. |
| `GET /tv/:id/season/:seasonNumber/episode/:episodeNumber?language=...` | Episode details used by the mobile UI. |
| `POST /sync` | Checks client-supplied movie and TV IDs against the D1 change index. Each media object has `checkpoint`, `through`, and up to 500 `ids`. The response gives `changedIds`, the completed coverage `checkpoint`, and `fullRefresh` for each media type. |

Example request:

```json
{
  "movies": { "checkpoint": null, "through": null, "ids": [1] },
  "tv": { "checkpoint": 1766275199999, "through": null, "ids": [2] }
}
```

Clients page large ID sets in batches, pass the first response's checkpoint as `through` for subsequent batches, and persist the checkpoint only after all corresponding local refreshes succeed.

`sortBy=popularity` maps to TMDB popularity ordering; `sortBy=rating` orders by vote average with a minimum vote count. The TV enrichment routes exist to make the data needed by the mobile app's local TV tables available without exposing the TMDB credential to the app.

## Data, credentials, and errors

- `TMDB_API_KEY` is a Cloudflare Worker secret binding. Set it for deployed environments with `npx wrangler secret put TMDB_API_KEY`; for local Wrangler development, use an ignored `.dev.vars` file. Never put its value in source, Expo configuration, or these docs. The API `.gitignore` excludes `.env`, `.env.production`, and `.dev.vars`.
- `TMDB_SYNC_DB` is the D1 binding in `wrangler.jsonc`. Apply `migrations/0001_media_changes.sql` before deploying the Worker. The scheduled collector fetches movie and TV changed-ID feeds in windows of no more than 14 days, follows every page, and advances each type's coverage checkpoint only after its data is stored. Feed dates describe coverage, not exact per-record update times; entries older than 90 days are removed and clients behind retained history receive `fullRefresh`.
- The mobile app supplies its public API base URL as `EXPO_PUBLIC_TMDB_API_URL`; that URL is not a TMDB credential.
- `fetchTMDB` forwards TMDB's response body, status, and headers. A network exception becomes a 500 JSON error. Route response-validation failures also return 500, and error response shapes are not globally normalized.
- `src/main.ts` does not register authentication middleware. Do not treat this API as a user-data service.

## Development and deployment

Run commands from `apps/api`:

```sh
npm install
npm run dev
```

`npm run dev` starts Wrangler's local Worker. Configure the local `TMDB_API_KEY` first. The mobile app's `EXPO_PUBLIC_TMDB_API_URL` must point at the local Worker when testing against it.

Regenerate Worker binding types after changing Wrangler bindings:

```sh
npm run cf-typegen
```

Deploy the Worker with:

```sh
npm run deploy
```

Apply the D1 migration to the target database before deploying:

```sh
npx wrangler d1 migrations apply watchvault-tmdb-sync --remote
```

The daily change collector is configured in `wrangler.jsonc`; it can also be exercised locally through Wrangler's scheduled-event support.

The package scripts are defined in `package.json`; the Worker entry point and D1 binding are defined in `wrangler.jsonc`. There is currently no API test script or API deployment workflow in the repository.
