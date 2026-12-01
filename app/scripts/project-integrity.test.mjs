import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const appRoot = fileURLToPath(new URL('..', import.meta.url))
const repositoryRoot = fileURLToPath(new URL('../../', import.meta.url))
const read = (path) => readFileSync(new URL(path, `${new URL('..', import.meta.url)}/`), 'utf8')
const readRepository = (path) => readFileSync(new URL(path, `${new URL('../../', import.meta.url)}/`), 'utf8')

test('Docker + Cloudflare Tunnel deployment is configured and API handlers stay self-contained', () => {
  assert.equal(existsSync(`${repositoryRoot}/vercel.json`), false, 'vercel.json should be removed')
  assert.equal(existsSync(`${appRoot}/vercel.json`), false, 'app/vercel.json must not exist')
  const compose = readRepository('deploy/compose.yaml')
  const dockerfile = readRepository('deploy/Dockerfile')
  assert.match(compose, /cloudflare\/cloudflared:/)
  assert.match(compose, /read_only:\s*true/)
  assert.match(compose, /cap_drop:\s*\[ALL\]/)
  assert.doesNotMatch(compose, /0\.0\.0\.0:/)
  assert.match(dockerfile, /FROM node:24-alpine/)
  assert.match(dockerfile, /USER node/)
  assert.equal(existsSync(`${repositoryRoot}/deploy/server.mjs`), true)
  assert.equal(existsSync(`${repositoryRoot}/scripts/deploy.sh`), true)
  for (const name of ['jpl-cad.ts', 'nasa-feed.ts', 'health.ts', 'tle.ts']) {
    assert.equal(existsSync(`${repositoryRoot}/api/${name}`), true, `missing root api/${name}`)
    assert.doesNotMatch(readRepository(`api/${name}`), /\.\.\/app\//, `api/${name} must be self-contained`)
  }
  assert.equal(existsSync(`${appRoot}/api`), false, 'app/api/ must not duplicate root api/')
})

test('production smoke target checks the public shell and safe readiness endpoint', () => {
  const smoke = read('scripts/production-smoke.mjs')
  const workflow = readRepository('.github/workflows/production-smoke.yml')
  assert.match(smoke, /\/api\/health/)
  assert.match(smoke, /\/api\/tle\?feed=active/)
  assert.match(workflow, /workflow_dispatch/)
  assert.match(workflow, /npm run smoke:production/)
})

test('runtime and CI use the pinned Node release and split browser quality gates', () => {
  const packageJson = JSON.parse(read('package.json'))
  const workflow = readRepository('.github/workflows/quality.yml')
  const playwright = read('playwright.config.ts')

  assert.match(readRepository('.nvmrc'), /^24\.15\.0\s*$/)
  assert.equal(packageJson.engines.node, '>=24.15.0 <25')
  assert.equal(packageJson.engines.npm, '>=11')
  assert.match(packageJson.scripts['verify:ci'], /test:e2e:chromium/)
  assert.match(packageJson.scripts['verify:ci'], /test:e2e:pwa/)
  assert.equal(packageJson.scripts['audit:production'], 'npm audit --omit=dev --audit-level=high')
  assert.match(packageJson.scripts['verify:ci'], /audit:production/)
  assert.match(workflow, /npm run verify:ci/)
  assert.match(workflow, /npx playwright install --with-deps chromium/)
  assert.match(playwright, /--strictPort/)
})

test('offline download feedback exposes storage use and a user-owned cache clear action', () => {
  const control = read('src/components/hud/PrepareOfflineControl.tsx')
  const storageHook = read('src/hooks/useOfflineStorage.ts')
  const worker = read('src/sw.ts')

  assert.match(control, /Varlıkları sil/)
  assert.match(control, /offline-download-failed/)
  assert.match(storageHook, /caches\.delete/)
  assert.match(worker, /failureCount/)
})

test('every sourced dataset carries its own review date and window', () => {
  const governance = read('src/lib/source-governance.ts')
  const sourceCheck = read('scripts/check-source-freshness.mjs')
  const workflow = readRepository('.github/workflows/source-review.yml')

  assert.match(governance, /SOURCE_REVIEW_MAX_AGE_DAYS = 120/)
  assert.match(sourceCheck, /Source review overdue/)
  assert.match(workflow, /schedule:/)
  assert.match(workflow, /npm run check:sources/)

  // The registry is the single place a review date may live; no module is
  // allowed to hard-code one of its own.
  const ids = [...governance.matchAll(/^\s{4}id: '([a-z-]+)',$/gm)].map((match) => match[1])
  assert.ok(ids.length >= 13, `Only ${ids.length} datasets are registered`)
  assert.equal(new Set(ids).size, ids.length, 'a dataset is registered twice')

  const dates = [...governance.matchAll(/verifiedAt: '(\d{4}-\d{2}-\d{2})'/g)]
  assert.equal(dates.length, ids.length, 'every dataset needs exactly one review date')
  const windows = [...governance.matchAll(/maxAgeDays: (SOURCE_REVIEW_MAX_AGE_DAYS|\d+),/g)]
  assert.equal(windows.length, ids.length, 'every dataset needs exactly one review window')
  const reasons = [...governance.matchAll(/^\s{4}why: /gm)]
  assert.equal(reasons.length, ids.length, 'every review window needs a stated reason')
})

test('ASTROBENDER is the only product name in the application source', () => {
  const fallback = read('src/components/FallbackTable.tsx')
  assert.doesNotMatch(fallback, new RegExp(['ORBIT', 'VEIL'].join(' '), 'i'))
  assert.match(fallback, />STROBENDER/)
})

test('document language and font policy are self-contained', () => {
  const html = read('index.html')
  assert.match(html, /<html lang="tr">/)
  assert.doesNotMatch(html, /fonts\.googleapis\.com|fonts\.gstatic\.com/)
  assert.match(html, /rel="canonical" href="https:\/\/astrobender\.kutluhangil\.dev\//)
  assert.match(html, /property="og:title"/)
})

test('asset attribution registry covers runtime media groups', () => {
  const registry = JSON.parse(read('public/data/asset-attributions.json'))
  const scopes = new Set(registry.attributions.map((entry) => entry.scope))
  assert.deepEqual(scopes, new Set(['textures/*', 'audio/*', 'icons/*']))
})

test('production responses include baseline security headers', () => {
  const server = readRepository('deploy/server.mjs')
  for (const header of [
    'Content-Security-Policy',
    'X-Content-Type-Options',
    'Referrer-Policy',
    'Permissions-Policy',
    'X-Frame-Options',
  ]) {
    assert.match(server, new RegExp(header))
  }
})

test('unused vulnerable template dependencies are absent', () => {
  const pkg = JSON.parse(read('package.json'))
  assert.equal(pkg.dependencies['react-router'], undefined)
  assert.equal(pkg.dependencies.recharts, undefined)
})

test('current moon counts and Neptune wind units are correct', () => {
  const facts = read('src/lib/celestial-facts.ts')
  const scaleModal = read('src/components/hud/ScaleSandboxModal.tsx')

  assert.match(facts, /115 Bilinen Uydu/)
  assert.match(facts, /293 Bilinen Uydu/)
  assert.doesNotMatch(scaleModal, /2,100 km\/s/)
  assert.match(scaleModal, /2,000 km\/h/)
})

test('dialogs expose modal semantics', () => {
  for (const path of [
    'src/components/hud/ScaleSandboxModal.tsx',
    'src/components/hud/LandingSiteModal.tsx',
  ]) {
    const source = read(path)
    assert.match(source, /role="dialog"/, path)
    assert.match(source, /aria-modal="true"/, path)
  }
})

test('method, source, and privacy disclosures are available from the HUD', () => {
  const modal = read('src/components/hud/AboutAstrobenderModal.tsx')
  const home = read('src/pages/Home.tsx')

  assert.match(modal, /role="dialog"/)
  assert.match(modal, /aria-modal="true"/)
  assert.match(modal, /CelesTrak/)
  assert.match(modal, /no accounts, ad networks, or behavioral analytics/)
  assert.match(home, /showAboutModal/)
})

test('surface textures no longer rely on partial-mosaic workarounds', () => {
  const planets = read('src/lib/planets.ts')
  assert.doesNotMatch(planets, /missingTextureTone/)
  for (const body of ['europa', 'titania', 'oberon', 'triton', 'pluto']) {
    assert.match(
      planets,
      new RegExp(`id: '${body}'[\\s\\S]*?texture: '[^']+'`),
      body,
    )
  }
})

test('celestial pointer selection flies the engine to the selected body', () => {
  const home = read('src/pages/Home.tsx')
  assert.match(home, /onSelectBody: \(body\) => \{[\s\S]*?engine\.setFocusTarget\(body\)/)
})

test('cinematic narration asset and timeline wiring are present', () => {
  assert.equal(existsSync(`${appRoot}/public/audio/astrobender-sinematik-uzay-turu.mp3`), true)
  assert.equal(existsSync(`${appRoot}/public/audio/astrobender-cinematic-space-tour-en.mp3`), true)
  const home = read('src/pages/Home.tsx')
  const tour = read('src/lib/cinematic-tour.ts')
  assert.match(home, /CINEMATIC_TOUR_AUDIO_PATHS/)
  assert.match(home, /engine\.startCinematicTour\(audio\.duration\)/)
  assert.match(home, /cinematicTourLanguage/)
  assert.match(tour, /CINEMATIC_TOUR_SCRIPT_DURATION_S = 273/)
})

test('light-space theme and off-body target callout are wired', () => {
  const home = read('src/pages/Home.tsx')
  const engine = read('src/lib/globe-engine.ts')
  const callout = read('src/components/hud/TargetBodyCallout.tsx')

  assert.match(home, /data-space-theme=\{theme\}/)
  assert.match(home, /TargetBodyCallout/)
  assert.match(engine, /getBodyScreenAnchor/)
  assert.match(engine, /0xe8f1f6/)
  assert.match(callout, /TARGET LOCK/)
  assert.match(callout, /decodeName/)
})

test('recoverable operational warnings stay in the time-controller information port', () => {
  const home = read('src/pages/Home.tsx')
  const timeController = read('src/components/hud/TimeController.tsx')

  assert.match(home, /const systemNotices: SystemStatusNotice\[\]/)
  assert.match(home, /<TimeController[\s\S]*?clock=\{clock\}[\s\S]*?notices=\{systemNotices\}/)
  assert.doesNotMatch(home, /tleWarningDismissed/)
  assert.match(timeController, /aria-controls="system-status-panel"/)
  assert.match(timeController, /notices\.map/)
  assert.match(timeController, /technicalDetails/)
})

test('the temporary ASTROBENDER transmission animates over the opening 3D globe', () => {
  const home = read('src/pages/Home.tsx')
  const wordmark = read('src/components/OpeningWordmark.tsx')
  const styles = read('src/index.css')

  assert.match(home, /OpeningWordmark/)
  assert.match(home, /status !== 'loading'[\s\S]*?<OpeningWordmark/)
  assert.match(wordmark, /SCRAMBLE_DURATION_MS = 1100/)
  assert.match(wordmark, /VISIBLE_DURATION_MS = 3600/)
  assert.match(wordmark, /EXOLINK_Ω7F2A/)
  assert.match(wordmark, /prefers-reduced-motion/)
  assert.match(styles, /\.opening-wordmark/)
  assert.match(styles, /\.opening-wordmark--leaving/)
  assert.doesNotMatch(styles, /\.intro-splash/)
})

test('known invalid and duplicate textures are removed', () => {
  for (const path of [
    'public/textures/milkyway-4k.jpg',
    'public/textures/milkyway-raw.jpg',
    'public/textures/milkyway.jpg',
    'public/textures/sun.jpg',
    'public/textures/sun.png',
    'public/textures/earth-day.jpg',
    'public/textures/earth-night.jpg',
  ]) {
    assert.equal(existsSync(`${appRoot}/${path}`), false, path)
  }
})

test('body changes clear stale surface pins and keep Earth highlights controlled', () => {
  const home = read('src/pages/Home.tsx')
  const engine = read('src/lib/globe-engine.ts')

  assert.match(
    home,
    /const handleSelectBody[\s\S]*?setSelectedPin\(null\)[\s\S]*?setFocusBody\(body\)/,
  )
  assert.match(engine, /min\(specAmount,\s*0\.35\)/)
  assert.doesNotMatch(engine, /sunSpecColor[\s\S]{0,100}specAmount \* 1\.2/)
})

test('moon atmosphere data is consistent and obsolete visual assets are absent', () => {
  const facts = read('src/lib/celestial-facts.ts')
  const sandbox = read('src/components/hud/ScaleSandboxModal.tsx')

  assert.doesNotMatch(facts, /atmosphere: 'Karbondioksit, Azot'/)
  assert.match(facts, /Çok ince CO₂, Oksijen ve Hidrojen egzosferi/)
  assert.match(facts, /atmosphere: 'Azot \(~%95–98\), Metan \(~%1\.4–5\)'/)
  assert.match(sandbox, /texture: 'sun-map\.jpg'/)
  assert.equal(existsSync(`${appRoot}/public/textures/sun-8k.jpg`), false)
  assert.equal(existsSync(`${appRoot}/src/components/hud/CinematicTitleOverlay.tsx`), false)
})

test('ambient belts are deterministic and explicitly described as schematic', () => {
  const asteroids = read('src/lib/asteroids.ts')
  const layers = read('src/components/hud/LayerPanel.tsx')

  assert.doesNotMatch(asteroids, /Math\.random\(/)
  assert.match(asteroids, /Deterministic schematic Asteroid/)
  assert.match(layers, /Schematic Belts/)
})

test('JPL close approaches use a same-origin server proxy with no client query string', () => {
  const smallBodies = read('src/lib/jpl-small-bodies.ts')
  const vite = read('vite.config.ts')
  const proxy = readRepository('api/jpl-cad.ts')

  // No query string on the client URL: the CDN caches per full URL, so
  // arbitrary parameters would each miss the cache and bill a fresh
  // invocation. The proxy rejects them and hardcodes the upstream query.
  assert.match(smallBodies, /JPL_CAD_API_URL = '\/api\/jpl-cad'/)
  assert.match(proxy, /accepts no query parameters/)
  assert.match(vite, /'\/api\/jpl-cad': path\.resolve\(__dirname, '\.\.\/api\/jpl-cad\.ts'\)/)
  assert.equal(existsSync(`${repositoryRoot}/api/jpl-cad.ts`), true)
})

test('GP refresh uses an allow-listed same-origin proxy and exposes propagation diagnostics', () => {
  const tleHook = read('src/hooks/useTleData.ts')
  const worker = read('src/workers/propagator.worker.ts')
  const home = read('src/pages/Home.tsx')
  const vite = read('vite.config.ts')

  assert.equal(existsSync(`${repositoryRoot}/api/tle.ts`), true)
  assert.doesNotMatch(tleHook, /https:\/\/celestrak\.org/)
  assert.match(tleHook, /TLE_API = '\/api\/tle'/)
  assert.match(tleHook, /\$\{TLE_API\}\?feed=/)
  assert.match(vite, /'\/api\/tle': path\.resolve\(__dirname, '\.\.\/api\/tle\.ts'\)/)
  assert.doesNotMatch(vite, /celestrak\.org/)
  assert.match(worker, /invalidCount/)
  assert.match(worker, /failedCount/)
  assert.match(home, /describeTleFreshness/)
  assert.match(home, /GP epoch/i)
  assert.match(worker, /satrecFromElements/)
  assert.doesNotMatch(worker, /twoline2satrec/)
})
