// What the server does to a request and to the report page, as plain functions so they can be tested without a socket.

/** The page's own security policy has `default-src 'none'`, which also forbids fetch and the event stream; allow this server only. */
const CSP_FROM = "default-src 'none';"
const CSP_TO = "default-src 'none'; connect-src 'self';"

/**
 * The browser side of the buttons and live updates. Runs before the report's own script and gives it what Electron's
 * preload script gives the desktop app: `window.shipwatch` (what the buttons call) and the live updates (the server
 * sends `{m, a}` and this calls `window.shipwatchLive[m](...a)`, the same entry points the app drives).
 */
const bridgeScript = (allowActions: boolean): string => `
(function () {
  var post = function (path, body) {
    return fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Shipwatch': '1' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json() })
  }
  // Merge and Close ask first (the server describes what will happen), then repeat the request with the answer.
  var act = function (path) {
    return function (repo, number) {
      return post(path, { repo: repo, number: number }).then(function (first) {
        if (!first.ask) return first
        if (!window.confirm(first.ask.title + '\\n\\n' + first.ask.detail)) return { ok: false, message: 'Cancelled.' }
        return post(path, { repo: repo, number: number, confirmed: true })
      })
    }
  }
  var bridge = { fetchNow: function () { return post('/api/fetch-now') } }
  ${allowActions ? "bridge.mergePr = act('/api/merge'); bridge.closePr = act('/api/close')" : ''}
  window.shipwatch = bridge
  if (!window.EventSource) return
  var source = new EventSource('/events')
  source.onmessage = function (e) {
    try {
      var msg = JSON.parse(e.data)
      var live = window.shipwatchLive
      if (live && typeof live[msg.m] === 'function') live[msg.m].apply(live, msg.a)
    } catch (err) { /* a bad message is skipped */ }
  }
})()
`

/** The report page as the server hands it out: the page's own policy loosened for this server, and the bridge ahead of its script. */
export const servePage = (html: string, allowActions: boolean): string => {
  const withPolicy = html.replace(CSP_FROM, CSP_TO)
  const marker = '<script>window.SHIPWATCH_DATA='
  const at = withPolicy.indexOf(marker)
  const script = `<script>${bridgeScript(allowActions)}</script><a href="/board" style="position:fixed;right:12px;bottom:12px;z-index:9;padding:6px 12px;border-radius:16px;background:#161b22;color:#58a6ff;border:1px solid #30363d;font:13px system-ui,sans-serif;text-decoration:none">Agent Board</a>`
  return at < 0 ? withPolicy.replace('</body>', `${script}</body>`) : `${withPolicy.slice(0, at)}${script}${withPolicy.slice(at)}`
}

/** One message on the event stream. */
export const eventLine = (method: string, args: readonly unknown[]): string => `data: ${JSON.stringify({ m: method, a: args })}\n\n`

export type Verdict = { ok: true } | { ok: false; status: number; message: string }

/**
 * Whether a request that changes something may go ahead. The server is reached from the tailnet through
 * `tailscale serve`, but a web page open in the same browser could still try to post to it, so a request must carry
 * the header only this page sends (a cross-site page cannot add it without a permission check the server refuses)
 * and, when the browser says where it came from, that must be this server's own address.
 */
export const checkWrite = (req: { method: string; header: (name: string) => string | undefined }): Verdict => {
  if (req.method !== 'POST') return { ok: false, status: 405, message: 'POST only.' }
  if (req.header('x-shipwatch') !== '1') return { ok: false, status: 403, message: 'Missing the Shipwatch header.' }
  const origin = req.header('origin')
  if (origin !== undefined) {
    let host: string
    try {
      host = new URL(origin).host
    } catch {
      return { ok: false, status: 403, message: 'Bad origin.' }
    }
    const own = [req.header('x-forwarded-host'), req.header('host')].filter((h): h is string => !!h)
    if (!own.includes(host)) return { ok: false, status: 403, message: 'This request came from another site.' }
  }
  return { ok: true }
}
