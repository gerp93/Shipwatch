import assert from 'node:assert/strict'
import { mkdtemp } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { createService, realDeps } from './service'
import type { ServiceDeps } from './service'
import { readSettings } from './settings'
import type { ServerSettings } from './settings'
import { checkWrite, eventLine, servePage } from './web'

test('settings: loopback only, sensible defaults, bad values refused with a plain message', () => {
  const s = readSettings({})
  assert.equal(s.host, '127.0.0.1')
  assert.equal(s.port, 8780)
  assert.equal(s.dataDir, '/var/lib/shipwatch')
  assert.equal(s.allowActions, false)
  assert.equal(readSettings({ SHIPWATCH_ALLOW_ACTIONS: '1' }).allowActions, true)
  assert.equal(readSettings({ SHIPWATCH_HOST: '::1' }).host, '::1')
  assert.throws(() => readSettings({ SHIPWATCH_HOST: '0.0.0.0' }), /loopback/)
  assert.doesNotThrow(() => readSettings({ SHIPWATCH_HOST: '0.0.0.0', SHIPWATCH_ALLOW_NON_LOOPBACK: '1' }))
  assert.throws(() => readSettings({ SHIPWATCH_PORT: '80' }), /1024/)
  assert.throws(() => readSettings({ SHIPWATCH_PORT: 'abc' }), /1024/)
})

const REPORT =
  '<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'; img-src data:"></head>' +
  '<body><div id="app"></div><script>window.SHIPWATCH_DATA={}</script><script>/* client */</script></body></html>'

test('the served page lets the page reach this server only, and the bridge comes before the report script', () => {
  const page = servePage(REPORT, false)
  assert.match(page, /default-src 'none'; connect-src 'self';/)
  assert.ok(page.indexOf('window.shipwatch = bridge') < page.indexOf('window.SHIPWATCH_DATA'))
  assert.ok(!page.includes('bridge.mergePr ='), 'no Merge or Close without the setting')
  const withActions = servePage(REPORT, true)
  assert.ok(withActions.includes("bridge.mergePr = act('/api/merge')"))
  assert.ok(withActions.includes("bridge.closePr = act('/api/close')"))
})

test('events are one JSON message each', () => {
  assert.equal(eventLine('setApi', [{ a: 1 }]), 'data: {"m":"setApi","a":[{"a":1}]}\n\n')
})

const req = (method: string, headers: Record<string, string>) => ({ method, header: (n: string) => headers[n] })

test('a change needs POST, the page header, and (when the browser says) this server as its origin', () => {
  assert.deepEqual(checkWrite(req('GET', {})), { ok: false, status: 405, message: 'POST only.' })
  assert.equal(checkWrite(req('POST', {})).ok, false)
  assert.equal(checkWrite(req('POST', { 'x-shipwatch': '1' })).ok, true)
  assert.equal(checkWrite(req('POST', { 'x-shipwatch': '1', origin: 'https://holocron.example.ts.net:8780', host: 'holocron.example.ts.net:8780' })).ok, true)
  assert.equal(
    checkWrite(req('POST', { 'x-shipwatch': '1', origin: 'https://holocron.example.ts.net:8780', host: '127.0.0.1:8780', 'x-forwarded-host': 'holocron.example.ts.net:8780' })).ok,
    true,
  )
  assert.equal(checkWrite(req('POST', { 'x-shipwatch': '1', origin: 'https://evil.example', host: 'holocron.example.ts.net:8780' })).ok, false)
  assert.equal(checkWrite(req('POST', { 'x-shipwatch': '1', origin: 'not a url' })).ok, false)
})

const stubs = (over: Partial<ServiceDeps> = {}): ServiceDeps => ({
  ...realDeps({}),
  timers: false,
  collectDashboard: async () => ({ owner: 'octo', repos: [], access: { source: 'token', token: 't' } }),
  collectStats: async (_deps, _read, start) => ({ stats: start, error: null }) as Awaited<ReturnType<ServiceDeps['collectStats']>>,
  ...over,
})

async function started(settingsOver: Partial<ServerSettings> = {}, depsOver: Partial<ServiceDeps> = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'shipwatch-server-'))
  const service = createService({ dataDir, host: '127.0.0.1', port: 0, assetsDir: dataDir, allowActions: false, boardToken: '', boardStallMs: 30 * 60_000, ...settingsOver }, stubs(depsOver))
  await new Promise<void>(resolve => service.server.listen(0, '127.0.0.1', resolve))
  const base = `http://127.0.0.1:${(service.server.address() as AddressInfo).port}`
  return { service, base }
}

const post = (url: string, body: unknown, headers: Record<string, string> = { 'X-Shipwatch': '1' }) =>
  fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })

test('the server answers health, shows the report after the first read, and refuses unknown paths', async () => {
  const { service, base } = await started()
  try {
    assert.equal((await fetch(`${base}/healthz`)).status, 200)
    assert.equal((await fetch(`${base}/nope`)).status, 404)
    assert.match(await (await fetch(base)).text(), /refresh/, 'before the first read the page reloads itself')
    await service.refresh()
    const page = await fetch(base)
    assert.equal(page.status, 200)
    assert.equal(page.headers.get('x-frame-options'), 'DENY')
    const html = await page.text()
    assert.match(html, /octo - Shipwatch/)
    assert.match(html, /connect-src 'self'/)
  } finally {
    service.stop()
  }
})

test('a failed first read shows why instead of a blank page', async () => {
  const { service, base } = await started(
    {},
    {
      collectDashboard: async () => {
        throw new Error('Bad credentials')
      },
    },
  )
  try {
    await service.refresh()
    assert.match(await (await fetch(base)).text(), /Bad credentials/)
  } finally {
    service.stop()
  }
})

test('changes are refused without the header or from another site, and fetch-now works with it', async () => {
  const { service, base } = await started()
  try {
    assert.equal((await post(`${base}/api/fetch-now`, {}, {})).status, 403)
    assert.equal((await post(`${base}/api/fetch-now`, {}, { 'X-Shipwatch': '1', Origin: 'https://evil.example' })).status, 403)
    assert.equal((await fetch(`${base}/api/fetch-now`)).status, 405)
    const ok = await post(`${base}/api/fetch-now`, {})
    assert.equal(ok.status, 200)
    assert.equal(((await ok.json()) as { ok: boolean }).ok, true)
  } finally {
    service.stop()
  }
})

test('merge and close are off by default', async () => {
  const { service, base } = await started()
  try {
    await service.refresh()
    const r = await post(`${base}/api/merge`, { repo: 'a', number: 1 })
    assert.equal(r.status, 403)
    assert.match(((await r.json()) as { message: string }).message, /turned off/)
  } finally {
    service.stop()
  }
})

test('merge asks first, then does it only when the page repeats the request as confirmed', async () => {
  let merged = 0
  const mergeFromReport: ServiceDeps['mergeFromReport'] = async (d, repo, number) => {
    const ok = await d.confirm({ title: `Merge ${String(repo)}#${String(number)}?`, detail: 'x', action: 'Merge' })
    if (!ok) return { ok: false, message: 'Cancelled.', changed: false }
    merged++
    return { ok: true, message: 'Merged.', changed: false }
  }
  const { service, base } = await started({ allowActions: true }, { mergeFromReport })
  try {
    await service.refresh()
    const first = (await (await post(`${base}/api/merge`, { repo: 'a', number: 1 })).json()) as { ok: boolean; ask?: { title: string } }
    assert.equal(first.ok, false)
    assert.equal(first.ask?.title, 'Merge a#1?')
    assert.equal(merged, 0)
    const second = (await (await post(`${base}/api/merge`, { repo: 'a', number: 1, confirmed: true })).json()) as { ok: boolean; message: string }
    assert.deepEqual(second, { ok: true, message: 'Merged.' })
    assert.equal(merged, 1)
  } finally {
    service.stop()
  }
})

test('open pages get live updates over the event stream', async () => {
  const { service, base } = await started()
  try {
    const res = await fetch(`${base}/events`)
    assert.equal(res.headers.get('content-type'), 'text/event-stream')
    const reader = res.body!.getReader()
    await reader.read() // ": connected"
    await service.refresh()
    const text = new TextDecoder().decode((await reader.read()).value)
    assert.match(text, /^data: \{"m":"set/)
    await reader.cancel()
  } finally {
    service.stop()
  }
})
