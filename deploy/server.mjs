import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import healthHandler from '../api/health.ts'
import jplCadHandler from '../api/jpl-cad.ts'
import nasaFeedHandler from '../api/nasa-feed.ts'
import tleHandler from '../api/tle.ts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const DEFAULT_DIST_DIR = path.join(REPO_ROOT, 'app', 'dist')

export const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'self'; connect-src 'self' https://eonet.gsfc.nasa.gov https://earthquake.usgs.gov https://services.swpc.noaa.gov https://wvs.earthdata.nasa.gov; font-src 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data: blob: https://epic.gsfc.nasa.gov https://apod.nasa.gov https://wvs.earthdata.nasa.gov; media-src 'self'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; upgrade-insecure-requests",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'X-Frame-Options': 'DENY',
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.csv': 'text/csv; charset=utf-8',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
}

const COMPRESSIBLE_EXTENSIONS = new Set([
  '.html',
  '.js',
  '.mjs',
  '.css',
  '.json',
  '.webmanifest',
  '.svg',
  '.csv',
  '.txt',
])

const DEFAULT_API_HANDLERS = {
  '/api/health': healthHandler,
  '/api/tle': tleHandler,
  '/api/jpl-cad': jplCadHandler,
  '/api/nasa-feed': nasaFeedHandler,
}

function applySecurityHeaders(res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    res.setHeader(key, value)
  }
}

function parseCacheControl(headerValue) {
  if (!headerValue) return { maxAgeSec: 0, swrSec: 0 }
  const sMaxAge = /s-maxage=(\d+)/i.exec(headerValue)
  const maxAge = /max-age=(\d+)/i.exec(headerValue)
  const swr = /stale-while-revalidate=(\d+)/i.exec(headerValue)
  return {
    maxAgeSec: Number(sMaxAge?.[1] ?? maxAge?.[1] ?? 0),
    swrSec: Number(swr?.[1] ?? 0),
  }
}

function staticCacheControl(urlPath) {
  if (urlPath.startsWith('/assets/')) return 'public, max-age=31536000, immutable'
  if (
    urlPath === '/' ||
    urlPath === '/index.html' ||
    urlPath === '/sw.js' ||
    urlPath === '/registerSW.js' ||
    urlPath === '/manifest.webmanifest'
  ) {
    return 'no-cache'
  }
  if (
    urlPath.startsWith('/textures/') ||
    urlPath.startsWith('/audio/') ||
    urlPath.startsWith('/icons/')
  ) {
    return 'public, max-age=86400'
  }
  if (urlPath.startsWith('/data/')) return 'public, max-age=3600'
  return 'public, max-age=300'
}

function clientIp(req) {
  const cfIp = req.headers['cf-connecting-ip']
  if (typeof cfIp === 'string' && cfIp.trim()) return cfIp.trim()
  return req.socket?.remoteAddress ?? 'unknown'
}

function acceptsGzip(req) {
  const encoding = req.headers['accept-encoding']
  return typeof encoding === 'string' && /\bgzip\b/i.test(encoding)
}

function isCompressibleContentType(contentType) {
  return /^(text\/|application\/(json|javascript|manifest\+json)|image\/svg\+xml)/i.test(contentType)
}

function sendPayload(req, res, statusCode, headers, bodyBuffer) {
  if (res.writableEnded || res.destroyed) return
  applySecurityHeaders(res)
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value)
  }
  const contentType = headers['Content-Type'] ?? headers['content-type'] ?? ''
  if (
    req.method !== 'HEAD' &&
    bodyBuffer.length >= 1024 &&
    acceptsGzip(req) &&
    isCompressibleContentType(contentType)
  ) {
    const compressed = gzipSync(bodyBuffer)
    res.setHeader('Content-Encoding', 'gzip')
    res.setHeader('Vary', 'Accept-Encoding')
    res.setHeader('Content-Length', String(compressed.length))
    res.writeHead(statusCode)
    res.end(compressed)
    return
  }
  res.setHeader('Content-Length', String(bodyBuffer.length))
  res.writeHead(statusCode)
  res.end(req.method === 'HEAD' ? undefined : bodyBuffer)
}

async function invokeApiHandler(handler, method, rawUrl) {
  const headers = {}
  let statusCode = 200
  let bodyBuffer = Buffer.alloc(0)
  const response = {
    setHeader(name, value) {
      headers[name] = String(value)
    },
    status(code) {
      statusCode = code
      return response
    },
    json(payload) {
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json; charset=utf-8'
      }
      bodyBuffer = Buffer.from(JSON.stringify(payload), 'utf8')
    },
    send(payload) {
      bodyBuffer = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload), 'utf8')
    },
  }
  await handler({ method, url: rawUrl }, response)
  return { statusCode, headers, bodyBuffer }
}

function resolveStaticPath(distDir, pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }
  if (decoded.includes('\0')) return null
  if (decoded.split(/[/\\]/).includes('..')) return null
  const normalized = path.posix.normalize(decoded)
  if (normalized.includes('..')) return null
  const relative = normalized.replace(/^\/+/, '')
  const candidate = path.resolve(distDir, relative || 'index.html')
  if (candidate !== distDir && !candidate.startsWith(`${distDir}${path.sep}`)) {
    return null
  }
  return candidate
}

function serveStaticFile(req, res, filePath, urlPath) {
  let stats
  try {
    stats = statSync(filePath)
    if (!stats.isFile()) return false
  } catch {
    return false
  }

  const ext = path.extname(filePath).toLowerCase()
  const contentType = MIME_TYPES[ext] ?? 'application/octet-stream'
  const etag = `W/"${stats.size.toString(16)}-${Math.trunc(stats.mtimeMs).toString(16)}"`
  const cacheControl = staticCacheControl(urlPath)

  applySecurityHeaders(res)
  res.setHeader('Content-Type', contentType)
  res.setHeader('Cache-Control', cacheControl)
  res.setHeader('ETag', etag)
  res.setHeader('Accept-Ranges', 'bytes')

  if (req.headers['if-none-match'] === etag && !req.headers.range) {
    res.writeHead(304)
    res.end()
    return true
  }

  const rangeHeader = req.headers.range
  if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
    if (!match || (match[1] === '' && match[2] === '')) {
      res.setHeader('Content-Range', `bytes */${stats.size}`)
      res.writeHead(416)
      res.end()
      return true
    }
    let start
    let end
    if (match[1] === '') {
      const suffixLength = Number(match[2])
      start = Math.max(0, stats.size - suffixLength)
      end = stats.size - 1
    } else {
      start = Number(match[1])
      end = match[2] === '' ? stats.size - 1 : Math.min(Number(match[2]), stats.size - 1)
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stats.size) {
      res.setHeader('Content-Range', `bytes */${stats.size}`)
      res.writeHead(416)
      res.end()
      return true
    }
    res.setHeader('Content-Range', `bytes ${start}-${end}/${stats.size}`)
    res.setHeader('Content-Length', String(end - start + 1))
    res.writeHead(206)
    if (req.method === 'HEAD') {
      res.end()
      return true
    }
    createReadStream(filePath, { start, end }).pipe(res)
    return true
  }

  if (
    req.method !== 'HEAD' &&
    COMPRESSIBLE_EXTENSIONS.has(ext) &&
    stats.size >= 1024 &&
    stats.size <= 16 * 1024 * 1024 &&
    acceptsGzip(req)
  ) {
    const chunks = []
    const stream = createReadStream(filePath)
    stream.on('data', (chunk) => chunks.push(chunk))
    stream.on('error', () => {
      if (!res.headersSent) {
        res.writeHead(500)
        res.end('Internal server error')
      }
    })
    stream.on('end', () => {
      const compressed = gzipSync(Buffer.concat(chunks))
      res.setHeader('Content-Encoding', 'gzip')
      res.setHeader('Vary', 'Accept-Encoding')
      res.setHeader('Content-Length', String(compressed.length))
      res.writeHead(200)
      res.end(compressed)
    })
    return true
  }

  res.setHeader('Content-Length', String(stats.size))
  res.writeHead(200)
  if (req.method === 'HEAD') {
    res.end()
    return true
  }
  createReadStream(filePath).pipe(res)
  return true
}

/**
 * Self-contained production HTTP server for Astrobender. Serves the built SPA
 * from `distDir`, enforces security headers, supports byte-range requests for
 * offline-cached audio, and hosts the allowlisted `/api/*` handlers with
 * in-memory caching, in-flight deduplication, and per-IP rate limiting.
 */
export function createAstrobenderServer({
  distDir = DEFAULT_DIST_DIR,
  apiHandlers = DEFAULT_API_HANDLERS,
  rateLimitMax = 120,
  rateLimitWindowMs = 60_000,
  maxCacheEntries = 64,
} = {}) {
  const resolvedDist = path.resolve(distDir)
  const apiCache = new Map()
  const inFlight = new Map()
  const rateCounters = new Map()

  function checkRateLimit(ip) {
    const now = Date.now()
    const bucket = rateCounters.get(ip)
    if (!bucket || now >= bucket.resetAt) {
      if (rateCounters.size > 2048) {
        for (const [key, entry] of rateCounters) {
          if (now >= entry.resetAt) rateCounters.delete(key)
        }
      }
      rateCounters.set(ip, { count: 1, resetAt: now + rateLimitWindowMs })
      return { allowed: true, retryAfterSec: 0 }
    }
    bucket.count += 1
    if (bucket.count > rateLimitMax) {
      return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) }
    }
    return { allowed: true, retryAfterSec: 0 }
  }

  function putCache(key, entry) {
    if (apiCache.has(key)) apiCache.delete(key)
    apiCache.set(key, entry)
    while (apiCache.size > maxCacheEntries) {
      const oldest = apiCache.keys().next().value
      if (oldest === undefined) break
      apiCache.delete(oldest)
    }
  }

  async function refreshApi(cacheKey, handler, method, rawUrl) {
    let promise = inFlight.get(cacheKey)
    if (!promise) {
      promise = invokeApiHandler(handler, method, rawUrl).finally(() => {
        inFlight.delete(cacheKey)
      })
      inFlight.set(cacheKey, promise)
    }
    const result = await promise
    if (result.statusCode === 200) {
      const { maxAgeSec, swrSec } = parseCacheControl(
        result.headers['Cache-Control'] ?? result.headers['cache-control'],
      )
      if (maxAgeSec > 0) {
        const now = Date.now()
        putCache(cacheKey, {
          ...result,
          freshUntil: now + maxAgeSec * 1000,
          staleUntil: now + (maxAgeSec + swrSec) * 1000,
        })
      }
    }
    return result
  }

  const server = createHttpServer(async (req, res) => {
    const method = req.method ?? 'GET'
    const rawUrl = req.url ?? '/'

    let parsedUrl
    try {
      parsedUrl = new URL(rawUrl, 'http://astrobender.local')
    } catch {
      sendPayload(
        req,
        res,
        400,
        { 'Content-Type': 'application/json; charset=utf-8' },
        Buffer.from(JSON.stringify({ error: 'Malformed request URL' }), 'utf8'),
      )
      return
    }

    const { pathname } = parsedUrl

    if (pathname === '/health') {
      if (method !== 'GET' && method !== 'HEAD') {
        sendPayload(
          req,
          res,
          405,
          { Allow: 'GET, HEAD', 'Content-Type': 'application/json; charset=utf-8' },
          Buffer.from(JSON.stringify({ error: `Method ${method} is not allowed` }), 'utf8'),
        )
        return
      }
      sendPayload(
        req,
        res,
        200,
        { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
        Buffer.from(JSON.stringify({ status: 'ok', service: 'astrobender' }), 'utf8'),
      )
      return
    }

    if (pathname.startsWith('/api/')) {
      const handler = Object.hasOwn(apiHandlers, pathname) ? apiHandlers[pathname] : undefined
      if (!handler) {
        sendPayload(
          req,
          res,
          404,
          { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          Buffer.from(JSON.stringify({ error: `Unknown API route: ${pathname}` }), 'utf8'),
        )
        return
      }

      const rate = checkRateLimit(clientIp(req))
      if (!rate.allowed) {
        sendPayload(
          req,
          res,
          429,
          {
            'Content-Type': 'application/json; charset=utf-8',
            'Retry-After': String(rate.retryAfterSec),
            'Cache-Control': 'no-store',
          },
          Buffer.from(JSON.stringify({ error: 'Rate limit exceeded; retry shortly' }), 'utf8'),
        )
        return
      }

      const cacheKey = `${pathname}${parsedUrl.search}`
      const now = Date.now()
      const cached = method === 'GET' ? apiCache.get(cacheKey) : undefined

      if (cached && now < cached.freshUntil) {
        sendPayload(req, res, cached.statusCode, { ...cached.headers, 'X-Cache': 'HIT' }, cached.bodyBuffer)
        return
      }

      if (cached && now < cached.staleUntil) {
        void refreshApi(cacheKey, handler, 'GET', rawUrl).catch(() => {})
        sendPayload(req, res, cached.statusCode, { ...cached.headers, 'X-Cache': 'STALE' }, cached.bodyBuffer)
        return
      }

      try {
        const result =
          method === 'GET'
            ? await refreshApi(cacheKey, handler, method, rawUrl)
            : await invokeApiHandler(handler, method, rawUrl)
        if (result.statusCode >= 500 && cached) {
          sendPayload(req, res, cached.statusCode, { ...cached.headers, 'X-Cache': 'STALE' }, cached.bodyBuffer)
          return
        }
        sendPayload(req, res, result.statusCode, { ...result.headers, 'X-Cache': 'MISS' }, result.bodyBuffer)
      } catch (error) {
        if (cached) {
          sendPayload(req, res, cached.statusCode, { ...cached.headers, 'X-Cache': 'STALE' }, cached.bodyBuffer)
          return
        }
        const detail = error instanceof Error ? error.message : String(error)
        sendPayload(
          req,
          res,
          500,
          { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          Buffer.from(JSON.stringify({ error: `API handler error: ${detail}` }), 'utf8'),
        )
      }
      return
    }

    if (method !== 'GET' && method !== 'HEAD') {
      sendPayload(
        req,
        res,
        405,
        { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' },
        Buffer.from(`Method ${method} is not allowed`, 'utf8'),
      )
      return
    }

    const staticFile = resolveStaticPath(resolvedDist, pathname)
    if (staticFile === null) {
      sendPayload(
        req,
        res,
        400,
        { 'Content-Type': 'text/plain; charset=utf-8' },
        Buffer.from('Bad path', 'utf8'),
      )
      return
    }

    if (serveStaticFile(req, res, staticFile, pathname)) return

    // Never serve index.html for missing static assets with an explicit extension.
    if (path.extname(pathname) !== '') {
      sendPayload(
        req,
        res,
        404,
        { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
        Buffer.from('Not found', 'utf8'),
      )
      return
    }

    const indexPath = path.join(resolvedDist, 'index.html')
    if (existsSync(indexPath) && serveStaticFile(req, res, indexPath, '/index.html')) return

    sendPayload(
      req,
      res,
      503,
      { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
      Buffer.from('Build output missing', 'utf8'),
    )
  })

  // Keep requestTimeout above the worst-case two-attempt upstream fetch (2×12 s)
  // so slow upstreams return a clean JSON 504 instead of dropping the socket.
  server.requestTimeout = 45_000
  server.headersTimeout = 10_000
  server.keepAliveTimeout = 65_000

  return server
}

const isEntrypoint =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 8080)
  const host = process.env.HOST ?? '0.0.0.0'
  const distDir = process.env.DIST_DIR ?? DEFAULT_DIST_DIR
  const server = createAstrobenderServer({ distDir })

  server.listen(port, host, () => {
    console.log(`Astrobender listening on http://${host}:${port} (dist=${distDir})`)
  })

  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down`)
    server.close(() => process.exit(0))
    server.closeIdleConnections?.()
    setTimeout(() => process.exit(1), 5000).unref()
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}
