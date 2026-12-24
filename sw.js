/* KB GIS service worker — 캐시 우선(바로 열림) + 새 배포·새 데이터 반영 (사용자 요청 2026-12-21 '3단계' 13번: 느린 망에서 열 때마다 파일 18개를 다시 받느라 8초쯤 빈 화면)
 *  앱 파일(SHELL): 이 버전 캐시에서 바로. 새 배포는 CACHE 버전을 올리면 뒤에서 설치되고, 앱을 내렸을 때 새로 연다(index.html).
 *    → 화면 파일을 바꾸고 CACHE 를 안 올리면 기기에 반영되지 않는다(App check 가 막음).
 *  암호문 데이터(*.enc.json·dash-hist/index.json, 캐시 DCACHE — 버전과 상관없이 둔다): 네트워크가 WAIT 안에 오면 새 사본,
 *    늦으면 저장해 둔 사본을 먼저 주고, 늦게 온 새 사본이 다르면 창에 알린다({t:'kb-data', path, salt, iter} → vault.js).
 *    방금(RECENT 안) 확인한 사본은 기다리지 않는다(알림 뒤 새로 열 때). 네트워크 확인은 HTTP 캐시 + ETag(안 바뀌었으면 304 라 금방).
 *    ?fresh = 네트워크 우선(비밀번호 변경·앱으로 돌아왔을 때 확인) — 달라졌으면 요청한 창에도 알림.
 */
const CACHE = 'kbnote-v111';
const DCACHE = 'kbnote-data', FCACHE = 'kb-font-1';   // 글꼴은 KB GIS Market 과 같은 파일 — 바뀔 때만 이름을 올린다(두 앱 함께)
const FONTS = [400, 600, 700].map((w) => new URL(`./fonts/plex-kr-${w}.woff2`, self.location).href);
const WAIT = 1200, RECENT = 60e3;

// 설치 때 미리 받아 두는 앱 파일
const SHELL = [
  './',
  './index.html',
  './kb.css',
  './app.css',
  './vault.js',
  './app.js',
  './dash.css',
  './dash.js',
  './research.css',
  './research.js',
  './reports.css',
  './reports.js',
  './lineup.css',
  './lineup-link.js',
  './flow.js',
  './lineup.js',
  './tap.css',
  './tap.js',
  './gpcal.css',
  './gpcal.js',
  './relo.css',
  './relo.js',
  './reloc.js',
  './gpk.css',
  './gpk.js',
  './gpkorea.js',
  './manifest.webmanifest',
  './scripts/assets/kb_securities_logo.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/apple-touch-icon.png',
];
// 처음 설치 때 사본이 없으면 받아 두는 암호문(없어도 설치는 됨 — 아직 안 올라왔을 수 있음). 암호문이라 기기에 둬도 된다.
const DATA = ['./data.enc.json', './dash.enc.json', './fees.enc.json', './research.enc.json', './reports.enc.json', './lineup.enc.json', './fundnews.enc.json', './gpcal.enc.json', '../KB-GIS-App/relocation.json', '../KB-GIS-App/gp-korea.json'];
// 지방이전 명단·GP 한국 오피스: KB GIS Market 앱이 공개한 파일(암호문 아님, 이 저장소에는 두지 않음) — 데이터와 같은 방법으로 마지막 사본을 남긴다
const PUB = ['../KB-GIS-App/relocation.json', '../KB-GIS-App/gp-korea.json'].map((u) => new URL(u, self.location).pathname);
const SHELLP = new Set(SHELL.map((u) => new URL(u, self.location).pathname));
const isData = (p) => /\.enc\.json$/.test(p) || /\/dash-hist\/index\.json$/.test(p) || PUB.includes(p);
const rel = (p) => { const s = new URL(self.registration.scope).pathname; return p.startsWith(s) ? p.slice(s.length) : p.replace(/^\//, ''); };
const stamp = (buf) => new Response(buf, { status: 200, headers: { 'content-type': 'application/json', 'x-kb-at': String(Date.now()) } });
const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })));   // HTTP 캐시(10분) 말고 서버에서 — 새 버전에 예전 파일이 섞이지 않게
    const d = await caches.open(DCACHE);
    await Promise.all(DATA.map(async (u) => {
      try { if (!(await d.match(u))) { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await d.put(u, stamp(await r.arrayBuffer())); } } catch (e) { /* 나중에 열 때 받는다 */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()   // 두 앱이 주소(oneedong.github.io)를 함께 써서 캐시 목록도 하나다 — 이 앱의 이름(kbnote-)만 치운다
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('kbnote-') && k !== CACHE && k !== DCACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()).then(() => { seedFonts(); })
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) { event.respondWith(other(req)); return; }
  if (isData(url.pathname)) { const p = data(event, url); event.respondWith(p.then((x) => x.res)); event.waitUntil(p.then((x) => x.after)); return; }
  if (SHELLP.has(url.pathname)) { event.respondWith(shell(req)); return; }
  if (/\/fonts\/[^/]+\.woff2$/.test(url.pathname)) { event.respondWith(font(req)); return; }
  event.respondWith(netFirst(req));
});

// 글꼴 세 벌을 뒤에서 미리 저장(다음에 열 때 바로 쓰게). 설치·활성화가 기다리지 않는다 — 못 받으면 font() 가 쓸 때 받는다
async function seedFonts() {
  try {
    const c = await caches.open(FCACHE);
    await Promise.all(FONTS.map(async (u) => { if (!(await c.match(u))) { const r = await fetch(u); if (r.ok) await c.put(u, r); } }));
  } catch (e) { /* 다음에 */ }
}
// 글꼴: 저장본이 있으면 바로, 없으면 받아서 저장(설치를 막지 않게 SHELL 에는 넣지 않는다 — 받는 동안은 기기 글꼴로 보인다)
async function font(req) {
  const c = await caches.open(FCACHE), hit = await c.match(req);
  if (hit) return hit;
  const r = await fetch(req);
  if (r.ok) c.put(req, r.clone()).catch(() => {});
  return r;
}

// 앱 파일: 이 버전 캐시에서 바로(없으면 네트워크)
async function shell(req) {
  const c = await caches.open(CACHE);
  const hit = await c.match(req, { ignoreSearch: true });
  if (hit) return hit;
  try {
    const r = await fetch(req, { cache: 'no-cache' });
    if (r && r.ok && !r.redirected) c.put(req, r.clone());
    return r;
  } catch (e) {
    return (req.mode === 'navigate' && await c.match('./index.html')) || Response.error();
  }
}

// 그 밖의 같은 사이트 파일(설치 안내 등): 네트워크 우선, 오프라인이면 캐시
async function netFirst(req) {
  try {
    const r = await fetch(req, { cache: 'no-cache' });
    if (r && r.ok && !r.redirected) { const c = await caches.open(CACHE); c.put(req, r.clone()); }
    return r;
  } catch (e) {
    const hit = await caches.match(req, { ignoreSearch: true });
    return hit || (req.mode === 'navigate' ? (await caches.match('./index.html')) || Response.error() : Response.error());
  }
}

// 암호문 데이터(맨 위 머리말): { res = 줄 응답, after = 늦게 온 새 사본 알림까지 }
async function data(event, url) {
  const key = url.origin + url.pathname, path = rel(url.pathname), fresh = url.searchParams.has('fresh');
  const d = await caches.open(DCACHE);
  const old = await d.match(key);
  const oldAt = old ? +(old.headers.get('x-kb-at') || 0) : 0;
  const net = (async () => {
    const r = await fetch(key, { cache: 'no-cache' });
    if (r.status === 404) { const had = await d.delete(key); return { res: r, changed: had, ok: true }; }   // 지워진 파일 — 사본도 지움
    if (!r.ok) return { res: r, changed: false, ok: false };
    const buf = await r.arrayBuffer();
    const prev = await d.match(key);
    const changed = !!prev && !same(await prev.arrayBuffer(), buf);
    await d.put(key, stamp(buf));
    return { res: stamp(buf), changed, ok: true, buf };
  })();
  // 새 사본이 저장한 것과 다르면 창에 알림 — 새 사본을 그대로 받은 창은 빼고(?fresh 는 확인용이라 그 창에도)
  const after = (who) => net.then((n) => { if (n.changed) return tell(path, n, who === 'net' && !fresh ? event.clientId : null); }, () => {});
  if (fresh || !old) {
    try { const n = await net; if (n.ok || !old) return { res: n.res, after: after('net') }; }
    catch (e) { /* 오프라인 */ }
    return { res: old || Response.error(), after: after('cache') };
  }
  if (Date.now() - oldAt < RECENT) return { res: old, after: after('cache') };
  const first = await Promise.race([net.catch(() => null), new Promise((r) => setTimeout(r, WAIT, null))]);
  if (first && first.ok) return { res: first.res, after: after('net') };
  return { res: old, after: after('cache') };
}

async function tell(path, n, except) {
  let salt, iter;
  try { const j = JSON.parse(new TextDecoder().decode(n.buf)); salt = j.salt; iter = j.iter; } catch (e) { /* 지워진 파일 등 */ }
  const cl = await self.clients.matchAll({ type: 'window' });
  cl.forEach((c) => { if (c.id !== except) c.postMessage({ t: 'kb-data', path, salt, iter }); });
}

// 다른 출처(지금은 없음 — 예전 Pretendard 글꼴): 캐시 우선.
async function other(req) {
  const cached = await caches.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) { const c = await caches.open(CACHE); c.put(req, res.clone()); }
  return res;
}
