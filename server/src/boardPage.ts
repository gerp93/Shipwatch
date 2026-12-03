// The Board tab: one HTML page (no libraries), its web app manifest and a small service worker so it installs as a PWA.
// The page acts as the owner (named by SHIPWATCH_BOARD_OWNER_NAME). Everything the board holds is put on the page with textContent, never as markup.

export const BOARD_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'none'"

export const manifest = JSON.stringify({
  id: '/board',
  name: 'Shipwatch Agent Board',
  short_name: 'Agent Board',
  start_url: '/board',
  scope: '/board',
  display: 'standalone',
  background_color: '#0d1117',
  theme_color: '#0d1117',
  icons: [
    { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
})

/** Served from the site root (/board-sw.js) so its reach over /board needs no special header from a proxy. Shell only: the page is cached for a flaky connection, and the API is never cached. */
export const serviceWorker = `
const CACHE = 'agent-board-v2'
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/board'])).then(() => self.skipWaiting())))
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.pathname !== '/board') return
  e.respondWith(fetch(e.request).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put('/board', copy)); return r }).catch(() => caches.match('/board')))
})
`

export const boardPage = (): string => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Agent Board</title>
<link rel="manifest" href="/board/manifest.webmanifest"><link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png"><meta name="theme-color" content="#0d1117">
<meta name="apple-mobile-web-app-capable" content="yes"><meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="Agent Board">
<style>
:root{--bg:#fff;--fg:#1f2328;--dim:#656d76;--line:#d0d7de;--card:#f6f8fa;--accent:#0969da;--fail:#cf222e;--amber:#9a6700;--ok:#1a7f37}
@media (prefers-color-scheme:dark){:root{--bg:#0d1117;--fg:#e6edf3;--dim:#8d96a0;--line:#30363d;--card:#161b22;--accent:#58a6ff;--fail:#f85149;--amber:#d29922;--ok:#3fb950}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 system-ui,sans-serif;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)}
#app{max-width:1100px;margin:0 auto;padding:16px}
a{color:var(--accent);text-decoration:none}a:hover{text-decoration:underline}
h1{font-size:20px;margin:0}h2,h3{margin:0}
.dim{color:var(--dim)}
.tabs{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;margin:12px 0 14px;border-bottom:1px solid var(--line)}
.tab{text-align:center;padding:10px 12px;color:var(--dim);border-bottom:3px solid transparent;margin-bottom:-1px;text-decoration:none!important}
.tab.on{color:var(--fg);border-bottom-color:var(--accent);font-weight:600}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:0 0 16px}
.bar .grow{flex:1}
button,select,input,textarea{font:inherit;color:var(--fg);background:var(--card);border:1px solid var(--line);border-radius:6px;padding:7px 10px;min-height:36px}
button{cursor:pointer}button:hover{border-color:var(--accent)}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button.danger{color:var(--fail)}button.danger:hover{border-color:var(--fail)}
button.ghost{background:none}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.chip{border-radius:999px;padding:6px 12px}.chip[aria-pressed=true]{border-color:var(--amber);color:var(--amber);background:color-mix(in srgb,var(--amber) 12%,var(--bg))}
.lane{margin:0 0 22px}
.lane>header{display:flex;align-items:baseline;gap:8px;margin:0 0 8px}
.lane>header h2{font-size:16px}.lane>header .repo{color:var(--dim);font-size:12px}
.lane>header .grow{flex:1}
.cols{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.col{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:8px;min-height:72px}
.col>h3{font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim);margin:2px 4px 8px;display:flex;justify-content:space-between}
.empty{color:var(--dim);font-size:12px;text-align:center;padding:10px 4px;border:1px dashed var(--line);border-radius:6px}
.card{display:block;width:100%;text-align:left;border:1px solid var(--line);border-left:4px solid var(--line);border-radius:6px;padding:8px 10px;margin:0 0 8px;background:var(--bg);cursor:pointer}
.card:hover{border-color:var(--accent)}
.card.amber{border-left-color:var(--amber);background:color-mix(in srgb,var(--amber) 12%,var(--bg))}
.card.stalled{border-left-color:var(--fail)}
.card .t{font-weight:600;overflow-wrap:anywhere}
.meta{color:var(--dim);font-size:12px;margin-top:4px;display:flex;flex-wrap:wrap;gap:4px 6px;align-items:center}
.tag{font-size:11px;border:1px solid var(--line);border-radius:999px;padding:0 7px}
.tag.amber{border-color:var(--amber);color:var(--amber)}.tag.red{border-color:var(--fail);color:var(--fail)}
.hint{padding:32px 16px;text-align:center;border:1px dashed var(--line);border-radius:8px;color:var(--dim)}
#msg{color:var(--fail);min-height:20px;margin:0 0 6px}
dialog{background:var(--bg);color:var(--fg);border:1px solid var(--line);border-radius:12px;padding:0;width:min(640px,calc(100% - 24px));max-height:calc(100dvh - 24px)}
dialog::backdrop{background:#0009}
.dlg{padding:16px;display:grid;gap:12px}
.dlg h2{font-size:18px;overflow-wrap:anywhere}
.dlg label{display:grid;gap:4px;font-weight:600;font-size:13px}.dlg label span{font-weight:400;color:var(--dim)}
.dlg input,.dlg textarea,.dlg select{width:100%;font-weight:400}
.actions{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end}
.actions .grow{flex:1}
pre{white-space:pre-wrap;margin:2px 0;font:inherit;overflow-wrap:anywhere}
.sec{border-top:1px solid var(--line);padding-top:10px}.sec h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim);margin:0 0 6px}
.item{padding:6px 0;border-top:1px solid var(--line)}.item:first-of-type{border-top:0}
.err{color:var(--fail);font-size:13px;min-height:18px}
@media(max-width:820px){
  #app{padding:12px}
  .cols{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;gap:8px;margin:0 -12px;padding:0 12px 6px}
  .col{flex:0 0 82%;scroll-snap-align:start}
  .bar>*{flex:1 1 auto}.bar .grow{display:none}
  button,select,input,textarea{min-height:44px}
  dialog{width:100%;max-width:none;margin:auto 0 0;border-radius:14px 14px 0 0}
}
@media(prefers-reduced-motion:no-preference){.card,button{transition:border-color .12s}}
</style></head><body><div id="app">
<h1>Shipwatch</h1>
<nav class="tabs" aria-label="Pages"><a class="tab" href="/">Dashboard</a><a class="tab on" href="/board" aria-current="page">Agent Board</a></nav>
<div class="bar">
<button id="fNeeds" class="chip" aria-pressed="false">Needs owner</button>
<label class="dim"><span class="sr" hidden>Agent</span><select id="fAgent" aria-label="Filter by agent"><option value="">All agents</option></select></label>
<span class="grow"></span>
<button id="addLane">New lane</button><button id="addCard" class="primary">New card</button></div>
<div id="msg" role="status" aria-live="polite"></div>
<main id="board"></main>
</div>
<dialog id="dlg" aria-labelledby="dlgTitle"></dialog>
<script>
(function(){
var S={lanes:[],cards:[],messages:[],sessions:[],events:[]},OWNER='Owner',LOADED=false
var NAMES={todo:'To do',doing:'Doing',review:'Review',done:'Done'},ORDER=['todo','doing','review','done']
var $=function(i){return document.getElementById(i)}
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined&&x!==null)e.textContent=x;return e}
function api(tool,body){return fetch('/api/board/ui/'+tool,{method:'POST',headers:{'Content-Type':'application/json','X-Shipwatch':'1'},body:JSON.stringify(body||{})}).then(function(r){return r.json()})}
function say(m){$('msg').textContent=m||''}
function act(tool,body){return api(tool,body).then(function(r){say(r.ok?'':r.message);return load().then(function(){return r})}).catch(function(){say('Could not reach the server.');return {ok:false}})}
function load(){return api('state').then(function(r){if(r.ok){S=r.state;OWNER=r.ownerName||'Owner';LOADED=true;say('');draw()}}).catch(function(){say('Offline: showing the last board seen.')})}
function laneOf(c){return S.lanes.find(function(l){return l.id===c.laneId})}
function when(t){return new Date(t).toLocaleString([], {dateStyle:'medium',timeStyle:'short'})}
function visible(c){var a=$('fAgent').value;if(a&&c.assignedAgent!==a)return false;if($('fNeeds').getAttribute('aria-pressed')==='true'&&!c.needsOwner)return false;return true}
function draw(){
  var sel=$('fAgent'),cur=sel.value,agents=[]
  S.cards.forEach(function(c){if(c.assignedAgent&&agents.indexOf(c.assignedAgent)<0)agents.push(c.assignedAgent)})
  sel.textContent='';sel.appendChild(new Option('All agents',''));agents.forEach(function(a){sel.appendChild(new Option(a,a))});sel.value=agents.indexOf(cur)<0?'':cur
  var n=S.cards.filter(function(c){return c.needsOwner}).length,chip=$('fNeeds');chip.textContent='Needs '+OWNER.toLowerCase()+(n?' ('+n+')':'')
  var b=$('board');b.textContent=''
  if(!S.lanes.length){var h=el('div','hint');h.appendChild(el('p',null,LOADED?'No lanes yet. A lane is one repo.':'Loading the board...'));if(LOADED){var bt=el('button','primary','Create the first lane');bt.onclick=laneForm;h.appendChild(bt)};b.appendChild(h);return}
  S.lanes.forEach(function(l){
    var box=el('section','lane'),hd=el('header'),h2=el('h2',null,l.name);hd.appendChild(h2);hd.appendChild(el('span','repo',l.repo));hd.appendChild(el('span','grow'))
    var add=el('button','ghost','Add card');add.setAttribute('aria-label','Add a card to '+l.name);add.onclick=function(){cardForm(l.id)};hd.appendChild(add);box.appendChild(hd)
    var cols=el('div','cols'),total=0
    ORDER.forEach(function(s){
      var list=S.cards.filter(function(c){return c.laneId===l.id&&c.status===s&&visible(c)});total+=list.length
      var col=el('div','col'),h3=el('h3',null,NAMES[s]);h3.appendChild(el('span',null,String(list.length)));col.appendChild(h3)
      if(!list.length)col.appendChild(el('div','empty',s==='todo'?'Nothing waiting':'Empty'))
      list.forEach(function(c){
        var d=el('button','card'+(c.needsOwner?' amber':'')+(c.stalled?' stalled':''));d.type='button';d.appendChild(el('div','t',c.title))
        var m=el('div','meta');if(c.fromOwner)m.appendChild(el('span','tag','From '+OWNER.toLowerCase()))
        if(c.needsOwner)m.appendChild(el('span','tag amber','Needs '+OWNER.toLowerCase()));if(c.stalled)m.appendChild(el('span','tag red','Stalled'))
        m.appendChild(el('span',null,c.assignedAgent||'Unassigned'));d.appendChild(m);d.onclick=function(){openCard(c.id)};col.appendChild(d)})
      cols.appendChild(col)})
    box.appendChild(cols);b.appendChild(box)})
}
/* ---- dialogs: one <dialog>, rebuilt for each form ---- */
function shell(title){var d=$('dlg');d.textContent='';var w=el('div','dlg'),h=el('h2',null,title);h.id='dlgTitle';w.appendChild(h);d.appendChild(w);return w}
function show(first){var d=$('dlg');if(!d.open)d.showModal();var h=$('dlgTitle');if(!first&&h){h.tabIndex=-1;h.focus()}}
function field(w,label,node,hint){var l=el('label',null,label);if(hint)l.appendChild(el('span',null,hint));l.appendChild(node);w.appendChild(l);return node}
function btns(w,list){var a=el('div','actions');list.forEach(function(x){var b=el('button',x.cls,x.text);b.type='button';b.onclick=x.fn;if(x.grow)a.appendChild(el('span','grow'));a.appendChild(b)});w.appendChild(a);return a}
function close(){$('dlg').close()}
function form(title,build,submitText,run){
  var w=shell(title),f=el('form');f.noValidate=true;w.appendChild(f);var err=el('div','err');err.setAttribute('role','alert')
  var first=build(f);f.appendChild(err)
  var a=el('div','actions'),c=el('button',null,'Cancel');c.type='button';c.onclick=close;var s=el('button','primary',submitText);s.type='submit';a.appendChild(c);a.appendChild(s);f.appendChild(a)
  f.style.display='grid';f.style.gap='12px'
  f.onsubmit=function(e){e.preventDefault();err.textContent='';s.disabled=true;run(err).then(function(ok){s.disabled=false;if(ok)close()})}
  show(first);if(first)first.focus()}
function laneForm(){
  form('New lane',function(f){
    var repo=el('input');repo.id='fRepo';repo.required=true;repo.placeholder='owner/name';repo.autocomplete='off';repo.autocapitalize='none';repo.spellcheck=false
    var name=el('input');name.placeholder='Same as the repo name if left empty';name.autocomplete='off'
    field(f,'Repository',repo,'One lane per repo, as owner/name.');field(f,'Display name',name,'Optional.')
    f._v={repo:repo,name:name};return repo},'Create lane',function(err){
    var v=$('dlg').querySelector('form')._v,r=v.repo.value.trim()
    if(!r){err.textContent='Enter the repository, for example owner/name.';return Promise.resolve(false)}
    return act('create_lane',{repo:r,name:v.name.value.trim()||r.split('/').pop()}).then(function(x){if(!x.ok)err.textContent=x.message||'Could not add the lane.';return !!x.ok})})}
function cardForm(laneId){
  if(!S.lanes.length){laneForm();return}
  form('New card',function(f){
    var lane=el('select');S.lanes.forEach(function(l){lane.appendChild(new Option(l.name+' ('+l.repo+')',l.id))});if(laneId)lane.value=laneId
    var title=el('input');title.required=true;title.maxLength=200;title.autocomplete='off'
    var body=el('textarea');body.rows=5
    field(f,'Lane',lane);var first=field(f,'Title',title);field(f,'Details',body,'Optional. Never put secrets on a card.')
    f._v={lane:lane,title:title,body:body};return first},'Create card',function(err){
    var v=$('dlg').querySelector('form')._v
    if(!v.title.value.trim()){err.textContent='Give the card a title.';return Promise.resolve(false)}
    return act('create_card',{laneId:v.lane.value,title:v.title.value.trim(),body:v.body.value.trim()}).then(function(x){if(!x.ok)err.textContent=x.message||'Could not add the card.';return !!x.ok})})}
function confirmBox(title,text,okText,fn,danger){var w=shell(title);w.appendChild(el('p',null,text));btns(w,[{text:'Cancel',fn:close},{text:okText,cls:danger?'danger':'primary',fn:function(){close();fn()}}]);show()}
function openCard(id){
  var c=S.cards.find(function(x){return x.id===id});if(!c)return;var l=laneOf(c),w=shell(c.title)
  var m=el('div','meta');m.appendChild(el('span',null,(l?l.name:'')));m.appendChild(el('span','tag',NAMES[c.status]))
  m.appendChild(el('span',null,'Opened by '+c.openedBy));m.appendChild(el('span',null,c.assignedAgent||'Unassigned'))
  if(c.fromOwner)m.appendChild(el('span','tag','From '+OWNER.toLowerCase()));if(c.needsOwner)m.appendChild(el('span','tag amber','Needs '+OWNER.toLowerCase()));if(c.stalled)m.appendChild(el('span','tag red','Stalled'))
  w.appendChild(m);if(c.body)w.appendChild(el('pre',null,c.body))
  if(c.handoff){var h=el('div','sec');h.appendChild(el('h3',null,'Handoff'));[['What was done',c.handoff.done],['Instructions from the owner',c.handoff.instructions],['What is left',c.handoff.left],['Links',c.handoff.links]].forEach(function(p){h.appendChild(el('strong',null,p[0]));h.appendChild(el('pre',null,p[1]||'-'))});w.appendChild(h)}
  var th=el('div','sec');th.appendChild(el('h3',null,'Thread'));var msgs=S.messages.filter(function(x){return x.cardId===id})
  if(!msgs.length)th.appendChild(el('div','dim','No notes yet.'))
  msgs.forEach(function(x){var e=el('div','item');e.appendChild(el('div','meta',x.author+(x.direct?' (direct)':'')+' · '+when(x.createdAt)));e.appendChild(el('pre',null,x.body));th.appendChild(e)});w.appendChild(th)
  var t=el('textarea');t.rows=3;t.placeholder='Write a note. Notes are information for the next reader, not commands. No secrets.';t.setAttribute('aria-label','Note');w.appendChild(t)
  var row=el('div','actions');function b(txt,fn,cls){var x=el('button',cls,txt);x.type='button';x.onclick=fn;row.appendChild(x)}
  function note(tool){if(!t.value.trim())return;act(tool,{id:id,body:t.value}).then(function(){openCard(id)})}
  b('Add note',function(){note('comment')});b('Message worker (logged)',function(){note('direct')});w.appendChild(row)
  var mv=el('div','actions');function b2(txt,fn,cls){var x=el('button',cls,txt);x.type='button';x.onclick=fn;mv.appendChild(x)}
  b2(c.needsOwner?'Clear needs '+OWNER.toLowerCase():'Needs '+OWNER.toLowerCase(),function(){act('needs_owner',{id:id,needs:!c.needsOwner}).then(function(){openCard(id)})})
  ORDER.slice(0,3).forEach(function(s){if(s!==c.status)b2('Move to '+NAMES[s],function(){act('move',{id:id,status:s}).then(close)})})
  if(c.status!=='done')b2('Mark done',function(){confirmBox('Mark done?','This card will move to Done.','Mark done',function(){act('close',{id:id})})},'primary')
  w.appendChild(mv)
  var ev=el('details','sec');ev.appendChild(el('summary','dim','Activity'));S.events.filter(function(e){return e.cardId===id}).forEach(function(e){ev.appendChild(el('div','meta',when(e.at)+' · '+e.actor+' · '+e.kind.replace(/_/g,' ')))});w.appendChild(ev)
  var last=el('div','actions');var del=el('button','danger ghost','Delete card');del.type='button';del.onclick=function(){confirmBox('Delete this card?','Its notes and activity are deleted with it. This cannot be undone.','Delete',function(){act('delete_card',{id:id})},true)}
  last.appendChild(del);last.appendChild(el('span','grow'));var cl=el('button',null,'Close');cl.type='button';cl.onclick=close;last.appendChild(cl);w.appendChild(last);show()}
$('addLane').onclick=laneForm;$('addCard').onclick=function(){cardForm()}
$('fAgent').onchange=draw;$('fNeeds').onclick=function(){this.setAttribute('aria-pressed',this.getAttribute('aria-pressed')==='true'?'false':'true');draw()}
$('dlg').addEventListener('click',function(e){if(e.target===this)close()})
load();setInterval(function(){if(!$('dlg').open)load()},10000)
if('serviceWorker' in navigator)navigator.serviceWorker.register('/board-sw.js',{scope:'/board',updateViaCache:'none'}).catch(function(){})
})()
</script></body></html>`
