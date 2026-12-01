# Observatory v2 Expansion — 3D NASA Layers, Observer Physics Tools & Deep Links

Date: 2026-11-28

## Goal

Elevate Astrobender's live NASA/JPL datasets from text panels into the interactive 3D Solar System scene, add observer/physics planning tools, close remaining scale-honesty and comet-epoch gaps, and make every view shareable via URL deep links.

## Phases

### Phase 1 — Pure Astronomy/Physics Core & Data Accuracy
1. **67P/Churyumov-Gerasimenko Current Apparition (`orbital-mechanics.ts`, `comets.ts`, `source-governance.ts`)**
   - Replace the 2015 Rosetta apparition elements with the current 2026-11-28 JPL Horizons osculating solution (`DES=67P; CAP`, epoch JD `2461372.5`) re-anchored to J2000, reducing live Horizons drift from `0.351 AU` (8.2%) to `< 0.005 AU`.
2. **Complete Scale Honesty (`scene-scale.ts`, `PlanetInfoCard.tsx`)**
   - Extend `getSizeHonesty` to include the Moon (`0.2727 R⊕`) and classify every body as `'true' | 'shrunk' | 'enlarged'`.
   - Surface an explicit visual-scale notice for enlarged small moons (`phobos`, `deimos`, `styx`, `nix`, `kerberos`, `hydra`) alongside the shrunk Sun.
3. **URL Deep-Link Codec (`src/lib/deep-link.ts`)**
   - Parse and serialize `?body=<id>&t=<ISO>&speed=<n>&sat=<NORAD>&layers=<csv>&lang=<tr|en>&theme=<dark|light>` with strict allowlists and graceful rejection of invalid values.
4. **Solar Eclipse Umbra/Penumbra Geometry (`src/lib/eclipse-shadow.ts`)**
   - Compute real-time lunar shadow axis intersection on Earth's surface (`lat, lon`, `umbraRadiusKm`, `penumbraRadiusKm`, `kind`) and sample the central ground track using `astronomy-engine` and NASA physical radii.
5. **Interplanetary Distance & Hohmann Transfer Calculator (`src/lib/interplanetary-transfer.ts`)**
   - Compute live 3D heliocentric distance, one-way radio light time, Hohmann transfer semi-major axis, transfer duration, required vs. current phase angle, next launch window date, Δv estimates, and compressed 3D scene arc points.
6. **NASA GIBS Daily Satellite Layer Builder (`src/lib/earth-observatory.ts`, `vercel.json`)**
   - Build validated equirectangular texture URLs via NASA Worldview Snapshots API (`https://wvs.earthdata.nasa.gov/api/v1/snapshot`, `Access-Control-Allow-Origin: *`) for `MODIS_Terra_Cloud_Fraction_Day`, `VIIRS_SNPP_Thermal_Anomalies_375m_All`, and `VIIRS_SNPP_CorrectedReflectance_TrueColor`.
   - Allow `https://wvs.earthdata.nasa.gov` in `vercel.json` CSP `img-src` and `connect-src`.
7. **Probe Trajectory & Instantaneous Telemetry Helpers (`src/lib/probe-ephemeris.ts`)**
   - Add `getProbeTrajectoryAu(probeId)` and `getProbeTelemetry(probeId, timeMs)` (heliocentric AU/km, Earth AU/km, light time, and instantaneous heliocentric velocity via centered finite difference on the baked JPL Horizons table).

### Phase 2 — 3D Scene Engine Expansions (`app/src/lib/globe-engine.ts`)
1. **3D Probe Trajectory Arcs + Raycast Picking**: Render 2024–2032 JPL Horizons trajectories per probe anchored to `this.sun.position`, and fire `onSelectProbe` when a probe marker is clicked.
2. **3D Fireballs & JPL CAD Close-Approach Overlay**:
   - `setFireballMarkers(fireballs)`: energy-scaled meteor-entry markers on Earth.
   - `setCloseApproachOverlay(approaches, highlighted)`: 1 LD lunar-distance reference ring + 3D approach markers and highlighted approach vector around Earth.
3. **3D Solar Eclipse Shadow & Ground Track**:
   - `setEclipseShadow(active)`: live umbra/penumbra surface projection + Moon-to-Earth shadow cone + totality/annularity ground track updated with the simulation clock.
4. **3D Hohmann Transfer Arc**:
   - `setTransferArc(from, to)`: Sun-anchored 3D transfer arc between two planets with departure/arrival markers.
5. **Daily NASA GIBS Globe Overlay**:
   - `setGibsLayer(layer, dateIso, callbacks)`: dedicated Earth overlay sphere (`r = 1.018`) loading CORS-enabled NASA WVS daily imagery with explicit disposal and error propagation.

### Phase 3 — Observer & Physics HUD Integration
1. **Polar Satellite Pass Sky Plot (`PassSkyPlot.tsx`, `SatellitePassesCard.tsx`, `satellite-passes.ts`)**: SVG azimuth/elevation radar chart showing each pass track, sunlit/visible arc, horizon/30°/60° rings, and culmination peak.
2. **Interplanetary Hohmann Transfer Panel (`TransferCalculatorPanel.tsx`, lazy-loaded)**: Two-planet picker, live distance & radio delay, Hohmann transfer metrics, next launch window, and "Show in 3D" toggle.
3. **Probe Telemetry Card (`ProbeInfoCard.tsx`)**: Live JPL Horizons distance, speed, one-way light time, status, and coverage window when any 3D probe or mission row is selected.
4. **Existing Panel Upgrades**:
   - `NasaDataPanel.tsx`: Fireballs "Show on globe" + fly-to entry coordinate; Eclipses "Show shadow in 3D" jumping clock to greatest eclipse and enabling umbra/penumbra shadow.
   - `EarthObservatoryPanel.tsx`: Live NASA GIBS 3D globe layer toggle (`Off`, `MODIS Clouds`, `VIIRS Thermal`, `VIIRS True Color`) tied to the imagery date picker.
   - `SmallBodiesPanel.tsx`: 3D LD close-approach overlay toggle + clickable Missions rows opening `ProbeInfoCard` & 3D probe trajectories.
5. **Deep Link Sync & Share Control (`Home.tsx`, `LayerPanel.tsx`)**: Boot hydration for all URL params + shareable link copy action preserving current body, simulation timestamp, speed, and active layers.

### Phase 4 — Unit Tests & Performance Budget
- New test files: `tests/deep-link.test.ts`, `tests/eclipse-shadow.test.ts`, `tests/interplanetary-transfer.test.ts`.
- Extended test files: `tests/comets.test.ts`, `tests/scene-readability.test.ts`, `tests/satellite-passes.test.ts`, `tests/probe-ephemeris.test.ts`, `tests/earth-observatory.test.ts`.
- Register all new tests in `app/package.json`. Keep new HUD panels lazy-loaded to stay within `tests/performance-budget.test.ts`.

### Phase 5 — Verification Gate
- `npm test`, `npm run lint`, `npm run check:sources`, `npm run check:attributions`, `npm run audit:production`, `npm run build`, `npm run test:e2e:chromium`, `npm run test:e2e:pwa`.
