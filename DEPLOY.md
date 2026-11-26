# Deploy Deriv Scalper Pro

The project is a new managed React/Hono/Bun site. `/dashboard` and its 11 subroutes require a verified Deriv session. `/preview` is a separate data-free guest mode. `/callback` is the Deriv OAuth redirect. Nothing in this source package modifies the existing `*.base44.app` site.

## Railway

Deploy **this whole repository** as a long-running Railway service. It serves both the UI and API on one domain so the secure session cookie works. `Dockerfile` and `railway.toml` supply the build, start command, process restart, and `/api/health` probe. Keep the service always on; do not enable sleep. Do not substitute `RAILWAY_URL` on another frontend for this deployment: it configures a health probe only and does not proxy orders or share browser sessions.

1. Provision a durable libSQL/Turso database and set `DATABASE_URL` and `DATABASE_AUTH_TOKEN` in Railway. In a trusted development environment with these values in the root `.env`, run `bun install --frozen-lockfile` and `bun run db:migrate`. Re-run migrations before future rollouts.
2. Set `BETTER_AUTH_SECRET` to a unique random secret of at least 32 characters; for example, generate it locally with `openssl rand -hex 32`. Keep credentials in Railway variables or the local ignored `.env`, never in the repository. Keep this secret stable while there are active sessions or runs.
3. Generate a Railway HTTPS domain or map a domain you control. Set `DERIV_PUBLIC_URL` to that origin and register its exact `https://<your-domain>/callback` in the Deriv OAuth application. Set `DERIV_APP_ID` to the registered numeric app ID. The app requests the `trade` scope using PKCE; it does not ask users to supply a PAT. Open the app directly on its HTTPS origin for OAuth rather than in a third-party iframe.
4. Keep `DERIV_DEMO_EXECUTION` and `DERIV_NATIVE_AUTO_VERIFIED` unset while testing login, account discovery, the proposal flow and mode isolation. Once you have approved Demo order testing on your Railway deployment, set `DERIV_DEMO_EXECUTION=enabled` and verify one manual buy and a supported sale on **Demo** only. Then, if the Demo provider confirms the native limits work as intended, set `DERIV_NATIVE_AUTO_VERIFIED=enabled`, verify strategy start/pause/resume/stop, and verify monitoring with the browser closed. Do not enable either flag based on the preview alone. The app does not enable real-money writes.
5. To replace the Base44 deployment, publish from the owner’s Base44 project (including server integration), or point a **custom domain you control** to the new deployment. A `*.base44.app` hostname cannot be assigned by Railway or by this sandbox.

## Safety behavior and limitations

- Deriv supplies account data, quotes and identifiers. The server mints a fresh account-scoped OTP per websocket session. The browser never receives OAuth access tokens or OTPs. Demo and Real queries are isolated; real-money execution is locked.
- A durable command lock and request record protect against duplicate manual submissions. A definite provider rejection can be retried; an uncertain response blocks further purchases until an operator reconciles it with Deriv. Do not remove a pending record without verifying the outcome.
- Where enabled, the worker reconciles **already-authorized, app-owned Demo native runs** every 30 seconds, stops them on verified limits or before authorization expiry or the UTC day changes, and never restarts a purchase after a restart. This is not a standalone signal-driven strategy engine. Upstream outages or expired/revoked authorization can prevent delivery of a stop request; check the run in Deriv directly in that case.
- Unsupported or unverified: real-money and copy execution, specialized Scalping/Boom & Crash entry logic, per-contract native TP/SL (Deriv support varies), a dedicated 48-hour strategy, and chart pattern annotations. Analysis uses transparent tick-based indicators, not an external AI service or guaranteed trading signals. The basic scanner uses recent Deriv ticks rather than made-up candles.

## API and verification

Typed same-origin RPC: `/api/rpc/terminal/{health,session,accounts,status,markets,ticks,proposal,command,logout}`. Only health and session availability are public. `/api/deriv/oauth/start` begins OAuth, and `/api/deriv/oauth/complete` exchanges the authorization code server-side.

Verified in the managed preview: the production build and migrations; all 12 requested routes serve the SPA without 404 and send guests to `/login`; all 12 matching preview views render and keep the active nav highlighted; mobile navigation scrolls; direct links and browser Back work; protected procedures return 401 without a session; Deriv public health, symbols, strategy list and tick history respond. Captures show the guest preview, not a signed-in account. Authenticated Deriv and live Railway tests require owner configuration and were not performed here.
