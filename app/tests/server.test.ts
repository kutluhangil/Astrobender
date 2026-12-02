import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { createAstrobenderServer } from '../../deploy/server.mjs'

async function withServer(
  options: Parameters<typeof createAstrobenderServer>[0],
  fn: (baseUrl: string) => Promise<void>,
) {
  const server = createAstrobenderServer(options)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Unexpected server address')
  const baseUrl = `http://127.0.0.1:${address.port}`
  try {
    await fn(baseUrl)
  } finally {
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
}

test('production server serves SPA, security headers, byte ranges, and rejects traversal/missing assets', async () => {
  const tempDist = mkdtempSync(path.join(tmpdir(), 'astrobender-dist-'))
  try {
    mkdirSync(path.join(tempDist, 'assets'), { recursive: true })
    mkdirSync(path.join(tempDist, 'audio'), { recursive: true })
    writeFileSync(path.join(tempDist, 'index.html'), '<!doctype html><div id="root"></div>')
    writeFileSync(path.join(tempDist, 'assets', 'app.js'), 'console.log("ok")')
    writeFileSync(path.join(tempDist, 'audio', 'sample.mp3'), Buffer.from('0123456789abcdefghij'))

    await withServer({ distDir: tempDist, apiHandlers: {} }, async (baseUrl) => {
      const health = await fetch(`${baseUrl}/health`)
      assert.equal(health.status, 200)
      assert.equal(health.headers.get('x-frame-options'), 'DENY')
      assert.match(health.headers.get('content-security-policy') ?? '', /wvs\.earthdata\.nasa\.gov/)
      assert.deepEqual(await health.json(), { status: 'ok', service: 'astrobender' })

      const home = await fetch(`${baseUrl}/?body=mars`)
      assert.equal(home.status, 200)
      assert.equal(home.headers.get('cache-control'), 'no-cache')
      assert.match(await home.text(), /id="root"/)

      const asset = await fetch(`${baseUrl}/assets/app.js`)
      assert.equal(asset.status, 200)
      assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable')

      const missingAsset = await fetch(`${baseUrl}/assets/does-not-exist.js`)
      assert.equal(missingAsset.status, 404)

      const traversal = await fetch(`${baseUrl}/..%2f..%2fetc/passwd`)
      assert.equal(traversal.status, 400)

      const partial = await fetch(`${baseUrl}/audio/sample.mp3`, {
        headers: { Range: 'bytes=4-9' },
      })
      assert.equal(partial.status, 206)
      assert.equal(partial.headers.get('content-range'), 'bytes 4-9/20')
      assert.equal(await partial.text(), '456789')
    })
  } finally {
    rmSync(tempDist, { recursive: true, force: true })
  }
})

test('production server caches API responses and enforces per-IP rate limits', async () => {
  const tempDist = mkdtempSync(path.join(tmpdir(), 'astrobender-dist-'))
  try {
    writeFileSync(path.join(tempDist, 'index.html'), '<!doctype html><div id="root"></div>')
    let calls = 0
    const mockHandler = async (
      _req: { method?: string; url?: string },
      res: {
        setHeader(name: string, value: string): void
        status(code: number): unknown
        json(body: unknown): void
      },
    ) => {
      calls += 1
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=120')
      res.status(200)
      res.json({ count: calls })
    }

    await withServer(
      { distDir: tempDist, apiHandlers: { '/api/test': mockHandler }, rateLimitMax: 2 },
      async (baseUrl) => {
        const first = await fetch(`${baseUrl}/api/test`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        })
        assert.equal(first.status, 200)
        assert.equal(first.headers.get('x-cache'), 'MISS')
        assert.deepEqual(await first.json(), { count: 1 })

        const second = await fetch(`${baseUrl}/api/test`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        })
        assert.equal(second.status, 200)
        assert.equal(second.headers.get('x-cache'), 'HIT')
        assert.deepEqual(await second.json(), { count: 1 })
        assert.equal(calls, 1)

        const limited = await fetch(`${baseUrl}/api/test`, {
          headers: { 'CF-Connecting-IP': '203.0.113.10' },
        })
        assert.equal(limited.status, 429)
        assert.ok(Number(limited.headers.get('retry-after')) >= 1)

        const unknown = await fetch(`${baseUrl}/api/unknown`, {
          headers: { 'CF-Connecting-IP': '203.0.113.11' },
        })
        assert.equal(unknown.status, 404)
      },
    )
  } finally {
    rmSync(tempDist, { recursive: true, force: true })
  }
})

test('production server forwards JSON 504 cleanly on uncached upstream timeouts', async () => {
  const tempDist = mkdtempSync(path.join(tmpdir(), 'astrobender-dist-'))
  try {
    writeFileSync(path.join(tempDist, 'index.html'), '<!doctype html><div id="root"></div>')
    const timeoutHandler = async (
      _req: { method?: string; url?: string },
      res: {
        setHeader(name: string, value: string): void
        status(code: number): unknown
        json(body: unknown): void
      },
    ) => {
      res.status(504)
      res.json({ error: 'NASA APOD request failed after 12000 ms: timeout' })
    }

    await withServer(
      { distDir: tempDist, apiHandlers: { '/api/nasa-feed': timeoutHandler } },
      async (baseUrl) => {
        const res = await fetch(`${baseUrl}/api/nasa-feed?feed=apod`)
        assert.equal(res.status, 504)
        assert.equal(res.headers.get('x-cache'), 'MISS')
        assert.match((await res.json()).error, /12000 ms/)
      },
    )
  } finally {
    rmSync(tempDist, { recursive: true, force: true })
  }
})
