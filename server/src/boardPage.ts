// The Board tab: one HTML page (no libraries), its web app manifest and a small service worker so it installs as a PWA.
// The page acts as Kaleb. Everything the board holds is put on the page with textContent, never as markup.

export const BOARD_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'"

export const manifest = JSON.stringify({
  name: 'Shipwatch Agent Board',
  short_name: 'Agent Board',
  start_url: '/board',
  scope: '/board',
  display: 'standalone',
  background_color: '#0d1117',
  theme_color: '#0d1117',
  icons: [{ src: '/board/icon.png', sizes: '512x512', type: 'image/png', purpose: 'any' }],
})

/** Shell only: the page is cached for a flaky connection, and the API is never cached. */
export const serviceWorker = `
const CACHE = 'agent-board-v1'
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/board'])).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.pathname !== '/board') return
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('/board', copy)); return r }).catch(() => caches.match('/board')))
})
`

export const boardPage = (): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Agent Board</title>
<link rel="manifest" href="/board/manifest.webmanifest"><link rel="icon" href="/board/icon.png"><meta name="theme-color" content="#0d1117">
<style>
:root{--bg:#0d1117;--panel:#161b22;--line:#30363d;--text:#e6edf3;--dim:#8b949e;--amber:#d29922;--red:#f85149;--green:#3fb950;--blue:#58a6ff}
@media (prefers-color-scheme:light){:root{--bg:#fff;--panel:#f6f8fa;--line:#d0d7de;--text:#1f2328;--dim:#59636e;--amber:#9a6700;--red:#cf222e;--green:#1a7f37;--blue:#0969da}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--text);font:14px/1.45 system-ui,sans-serif}
header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;border-bottom:1px solid var(--line)}
header h1{font-size:16px;margin:0 8px 0 0}a{color:var(--blue)}
select,input,textarea,button{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:6px;padding:5px 8px;font:inherit}
button{cursor:pointer}button.primary{border-color:var(--blue)}
main{padding:12px 16px;display:grid;gap:16px}
.lane h2{font-size:14px;margin:0 0 6px}.lane h2 small{color:var(--dim);font-weight:400}
.cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px}
@media(max-width:760px){.cols{grid-template-columns:1fr}}
.col{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:6px;min-height:48px}
.col h3{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim);margin:2px 4px 6px}
.card{border:1px solid var(--line);border-left:4px solid var(--line);border-radius:6px;padding:6px 8px;margin-bottom:6px;background:var(--bg);cursor:pointer}
.card.amber{border-left-color:var(--amber);background:color-mix(in srgb,var(--amber) 14%,var(--bg))}
.card.stalled{border-left-color:var(--red)}
.meta{color:var(--dim);font-size:12px}.tag{font-size:11px;border:1px solid var(--line);border-radius:10px;padding:0 6px;margin-right:4px}
.tag.k{border-color:var(--amber);color:var(--amber)}
dialog{background:var(--panel);color:var(--text);border:1px solid var(--line);border-radius:10px;max-width:640px;width:calc(100% - 32px)}
dialog::backdrop{background:#0008}pre{white-space:pre-wrap;margin:2px 0}.row{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}
.msg{border-top:1px solid var(--line);padding:4px 0}
#err{color:var(--red)}
</style></head><body>
<header><h1>Agent Board</h1><a href="/">Dashboard</a>
<select id="fAgent"><option value="">All agents</option></select>
<label><input type="checkbox" id="fNeeds"> Needs Kaleb</label>
<span style="flex:1"></span><span id="err"></span>
<button id="addLane">+ Lane</button><button id="addCard" class="primary">+ Card</button></header>
<main id="board"></main>
<dialog id="dlg"></dialog>
<script>
(function(){
var S={lanes:[],cards:[],messages:[],sessions:[],events:[]}
var NAMES={todo:'To do',doing:'Doing',review:'Review',done:'Done'}
var $=function(i){return document.getElementById(i)}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e}
function post(tool,body){return fetch('/api/board/ui/'+tool,{method:'POST',headers:{'Content-Type':'application/json','X-Shipwatch':'1'},body:JSON.stringify(body||{})}).then(function(r){return r.json()})}
function say(m){$('err').textContent=m||''}
function act(tool,body){return post(tool,body).then(function(r){if(!r.ok)say(r.message);else say('');return load()})}
function load(){return fetch('/api/board/ui/state',{method:'POST',headers:{'Content-Type':'application/json','X-Shipwatch':'1'},body:'{}'}).then(function(r){return r.json()}).then(function(r){if(r.ok){S=r.state;draw()}}).catch(function(){say('Offline')})}
function laneOf(c){return S.lanes.find(function(l){return l.id===c.laneId})}
function visible(c){var a=$('fAgent').value;if(a&&c.assignedAgent!==a)return false;if($('fNeeds').checked&&!c.needsKaleb)return false;return true}
function draw(){
  var sel=$('fAgent'),cur=sel.value,agents=[];S.cards.forEach(function(c){if(c.assignedAgent&&agents.indexOf(c.assignedAgent)<0)agents.push(c.assignedAgent)})
  sel.textContent='';sel.appendChild(new Option('All agents',''));agents.forEach(function(a){sel.appendChild(new Option(a,a))});sel.value=agents.indexOf(cur)<0?'':cur
  var b=$('board');b.textContent=''
  if(!S.lanes.length)b.appendChild(el('p','meta','No lanes yet. Add one per repo with + Lane.'))
  S.lanes.forEach(function(l){
    var box=el('section','lane'),h=el('h2',null,l.name+' ');h.appendChild(el('small',null,l.repo));box.appendChild(h)
    var cols=el('div','cols')
    ;['todo','doing','review','done'].forEach(function(s){
      var col=el('div','col');col.appendChild(el('h3',null,NAMES[s]))
      S.cards.filter(function(c){return c.laneId===l.id&&c.status===s&&visible(c)}).forEach(function(c){
        var d=el('div','card'+(c.needsKaleb?' amber':'')+(c.stalled?' stalled':''));d.appendChild(el('div',null,c.title))
        var m=el('div','meta');if(c.fromKaleb){m.appendChild(el('span','tag k','From Kaleb'))}
        if(c.needsKaleb)m.appendChild(el('span','tag k','Needs Kaleb'));if(c.stalled)m.appendChild(el('span','tag','Stalled'))
        m.appendChild(document.createTextNode(c.assignedAgent||'unassigned'));d.appendChild(m);d.onclick=function(){open(c.id)};col.appendChild(d)})
      cols.appendChild(col)})
    box.appendChild(cols);b.appendChild(box)})
}
function open(id){
  var c=S.cards.find(function(x){return x.id===id});if(!c)return;var d=$('dlg');d.textContent=''
  var l=laneOf(c);d.appendChild(el('h2',null,c.title));d.appendChild(el('div','meta',(l?l.name:'')+' · '+c.status+' · opened by '+c.openedBy+' · '+(c.assignedAgent||'unassigned')))
  if(c.body)d.appendChild(el('pre',null,c.body))
  if(c.handoff){var h=el('div');h.appendChild(el('h3',null,'Handoff'));[['What was done',c.handoff.done],['Instructions Kaleb gave directly',c.handoff.instructions],['What is left',c.handoff.left],['Links',c.handoff.links]].forEach(function(p){h.appendChild(el('strong',null,p[0]));h.appendChild(el('pre',null,p[1]||'-'))});d.appendChild(h)}
  d.appendChild(el('h3',null,'Thread'));S.messages.filter(function(m){return m.cardId===id}).forEach(function(m){var e=el('div','msg');e.appendChild(el('div','meta',m.author+(m.direct?' (direct)':'')+' · '+new Date(m.createdAt).toLocaleString()));e.appendChild(el('pre',null,m.body));d.appendChild(e)})
  d.appendChild(el('h3',null,'Activity'));S.events.filter(function(e){return e.cardId===id}).forEach(function(e){d.appendChild(el('div','meta',new Date(e.at).toLocaleString()+' · '+e.actor+' · '+e.kind))})
  var t=el('textarea');t.rows=3;t.style.width='100%';t.placeholder='Note on this card';d.appendChild(t)
  var r=el('div','row')
  function btn(txt,fn,cls){var x=el('button',cls,txt);x.onclick=fn;r.appendChild(x)}
  btn('Add note',function(){if(t.value.trim())act('comment',{id:id,body:t.value}).then(function(){open(id)})})
  btn('Message worker (logged)',function(){if(t.value.trim())act('direct',{id:id,body:t.value}).then(function(){open(id)})})
  btn(c.needsKaleb?'Clear needs-Kaleb':'Mark needs-Kaleb',function(){act('needs_kaleb',{id:id,needs:!c.needsKaleb}).then(function(){open(id)})})
  ;['todo','doing','review'].forEach(function(s){if(s!==c.status)btn('Move to '+NAMES[s],function(){act('move',{id:id,status:s}).then(function(){d.close()})})})
  if(c.status!=='done')btn('Close (done)',function(){if(confirm('Mark this card done?'))act('close',{id:id}).then(function(){d.close()})},'primary')
  btn('Close window',function(){d.close()});d.appendChild(r);if(!d.open)d.showModal()
}
$('addLane').onclick=function(){var repo=prompt('Repo for the new lane (owner/name or name)');if(!repo)return;var n=prompt('Display name',repo);act('create_lane',{repo:repo,name:n||repo})}
$('addCard').onclick=function(){if(!S.lanes.length){say('Add a lane first.');return}
  var names=S.lanes.map(function(l,i){return (i+1)+') '+l.name}).join('\\n');var n=prompt('Lane number\\n'+names,'1');var l=S.lanes[(parseInt(n,10)||0)-1];if(!l)return
  var t=prompt('Card title');if(!t)return;var body=prompt('Details (optional)')||'';act('create_card',{laneId:l.id,title:t,body:body})}
$('fAgent').onchange=draw;$('fNeeds').onchange=draw
load();setInterval(load,10000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/board/sw.js',{scope:'/board'}).catch(function(){})
})()
</script></body></html>`
