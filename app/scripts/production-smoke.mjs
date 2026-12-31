const baseUrl = (process.env.ASTROBENDER_BASE_URL ?? 'https://astrobender.kutluhangil.dev').replace(/\/$/, '')
const timeoutMs = 15_000

async function request(path, expectedContentType) {
  const url = `${baseUrl}${path}`
  const response = await fetch(url, {
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  })
  const contentType = response.headers.get('content-type') ?? ''
  if (!response.ok) {
    const location = response.headers.get('location')
    throw new Error(`${url} returned HTTP ${response.status}${location ? ` → ${location}` : ''}`)
  }
  if (!contentType.includes(expectedContentType)) {
    throw new Error(`${url} returned unexpected content-type: ${contentType || 'missing'}`)
  }
  return response
}

const page = await request('/', 'text/html')
const html = await page.text()
if (!html.includes('id="root"')) {
  throw new Error(`${baseUrl}/ did not return the ASTROBENDER application shell`)
}

const health = await request('/api/health', 'application/json')
const payload = await health.json()
if (!['ok', 'degraded'].includes(payload.status) || payload.service !== 'astrobender') {
  throw new Error(`${baseUrl}/api/health returned an invalid health payload: ${JSON.stringify(payload).slice(0, 300)}`)
}
if (payload.status === 'degraded') {
  console.warn(`Upstream degradation reported by ${baseUrl}/api/health: ${JSON.stringify(payload.upstreams)}`)
}

const strictCelestrak = process.env.STRICT_CELESTRAK === '1'
const celestrakDown = payload.upstreams?.celestrak?.state === 'down'

function verifyGpCsv(sourceLabel, gpText) {
  const [header, ...rows] = gpText.trim().split('\n')
  for (const column of ['OBJECT_NAME', 'NORAD_CAT_ID', 'EPOCH', 'MEAN_MOTION', 'BSTAR']) {
    if (!header.split(',').includes(column)) {
      throw new Error(`${sourceLabel} returned an OMM CSV header without ${column}: ${header.slice(0, 180)}`)
    }
  }
  if (rows.length < 1000) {
    throw new Error(`${sourceLabel} returned only ${rows.length} element sets`)
  }
  return rows.length
}

let gpCount = 0
let gpSource = 'live GP proxy'
const gpLiveUrl = `${baseUrl}/api/tle?feed=active`
const gpLive = await fetch(gpLiveUrl, {
  redirect: 'manual',
  signal: AbortSignal.timeout(timeoutMs),
})
if (gpLive.ok && (gpLive.headers.get('content-type') ?? '').includes('text/csv')) {
  gpCount = verifyGpCsv(gpLiveUrl, await gpLive.text())
} else if (!strictCelestrak && (gpLive.status === 502 || gpLive.status === 504)) {
  const reason = celestrakDown
    ? 'upstream degraded'
    : 'upstream rate-limited or unchanged since last download'
  console.warn(
    `Live CelesTrak proxy unavailable (${reason}, HTTP ${gpLive.status}); verifying bundled GP snapshot fallback instead.`,
  )
  const fallback = await request('/data/gp-active.csv', 'text/csv')
  gpCount = verifyGpCsv(`${baseUrl}/data/gp-active.csv`, await fallback.text())
  gpSource = 'bundled GP snapshot fallback'
} else {
  throw new Error(
    `${gpLiveUrl} returned HTTP ${gpLive.status} (${gpLive.headers.get('content-type') ?? 'missing content-type'})`,
  )
}

const cad = await request('/api/jpl-cad', 'application/json')
const cadPayload = await cad.json()
if (typeof cadPayload !== 'object' || cadPayload === null || (!('fields' in cadPayload) && Number(cadPayload.count) !== 0)) {
  throw new Error(`${baseUrl}/api/jpl-cad returned an unexpected payload: ${JSON.stringify(cadPayload).slice(0, 200)}`)
}

const nasa = await request('/api/nasa-feed?feed=exoplanets-count', 'application/json')
const nasaPayload = await nasa.json()
if (!Array.isArray(nasaPayload) || !Number.isFinite(Number(nasaPayload[0]?.confirmed))) {
  throw new Error(`${baseUrl}/api/nasa-feed?feed=exoplanets-count returned an unexpected payload: ${JSON.stringify(nasaPayload).slice(0, 200)}`)
}

console.log(
  `Production smoke passed for ${baseUrl}: app shell, health, ${gpSource} (${gpCount} element sets), JPL CAD, and NASA feed are available.`,
)
