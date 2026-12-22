```txt
npm install
npm run dev
```

```txt
npm run deploy
```

## GitHub release deployment

When Release Please creates a mobile release, the release workflow deploys this Worker from the same tag before building the Android APK. API-only changes wait for a mobile-triggered release.

[For generating/synchronizing types based on your Worker configuration run](https://developers.cloudflare.com/workers/wrangler/commands/#types):

```txt
npm run cf-typegen
```

Pass the `CloudflareBindings` as generics when instantiation `Hono`:

```ts
// src/index.ts
const app = new Hono<{ Bindings: CloudflareBindings }>();
```
