# Astrobender

Real-time Solar System observatory: Three.js scene, live CelesTrak TLE satellites,
JPL-sourced physical profiles, bilingual (Turkish primary, English secondary) HUD, PWA.

Design direction: high-end-visual-design

HUD surfaces follow the tokens in `app/src/index.css`: `.hud-shell` (outer bezel) wrapping
`.hud-core` (inner surface), `.hud-tile` for data cells, `.hud-eyebrow` for classification
pills, `.hud-disclosure` for progressive disclosure, and one shared motion curve
(`--hud-ease`). Hairline rings replace grey borders; no webfont ships, so the type stack
stays on the platform display face and the installed PWA keeps working offline.

## Working rules

- Every celestial body, event, and numeric claim needs a primary source URL in the data
  file that defines it, plus a review date registered in `app/src/lib/source-governance.ts`.
  `npm run check:sources` fails once a dataset's review window expires.
- Errors are raised, never swallowed. Data adapters throw with the failing input, the
  response status, and the response body excerpt.
- UI copy is bilingual through `pickLanguage`; identifiers, comments, and commit messages
  stay in English.
- Verification before done: `npm run verify` from `app/` (unit tests, lint, build, e2e).
- `app/src/lib/generated/` is written by scripts, never by hand. Re-run
  `npm run generate:probe-ephemeris` and commit the result before its coverage window lapses.
- Satellites travel as CelesTrak OMM CSV, never TLE: the TLE catalog field cannot carry numbers
  above 99999. `api/tle.ts` and `app/src/lib/omm.ts` share one column contract, checked in
  `tests/tle-api.test.ts`. `app/public/data/gp-*.csv` is refreshed by
  `npm run generate:gp-snapshots` (weekly in CI); never edit those files by hand.

## Layout

- `app/` — Vite + React + Three.js client, unit tests in `app/tests`, Playwright in `app/e2e`.
- `api/` — Self-contained Node 24 HTTP handlers (CelesTrak GP/OMM, JPL CAD, NASA live feeds, health) served in production by `deploy/server.mjs` (Docker on `macmini-server` behind Cloudflare Tunnel) and mounted by the Vite dev/preview servers.
- `deploy/` — Production Node 24 server, Dockerfile, and Docker Compose + Cloudflare Tunnel configuration.
- `app/src/lib/` — data catalogs and pure computation; `app/src/lib/globe-engine.ts` owns the scene.
