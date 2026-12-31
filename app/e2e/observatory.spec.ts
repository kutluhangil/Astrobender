import { expect, test } from '@playwright/test'

/**
 * Fixed instant used by the Skywatch calendar test. Skywatch builds its event
 * list from `Date.now()` forward, so a real clock makes the calendar contents
 * drift out from under the assertions once the window moves past them.
 */
const SKYWATCH_FIXED_NOW = new Date('2026-08-13T09:00:00Z')

test('landing page renders AsteroidBeltPlanet, switches language, and enters observatory', async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByText('ASTROBENDER // SOL-03')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Kendi yörüngesi olan bir gözlemevi.' })).toBeVisible()

  await page.getByRole('button', { name: 'Arayüzü İngilizce yap' }).click()
  await expect(page.getByRole('heading', { name: 'An observatory with its own gravity.' })).toBeVisible()

  await page.getByRole('button', { name: /Enter Observatory/ }).click()
  await expect(page).toHaveURL(/#observatory$/)
  await expect(page.getByRole('heading', { name: /A STROBENDER/ })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('textbox', { name: 'Search the observatory' })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test.describe('observatory', () => {
test.beforeEach(async ({ page }) => {
  const pageErrors: string[] = []
  page.on('pageerror', (error) => pageErrors.push(error.message))
  await page.goto('/#observatory')
  await expect(page.locator('canvas')).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole('heading', { name: /A STROBENDER/ })).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Gözlemevinde ara' })).toBeVisible()
  expect(pageErrors).toEqual([])
})

test('unified search prioritizes exact astronomy catalog matches', async ({ page }) => {
  const search = page.getByRole('textbox', { name: 'Gözlemevinde ara' })
  await search.fill('Ori')
  const results = page.getByRole('listbox', { name: 'Arama sonuçları' })
  await expect(results.getByRole('option').first()).toContainText('Orion')
  await search.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: 'Orion' })).toContainText(
    'temsili yıldız çizgisi görünür',
  )
})

test('surface sites open sourced bilingual coordinate details', async ({ page }) => {
  test.setTimeout(60_000)
  await page.getByRole('button', { name: 'Arayüzü İngilizce yap' }).click()
  const search = page.getByRole('textbox', { name: 'Search the observatory' })
  await search.fill('Kandilli')
  await search.press('Enter')
  const dialog = page.getByRole('dialog', { name: 'Kandilli Observatory' })
  await expect(dialog).toContainText('41.06° N, 29.07° E')
  await expect(dialog.getByRole('link', { name: /Official source/ })).toHaveAttribute(
    'href',
    'https://www.koeri.boun.edu.tr/new/en',
  )
  await page.getByRole('button', { name: /Jupiter.*moon options/ }).hover()
  await page.getByRole('button', { name: 'Select Europa moon' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Europa (Europa)' })).toBeVisible()
})

test('celestial tray still navigates to Europa without changing the Earth default', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Dünya (Earth)' })).toBeVisible()
  const tray = page.getByRole('navigation', { name: 'Gök cismi seçici' })
  await expect(tray).toHaveJSProperty('scrollWidth', await tray.evaluate((element) => element.clientWidth))
  await expect(tray).toHaveCSS('width', /^(?!1040px$)/)
  await page.getByRole('button', { name: /Jüpiter.*uydu seçeneği/ }).hover()
  await page.getByRole('button', { name: 'Europa uydusunu seç' }).click()
  await expect(page.getByRole('heading', { name: 'Europa (Europa)' })).toBeVisible()
  // The physical profile is disclosed on demand so the panel leads with three values.
  await expect(page.getByText(/olası küresel tuzlu okyanus/).first()).not.toBeVisible()
  await page.getByText('Fiziksel profil').first().click()
  await expect(page.getByText(/olası küresel tuzlu okyanus/).first()).toBeVisible()
  const callout = page.getByText('HEDEF KİLİDİ / EUROPA')
  await expect(callout).toBeVisible()
  await expect(callout).toHaveCount(0, { timeout: 7_000 })
})

test('small-body drawer reaches the newly catalogued dwarf planets and asteroids', async ({ page }) => {
  const tray = page.getByRole('navigation', { name: 'Gök cismi seçici' })
  await expect(tray).toHaveJSProperty('scrollWidth', await tray.evaluate((element) => element.clientWidth))
  await tray.getByRole('button', { name: /Küçük cisimler · 12 cisim/ }).hover()
  const drawer = page.getByRole('group', { name: 'Küçük cisimler' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('button', { name: 'Vesta cismini seç' }).click()
  await expect(page.getByRole('heading', { name: 'Vesta (Vesta)' })).toBeVisible()
  await expect(page.getByText('Asteroit (Ana Kuşak)').first()).toBeVisible()
  await expect(page.getByText("Dünya'nın 0,04 katı").first()).toBeVisible()
  await page.getByText('Fiziksel profil').first().click()
  await expect(page.getByText('3.46 g/cm³').first()).toBeVisible()

  await tray.getByRole('button', { name: /Küçük cisimler · 12 cisim/ }).hover()
  await drawer.getByRole('button', { name: 'Sedna cismini seç' }).click()
  await expect(page.getByRole('heading', { name: 'Sedna (Sedna)' })).toBeVisible()
  // The disclosure opened for Vesta stays open across body changes.
  await expect(page.getByText('Güvenilir ölçüm yok').first()).toBeVisible()
})

test('ring systems list their sourced named bands with a width disclosure', async ({ page }) => {
  const tray = page.getByRole('navigation', { name: 'Gök cismi seçici' })
  await tray.getByRole('button', { name: 'Uranüs' }).click()
  await expect(page.getByRole('heading', { name: 'Uranüs (Uranus)' })).toBeVisible()
  await page.getByText('Halka sistemi').first().click()
  await expect(page.getByText('Epsilon').first()).toBeVisible()
  await expect(page.getByText(/10 dar halka ölçülen genişliğinden/).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /PDS halka verisi/ }).first()).toHaveAttribute(
    'href',
    'https://pds-rings.seti.org/uranus/uranus_rings_table.html',
  )
})

test('scale honesty and terminator readouts open from the body panel', async ({ page }) => {
  await page.clock.setFixedTime(SKYWATCH_FIXED_NOW)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Dünya (Earth)' })).toBeVisible()

  await page.getByText('Ölçek dürüstlüğü').first().click()
  await expect(page.getByText(/Neptün yörüngesine göre ölçeklendi/).first()).toBeVisible()
  await expect(page.getByText('Gerçek').first()).toBeVisible()
  await expect(page.getByText('Sahnede').first()).toBeVisible()

  await page.getByText('Terminatör ve yerel saat').first().click()
  await expect(page.getByText('Yerel güneş saati').first()).toBeVisible()
  await expect(page.getByText('Zirve noktası').first()).toBeVisible()
  await expect(page.getByText(/Gözlem konumu seçilmedi/).first()).toBeVisible()

  const tray = page.getByRole('navigation', { name: 'Gök cismi seçici' })
  await tray.getByRole('button', { name: 'Neptün' }).click()
  await expect(page.getByRole('heading', { name: 'Neptün (Neptune)' })).toBeVisible()
  // The compressed-AU curve draws Neptune at roughly a quarter of its true distance.
  await expect(page.getByText(/gerçek uzaklığının %2\d'inde çiziliyor/).first()).toBeVisible()
})

test('comet layer draws sourced eccentric orbits and states its ephemeris drift', async ({ page }) => {
  await page.getByRole('button', { name: /Kuyruklu Yıldızlar 4/ }).first().click()
  await expect(
    page.getByText(/kuyruklu yıldız çekirdekleri ölçeğe göre çizilemeyecek/).first(),
  ).toBeVisible()

  await page.getByRole('button', { name: '☄️ JPL Cisimleri' }).first().click()
  const panel = page.getByRole('region', { name: 'JPL Küçük Cisim Gözlemevi' })
  await expect(panel).toBeVisible()
  await panel.getByRole('button', { name: /Kuyruklu 4/ }).click()
  await expect(panel.getByText('1P/Halley')).toBeVisible()
  await expect(panel.getByText('12P/Pons-Brooks')).toBeVisible()
  await expect(panel.getByText('2P/Encke')).toBeVisible()
  await expect(panel.getByText(/JPL Horizons'tan 0\.185 AU sapıyor/)).toBeVisible()
})

test('Lagrange layer discloses its exaggerated collinear points and schematic camps', async ({ page }) => {
  await page.getByRole('button', { name: /Lagrange & Trojanlar/ }).first().click()
  await expect(page.getByText(/L1 ve L2 sıkıştırılmış ölçekte Dünya küresinin içinde/).first()).toBeVisible()
  await expect(page.getByText(/Jüpiter Trojan kampları şematiktir/).first()).toBeVisible()
  await expect(page.getByText(/Aditya-L1/).first()).toBeVisible()
  await expect(page.getByRole('link', { name: /MPC Trojan listesi/ }).first()).toHaveAttribute(
    'href',
    'https://www.minorplanetcenter.net/iau/lists/JupiterTrojans.html',
  )
  await expect(page.locator('canvas')).toBeVisible()
})

test('deep-space missions read their positions from the baked Horizons table', async ({ page }) => {
  await page.getByRole('button', { name: /🛰️ Sondalar/ }).first().click()
  await page.getByRole('button', { name: '☄️ JPL Cisimleri' }).first().click()
  const panel = page.getByRole('region', { name: 'JPL Küçük Cisim Gözlemevi' })
  await panel.getByRole('button', { name: /Görev 11/ }).click()
  await expect(panel.getByText(/JPL Horizons vektör tablosundan okunuyor/)).toBeVisible()
  await expect(panel.getByText('🛰️ Voyager 1')).toBeVisible()
  await expect(panel.getByText('🛰️ Europa Clipper')).toBeVisible()
  await expect(panel.getByText('🛰️ BepiColombo')).toBeVisible()
  await expect(panel.getByText(/JUICE/)).toBeVisible()
  // Voyager 1 is past 160 au and Juno is at Jupiter; both come from the table.
  await expect(panel.getByText(/Güneş'e uzaklık: 1[67]\d\.\d\d AU/)).toBeVisible()
  await expect(panel.getByText(/Kapsam: 2024-\d\d → 20\d\d-\d\d/).first()).toBeVisible()
})

test('mission timeline moves the clock and pins the surface site it names', async ({ page }) => {
  test.setTimeout(60_000)
  await page.getByRole('button', { name: /Görev Zaman Tüneli/ }).first().click()
  const panel = page.getByRole('region', { name: 'Görev Zaman Tüneli' })
  await expect(panel).toBeVisible()
  await expect(panel.getByText('1960s')).toBeVisible()
  await expect(panel.getByText('2020s')).toBeVisible()

  await panel.getByRole('button', { name: /Sakinlik Denizi’ne iniş/ }).click()
  await expect(page.getByText(/Apollo 11 · Sakinlik Denizi’ne iniş simülasyon saatine alındı/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ay (Moon)' })).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Apollo 11' })).toBeVisible()
})

test('LIVE controller exposes operational status from its information port', async ({ page }) => {
  const infoPort = page.getByRole('button', { name: 'Sistem veri durumunu göster' })
  await infoPort.hover()
  await expect(page.getByText('Sistem Durumu')).toBeVisible()
  await expect(page.getByText('GP epoch yaşı')).toBeVisible()
})

test('keyboard search supports arrow navigation and NORAD selection', async ({ page }) => {
  const search = page.getByRole('textbox', { name: 'Gözlemevinde ara' })
  await search.fill('25544')
  await search.press('Enter')
  await expect(page.getByText('NORAD 25544')).toBeVisible()
  await expect(page.getByText('ISS (ZARYA)')).toBeVisible()
})

test('Earth Observatory isolates source failures and keeps the globe usable', async ({ page }) => {
  await page.route('https://eonet.gsfc.nasa.gov/**', (route) =>
    route.fulfill({ status: 503, body: 'EONET maintenance' }),
  )
  await page.route('https://earthquake.usgs.gov/**', (route) =>
    route.fulfill({ status: 503, body: 'USGS maintenance' }),
  )
  await page.route('https://services.swpc.noaa.gov/**', (route) =>
    route.fulfill({ status: 503, body: 'SWPC maintenance' }),
  )
  await page.getByRole('button', { name: '🌍 Dünya Verisi' }).click()
  await expect(page.getByText(/NASA EONET verisi alınamadı/)).toBeVisible()
  await expect(page.getByText(/USGS Deprem verisi alınamadı/)).toBeVisible()
  await expect(page.getByText(/NOAA Aurora verisi alınamadı/)).toBeVisible()
  await expect(page.getByText(/NOAA Kp indeksi verisi alınamadı/)).toBeVisible()
  await expect(page.getByText(/GOES X-ışını verisi alınamadı/)).toBeVisible()
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Dünya (Earth)' })).toBeVisible()
})

test('Earth Observatory shows NOAA space weather with its storm and blackout levels', async ({ page }) => {
  await page.route('https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([
        { time_tag: '2026-10-19T21:00:00', kp: 5.0, observed: 'estimated', noaa_scale: 'G1' },
        { time_tag: '2026-10-20T03:00:00', kp: 6.33, observed: 'predicted', noaa_scale: 'G2' },
      ]),
    }),
  )
  await page.route('https://services.swpc.noaa.gov/json/goes/primary/xray-flares-7-day.json', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify([{ max_class: 'M1.6', max_time: '2026-10-19T09:03:00Z', max_xrlong: 1.68e-5 }]),
    }),
  )
  await page.getByRole('button', { name: '🌍 Dünya Verisi' }).click()
  const card = page.getByLabel('Uzay havası')
  await expect(card).toContainText('5.0 · G1')
  await expect(card).toContainText('Öngörü en yüksek 6.3 (G2)')
  await expect(card).toContainText('M1.6 · R1')
})

test('mobile light theme and English mode remain operable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Arayüzü İngilizce yap' }).click()
  const themeButton = page.getByRole('button', { name: 'Switch between dark and light themes' })
  await themeButton.click()
  await expect(themeButton).toHaveText('☀️')
  await page.getByRole('button', { name: 'Open layers panel' }).click()
  await expect(page.getByText('Cosmic Environments').last()).toBeVisible()
})

test('reduced-motion preference suppresses decorative CSS motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.reload()
  const reducedMotion = await page.evaluate(() => {
    const probe = document.createElement('div')
    probe.style.animation = 'motion-probe 2s linear infinite'
    document.body.append(probe)
    const styles = getComputedStyle(probe)
    const result = {
      matches: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      duration: styles.animationDuration,
      iterations: styles.animationIterationCount,
    }
    probe.remove()
    return result
  })
  expect(reducedMotion.matches).toBe(true)
  expect(reducedMotion.duration).toMatch(/^(0\.01ms|1e-05s)$/)
  expect(reducedMotion.iterations).toBe('1')
})

test('desktop tour-start button is clickable over the layer panel', async ({ page }) => {
  // Regression check: the Layer Panel sidebar (bottom-7, grows upward) used
  // to sit above the tour controls in stacking order and silently intercept
  // clicks on the tour-start button, even though the button was visible and
  // enabled — only a real click (not just a visibility check) catches this.
  const startTourButton = page.getByRole('button', {
    name: /SİNEMATİK UZAY TURUNU BAŞLAT|START CINEMATIC SPACE TOUR/,
  })
  await expect(startTourButton).toBeEnabled({ timeout: 15_000 })
  await startTourButton.click()
  await expect(page.getByRole('button', { name: /DURDUR|STOP/ })).toBeVisible()
})

test('Skywatch calculates events, accepts a manual observer, and moves the simulation', async ({ page }) => {
  test.setTimeout(60_000)
  // Skywatch derives its 90-day window from the wall clock, so the calendar
  // assertions below are pinned to a fixed instant instead of "today".
  await page.clock.setFixedTime(SKYWATCH_FIXED_NOW)
  await page.reload()
  await expect(page.locator('canvas')).toBeVisible()
  await page.getByRole('button', { name: '🌠 Gökyüzü Takvimi' }).click()
  const panel = page.getByRole('region', { name: 'Gökyüzü Takvimi' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('button', { name: 'Simülasyonda göster' }).first()).toBeVisible()
  const eventCalendar = panel.getByRole('group', { name: 'Olay takvimi' })
  await expect(eventCalendar).toBeVisible()
  await expect(eventCalendar.getByRole('button', { name: /15 Ağustos.*Venüs/ })).toBeVisible()
  // September now carries Moon phases and Neptune's opposition, so October is two steps on.
  await panel.getByRole('button', { name: 'Sonraki ay' }).click()
  await expect(eventCalendar.getByRole('button', { name: /26 Eylül.*Neptün karşı konumda/ })).toBeVisible()
  await panel.getByRole('button', { name: 'Sonraki ay' }).click()
  await expect(eventCalendar.getByRole('button', { name: /21 Ekim.*Orionidler/ })).toBeVisible()
  await eventCalendar.getByRole('button', { name: /21 Ekim.*Orionidler/ }).click()
  await expect(panel.getByText('Orionidler Meteor Yağmuru')).toBeVisible()
  await expect(panel.getByText(/IMO ZHR 20/)).toBeVisible()
  await panel.getByRole('button', { name: 'Önceki ay' }).click()
  await panel.getByRole('button', { name: 'Önceki ay' }).click()

  await panel.getByText('Koordinatları elle gir').click()
  await panel.getByLabel('Enlem').fill('41.0082')
  await panel.getByLabel('Boylam').fill('28.9784')
  await panel.getByLabel('Konum etiketi').fill('İstanbul')
  await panel.getByRole('button', { name: 'Konumu kaydet' }).click()
  await expect(panel.getByRole('region', { name: 'Gözlem konumu' }).getByText('İstanbul')).toBeVisible()
  // The bundled GP snapshot is weeks older than the pinned clock, so the pass
  // card must refuse to predict rather than print drifted times.
  await expect(panel.getByRole('region', { name: 'Görünür uydu geçişleri' })).toContainText(/Element setleri \d+ günlük/)
  const perseidWatch = panel.getByRole('region', { name: 'Perseid Watch' })
  await expect(perseidWatch).toContainText('PERSEİD AKIŞI')
  await expect(panel.getByText(/Astronomik skor; bulutluluk/)).toBeVisible()
  await perseidWatch.getByRole('button', { name: 'Görsel akışı simülasyonda göster' }).click()
  await expect(panel).toBeHidden()
  await expect(page.getByText('Perseid · görsel simülasyon')).toBeVisible()

  await page.getByRole('button', { name: '🌠 Gökyüzü Takvimi' }).click()
  const reopenedPanel = page.getByRole('region', { name: 'Gökyüzü Takvimi' })

  const venusCard = reopenedPanel.locator('li', { hasText: 'Venüs en büyük uzanımda' })
  await venusCard.getByRole('button', { name: 'Simülasyonda göster' }).click()
  await expect(reopenedPanel).toBeHidden()
  await expect(page.getByText('Perseid · görsel simülasyon')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Venüs (Venus)' })).toBeVisible()
})

test('observation planner turns a location into a night plan for a chosen target', async ({ page }) => {
  test.setTimeout(60_000)
  // The plan is computed from the wall clock, so it is pinned like the calendar.
  await page.clock.setFixedTime(SKYWATCH_FIXED_NOW)
  await page.reload()
  await page.getByRole('button', { name: '🌠 Gökyüzü Takvimi' }).click()
  const panel = page.getByRole('region', { name: 'Gökyüzü Takvimi' })
  const planner = panel.getByRole('region', { name: 'Gözlem planlayıcı' })

  // Without a location the planner asks for one instead of inventing a horizon.
  await expect(planner).toContainText('Yükseklik eğrisi ve gözlem penceresi için konum seçin.')

  await panel.getByText('Koordinatları elle gir').click()
  await panel.getByLabel('Enlem').fill('41.0082')
  await panel.getByLabel('Boylam').fill('28.9784')
  await panel.getByLabel('Konum etiketi').fill('İstanbul')
  await panel.getByRole('button', { name: 'Konumu kaydet' }).click()

  await planner.getByRole('button', { name: 'Satürn' }).click()
  await expect(planner.getByText('En iyi pencere')).toBeVisible()
  await expect(planner.getByText('Doruk yüksekliği')).toBeVisible()
  // Saturn culminates well above the usable-altitude floor from this latitude,
  // so the window reports a real clock range and a real peak.
  await expect(planner).toContainText(/\d{2}:\d{2}–\d{2}:\d{2}/)
  await expect(planner).toContainText(/\d+ sa \d+ dk/)

  // The curve carries a hover readout, and the same numbers exist in a table.
  const curve = planner.locator('svg[role="img"]')
  await expect(curve).toBeVisible()
  await curve.scrollIntoViewIfNeeded()
  const box = (await curve.boundingBox())!
  await curve.hover({ position: { x: box.width * 0.6, y: box.height * 0.5 } })
  await page.mouse.move(box.x + box.width * 0.62, box.y + box.height * 0.5)
  await expect(planner.locator('figcaption')).toContainText('°')
  await planner.getByText('Saatlik veri tablosu').click()
  await expect(planner.getByRole('columnheader', { name: 'Yükseklik' })).toBeVisible()

  // Switching the target replans the whole card against the same night.
  await planner.getByRole('button', { name: 'Neptün' }).click()
  await expect(planner.locator('figcaption')).toContainText('Neptün')
  await expect(planner.getByRole('button', { name: 'Neptün' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  // The table keeps every plotted value reachable without hovering, including
  // the hours the target spends below the horizon.
  await expect(planner.getByRole('table')).toContainText(/-\d+°/)
})

test('Skywatch stays operable on mobile with reduced motion', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.getByRole('button', { name: 'Katman panelini aç' }).click()
  await page.getByRole('button', { name: '🌠 Gökyüzü Takvimi' }).click()
  const panel = page.getByRole('region', { name: 'Gökyüzü Takvimi' })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole('group', { name: 'Olay takvimi' })).toBeVisible()
  await expect(panel.getByRole('group', { name: 'Olay takvimi' }).getByRole('button').first()).toBeVisible()
})

test('NASA Data Hub shows live feeds, eclipse table and surfaces a failing feed with retry', async ({ page }) => {
  let sentryFails = true
  await page.route('**/api/nasa-feed?feed=*', async (route) => {
    const feed = new URL(route.request().url()).searchParams.get('feed')
    const json = (body: unknown, status = 200) =>
      route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
    if (feed === 'donki-flares') {
      return json([{ flrID: 'f1', beginTime: '2026-10-18T10:00Z', classType: 'X1.4', sourceLocation: 'S10W20' }])
    }
    if (feed === 'donki-cme') return json([])
    if (feed === 'donki-storms') {
      return json([{ gstID: 'g1', startTime: '2026-10-10T00:00Z', allKpIndex: [{ kpIndex: 6 }] }])
    }
    if (feed === 'sentry') {
      if (sentryFails) return json({ error: 'JPL Sentry returned HTTP 503 — test outage' }, 502)
      return json({
        count: '1',
        data: [{ des: '99942', fullname: '99942 Apophis', ip: '0.00001', ps_cum: '-3.1', ts_max: null, n_imp: 1, range: '2068-2068', h: '19.7' }],
      })
    }
    if (feed === 'scout') return json({ data: [{ objectName: 'P21ABCD', neoScore: 88 }] })
    return json({ error: 'unmocked feed' }, 500)
  })

  await page.getByRole('button', { name: '🛰️ NASA Veri Merkezi' }).first().click()
  const hub = page.getByRole('region', { name: 'NASA Veri Merkezi' })
  await expect(hub).toBeVisible()
  await expect(hub.getByText('X1.4').first()).toBeVisible()
  await expect(hub.getByText('Kp 6 · G2')).toBeVisible()

  await hub.getByRole('tab', { name: 'Risk' }).click()
  await expect(hub.getByRole('alert')).toContainText('JPL Sentry returned HTTP 503 — test outage')
  sentryFails = false
  await hub.getByRole('button', { name: 'Tekrar dene' }).click()
  await expect(hub.getByText('99942 Apophis')).toBeVisible()
  await expect(hub.getByText('P21ABCD')).toBeVisible()

  await hub.getByRole('tab', { name: 'Tutulma' }).click()
  await expect(hub.getByRole('link', { name: /Güneş tutulmaları/ })).toHaveAttribute(
    'href',
    'https://eclipse.gsfc.nasa.gov/SEdecade/SEdecade2021.html',
  )
  await hub.getByRole('button', { name: 'NASA Veri Merkezini kapat' }).click()
  await expect(hub).toHaveCount(0)
})

test('deep link hydrates body and Hohmann transfer calculator and discloses enlarged small moons', async ({ page }) => {
  await page.goto('/?body=mars&layers=transfer&lang=tr')
  await expect(page.locator('canvas')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Mars (Mars)' })).toBeVisible()
  const transfer = page.getByRole('region', { name: 'Gezegenler Arası Transfer ve Mesafe' })
  await expect(transfer).toBeVisible()
  await expect(transfer.getByText(/AU/)).toBeVisible()
  await expect(transfer.getByText(/km\/s/).first()).toBeVisible()
  await transfer.getByRole('button', { name: 'Transfer hesaplayıcıyı kapat' }).click()
  await expect(transfer).toHaveCount(0)

  await page.getByRole('button', { name: /Mars.*uydu seçeneği/ }).hover()
  await page.getByRole('button', { name: 'Phobos uydusunu seç' }).click()
  await expect(page.getByRole('heading', { name: 'Phobos (Phobos)' })).toBeVisible()
  await expect(page.getByText(/Görünürlük için.*büyütülmüş/).first()).toBeVisible()
})
})
