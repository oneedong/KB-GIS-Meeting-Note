// 앱 점검 — 가상 데이터(tests/fixture.json)를 테스트 비밀번호로 암호화해 실제 브라우저에서 연다.
// 실제 data.enc.json·비밀번호는 쓰지 않는다.   node tests/smoke.mjs
import { createRequire } from 'module';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync, unlinkSync, mkdtempSync, mkdirSync, copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, extname, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); }
catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PW = 'smoke-test-password';
const ENC = join(ROOT, 'tests', '_fixture.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/fixture.json'), ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 대시보드(tests/dash-fixture.json)도 같은 비밀번호·salt 로 — 앱은 미팅노트를 연 키로 대시보드를 연다
const DENC = join(ROOT, 'tests', '_dash.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/dash-fixture.json'), DENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 리서치(tests/research-fixture.json): A4 1쪽 PDF 를 만들어 붙이고(research_build) 같은 비밀번호·salt 로 잠근다
const RJSON = join(ROOT, 'tests', '_research.json'), RENC = join(ROOT, 'tests', '_research.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/research_build.mjs'), join(ROOT, 'tests/research-fixture.json'), RJSON, '--data', join(ROOT, 'tests/fixture.json')], { stdio: 'inherit' });
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', RJSON, RENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 운용보고서(tests/reports-fixture.json): reports_build 로 검사·정리한 뒤 같은 비밀번호·salt 로 잠근다
const PJSON = join(ROOT, 'tests', '_reports.json'), PENC = join(ROOT, 'tests', '_reports.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/reports_build.mjs'), join(ROOT, 'tests/reports-fixture.json'), PJSON], { stdio: 'inherit' });
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', PJSON, PENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 라인업(tests/lineup-fixture.json, lineup_build.py 출력 형식)도 같은 비밀번호·salt 로
const LENC = join(ROOT, 'tests', '_lineup.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/lineup-fixture.json'), LENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 판매·라인업 펀드 기사(tests/fundnews-fixture.json, scripts/fundnews.mjs apply 출력 형식)도 같은 비밀번호·salt 로
const NENC = join(ROOT, 'tests', '_fundnews.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/fundnews-fixture.json'), NENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 GP 캘린더(tests/gpcal-fixture.json, scripts/gpcal.mjs merge 출력 형식)도 같은 비밀번호·salt 로
const GENC = join(ROOT, 'tests', '_gpcal.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/gpcal-fixture.json'), GENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 가상 수수료 원장(tests/fees-fixture.json, fees_build.py 출력 형식)도 같은 비밀번호·salt 로. 맨 뒤 '수수료 원장' 점검 때만 내보낸다
const FENC = join(ROOT, 'tests', '_fees.enc.json');
execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', join(ROOT, 'tests/fees-fixture.json'), FENC, '--salt-from', ENC],
  { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
// 월말 대시보드 보관본(dash-hist/YYYY-MM.enc.json + index.json): 가상 대시보드의 기준일만 지난 달 말로 바꿔 같은 키로
const HENC = join(ROOT, 'tests', '_hist.enc.json'), HPENC = join(ROOT, 'tests', '_hist-part.enc.json'), HIDX = join(ROOT, 'tests', '_hist-index.json');
{
  const d = JSON.parse(readFileSync(join(ROOT, 'tests/dash-fixture.json'), 'utf8'));
  d.asof = '2025-12-31'; d.generatedAt = '2025-12-31 09:00';
  { // 지난 월말 이후 바뀐 것(그 밖에 ④): 12월 말 보관본은 최신과 조금 다르게 — 약정 1건 없음(최신 '새로')·1건 상태 다름, 계약 1건 Fee 다름,
    // 청구 일정 2월 1건 없음(최신 '새로')·12월 1건 상태 예상(최신 수취 완료)·3월 1건 더 있음(최신에서 '빠짐')
    const tb = (id) => d.sheets.flatMap((x) => x.view || []).find((b) => b.id === id);
    const cm = tb('cm'), cf = tb('cf');
    cm.secs[0].rows = []; cm.secs[1].rows[0].c.st = '협의중';
    tb('ct').rows[0].c.fe = '0.08%';
    cf.secs[1].rows[0].c.st = '예상'; cf.secs[3].rows = [];
    cf.secs[4].rows.push({ c: { sec: '일회성', gp: 'Lattice Capital', fd: 'Lattice Credit Fund II', ty: '판매보수', cy: 'USD', am: 700, st: '예상' } });
  }
  const tj = join(ROOT, 'tests', '_hist-src.json'); writeFileSync(tj, JSON.stringify(d));
  execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', tj, HENC, '--salt-from', ENC],
    { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
  const env = JSON.parse(readFileSync(HENC, 'utf8'));
  if (env.asof !== '2025-12-31') throw new Error('vault.mjs 가 대시보드 암호문 겉에 기준일(asof)을 적지 않았습니다');
  // 엑셀 없이 그때 보고한 A3(PDF)에서 옮긴 달(dash_pdf_month.py): 요약 시트 하나·격자 없음·partial 안내
  d.asof = '2025-11-30'; d.generatedAt = '2025-12-05'; d.partial = '가상 11월 말은 요약만 있습니다';
  d.sheets = d.sheets.filter((x) => x.name === '대시보드(Demo)').map((x) => Object.assign({}, x, { rows: [], cols: [], rh: [] }));
  writeFileSync(tj, JSON.stringify(d));
  execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', tj, HPENC, '--salt-from', ENC],
    { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
  writeFileSync(HIDX, JSON.stringify({ v: 1, months: [{ m: '2026-01', asof: '2026-01-01', gen: '' }, { m: '2025-12', asof: '2025-12-31', gen: '' }, { m: '2025-11', asof: '2025-11-30', gen: '' }] }));
}
let serveFees = false;
// 캐시 우선 표시(2026-12-21 '3단계' 13번): 새 미팅이 1건·2건 더 든 가상 DB(같은 비밀번호·salt — 기억된 키로 열림)
const ENC2 = join(ROOT, 'tests', '_fixture2.enc.json'), ENC3 = join(ROOT, 'tests', '_fixture3.enc.json');
for (const [f, n] of [[ENC2, 1], [ENC3, 2]]) {
  const d = JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')), m0 = d.meetings[0];
  for (let i = 1; i <= n; i++) d.meetings.push({ ...m0, id: `20260120-sw-${i}`, date: `2026-01-2${i}`, nextAction: '', createdAt: `2026-12-2${i}T00:00:00.000Z`, updatedAt: `2026-12-2${i}T00:00:00.000Z` });
  const tj = join(ROOT, 'tests', '_fixture-sw.json'); writeFileSync(tj, JSON.stringify(d));
  execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', tj, f, '--salt-from', ENC], { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
}
let slowAll = 0, slowData = 0, dataAlt = null, inflight = 0;   // 느린 망 흉내(모든 응답 · data.enc.json 만) · data.enc.json 대신 낼 파일 · 늦게 보내는 중인 응답 수
// 한눈에(A3) 근거 보기: 가상 대시보드에 A3 배치(제목·값 칸) + 가상 입금 내역 표(id cash)를 붙인 판 — 맨 뒤 점검 때만 내보낸다
const AENC = join(ROOT, 'tests', '_a3.enc.json');
{
  const d = JSON.parse(readFileSync(join(ROOT, 'tests/dash-fixture.json'), 'utf8'));
  const demo = d.sheets.find((x) => x.name === '대시보드(Demo)');
  demo.a3 = { cols: [30, 70, 70, 70, 70], rh: [22, 30, 14, 22, 20, 20, 20], charts: [], bars: [], cells: [
    [0, 0, 'PA 수수료수익 (Cash)', 1, 3, 1, 10, 'c', 0], [1, 0, '0.30억', 0, 3, 1, 14, 'c', 0],
    [3, 0, '연도별 자산군별 수익 (Cash)   억원', 1, 5, 1, 10, 'c', 0], [4, 0, '자산군', 2, 2, 1, 9, 'c', 0], [4, 2, '2026', 2, 1, 1, 9, 'c', 0],
    [5, 0, 'PE', 2, 2, 1, 9, 'c', 0], [5, 2, '0.2', 2, 1, 1, 9, 'c', 0], [6, 0, '합계', 2, 2, 1, 9, 'c', 0], [6, 2, '0.3', 2, 1, 1, 9, 'c', 0]] };
  const T = (k, l, f) => ({ k, l, f: f || 'text' });
  // 정리 화면 숫자 → 근거 서랍(2026-12-21 '2단계' 11번): 지표 카드·월별 수익 1월 Cash = 가상 입금 2건(0.30억), Top 5 GP (Cash) = 운용사별 표
  demo.view[0].items[0].v = 0.3; demo.view[1].blocks[0].series[0].v = [0.3, 0, 0];
  demo.view[1].blocks.push({ t: 'bars', id: 'top33', title: 'Top 5 GP (Cash)', sub: '억원', f: 'eok1', rank: true, items: [{ l: 'Demo Partners', v: 0.2 }, { l: 'Sample Capital', v: 0.1 }] });
  d.sheets.find((x) => x.name === '샘플 수익표').view.push({ t: 'table', id: 'gp', title: '가상 운용사별', cols: [T('nm', '운용사'), T('c2026', '2026 Cash', 'won')],
    rows: [{ c: { nm: 'Demo Partners', c2026: 20000000 } }, { c: { nm: 'Sample Capital', c2026: 10000000 } }] });
  d.sheets.find((x) => x.name === '샘플 수익표').view.push({ t: 'table', id: 'cash', title: '가상 입금 내역',
    cols: [T('b', '수익인식일', 'date'), T('a', '입금결의일', 'date'), T('gp', '운용사'), T('fd', '펀드'), T('ty', '보수 유형'), T('sr', '전략', 'tag'), T('st', '구분', 'tag'), T('k', '수익(원)', 'won')],
    rows: [{ c: { b: '2026-01-05', a: '2026-01-05', gp: 'Demo Partners', fd: 'Demo Fund I', ty: '판매', sr: 'PE', st: '수취', k: 20000000 } },
      { c: { b: '2026-01-20', a: '2026-01-21', gp: 'Sample Capital', fd: 'Sample Credit II', ty: '관리', sr: 'PC', st: '수취', k: 10000000 } }] });
  const tj = join(ROOT, 'tests', '_a3-src.json'); writeFileSync(tj, JSON.stringify(d));
  execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', tj, AENC, '--salt-from', ENC],
    { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' });
}
let serveA3 = false;
// 해 넘김(사용자 요청 2027-01-02 '2027년도 실적도 기록할 수 있도록'): 최신(2026-01-01)은 연도 단추로 나뉜 표, 앞 달 보관본(2025-12-31)은 나뉘지 않은 예전 꼴
const YENC = join(ROOT, 'tests', '_yr.enc.json'), YHENC = join(ROOT, 'tests', '_yrh.enc.json');
{
  const T = (k, l, f) => ({ k, l, f: f || 'text' }), R = (kd, lp1, sr, dl, sel) => ({ c: { kd, lp1, sr, dl, ...(sel ? { sel } : {}) } });
  const rf = (rows, y) => ({ t: 'table', id: 'rf', title: '가상 제안 목록', cols: [T('kd', '구분', 'tag'), T('lp1', '실시 LP 기관'), T('sr', '세부전략'), T('dl', '제출 기한', 'date'), T('sel', '선정')], rows, ...(y ? { y } : {}) });
  const cash = (rows, y) => ({ t: 'table', id: 'cash', title: '가상 입금 내역', cols: [T('b', '수익인식일', 'date'), T('gp', '운용사'), T('fd', '펀드'), T('ty', '보수 유형'), T('k', '수익(원)', 'won')], rows, y, ...(rows.length ? {} : { empty: `${y}년 수익 내역이 아직 없습니다.` }) });
  const old = [R('RFP', '가상공제회', '가상 대출', '2025-10-02'), R('RFI', '가상연금', '가상 인프라', '2025-11-05', '선정')];
  const tabs = (f, a, b) => [{ t: 'tabs', id: 'ytab', l: '연도', sel: '2026', items: [{ k: '2026', l: '2026년', blocks: [f(a, '2026')] }, { k: '2025', l: '2025년', blocks: [f(b, '2025')] }] }];
  const mk = (out, edit) => { const d = JSON.parse(readFileSync(join(ROOT, 'tests/dash-fixture.json'), 'utf8')), demo = d.sheets[0];
    const sh = (name, view) => d.sheets.push({ ...d.sheets[1], name, short: name, view });
    edit(d, demo.view[0].items, sh); const tj = join(ROOT, 'tests', '_yr-src.json'); writeFileSync(tj, JSON.stringify(d));
    execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'encrypt', tj, out, '--salt-from', ENC], { env: { ...process.env, MEETING_DB_PASSWORD: PW }, stdio: 'inherit' }); };
  mk(YENC, (d, k, sh) => { k[0].v = 0; k.push({ l: '헤지펀드 등 시딩손익 (종합)', v: 1.5, f: 'n2', u: '억원' });
    sh('가상 제안', tabs(rf, [R('RFP', '가상생명', '가상 부동산', '2026-01-01')], [R('RFP', '가상공제회', '가상 대출', '2025-10-02', '탈락'), old[1]]));
    sh('가상 입금', tabs(cash, [], [{ c: { b: '2025-03-02', gp: 'Demo Partners', fd: 'Demo Fund I', ty: '판매', k: 10000000 } }])); });
  mk(YHENC, (d, k, sh) => { d.asof = '2025-12-31'; d.generatedAt = '2025-12-31 09:00'; k[0].v = 12.3; k.push({ l: '헤지펀드 등 시딩손익 (종합)', v: 1, f: 'n2', u: '억원' }); sh('가상 제안', [rf(old)]); });
}
let serveYr = false;
// 비밀번호 바꾸기(scripts/rekey.mjs): 가상 암호문 사본을 새 비밀번호로 — 브라우저 점검에서 '비밀번호가 바뀐 DB'로 쓴다
const PW2 = 'smoke-new-password-2026', RKD = mkdtempSync(join(ROOT, 'tests', '_rekey-'));   // 점검 서버는 저장소 안 파일만 내준다
let serveRekeyed = false;

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = p === '/data.enc.json' ? (dataAlt || (serveRekeyed ? join(RKD, 'data.enc.json') : ENC)) : p === '/dash.enc.json' ? (serveYr ? YENC : serveA3 ? AENC : DENC) : p === '/research.enc.json' ? RENC : p === '/reports.enc.json' ? PENC : p === '/lineup.enc.json' ? LENC : p === '/fundnews.enc.json' ? NENC : p === '/gpcal.enc.json' ? GENC
    : p === '/fees.enc.json' ? (serveFees ? FENC : join(ROOT, 'tests', '_none')) : p === '/dash-hist/index.json' ? HIDX : p === '/dash-hist/2025-12.enc.json' ? (serveYr ? YHENC : HENC) : p === '/dash-hist/2025-11.enc.json' ? HPENC
    : p === '/KB-GIS-App/relocation.json' ? join(ROOT, 'tests/relocation-fixture.json')   // 지방이전 명단은 KB GIS Market 의 공개 파일을 읽는다 — 점검은 가상 명단으로
    : p === '/KB-GIS-App/gp-korea.json' ? join(ROOT, 'tests/gp-korea-fixture.json')      // GP 한국 오피스도 같은 방법
    : p.startsWith('/dash-hist/') ? join(ROOT, 'tests', '_none') : join(ROOT, p);
  if (!file.startsWith(ROOT) || !existsSync(file)) { res.writeHead(404); return res.end(); }
  const body = readFileSync(file), send = () => { res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }); res.end(body); };
  const wait = slowAll + (p === '/data.enc.json' ? slowData : 0);
  if (wait) { inflight++; setTimeout(() => { inflight--; send(); }, wait); } else send();
}).listen(0);
const URL_ = `http://localhost:${server.address().port}/`;

let fail = 0;
const ok = (name, cond, dbg) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}`); if (!cond) { fail++; if (dbg !== undefined) console.log('      ', dbg); } };

// GP 캘린더 합치기(scripts/gpcal.mjs): 2027년부터·로드쇼 제외·날짜 없는 확정 금지·같은 행사 두 번 금지, 바뀐 날짜는 전 값과 함께
{
  const f = (n) => join(ROOT, 'tests', `_gpcal-${n}.json`), cur = JSON.parse(readFileSync(join(ROOT, 'tests/gpcal-fixture.json'), 'utf8'));
  const run = (patch) => { writeFileSync(f('p'), JSON.stringify(patch)); try { return { o: execFileSync(process.execPath, [join(ROOT, 'scripts/gpcal.mjs'), 'merge', join(ROOT, 'tests/gpcal-fixture.json'), f('p'), f('o'), '--at', '2026-01-12 08:00'], { stdio: 'pipe' }).toString(), d: JSON.parse(readFileSync(f('o'), 'utf8')) }; } catch (e) { return { e: String(e.stderr) }; } };
  const X = { host: 'Demo Partners', name: 'Demo 서울 세미나', k: 'gp', st: '확정', s: '2027-06-01', ty: '세미나', city: '서울', cc: 'KR', src: '가상' };
  const g = run({ add: [X], update: [{ id: '2027-b', st: '확정', s: '2027-03-16' }] }), b = g.d && g.d.items.find((x) => x.id === '2027-b');
  ok('GP 캘린더 합치기: 새 행사·날짜 확정(전 값)·못 찾은 행사에서 빠짐', !!b && b.s === '2027-03-16' && !b.ap && !b.m && b.chg.was === '3월 중순 · 예상' && g.d.items.length === cur.items.length + 1 && g.d.watch.length === 0 && g.d.generatedAt === '2026-01-12 08:00', JSON.stringify(g));
  const bad = [[{ ...X, s: '2026-12-31' }, '2027년 앞'], [{ ...X, name: 'Demo 로드쇼' }, '로드쇼'], [{ ...X, name: 'Demo NDR Roadshow' }, '로드쇼'], [{ ...X, s: undefined }, '확정은 날짜'], [{ ...X, s: '2027-02-30' }, '날짜 2027-02-30'], [{ ...X, name: 'Sample Annual Investor Meeting 2027' }, '같은 행사'], [{ ...X, url: 'http://x.y' }, 'https']];
  const r = bad.map(([x, w]) => { const y = run({ add: [x] }); return !!y.e && y.e.includes(w); });
  ok('GP 캘린더 합치기: 규칙을 어기면 저장하지 않음', r.every(Boolean), JSON.stringify(r));
  ok('GP 캘린더 합치기: 바뀐 것이 없으면 확인 시각·찾아본 GP 날짜만', (() => { const y = run({ gps: ['가상 GP'], scanned: ['가상 GP'] }); return y.d && y.d.scan[0].at === '2026-01-12' && JSON.stringify(y.d.items) === JSON.stringify(cur.items) && y.o.includes('바뀐 일정 없음'); })());
  ok('GP 캘린더 합치기: 부서 관련 주최 목록은 통째로 바꿈, 빈 이름은 막음', (() => { const y = run({ rel: ['가상 학회'] }), z = run({ rel: [''] }); return y.d && y.d.rel.join() === '가상 학회' && !!z.e && z.e.includes('rel'); })());
  for (const n of ['p', 'o']) { try { unlinkSync(f(n)); } catch {} }
}
// 원문 보존 검사: body 가 raw 에 글자 그대로면 통과, 다듬으면 저장 거부
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const raw = '[가상] 2/1 미팅\n홍길동 TJ 왈 올해 PD는 2건 정도\n--> 하반기 재접촉';
  const base = { id: '20260201-x', date: '2026-02-01', org: '샘플공제회', orgType: '공제회', dept: '', category: 'LP', attendees: '', kbAttendees: '', assets: [], nextAction: '', tags: [], flags: [], source: '테스트', raw };
  const db = tmp('upsert-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
  const run = (patch) => { try { execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), db, tmp('upsert-patch', patch), '--dry-run'], { stdio: 'pipe' }); return true; } catch { return false; } };
  ok('숫자가 원문에 있는 요약정리는 저장', run({ meetings: [{ ...base, body: '*최근 투자현황/계획\n- 올해 PD 2건 정도 검토\n--> 하반기 재접촉' }] }));
  ok('원문에 없는 숫자가 든 요약정리는 저장 거부', !run({ meetings: [{ ...base, body: '*최근 투자현황/계획\n- 올해 PD 3건, USD 50mn 투자 예정\n--> 하반기 재접촉' }] }));
  ok('위탁 공고 이력: 날짜·자산군·출처가 맞아야 저장', run({ orgs: [{ name: '샘플공제회', rfp: [{ d: '2026-12', t: '가상 공고', ac: 'PE', src: [{ t: '가상', date: '2026-12-01' }] }] }] }) && !run({ orgs: [{ name: '샘플공제회', rfp: [{ d: '2026/12', t: '가상 공고', ac: 'PE', src: [{ t: '가상', date: '2026-12-01' }] }] }] })
    && !run({ orgs: [{ name: '샘플공제회', rfp: [{ d: '2026-12', t: '가상 공고', ac: '주식', src: [{ t: '가상', date: '2026-12-01' }] }] }] }) && !run({ orgs: [{ name: '샘플공제회', rfp: [{ d: '2026-12', t: '가상 공고', ac: 'PE', src: [] }] }] }));
  { const f = tmp('upsert-db2', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
    execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, tmp('upsert-patch', { people: [{ name: '김가상', org: '샘플공제회', dept: '인프라팀', title: '과장', note: '인프라팀 담당' }, { name: '홍길동', org: '샘플공제회', note: '대체투자팀장 / 하반기 PD 검토' }] })], { stdio: 'pipe' });
    const ps = JSON.parse(readFileSync(f, 'utf8')).people;
    ok('인물 메모: 부서·직급만 되풀이한 조각은 저장하지 않음', ps.find((p) => p.name === '김가상').note === '' && ps.find((p) => p.name === '홍길동').note === '가상 인물 / 하반기 PD 검토'); }
  { // 재직 상태('데이터가 덜 새게' 20번, docs/CONVERT.md '인물'): 휴직·퇴사·이동만, 빈칸 = 재직으로 돌림, 그 뒤 미팅에 나오면 경고
    const f = tmp('upsert-db3', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
    const up = (patch, dry) => { try { return { ok: true, out: execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, tmp('upsert-patch', patch), ...(dry ? ['--dry-run'] : [])], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; } };
    const st = () => { const q = JSON.parse(readFileSync(f, 'utf8')).people.find((p) => p.name === '홍길동'); return `${q.status || ''}|${q.statusAt || ''}`; };
    const a = up({ people: [{ name: '홍길동', org: '샘플공제회', status: '휴직', statusAt: '2026-03-02' }] }), s1 = st();
    const b = up({ people: [{ name: '홍길동', org: '샘플공제회', status: '퇴직' }] }), s2 = st();
    const c = up({ people: [{ name: '홍길동', org: '샘플공제회', lastSeen: '2026-04-01', note: '가상 후속' }] }, true);
    const d = up({ people: [{ name: '홍길동', org: '샘플공제회', status: '' }] }), s3 = st();
    ok('인물 재직 상태(upsert): 휴직·퇴사·이동만 저장(알게 된 날 함께), 다른 말은 거부, 그 뒤 미팅에 나오면 경고, 빈칸 = 재직으로', a.ok && s1 === '휴직|2026-03-02' && !b.ok && b.out.includes('휴직·퇴사·이동') && s2 === s1
      && c.ok && c.out.includes("앱에는 '휴직'(2026-03-02)인데 그 뒤 미팅(2026-04-01)") && d.ok && s3 === '|', JSON.stringify({ a, b, c, d, s1, s2, s3 })); }
  { // 입력 검사('데이터가 덜 새게' 21번): 프로필 없는 기관의 새 인물은 막고(같은 patch 에 기관을 넣으면 통과), 전략 칸이 빈 LP 미팅에 전략 말이 있으면 경고 + 전체 점검(scripts/lint.mjs)
    const f = tmp('upsert-db4', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
    const up = (patch) => { try { return { ok: true, out: execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, tmp('upsert-patch', patch), '--dry-run'], { encoding: 'utf8', stdio: 'pipe' }) }; } catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; } };
    const a = up({ people: [{ name: '박가상', org: '가상운용사', title: '상무' }] }), b = up({ orgs: [{ name: '가상운용사', type: 'GP' }], people: [{ name: '박가상', org: '가상운용사', title: '상무' }] });
    const c = up({ meetings: [{ ...base, id: '20260202-x', body: '*최근 투자현황/계획\n- 하반기 부동산 세컨더리 1건, PD 2건 정도 검토' }] });
    const { stratHints } = await import(new URL('../scripts/strat.mjs', import.meta.url));
    const k = (t) => stratHints(t).map((x) => x.k).join();
    ok('입력 검사(upsert): 기관 프로필 없는 기관의 새 인물은 저장 거부(같은 patch 에 기관을 넣으면 저장), 전략 칸이 빈 LP 미팅에 전략 말이 있으면 경고',
      !a.ok && a.out.includes('기관 "가상운용사" 프로필 없음') && b.ok && c.ok && c.out.includes("전략 칸(assets)이 비었는데 요약정리에 '부동산 세컨더리'(부동산 Equity?), 'PD'(PD/DL?)"), JSON.stringify({ a, b, c }));
    ok('전략 말 힌트(scripts/strat.mjs): 앞 말로 좁힘(부동산·인프라·크레딧 세컨더리), 선례(부동산 세컨더리 = 부동산 Equity)', k('하반기 부동산 세컨더리 계획') === '부동산 Equity' && k('하반기 Secondary 계획') === 'PE Secondary'
      && k('인프라 Secondary, Credit Secondary') === 'Credit Secondary,인프라 Secondary' && k('Private Credit 위주') === 'PD/DL' && k('인프라 Debt 선호') === '인프라 Debt' && k('조직 개편, 인사 이동') === '');
    const D = JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')), lf = join(ROOT, 'tests', '_lint-db.json');
    D.people.push({ id: 'p-l1', name: '최가상', org: '가상운용사', dept: '', team: '', title: '' }, { id: 'p-l2', name: '오가상', org: '샘플공제회', dept: '인프라', team: '', title: '', status: '퇴사', statusAt: '2026-01-01', lastSeen: '2026-02-01' },
      { id: 'p-l3', name: '유가상', org: '샘플공제회', dept: '인프라투자실', team: '', title: '' });
    D.meetings.push({ ...base, id: '20260203-x', org: '샘플공제회', assets: [], body: '- Buyout 관심' }, { ...base, id: '20260204-x', org: '없는기관', category: 'LP', assets: ['PE Buyout'], body: '' });
    writeFileSync(lf, JSON.stringify(D));
    const L = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/lint.mjs'), lf, '--json'], { encoding: 'utf8' })), txt = execFileSync(process.execPath, [join(ROOT, 'scripts/lint.mjs'), lf], { encoding: 'utf8' });
    ok('DB 입력 점검(scripts/lint.mjs): 프로필 없는 기관의 인물·미팅, 전략 칸이 빈 LP 미팅의 전략 말, 상태 뒤에 다시 나온 인물, 갈라진 부서 표기',
      L.people.map((x) => x.id).join() === 'p-l1' && L.meetings.some((x) => x.id === '20260204-x') && !L.meetings.some((x) => x.id === '20260203-x') && L.assets.some((x) => x.id === '20260203-x' && x.h[0].k === 'PE Buyout')
      && L.back.map((x) => x.id).join() === 'p-l2' && L.split.some((x) => x.f === '부서' && [x.a, x.b].sort().join() === '인프라,인프라투자실') && /^DB 입력 점검 — 프로필 없는 기관의 인물 1명/.test(txt), JSON.stringify(L));
    try { unlinkSync(lf); } catch {} }
  { // 논의한 펀드(funds, docs/CONVERT.md 미팅 칸): 반응 값·칸 이름·같은 펀드 두 번은 거부, --lineup 이면 라인업에 없는 이름은 경고(가까운 이름 제안)
    const f = tmp('upsert-db5', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'))), lu = join(ROOT, 'tests/lineup-fixture.json');
    const up = (funds, ...a) => { try { return { ok: true, out: execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, tmp('upsert-patch', { meetings: [{ ...base, id: '20260205-x', body: '- 가상 펀드 소개', funds }] }), '--dry-run', ...a], { encoding: 'utf8', stdio: 'pipe' }) }; }
      catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; } };
    const a = up([{ fund: 'Sample Fund I', r: '관심' }, { fund: 'Demo Fund II', r: '자료 요청', q: '가상 근거' }, { fund: '가상 Core Fund' }], '--lineup', lu);
    const b = up([{ fund: 'Sample Fund I', r: '좋음' }]), c = up([{ fund: 'Sample Fund I', r: '관심', note: 'x' }]), d = up([{ fund: 'Sample Fund I' }, { fund: 'sample fund i', r: '검토' }]), e = up([{ fund: 'Sample Fund I', r: '관심', q: ' ' }]);
    const w = up([{ fund: 'Sample Fund One', r: '관심' }], '--lineup', lu), n = up([{ fund: 'Sample Fund I', r: '관심' }]);
    ok('논의한 펀드 검사(upsert): 반응 8가지만·fund·r·q 칸만·같은 펀드 두 번·빈 근거는 거부, --lineup 이면 라인업에 없는 이름 경고, 없으면 대조 안 함 알림',
      a.ok && !/funds\[/.test(a.out) && !b.ok && b.out.includes('r "좋음"') && !c.ok && c.out.includes('모르는 칸 note') && !d.ok && d.out.includes('같은 펀드 두 번') && !e.ok && e.out.includes('q 는 원문 표기')
      && w.ok && w.out.includes('"Sample Fund One" — 라인업에 같은 이름 없음') && n.ok && n.out.includes('알림  논의한 펀드(funds) 이름은 대조하지 않았습니다'), JSON.stringify({ a, b, c, d, e, w, n }));
  }
}

// 전략 신호 갱신 후보(scripts/signals.mjs): 신호보다 새 미팅에 나온 전략 = 갱신 후보, 신호 없는 전략 = 새 신호 후보, GP 는 빼고
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const d = JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'));
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  d.meetings.push({ id: 'sig-new', date: day, org: '샘플공제회', category: 'LP', assets: ['PD/DL', '인프라 Debt'] }, { id: 'sig-gp', date: day, org: 'Sample Capital', category: 'GP', assets: ['PE Buyout'] });
  const r = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/signals.mjs'), tmp('signals-db', d), '--patch', tmp('signals-patch', { meetings: [{ id: 'sig-new' }, { id: 'sig-gp' }] }), '--json'], { encoding: 'utf8' }));
  const it = (r.candidates[0] || { items: [] }).items;
  ok('전략 신호: 신호보다 새 미팅 = 갱신 후보, 신호 없음 = 새 신호 후보, GP 제외', r.candidates.length === 1 && r.candidates[0].org === '샘플공제회'
    && it.length === 2 && it[0].strat === 'PD/DL' && it[0].now.s === '진행' && it[1].strat === '인프라 Debt' && it[1].now === null && it[0].meeting.id === 'sig-new');
}

// 태핑 플랜 밖 신호 주간 알림(scripts/tap_watch.mjs): 처음엔 플랜 작성일 뒤 신호만 새것, 그 뒤엔 seen 에 없는 것만
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const d = JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'));
  d.orgs.push({ id: 'tw1', name: '가상연금', type: '연기금', aliases: [], signals: { 'PE Buyout': { s: '관심', note: '가상', date: '2026-02-01' } } },
    { id: 'tw2', name: '가상GP', type: 'GP', aliases: [], signals: { 'PE Buyout': { s: '진행', note: '', date: '2026-02-01' } } },
    { id: 'tw3', name: '가상보험', type: '보험', aliases: [], signals: { 'PE Buyout': { s: '불가', note: '', date: '2026-02-01' } } });
  const db = tmp('tapw-db', d), seen = join(ROOT, 'tests', '_tapw-seen.txt');
  try { unlinkSync(seen); } catch {}
  const run = () => JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/tap_watch.mjs'), db, '--seen', seen, '--json'], { encoding: 'utf8' }));
  const a = run(), b = run();
  d.orgs[d.orgs.length - 3].signals['PE Buyout'] = { s: '진행', note: '가상', date: '2026-03-01' }; writeFileSync(db, JSON.stringify(d));
  const c = run();
  ok('태핑 플랜 밖 신호: 새것만(GP·불가 제외) → 두 번째는 0 → 신호가 바뀌면 다시', a.fresh.length === 1 && a.fresh[0].orgId === 'tw1' && a.fresh[0].cls === 'PE'
    && b.fresh.length === 0 && b.total === 1 && c.fresh.length === 1 && c.fresh[0].items[0].s === '진행');
  try { unlinkSync(seen); } catch {}
}

// 조직·인사 기사 주간 점검(scripts/reorg_watch.mjs --check): 앱 기관 약칭으로 맞추고, 같은 기사·같은 변동은 '이미 있음', 내정은 보도
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const db = tmp('rw-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'))), out = join(ROOT, 'tests', '_rw-patch.json');
  const src = (u) => [{ t: '가상일보', url: u, date: '2026-12-01' }];
  const r = execFileSync(process.execPath, [join(ROOT, 'scripts/reorg_watch.mjs'), db, '--check', tmp('rw-cand', [
    { org: '샘플공제회', d: '2026-01-10', k: '거론', t: '가상 CIO 후임 거론', src: src('https://example.com/a') },
    { org: '샘플공제회', d: '2026-12-01', k: '선임', t: '홍길동 CIO 선임', who: '홍길동', src: src('https://example.com/b') },
    { org: '샘플공제회', d: '2026-12-02', k: '내정', t: '가상 본부장 내정', who: '김가상', src: src('https://example.com/c') },
    { org: '가상생명', d: '2026-12-01', k: '선임', t: '가상 선임', src: src('https://example.com/d') }]), '--out', out], { encoding: 'utf8' });
  const pt = JSON.parse(readFileSync(out, 'utf8'));
  ok('조직·인사 기사: 이미 있는 기사 빼고, 인물 있음 표시, 내정은 보도, 앱에 없는 기관 알림', /이미 있음  샘플공제회/.test(r) && /새 제안  샘플공제회 2026-12-01 선임 홍길동 .*인물 있음/.test(r)
    && /앱에 없는 기관  가상생명/.test(r) && pt.orgs.length === 1 && pt.orgs[0].reorg.length === 2 && pt.orgs[0].reorg[1].st === '보도');
}

// 기관 이름 바꾸기(scripts/org_rename.mjs): 미팅·인물·태핑 플랜이 따라가고 예전 이름은 약칭, 원문은 그대로, 다른 기관 이름이면 멈춤
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const db = tmp('ren-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
  const run = (...a) => { try { execFileSync(process.execPath, [join(ROOT, 'scripts/org_rename.mjs'), db, ...a], { stdio: 'pipe' }); return true; } catch { return false; } };
  const before = JSON.parse(readFileSync(db, 'utf8')), raw0 = before.meetings.find((m) => m.org === '샘플공제회').raw;
  const okRun = run('샘플공제회', '샘플공제회 본사', '--alias', '샘플본사'), d = JSON.parse(readFileSync(db, 'utf8')), o = d.orgs.find((x) => x.id === 'sample');
  ok('기관 이름 바꾸기: 미팅·인물·태핑 플랜 따라감, 예전 이름은 약칭, 원문 그대로', okRun && o.name === '샘플공제회 본사' && o.aliases.includes('샘플공제회') && o.aliases.includes('샘플본사')
    && d.meetings.filter((m) => m.org === '샘플공제회 본사').length === 1 && d.people.every((p) => p.org !== '샘플공제회') && d.tap.classes[0].items.every((i) => i.org === '샘플공제회 본사')
    && d.meetings.find((m) => m.org === '샘플공제회 본사').raw === raw0 && !run('Sample Capital', '샘플공제회 본사') && !run('샘플공제회 본사', 'x', '--type', '없는업권'));
}

// 비밀번호 바꾸기(scripts/rekey.mjs): 전부 새 salt 하나로, 같은 바이트이던 보관본은 같은 바이트로, 지금 비밀번호가 틀리면 아무것도 안 바꿈
{
  mkdirSync(join(RKD, 'dash-hist'));
  copyFileSync(ENC, join(RKD, 'data.enc.json')); copyFileSync(DENC, join(RKD, 'dash.enc.json')); copyFileSync(LENC, join(RKD, 'lineup.enc.json'));
  copyFileSync(DENC, join(RKD, 'dash-hist', '2026-01.enc.json')); copyFileSync(HENC, join(RKD, 'dash-hist', '2025-12.enc.json'));
  const rk = (oldPw, newPw) => { try { execFileSync(process.execPath, [join(ROOT, 'scripts/rekey.mjs'), '--root=' + RKD], { env: { ...process.env, MEETING_DB_PASSWORD: oldPw, MEETING_DB_PASSWORD_NEW: newPw }, stdio: 'pipe' }); return true; } catch { return false; } };
  const before = readFileSync(join(RKD, 'data.enc.json'), 'utf8');
  const bad = !rk('wrong-password-123', PW2) && readFileSync(join(RKD, 'data.enc.json'), 'utf8') === before && !rk(PW, 'short');
  const good = rk(PW, PW2);
  const env = (f) => JSON.parse(readFileSync(join(RKD, f), 'utf8'));
  const salts = new Set(['data.enc.json', 'dash.enc.json', 'lineup.enc.json', 'dash-hist/2026-01.enc.json', 'dash-hist/2025-12.enc.json'].map((f) => env(f).salt));
  const chk = (f, pw) => { try { execFileSync(process.execPath, [join(ROOT, 'scripts/vault.mjs'), 'check', join(RKD, f)], { env: { ...process.env, MEETING_DB_PASSWORD: pw }, stdio: 'pipe' }); return true; } catch { return false; } };
  ok('비밀번호 바꾸기: 전부 새 salt 하나로·새 비밀번호로만 열림·보관본 같은 바이트·겉 기준일 그대로, 지금 비밀번호 틀리면 그대로',
    bad && good && salts.size === 1 && !salts.has(JSON.parse(before).salt) && chk('data.enc.json', PW2) && !chk('data.enc.json', PW) && chk('dash-hist/2025-12.enc.json', PW2)
    && readFileSync(join(RKD, 'dash.enc.json'), 'utf8') === readFileSync(join(RKD, 'dash-hist', '2026-01.enc.json'), 'utf8')
    && env('dash-hist/2025-12.enc.json').asof === JSON.parse(readFileSync(HENC, 'utf8')).asof);
}

// 대시보드 엑셀 원본 함께 쓰기(scripts/xlsm.mjs): 가상 파일과 임시 git 저장소로 — 두 곳이 같은 판을 받아 고치면 먼저 올린 쪽만, 나중 쪽은 멈춤
{
  const T = mkdtempSync(join(tmpdir(), 'xlsm-')), bare = join(T, 'r.git'), X = (n, body) => { const f = join(T, n); writeFileSync(f, Buffer.concat([Buffer.from([0x50, 0x4b, 3, 4]), Buffer.from(body + ' xl/vbaProject.bin')])); return f; };
  execFileSync('git', ['init', '-q', '--bare', bare]);
  const run = (args, pw = PW, data = ENC, extra = {}) => { try { return { c: 0, o: execFileSync(process.execPath, [join(ROOT, 'scripts/xlsm.mjs'), ...args, '--remote=' + bare, '--data=' + data], { env: { ...process.env, MEETING_DB_PASSWORD: pw, ...extra }, stdio: 'pipe' }).toString() }; } catch (e) { return { c: e.status, o: String(e.stderr) }; } };
  const A = join(T, 'a'), B = join(T, 'b'), C = join(T, 'c'), td = join(T, 'tools'); mkdirSync(td); writeFileSync(join(td, 'demo.py'), 'print(1)\n');
  const v1 = X('20260105_가상_대시보드_v1.xlsm', 'one'), v2 = X('20260105_가상_대시보드_v2.xlsm', 'two'), v3 = X('20260105_가상_대시보드_v3.xlsm', 'three');
  const none = run(['pull', A]).c === 4;
  const first = run(['push', v1, '--first', '--by', '가', '--note', '처음', '--tools', td]).c === 0 && run(['push', v1, '--first', '--by', '가', '--note', '또']).c === 3;
  const got = run(['pull', A]).c === 0 && run(['pull', B]).c === 0 && readFileSync(join(A, '20260105_가상_대시보드_v1.xlsm')).equals(readFileSync(v1)) && readFileSync(join(A, 'tools', 'demo.py'), 'utf8') === 'print(1)\n';
  const same = run(['push', v1, '--base', A, '--by', '가', '--note', '같은 이름']).c === 2;
  const win = run(['push', v2, '--base', A, '--by', '가', '--note', '환율']).c === 0, lose = run(['push', v3, '--base', B, '--by', '나', '--note', '늦음']);
  const again = run(['pull', B]).c === 0 && run(['push', v3, '--base', B, '--by', '나', '--note', '다시']).c === 0 && run(['pull', C]).c === 0 && readFileSync(join(C, '20260105_가상_대시보드_v3.xlsm')).equals(readFileSync(v3)) && existsSync(join(C, 'tools', 'demo.py'));
  const g = (...a) => { try { return execFileSync('git', ['-C', bare, ...a], { stdio: 'pipe' }).toString(); } catch { return '{}'; } };
  const one = g('rev-list', '--count', 'dash-xlsm').trim() === '1', raw = g('show', 'dash-xlsm:dash.xlsm.enc.json');
  const shut = !/가상|vbaProject|xlsm"/.test(raw) && JSON.parse(raw).salt === JSON.parse(readFileSync(ENC, 'utf8')).salt && run(['info'], 'wrong-password').c === 1 && run(['pull', join(ROOT, 'tests', '_xlsm-in')]).c === 2 && !existsSync(join(ROOT, 'tests', '_xlsm-in'));
  const nomac = join(T, '20260106_가상_v1.xlsm'); writeFileSync(nomac, Buffer.from([0x50, 0x4b, 3, 4, 1, 2, 3, 4]));
  const mac = run(['push', nomac, '--base', C, '--by', '가', '--note', '매크로 없음']).c === 1 && run(['push', v3, '--base', C, '--by', '가', '--note', 'x'], 'wrong-password').c === 1;
  const rk = run(['rekey'], PW, join(RKD, 'data.enc.json'), { MEETING_DB_PASSWORD_NEW: PW2 }).c === 0 && run(['info'], PW2).c === 0 && run(['info'], PW).c === 1;
  ok('엑셀 원본 함께 쓰기: 처음 올리기·받기 같은 바이트·도구 같이·먼저 올린 쪽만(나중은 멈춤)·다시 받아 올리기·최신본 하나만·겉에 이름 없음·매크로 빠진 파일 막음·비밀번호 바꾸기',
    none && first && got && same && win && lose.c === 3 && /먼저 올렸/.test(lose.o) && again && one && shut && mac && rk, JSON.stringify({ none, first, got, same, win, lose: lose.c, again, one, shut, mac, rk }));
  rmSync(T, { recursive: true, force: true });
}

// 메일 서명 → 인물·조직도(scripts/mailsig.mjs): 서명 글자 그대로만, 앱 기관만, 부서 이동은 조직·인사 변동으로
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const db = tmp('mailsig-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
  const run = (mails, dry = true) => { try { return execFileSync(process.execPath, [join(ROOT, 'scripts/mailsig.mjs'), db, tmp('mailsig-in', { mails }), ...(dry ? ['--dry-run'] : [])], { encoding: 'utf8' }); } catch (e) { return 'ERR ' + (e.stderr || ''); } };
  const raw = '김가상 Kim Gasang\n샘플공제회 대체투자부 / 인프라팀 / 과장\nTel 02-000-0000  E-mail gasang@sample.example';
  const mail = (o = {}) => ({ id: 'm1', date: '2026-12-17', from: 'gasang@sample.example', body: '안녕하세요.\n\n' + raw + '\n', sigs: [{ raw, name: '김가상', orgText: '샘플공제회', dept: '대체투자부', team: '인프라팀', title: '과장', phone: '02-000-0000', email: 'gasang@sample.example', ...o }] });
  ok('메일 서명: 앱 기관에 새 인물', /인물 추가 샘플공제회 김가상 \(대체투자부 · 인프라팀 · 과장\)/.test(run([mail()])));
  ok('메일 서명: 서명에 없는 값은 거부', run([mail({ title: '부장' })]).startsWith('ERR') );
  { const r82 = raw.replace('Tel 02-000-0000', 'Tel +82 2-000-0000'), m82 = mail({ raw: r82 }); m82.body = r82;
    ok('메일 서명: +82 번호 = 0 번호', /인물 추가 샘플공제회 김가상/.test(run([m82]))); }
  { const er = 'Gasang Kim\nVice President\n샘플공제회', em = { id: 'm3', date: '2026-12-17', from: 'gk@sample.example', body: er, sigs: [{ raw: er, name: 'Gasang Kim', orgText: '샘플공제회', title: 'Vice President', email: 'gk@sample.example' }] };
    ok('메일 서명: 영문 이름은 띄어쓰기 그대로', /인물 추가 샘플공제회 Gasang Kim /.test(run([em]))); }
  const lifeRaw = raw.replace('샘플공제회', '가상생명');
  ok('메일 서명: 앱에 없는 기관은 넣지 않고 알림', /앱에 없는 기관\(국내 LP 같음[^\n]*\n  가상생명/.test(run([{ id: 'm0', date: '2026-12-17', from: 'gasang@life.example', body: lifeRaw, sigs: [{ raw: lifeRaw, name: '김가상', orgText: '가상생명', title: '과장', email: 'gasang@life.example' }] }])));
  { // 약칭이 그룹 이름뿐인 기관(가상화재 = '가상')에 같은 그룹의 다른 회사(가상증권) 서명이 붙지 않게(2026-12-31)
    const keep = readFileSync(db, 'utf8'), D = JSON.parse(keep); D.orgs.push({ ...D.orgs[0], id: 'o-grp', name: '가상화재', aliases: ['가상'], domains: [], reorg: [] }); writeFileSync(db, JSON.stringify(D));
    const grp = (co) => { const r = `${co} 투자팀 과장 김가상\nE: gasang@grp.example`; return run([{ id: 'g', date: '2026-12-17', from: 'gasang@grp.example', body: r, sigs: [{ raw: r, name: '김가상', orgText: co, team: '투자팀', title: '과장', email: 'gasang@grp.example' }] }]); };
    ok('메일 서명: 그룹 약칭만 같은 다른 회사는 넣지 않음', /앱에 없는 기관\(국내 LP 같음[^\n]*\n  가상증권/.test(grp('가상증권')) && !/인물 추가/.test(grp('가상증권')) && /인물 추가 가상화재 김가상/.test(grp('가상화재해상보험')) && /인물 추가 가상화재 김가상/.test(grp('가상')));
    writeFileSync(db, keep); }
  run([mail()], false);
  const moved = { ...mail(), id: 'm2', date: '2026-12-20' };
  moved.body = moved.body.replace('인프라팀 / 과장', '기업금융팀 / 차장'); moved.sigs = [{ ...moved.sigs[0], raw: moved.sigs[0].raw.replace('인프라팀 / 과장', '기업금융팀 / 차장'), team: '기업금융팀', title: '차장' }];
  const out = run([moved], false), after = JSON.parse(readFileSync(db, 'utf8')), org = after.orgs.find((o) => o.name === '샘플공제회');
  ok('메일 서명: 메모에 변경 기록을 남기지 않음', !/메일 서명/.test(after.people.find((p) => p.name === '김가상').note || ''));
  ok('메일 서명: 팀이 바뀌면 이동·승진 변동', /team 인프라팀 → 기업금융팀/.test(out) && (org.reorg || []).some((e) => e.k === '이동' && e.who === '김가상') && (org.reorg || []).some((e) => e.k === '승진' && e.to === '차장') && (org.domains || []).includes('sample.example'));
  { // '데이터가 덜 새게' 18번(2026-12-21): 같은 부서를 다르게 적은 서명은 기존 표기로 — 매시 도는 반영이 조직도를 두 부서로 쪼개지 않게(scripts/dept.mjs)
    const { deptNear } = await import(new URL('../scripts/dept.mjs', import.meta.url));
    ok('메일 서명: 비슷한 부서 이름 규칙(짧은 이름 뒤에 일반어·단위만 붙은 것만 같은 부서)', deptNear('인프라', '인프라투자실') && deptNear('인프라 투자부문', '인프라') && deptNear('대체투자부(기업)', '대체투자부 (기업금융)')
      && !deptNear('인프라', 'LDI 인프라') && !deptNear('여신운용부', '여신운용본부') && !deptNear('대체투자부', '대체투자부문') && !deptNear('투자부', '투자운용실') && !deptNear('대체투자부', '대체투자팀'));
    const sig2 = (name, dept, id) => { const r = `${name}\n샘플공제회 ${dept} / 과장\nE-mail ${id}@sample.example`; return { id, date: '2026-12-21', from: `${id}@sample.example`, body: r, sigs: [{ raw: r, name, orgText: '샘플공제회', dept, title: '과장', email: `${id}@sample.example` }] }; };
    const put = (...ps) => { const D = JSON.parse(readFileSync(db, 'utf8')); for (const [name, dept] of ps) D.people.push({ id: 'p-x' + D.people.length, name, org: '샘플공제회', dept, team: '', title: '과장', email: '' }); writeFileSync(db, JSON.stringify(D)); };
    const cur = () => JSON.parse(readFileSync(db, 'utf8')), moves = () => (cur().orgs.find((o) => o.name === '샘플공제회').reorg || []).filter((e) => e.k === '이동').length;
    put(['박가상', '인프라'], ['최가상', '부동산투자부'], ['정가상', '부동산금융부']);
    const o1 = run([sig2('이가상', '인프라투자실', 'lee')], false);
    ok('메일 서명: 비슷한 부서 이름은 기존 표기로(새 인물)', /부서 표기 '인프라투자실' → 기존 '인프라'/.test(o1) && cur().people.find((p) => p.name === '이가상').dept === '인프라');
    const k = { ...mail(), id: 'm4', date: '2026-12-21' }; k.sigs = [{ ...k.sigs[0], dept: '대체투자', team: '', title: '' }];
    const mv0 = moves(), o2 = run([k], false);
    ok('메일 서명: 지금 부서를 다르게 적은 서명은 그 사람 표기 그대로(이동 아님)', /부서 표기 '대체투자' → 기존 '대체투자부'/.test(o2) && cur().people.find((p) => p.name === '김가상').dept === '대체투자부' && moves() === mv0);
    ok('메일 서명: 비슷한 기존 부서가 여럿이면 서명 표기로 넣고 확인', /확인  .*서명 부서 '부동산' 가 기존 표기 여럿\('부동산투자부', '부동산금융부'\)/.test(run([sig2('한가상', '부동산', 'han')])));
    put(['서가상', '인프라투자실']);
    ok('메일 서명: 이미 갈라진 부서 표기는 하나로 맞출지 확인', /확인  기관 샘플공제회: 부서 표기 '인프라'\(2명\)·'인프라투자실'\(1명\)/.test(run([sig2('오가상', '기업금융부', 'oh')])));
  }
  { // '데이터가 덜 새게' 20번: 휴직·퇴사·이동으로 적힌 사람의 새 서명 → 돌아왔는지 확인(상태는 사람이 정한다)
    const D = JSON.parse(readFileSync(db, 'utf8')), q = D.people.find((p) => p.name === '김가상'); q.status = '퇴사'; q.statusAt = '2026-12-01'; writeFileSync(db, JSON.stringify(D));
    const o = run([{ ...mail(), id: 'm5', date: '2026-12-22' }], false);
    ok('메일 서명: 퇴사·휴직으로 적힌 사람의 새 서명은 돌아왔는지 확인(상태는 그대로)', /확인  .*샘플공제회 김가상: 앱에는 '퇴사'\(2026-12-01\)인데 새 메일 서명/.test(o) && JSON.parse(readFileSync(db, 'utf8')).people.find((p) => p.name === '김가상').status === '퇴사', o);
  }
}

// 앱 정정 요청(upsert fixes — 그 밖에 ⑤ 2026-12-21, docs/CONVERT.md '앱 정정 요청'): 준 값 그대로(빈칸 = 지우기)·고칠 수 있는 칸만·요약정리·원문·기관 이름은 거부·설명은 '확인' 줄
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const f = tmp('fix-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
  const up = (patch, dry) => { try { return { ok: true, out: execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, tmp('fix-patch', patch), ...(dry ? ['--dry-run'] : [])], { encoding: 'utf8', stdio: 'pipe' }) }; }
    catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; } };
  const day = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const a = up({ fixes: [
    { k: 'meeting', id: '20260115-sample-lp', set: { dept: '대체투자2팀', assets: ['PD/DL'], org: '샘공' }, note: '가상 설명' },
    { k: 'org', id: 'sample', set: { prefs: '가상 선호', signals: { 'PD/DL': { s: '관심', note: '가상 근거', date: '2026-02-01' } } } },
    { k: 'person', id: 'p-test1', set: { mobile: '', status: '휴직', org: '샘공' } },
    { k: 'meeting', id: '20260110-sample-gp', resolve: ['원문 잘림', '없는 표시'] }] });
  const D = JSON.parse(readFileSync(f, 'utf8')), m = D.meetings.find((x) => x.id === '20260115-sample-lp'), g = D.meetings.find((x) => x.id === '20260110-sample-gp'), o = D.orgs[0], q = D.people[0];
  ok('정정 요청(upsert fixes): 준 값 그대로(빈칸 = 지우기)·기관은 표준명·전략 시그널 전략별·확인했음 = 표시 지움·설명은 확인 줄',
    a.ok && m.dept === '대체투자2팀' && m.assets.join() === 'PD/DL' && m.org === '샘플공제회' && a.out.includes('기관 "샘공" → 표준명 "샘플공제회"') && /^20\d\d-/.test(m.updatedAt)
    && o.prefs === '가상 선호' && o.signals['PD/DL'].s === '관심' && q.mobile === '' && q.status === '휴직' && q.statusAt === day && q.org === '샘플공제회'
    && !g.flags.includes('원문 잘림') && a.out.includes('지울 확인 표시 "없는 표시" 가 없음') && /확인  미팅 20260115-sample-lp: 가상 설명/.test(a.out), a.out);
  const b = up({ fixes: [{ k: 'meeting', id: '20260115-sample-lp', set: { body: 'x' } }] }, true), c = up({ fixes: [{ k: 'org', id: 'sample', set: { name: '새 이름' } }] }, true);
  const d = up({ fixes: [{ k: 'person', id: 'p-test1', set: { org: '없는가상기관' } }] }, true), e = up({ fixes: [{ k: 'meeting', id: 'no-such', set: { dept: 'x' } }] }, true);
  const h = up({ fixes: [{ k: 'meeting', id: '20260115-sample-lp', set: { date: '2026/01/15', source: 'x' } }, { k: 'person', id: 'p-test1', set: { status: '출장' } }, { k: 'org', id: 'sample', set: { signals: { 'PD/DL': { s: '좋음' } } } }] }, true);
  ok('정정 요청(upsert fixes): 요약정리·기관 이름·없는 기관·없는 레코드·날짜·출처·재직 상태·신호 값이 틀리면 저장 거부',
    !b.ok && b.out.includes('요약정리(body)는 정정 요청으로 바꾸지 않음') && !c.ok && c.out.includes('org_rename.mjs') && !d.ok && d.out.includes('기관 "없는가상기관" 프로필 없음')
    && !e.ok && e.out.includes('meeting no-such 없음') && !h.ok && h.out.includes('date "2026/01/15"') && h.out.includes('source — 출처는') && h.out.includes('status "출장"') && h.out.includes('전략 시그널 PD/DL='),
    JSON.stringify({ b, c, d, e, h }));
}

// 확인 메모는 DB 에 넣지 않는다(사용자 요청 2026-12-24: '이름 확인: … (STT …) 이런거 적지마')
{
  const f = join(ROOT, 'tests', '_flag-db.json'), p = join(ROOT, 'tests', '_flag-patch.json');
  writeFileSync(f, readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'));
  writeFileSync(p, JSON.stringify({ meetings: [{ id: '20260201-flag', date: '2026-02-01', org: '샘플공제회', orgType: '공제회', category: 'LP', dept: '투자팀', attendees: '', kbAttendees: '', assets: [], tags: [], nextAction: '', source: '가상', body: '■ 요약\n- 가상', raw: '가상', flags: ["이름 확인: 가상(STT '가샹')", '날짜 확인: 가상', '원문 잘림', '내부용'] }] }));
  let out = ''; try { out = execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), f, p], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { out = 'ERR ' + String(e.stdout || '') + String(e.stderr || ''); }
  const m = JSON.parse(readFileSync(f, 'utf8')).meetings.find((x) => x.id === '20260201-flag');
  ok("upsert: '이름 확인·날짜 확인' 표시는 빼고 '원문 잘림·내부용'만 남김", !!m && m.flags.join() === '원문 잘림,내부용', out);
  for (const x of [f, p]) { try { unlinkSync(x); } catch {} }
}

// 명함 → 인물(scripts/cards.mjs → mailsig --card, 그 밖에 ⑤ — docs/MAILSIG.md '명함 → 인물'): 명함 앱 CSV(EUC-KR)·vCard·옮겨 적은 명함, 칸 나누기, 앱 정보가 더 최근이면 빈 칸만
{
  const tmp = (n, o) => { const f = join(ROOT, 'tests', `_${n}.json`); writeFileSync(f, JSON.stringify(o)); return f; };
  const db = tmp('cards-db', JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8')));
  const run = (file, ...a) => { try { return execFileSync(process.execPath, [join(ROOT, 'scripts/cards.mjs'), db, file, ...a], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { return 'ERR ' + String(e.stdout || '') + String(e.stderr || ''); } };
  // EUC-KR(명함 앱·예전 엑셀 CSV) — Node 에 EUC-KR 인코더가 없어 디코더로 표를 만든다
  const ek = new Map(), dec = new TextDecoder('euc-kr');
  for (let x = 0xb0; x <= 0xc8; x++) for (let y = 0xa1; y <= 0xfe; y++) { const ch = dec.decode(Uint8Array.from([x, y])); if (ch.length === 1 && !ek.has(ch)) ek.set(ch, [x, y]); }
  const euc = (t) => Buffer.from([...t].flatMap((ch) => (ch.charCodeAt(0) < 128 ? [ch.charCodeAt(0)] : ek.get(ch) || [63])));
  const csv = join(ROOT, 'tests', '_cards.csv'), vcf = join(ROOT, 'tests', '_cards.vcf');
  writeFileSync(csv, euc('이름,회사명,부서,직책,휴대폰,회사전화,이메일,주소,등록일\n김명함,샘공,대체투자본부 인프라팀,차장/팀장,+82 10-1234-5678,02-123-4567 (내선 89),card@sample.example,가상시 가상로,2026.12.01\n'
    + '박외부,없는가상회사,투자팀,VP,,,park@nowhere.example,,2026-12-02\n,샘플공제회,,,,,,,\n'));
  const o1 = run(csv, '--dry-run');
  ok('명함: EUC-KR CSV 머리글 읽기·직급/직책·부서/팀 나누기·+82 → 010·내선, 앱에 없는 기관은 알림, 이름 없는 줄은 건너뜀',
    o1.includes('명함 3장 읽음 · 넣을 것 2 · 건너뜀 1') && o1.includes('인물 추가 샘플공제회 김명함 (대체투자본부 · 인프라팀 · 차장)') && /앱에 없는 기관\(GP·기타[^\n]*\n  없는가상회사/.test(o1), o1);
  run(csv);
  const k = JSON.parse(readFileSync(db, 'utf8')).people.find((p) => p.name === '김명함') || {};
  ok('명함: 저장 — 직책·휴대폰·전화·내선·출처 명함', k.role === '팀장' && k.mobile === '010-1234-5678' && k.phone === '02-123-4567' && k.ext === '89' && k.source === '명함 2026-12-01' && k.sigAt === '2026-12-01', JSON.stringify(k));
  const qpe = (t) => [...Buffer.from(t)].map((x) => '=' + x.toString(16).toUpperCase().padStart(2, '0')).join('');
  writeFileSync(vcf, ['BEGIN:VCARD', 'VERSION:2.1', `N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:${qpe('홍')};${qpe('길동')};;;`, 'ORG:샘플공제회;가상다른팀', 'TITLE:상무',
    'TEL;CELL:010-0000-0000', 'TEL;WORK;VOICE:02-555-6666', 'TEL;FAX:02-555-6667', 'REV:20251201T000000Z', 'END:VCARD', ''].join('\r\n'));
  const o2 = run(vcf, '--dry-run');
  ok('명함: vCard(QP 한글 이름·ORG 부서·팩스 뺌) — 앱 정보(미팅 2026-01-15)보다 예전 명함이면 빈 칸(전화)만, 부서·직급은 그대로',
    o2.includes("dept '대체투자팀' 그대로(앱 정보가 명함보다 최근") && o2.includes("title '팀장' 그대로") && o2.includes('인물 수정 샘플공제회 홍길동: phone (빈칸) → 02-555-6666') && !o2.includes('6667'), o2);
  const ph = tmp('cards-photo', { cards: [{ raw: '샘플공제회 대체투자팀 과장 최명함 010-2222-3333', name: '최명함', orgText: '샘플공제회', dept: '대체투자팀', title: '차장', mobile: '010-2222-3333' }] });
  const o3 = run(ph, '--dry-run');
  ok('명함: 옮겨 적은 명함(JSON)은 명함 글자(raw)에 없는 값이면 저장 거부', o3.startsWith('ERR') && o3.includes('명함에 없는 값: title "차장"'), o3);
  for (const x of [csv, vcf, ph, db]) { try { unlinkSync(x); } catch {} }
}

// 대시보드 약정 LP ↔ 앱 기관 연결 점검(scripts/dash_lp_link.mjs — '데이터가 덜 새게' 19번, 대시보드를 업데이트할 때마다 보고)
{
  const j = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/dash_lp_link.mjs'), join(ROOT, 'tests/dash-fixture.json'), join(ROOT, 'tests/fixture.json'), '--json'], { encoding: 'utf8' }));
  ok('약정 LP 연결 점검: 약칭·괄호 표기로 붙는 기관은 연결, 안 되는 곳은 약정 USD 순(약정내역에만 있는 표기 포함)',
    j.lp === 3 && j.linked === 1 && j.unlinked.map((x) => x.l).join() === '가상분할,가상기관B' && j.unlinked[0].onlyCm && !j.unlinked[1].onlyCm && j.unlinked[0].y1 === '2026');
  const seen = join(ROOT, 'tests', '_lplink-seen.txt'), lr = () => execFileSync(process.execPath, [join(ROOT, 'scripts/dash_lp_link.mjs'), join(ROOT, 'tests/dash-fixture.json'), join(ROOT, 'tests/fixture.json'), '--seen', seen], { encoding: 'utf8' });
  try { unlinkSync(seen); } catch {}
  const r1 = lr(), r2 = lr(); writeFileSync(seen, readFileSync(seen, 'utf8').split('\n').slice(1).join('\n')); const r3 = lr();
  ok('약정 LP 연결 점검: --seen 은 처음엔 기억만, 다음부터 새로 안 붙는 표기만(이름 대신 해시)', /처음 실행/.test(r1) && /새로 안 붙는 표기 없음/.test(r2) && /새로 연결 안 됨[^\n]*\n +1\. 가상/.test(r3) && !/가상/.test(readFileSync(seen, 'utf8')));
  try { unlinkSync(seen); } catch {}
}

// 보안 정책(CSP): 인라인 스크립트 해시가 index.html 과 맞는지
ok('CSP 해시 맞음', (() => { try { execFileSync(process.execPath, [join(ROOT, 'scripts/csp.mjs'), '--check'], { stdio: 'pipe' }); return true; } catch { return false; } })());

// 대시보드 다듬기(scripts/dash_curate.py): 작업 기록(금감원 보고·출처 설명·시트별 열)을 빼고 시트 순서·묶음·숨김을 정한다
{
  const f = join(ROOT, 'tests', '_curate.json');
  const tbl = (title, cols) => ({ t: 'table', title, cols: cols.map((l, i) => ({ k: 'c' + i, l, f: 'text' })), rows: [{ c: Object.fromEntries(cols.map((l, i) => ['c' + i, '가상'])) }] });
  writeFileSync(f, JSON.stringify({ fx: { usd: 1000 }, sheets: [
    { name: '2026 RFP·RFI', group: 'x', short: 'x', view: [tbl('목록', ['기관'])] },
    { name: '검증', group: 'x', short: 'x', view: [] },
    { name: '약정 통계', group: 'x', short: 'x', view: [
      { t: 'kpis', items: [{ l: '약정 건수', v: 1, s: '수수료 USD 1,000,000' }, { l: '금감원 보고 중', v: 1 }] },
      { t: 'notes', items: ['가상 출처 설명'] },
      tbl('금감원 보고 여부별', ['구분']),
      tbl('기관별 — 2010~현재 (기관명 통일 집계)', ['기관명', '2010~21 약정 건수', 'USD 환산', '함께 집계한 표기'])] },
    { name: 'KPI 실적 요약', group: 'x', short: 'x', view: [] },
    { name: '가상 시딩 관리판', group: 'x', short: 'x', view: [
      { t: 'kpis', items: [{ l: '약정금액(원화 환산)', v: 1 }, { l: '누적 인출', v: 1 }] },
      { t: 'table', id: 'sd', cols: [{ k: 'no', l: 'No', f: 'n0' }, { k: 'ck', l: '약정(억원)', f: 'wk' }, { k: 'cfx', l: '약정(외화)' }], rows: [
        { c: { no: 1, ac: 'PE', ap: 300000000, apc: 'KRW', ck: 298000000, cf: 220000, cfx: 'USD 220,000', dr: 100000000 } },
        { c: { no: 2, ac: 'PC', ap: 100000, apc: 'USD', ck: 80000000, dr: 100000000 } }] },
      { t: 'table', id: 'sm', cols: [{ k: 'C', l: '자산군' }, { k: 'D', l: '개수', f: 'n0' }, { k: 'E', l: '약정금액(원)', f: 'won' }],
        rows: [{ c: { C: 'PE', D: 1, E: 1 } }, { c: { C: 'PC', D: 1, E: 1 } }], foot: [{ c: { C: '합계', D: 2, E: 2 } }] }] }] }));
  execFileSync('python3', [join(ROOT, 'scripts/dash_curate.py'), f], { stdio: 'pipe' });
  execFileSync('python3', [join(ROOT, 'scripts/dash_curate.py'), f], { stdio: 'pipe' });   // 두 번 돌려도 같아야 한다
  const c = JSON.parse(readFileSync(f, 'utf8')), st = c.sheets.find((x) => x.name === '약정 통계');
  ok('대시보드 다듬기: 시트 순서·검증 숨김', c.sheets.map((x) => x.short).join(',') === '약정 현황 (2010~),KPI 실적 요약,RFP·RFI,시딩 관리판');   // 흐름 순서(① 계약 → ② 약정 → ③ 청구 → ④ 입금) 뒤에 실적·영업·시딩
  {
    const sd = c.sheets.find((x) => x.short === '시딩 관리판').view, fund = sd[1].rows.map((r) => r.c);
    ok('시딩 약정 = 심사 승인금액(원화 그대로·외화는 기준일 환율)', fund[0].ck === 300000000 && !fund[0].cfx && fund[1].ck === 100000000 && fund[1].cfx === 'USD 100,000.00'
      && sd[0].items[0].v === 4 && sd[0].items[1].s === '소진율 50.0%' && sd[2].rows[0].c.E === 300000000 && sd[2].foot[0].c.E === 400000000);
  }
  ok('대시보드 다듬기: 금감원·출처 설명 빼고 합계 열만', st.view.length === 2 && st.view[0].items.length === 1
    && st.view[1].cols.map((x) => x.l).join(',') === '기관명,USD 환산' && st.view[1].title === '기관별 (2010~현재)');
  ok('대시보드 다듬기: 억원 함께(카드 문장 한 번만)', st.view[0].items[0].s === '수수료 USD 1,000,000 (≈ 10.00억)');
}

// 금액은 소수점 둘째 자리(Fee·약정금액 등): 금액 칸·카드·막대만 2자리 형식으로, 건수·원 단위는 그대로
{
  const f = join(ROOT, 'tests', '_money.json');
  writeFileSync(f, JSON.stringify({ fx: { usd: 1000 }, sheets: [{ name: '가상 약정', group: 'x', short: 'x', view: [
    { t: 'kpis', items: [{ l: '2026 약정', v: 1, f: 'n0', u: 'USD M' }, { l: '등록 건수', v: 3, f: 'n0', u: '건' }] },
    { t: 'bars', title: '가상 순위', sub: '억원', f: 'eok1', items: [{ l: 'a', v: 1 }] },
    { t: 'table', title: '가상 표', cols: [{ k: 'a', l: '수수료(USD)', f: 'usd' }, { k: 'b', l: '약정 건수', f: 'n0' }, { k: 'c', l: '총약정금액', f: 'amt' },
      { k: 'd', l: 'Fee(bp)', f: 'n1' }, { k: 'e', l: '수익(원)', f: 'won' }, { k: 'g', l: 'KRW 기준', f: 'n0' }], rows: [{ c: { a: 1, b: 1, c: 1, d: 1, e: 1, g: 1 } }] }] }] }));
  execFileSync('python3', [join(ROOT, 'scripts/dash_curate.py'), f], { stdio: 'pipe' });
  const v = JSON.parse(readFileSync(f, 'utf8')).sheets[0].view, fs = Object.fromEntries(v[2].cols.map((x) => [x.l, x.f]));
  ok('금액은 소수점 둘째 자리(금액 칸·카드·막대 → 2자리, 건수·원 단위는 그대로)', v[0].items[0].f === 'm2' && v[0].items[1].f === 'n0' && v[1].f === 'eok'
    && fs['수수료(USD)'] === 'usd2' && fs['총약정금액'] === 'amt' && fs['Fee(bp)'] === 'm2' && fs['약정 건수'] === 'n0' && fs['수익(원)'] === 'won' && fs['KRW 기준'] === 'n0');
}

// 기관별 약정금액·수수료는 항상 보이게(가상 데이터): 약정내역(2022~) '전체'에 총약정금액·수수료 합계, 기관별 약정 행·묶음 머리·약정 현황 기관별 표에 수수료
{
  const f = join(ROOT, 'tests', '_fees.json');
  const amt = (k, l, f2 = 'amt') => ({ k, l, f: f2 });
  writeFileSync(f, JSON.stringify({ fx: { usd: 1000 }, sheets: [
    { name: '약정 통계', group: 'x', short: 'x', view: [{ t: 'table', id: 's5', title: '기관별 (2010~현재)', cols: [{ k: 'B', l: '기관명', f: 'text' }, { k: 'H', l: 'USD 환산', f: 'n2' }],
      rows: [{ c: { B: '가상기관', H: 30 } }, { c: { B: '가상증권', H: 5 } }], card: { title: 'B', amt: 'H', meta: [] } }] },
    { name: '기관별 약정(2010~현재)', group: 'x', short: 'x', view: [{ t: 'table', id: 'og', title: '기관별 약정 목록', cols: [{ k: 'ab', l: '펀드(약칭)', f: 'text' }, { k: 'gp', l: '운용사', f: 'text' }, amt('am', '총약정금액'), { k: 'us', l: 'USD 환산', f: 'usd' }],
      secs: [{ h: '1. 가상기관', s: '2건 · USD 30.00M', rows: [{ c: { ab: 'F1', gp: 'G1', am: 20e6, us: 20e6 } }, { c: { ab: 'F2', gp: 'G2', am: 10e6, us: 10e6 } }] },
             { h: '2. 가상증권', s: '1건 · USD 5.00M', rows: [{ c: { ab: 'F1', gp: 'G1', am: 5e6, us: 5e6 } }] }], foot: [{ l: '합계', c: { us: 35e6 } }], card: { title: 'ab', amt: 'us', meta: [] } }] },
    { name: '약정내역(2022~현재)', group: 'x', short: 'x', view: [{ t: 'table', id: 'cm', title: '기관별 약정내역', cols: [{ k: 'ab', l: '펀드(약칭)', f: 'text' }, { k: 'lp', l: '기관명', f: 'text' }, { k: 'gp', l: '운용사', f: 'text' },
        { k: 'cy', l: '통화', f: 'tag', d: 1 }, { k: 'am', l: '총약정금액', f: 'amt', ck: 'cy', d: 1 }, { k: 'st', l: '상태', f: 'tag' },
        { k: 'u2026', l: '2026 USD 환산', f: 'usd' }, { k: 'f2026', l: '2026 수수료(USD)', f: 'usd' }, { k: 'r2026', l: '2026 수수료율', f: 'pct2' }, { k: 'u2025', l: '2025 USD 환산', f: 'usd' }, { k: 'f2025', l: '2025 수수료(USD)', f: 'usd' }, { k: 'r2025', l: '2025 수수료율', f: 'pct2' }],
      rows: [{ c: { ab: 'F1', lp: '가상기관(가상계정)', gp: 'G1', cy: 'USD', am: 20e6, f2025: 1000, f2026: 500, u2025: 10e6, r2025: 0.001, u2026: 10e6, r2026: 0.0005, st: '수취완료' } }, { c: { ab: 'F2', lp: '가상기관', gp: 'G2', cy: 'USD', am: 10e6 } },
             { c: { ab: 'F1', lp: '가상증권 PI', gp: 'G1', cy: 'USD', am: 5e6, f2026: 200, r2026: 0.0004 } }, { c: { ab: 'F9', lp: '가상기관', gp: 'G9', cy: 'USD', am: 1e6, f2026: 50 } }],
      foot: [{ l: '합계', c: { f2025: 1000, f2026: 750 } }],
      pick: { l: '연도', opts: ['전체', '2026', '2025'], def: '전체', cols: { '전체': [], 2026: ['u2026', 'f2026'], 2025: ['u2025', 'f2025'] } }, card: { title: 'ab', amt: '@u', meta: ['@f'] } }] },
  ] }));
  execFileSync('python3', [join(ROOT, 'scripts/dash_curate.py'), f], { stdio: 'pipe' });
  execFileSync('python3', [join(ROOT, 'scripts/dash_curate.py'), f], { stdio: 'pipe' });   // 두 번 돌려도 같게
  const c = JSON.parse(readFileSync(f, 'utf8')), T = (re) => c.sheets.find((x) => re.test(x.name)).view[0];
  const cm = T(/^약정내역/), og = T(/^기관별 약정/), s5 = T(/^약정 통계/), cmc = cm.cols.map((x) => x.k);
  const cmr = cm.secs.flatMap((x) => x.rows);
  ok('약정내역(2022~) 전체에 총약정금액·수수료 합계', !cm.cols.find((x) => x.k === 'am').d && cmc.indexOf('ft') === cmc.indexOf('am') + 1 && cm.pick.cols['전체'].join() === 'ft,rt'
    && cmr.map((r) => r.c.ft).join() === '1500,200,0,50' && cm.foot[0].c.ft === 1750);
  ok('약정내역(2022~) 수수료율: 여러 해면 USD 환산 가중평균·한 해면 엑셀 값·휴대폰 카드는 지금 보기의 율', cmc.indexOf('rt') === cmc.indexOf('ft') + 1
    && cmr[0].c.rt === 0.00075 && cmr[1].c.rt === 0.0004 && cmr[2].c.rt === undefined && cm.card.meta.join() === '@f,@r');
  ok('약정내역(2022~) 펀드별 묶음(처음 나온 순서·합계는 앱이 계산)', cm.secsum === 1 && !cm.rows && cm.secs.map((x) => `${x.h}:${x.rows.length}`).join() === 'F1:2,F2:1,F9:1'
    && cm.secs[0].s === 'G1' && cm.cols.find((x) => x.k === 'am').sumc === 1);
  const ogr = og.secs.map((x) => x.rows.map((r) => r.c.fe).join('/')).join(';');
  ok('기관별 약정: 행마다 수수료(괄호·부서 꼬리 표기 맞춤), 묶음 머리 합계', ogr === '1500/0;200' && og.secs[0].s === '2건 · USD 30.00M · 수수료 USD 1,500.00'
    && og.foot[0].c.fe === 1700 && og.card.meta.includes('fe') && (og.notes || []).some((n) => n.includes('USD 50.00')));
  const og0 = og.secs[0].rows[0];
  ok('기관별 약정: 수수료 상태(약정내역 상태)·원장 연결 키', og0.c.fs === '수취완료' && og0.lk.join() === 'cm|G1|F1|가상기관(가상계정)' && !og.secs[0].rows[1].c.fs
    && og.cols.map((x) => x.k).join().includes('fe,rt,fs') && og0.c.rt === 0.00075 && og.card.chips[0] === 'fs');
  ok('약정 현황 기관별 표에 수수료 합계', s5.rows.map((r) => r.c.FE).join() === '1550,200' && s5.cols.map((x) => x.k).join() === 'B,H,FE');
}

const browser = await chromium.launch();
// 대시보드 시트 고르기: 왼쪽 메뉴에서는 접힌 묶음을 먼저 편다
async function dzPick(page, vp, name) {
  if (vp.width < 760) return page.selectOption('#dzNav .dz-pick select', name);
  const it = page.locator(`#dzNav .dz-item[data-s="${name}"]`);
  if (!(await it.isVisible())) await page.locator(`#dzNav [aria-controls="${await it.evaluate((e) => e.parentElement.id)}"]`).click();
  return it.click();
}
for (const vp of [{ name: '휴대폰', width: 390, height: 844 }, { name: 'PC', width: 1280, height: 860 }]) {
  console.log(`— ${vp.name} ${vp.width}×${vp.height}`);
  // 휴대폰 설정이 다크여도 앱은 라이트로 시작해야 한다
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, colorScheme: 'dark', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));

  await page.addInitScript(() => { try { if (!sessionStorage.getItem('t')) { localStorage.setItem('kbnote-seen', '2026-01-01T00:00:00.000Z'); sessionStorage.setItem('t', '1'); } } catch (e) {} });
  await page.goto(URL_);
  await page.locator('#gate').waitFor({ state: 'visible' });
  ok('비밀번호 화면이 뜬다', await page.locator('#gate').isVisible());
  ok('잠금 상태에서는 데이터가 없다', (await page.locator('#mList .item').count()) === 0);

  await page.click('#pwShow');
  ok('비밀번호 보기', (await page.getAttribute('#pw', 'type')) === 'text');
  await page.click('#pwShow');
  await page.fill('#pw', 'wrong-password');
  await page.click('#unlock');
  await page.locator('#gateMsg', { hasText: '맞지 않습니다' }).waitFor();
  ok('틀린 비밀번호는 거절', await page.locator('#gate').isVisible());

  await page.fill('#pw', PW);
  await page.click('#unlock');
  await page.locator('#gate').waitFor({ state: 'hidden' });
  ok('맞는 비밀번호로 열림', (await page.locator('#mList .item').count()) === 2);
  ok('건수 표시', (await page.textContent('#mCnt')) === '2건' && (await page.locator('#stats').count()) === 0);
  ok('앱 마크: 화면이 준비되면 옅어지며 사라지고, 사라지는 동안에도 누를 수 있음', await page.evaluate(() => { const m = document.querySelector('#mark'); return m.classList.contains('out') && getComputedStyle(m).pointerEvents === 'none'; })
    && await page.waitForFunction(() => { const m = document.querySelector('#mark'); return getComputedStyle(m).visibility === 'hidden' && getComputedStyle(m.querySelector('img')).opacity === '0'; }, null, { timeout: 5000 }).then(() => true, () => false));
  ok('지난 방문 이후 새 미팅 NEW 표시', (await page.locator('#mList .badge.new').count()) === 2 && await page.locator('#mNewOnly').isVisible());
  ok('추가 버튼 숨김(읽기 전용)', !(await page.locator('#mNew').isVisible()));
  const theme = () => page.evaluate(() => [document.documentElement.dataset.theme, getComputedStyle(document.body).backgroundColor].join(' '));
  ok('기본은 라이트 모드(휴대폰이 다크여도)', (await theme()) === 'light rgb(255, 255, 255)');
  await page.click('#themeBtn');
  ok('다크 모드로 전환', (await theme()) === 'dark rgb(27, 25, 21)');
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-list.png`) });

  await page.locator('#mList .item').first().click();
  await page.locator('#mMain h2').waitFor();
  ok('미팅 상세', (await page.textContent('#mMain')).includes('테스트용 가상 데이터'));
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-detail.png`) });

  const tabSel = vp.width < 760 ? '.bnav button' : '.tab';
  const openTab = async (k) => {   // 휴대폰 아래 메뉴는 여섯 탭 + '전체' — 나머지 탭은 '전체'를 펼쳐서
    const b = page.locator(`${tabSel}[data-tab="${k}"]`);
    if (vp.width < 760 && !(await b.isVisible())) await page.click('#bnAll');
    await b.click(); };
  ok('약어 사전 탭 없음', (await page.locator('[data-tab="glossary"]').count()) === 0);
  for (const t of ['orgs', 'demand', 'people']) {
    await openTab(t);
    ok(`${t} 탭`, await page.locator(`#p-${t}`).isVisible());
  }
  await openTab("demand");
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-demand.png`) });
  { // 수요판(2026-12-21): 칸을 누르면 칸 옆 근거 창(휴대폰은 아래 시트) — 근거 미팅·기관 보기, Esc 로 닫힘. '최근 6개월만'이면 오래된 신호는 숨김
    if (vp.width < 760) await page.locator('#dMx').click();
    await page.locator('#dBody [data-cell]').first().click();
    await page.locator('#cellPop:not([hidden])').waitFor({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(150);   // 클릭 때 표 틀이 넘어가면(scroll 이벤트는 다음 프레임) 창이 따라가는지까지
    const t = await page.textContent('#cellPop');
    const pos = await page.evaluate(() => { const p = document.querySelector('#cellPop'), c = document.querySelector('#dBody td.on'), a = p.getBoundingClientRect(), cb = c ? c.getBoundingClientRect() : null;
      return { open: !p.hidden, sheet: p.classList.contains('sheet'), below: !!cb && a.top >= cb.bottom - 1 && a.top <= cb.bottom + 8, inView: a.bottom <= innerHeight + 1 && a.top >= 0, top: Math.round(a.top), cb: cb && Math.round(cb.bottom) }; });
    ok(`수요판 칸 → 칸 옆 근거 창(상태·근거·날짜·근거 미팅·기관 보기) ${JSON.stringify(pos)}`, t.includes('샘플공제회') && t.includes('PD/DL') && t.includes('검토 중') && t.includes('근거 미팅 1/15') && t.includes('기관 보기')
      && pos.open && (vp.width < 760 ? pos.sheet && pos.inView : !pos.sheet && pos.below));
    if (vp.width >= 760) {   // 표 틀을 옆으로 넘기면 창이 칸을 따라가고, 칸이 틀 밖으로 나가면 닫힘
      const fol = await page.evaluate(async () => { const w = document.querySelector('#dBody .mx-wrap'), p = document.querySelector('#cellPop'), c = () => document.querySelector('#dBody td.on');
        const fr = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        w.scrollLeft = 60; await fr(); const ca = c() && c().getBoundingClientRect(), pa = p.getBoundingClientRect(), a = !p.hidden && !!ca && pa.left <= ca.left + 1 && pa.right >= ca.right - 1 && Math.abs(pa.top - ca.bottom - 4) < 2;   // 창이 칸 아래·칸을 덮는 폭
        w.style.width = '520px'; w.scrollLeft = w.scrollWidth; await fr(); const b = p.hidden; w.style.width = ''; w.scrollLeft = 0; await fr(); return { a, b }; });   // 가상 표는 열이 적어 틀을 좁혀 칸을 기관 열 밑으로
      ok(`근거 창: 표 틀을 넘기면 칸을 따라감·칸이 틀 밖이면 닫힘 ${JSON.stringify(fol)}`, fol.a && fol.b);
      await page.locator('#dBody [data-cell]').first().click(); await page.locator('#cellPop:not([hidden])').waitFor({ timeout: 3000 }).catch(() => {});
    }
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-demand-cell.png`) });
    await page.keyboard.press('Escape');
    ok('근거 창 Esc 로 닫힘', await page.locator('#cellPop').isHidden());
    await page.locator('#dRecent').click();
    ok("수요판 '최근 6개월만': 오래된 신호 숨김", (await page.locator('#dBody [data-cell]').count()) === 0 && (await page.textContent('#dBody')).includes('최근 6개월'));
    await page.locator('#dRecent').click();
    ok('수요판 머리에 전략별 기관 수(· 뒤 = 그중 최근 6개월)', (await page.locator('#dBody [data-cell]').count()) === 1 && (await page.textContent('#dBody .mx thead [data-strat="PD/DL"]')).includes('1·0'));
  }

  // 태핑 플랜 탭(2027 자산군별 태핑 대상, DB 의 tap): 우선 태핑 표·현재 신호 → 찾기 → 자산군 전환 → 기관 상세(2027 태핑 플랜 줄) → 다시 탭으로
  await openTab("tap");
  await page.locator('#tpMain .tp-head').waitFor();
  ok('태핑 플랜: 우선 태핑 1곳·현재 신호·근거 미팅', (await page.locator('#tpMain .tp-t tbody tr').count()) === 1 && (await page.textContent('#tpMain .tp-tier.t1')).includes('샘플공제회')
    && (await page.locator('#tpMain .tp-sig .sg').count()) === 1 && (await page.locator('#tpMain [data-gm]').count()) === 1);
  await page.fill('#tpq', '없는말'); await page.waitForTimeout(450);
  ok('태핑 플랜 찾기', (await page.locator('#tpMain .tp-t tbody tr').count()) === 0 && (await page.inputValue('#tpq')) === '없는말');
  await page.fill('#tpq', ''); await page.waitForTimeout(450);
  await page.locator('#tpMain .tp-seg [data-c="PE"]').click();
  ok('태핑 플랜 자산군 전환(빈 자산군은 해당 없음)', (await page.locator('#tpMain .tp-t').count()) === 0 && (await page.textContent('#tpMain')).includes('해당 기관 없음'));
  { // 기관별 콜 리스트(사용자 요청 2026-12-21 '2단계' 10번): 여러 자산군 플랜에 있는 기관도 한 줄 + 최근 미팅·만난 사람(연락처)·복사 → 칩 누르면 그 자산군 표의 그 줄
    await page.evaluate(() => { Tap.data().classes[1].items.push({ org: '샘플공제회', orgId: 'sample', tier: 2, strat: '가상 Buyout', said: '가상 PE 발언', act: '가상 PE 액션', src: [] }); });
    await page.locator('#tpMain .tp-seg [data-c="__org"]').click();
    await page.locator('#tpMain .tp-call').waitFor();
    const r = await page.evaluate(() => { const tr = document.querySelectorAll('#tpMain .tp-call tbody tr');
      return { n: tr.length, ch: [...document.querySelectorAll('#tpMain .tp-ch')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()), lm: (document.querySelector('#tpMain .tp-lm') || {}).textContent || '',
        pp: (document.querySelector('#tpMain .tp-pp') || {}).textContent || '', tel: (document.querySelector('#tpMain .tp-p a') || {}).href || '', cnt: document.querySelector('#tpMain .tp-cnt').textContent,
        tx: Tap.callText('sample'), sw: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    ok('태핑 플랜 기관별 콜 리스트: 두 자산군 기관도 한 줄·구분 칩·최근 미팅·만난 사람(연락처)', r.n === 1 && r.ch.join() === 'PC 1우선,PE 2계획 확인' && r.lm.includes('2026-01-15') && /일 전/.test(r.lm)
      && r.pp.includes('홍길동 팀장') && r.pp.includes('대체투자팀') && r.tel === 'tel:01000000000' && r.cnt.includes('자산군 2개 이상 1곳') && r.sw <= 1, JSON.stringify(r));
    ok('콜 메모 복사 글: 자산군별 발언·다음 액션(당부서 제안)·최근 미팅·만난 사람·현재 신호', r.tx.startsWith('샘플공제회 (공제회) — 2027 태핑 플랜') && r.tx.includes('· PC 1 우선 태핑: DL') && r.tx.includes('· PE 2 2027 계획 확인: 가상 Buyout')
      && r.tx.includes('다음 액션(당부서 제안): 가상 액션') && r.tx.includes('최근 미팅: 2026-01-15') && r.tx.includes('홍길동 팀장 (대체투자팀, 010-0000-0000)') && r.tx.includes('현재 신호: PD·DL 진행'), r.tx);
    ok('콜 리스트 만난 사람: 재직 상태(휴직·퇴사·이동)인 사람은 연락할 사람에서 뺌', await page.evaluate(() => { const p = P.find((x) => x.id === 'p-test1'), t = (s) => { p.status = s; const x = Tap.callText('sample'); delete p.status; return x; };
      return !t('휴직').includes('홍길동') && !t('퇴사').includes('홍길동') && Tap.callText('sample').includes('홍길동 팀장'); }));
    await page.evaluate(() => { window.__cp = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__cp = t; } } }); });
    await page.locator('#tpMain [data-cp="sample"]').click();
    await page.locator('#toast', { hasText: '콜 메모를 복사했습니다' }).waitFor({ timeout: 3000 }).catch(() => {});
    const cp1 = await page.evaluate(() => window.__cp);
    await page.locator('#tpCopyAll').click();
    await page.locator('#toast', { hasText: '표로 복사' }).waitFor({ timeout: 3000 }).catch(() => {});
    const cp2 = await page.evaluate(() => (window.__cp || '').split('\n').map((l) => l.split('\t')));
    ok('콜 메모 복사·목록 복사(탭으로 나눈 표) → 알림', (cp1 || '').startsWith('샘플공제회 (공제회)') && cp2.length === 2 && cp2[0][0] === '기관' && cp2[0].length === 8 && cp2[1][0] === '샘플공제회'
      && cp2[1][2] === 'PC 1 우선, PE 2 계획 확인' && cp2[1][7] === '010-0000-0000', JSON.stringify(cp2));
    await page.fill('#tpq', '홍길동'); await page.waitForTimeout(450);
    ok('콜 리스트 찾기(만난 사람 이름)', (await page.locator('#tpMain .tp-call tbody tr').count()) === 1);
    await page.fill('#tpq', ''); await page.waitForTimeout(450);
    await page.locator('#tpMain .tp-ch[data-c="PE"]').click();
    ok('콜 리스트 자산군 칩 → 그 자산군 표의 그 기관 줄', (await page.locator('#tpMain .tp-seg [data-c="PE"][aria-pressed="true"]').count()) === 1 && (await page.locator('#tpMain tr.tp-hit [data-go="sample"]').count()) === 1);
    await page.evaluate(() => { const L = Tap.data().classes[1].items; L.splice(L.findIndex((i) => i.orgId === 'sample'), 1); });
  }
  await page.locator('#tpMain .tp-seg [data-c="PC"]').click();
  await page.locator('#tpMain [data-go="sample"]').first().click();
  await page.locator('#oMain .o-tap').waitFor();
  ok('태핑 플랜 → 기관 상세의 2027 태핑 플랜 줄', (await page.textContent('#oMain .o-tap')).includes('우선 태핑'));
  if (vp.width < 760) await page.goBack();
  else { await page.locator('#oMain .o-tap [data-tapc]').click(); ok('기관 상세 → 태핑 플랜 탭', await page.locator('#p-tap').isVisible()); }

  // 대시보드 탭: 같은 키로 열림 → 요약(지표 카드·차트·순위) → 전체 찾기 → 시트 정리 화면(필터·합계·펼침) → 엑셀 원본(머리글 고정·셀 메모)
  await page.locator(`${tabSel}[data-tab="dash"]`).click();
  await page.locator('#dzMain .kc').first().waitFor();
  ok('대시보드 요약 카드', (await page.locator('#dzMain .kc').count()) === 2 && (await page.textContent('#dzMain')).includes('12.30'));
  ok('대시보드 차트(2계열 범례 또는 값 표)', (await page.locator('#dzBody svg.ch path').count()) >= 5
    && ((await page.locator('#dzBody .lg span:not(.ln)').count()) === 2 || (await page.locator('#dzBody .dt.vt .sw:not(.ln)').count()) === 2));
  ok('순위 막대 + Top N 합계', (await page.locator('#dzBody .hb-r:not(.hb-f)').count()) === 3 && (await page.locator('#dzBody .hb-f').count()) === 1);
  if (vp.width >= 1000) {   // 빈 곳 없게(사용자 요청 2026-12-11): 맨 위 블록·줄은 모두 본문 폭 전체, 같은 줄 패널은 높이가 같음
    const lay = await page.evaluate(() => { const bd = document.querySelector('#dzBody'), W = bd.clientWidth;
      const narrow = [...bd.children].filter((x) => x.matches('.blk,.prow') && x.getBoundingClientRect().width < W - 4).length;
      const uneven = [...bd.querySelectorAll('.prow')].filter((r) => { const hs = [...r.children].map((c) => Math.round(c.getBoundingClientRect().height)); return Math.max(...hs) - Math.min(...hs) > 2; }).length;
      return { narrow, uneven, rows: bd.querySelectorAll('.prow').length }; });
    ok(`빈 곳 없는 배치(줄 폭 전체·같은 줄 높이 같음) ${JSON.stringify(lay)}`, lay.narrow === 0 && lay.uneven === 0);
  }
  ok('검증은 어긋날 때만 표시(3/3 일치 → 배지 없음)', (await page.locator('#dzMain .ck').count()) === 0);
  // 시트 고르기: PC 는 왼쪽 메뉴 '대시보드' 아래(묶음은 접혀 있음), 태블릿은 위 가로 줄, 휴대폰은 묶음별 선택 상자
  const pickSheet = (name) => dzPick(page, vp, name);
  if (vp.width < 760) ok('휴대폰 시트 선택 상자(묶음별)', (await page.locator('#dzNav .dz-pick optgroup').count()) >= 1 && !(await page.locator('.dz-item').first().isVisible()));
  // 대시보드 하위 목록은 왼쪽 메뉴 '대시보드' 바로 아래(사용자 요청 2026-12-24) — 묶음을 접고 펴고, 다른 탭에서는 숨는다. 좁아지면 화면 위 가로 줄로
  if (vp.width >= 1200) {
    const nv = await page.evaluate(() => { const n = document.querySelector('#dzNav'), t = document.querySelector('.tab[data-tab="dash"]'), g = [...n.querySelectorAll('.dz-grp')];
      const r = { under: n.previousElementSibling === t && n.getBoundingClientRect().top >= t.getBoundingClientRect().bottom - 1, w: n.getBoundingClientRect().right <= document.querySelector('.tabs').getBoundingClientRect().right + 1, folded: g.every((x) => x.getAttribute('aria-expanded') === 'false' && document.getElementById(x.getAttribute('aria-controls')).hidden) };
      g[0].click(); r.open = !document.getElementById(g[0].getAttribute('aria-controls')).hidden; g[0].click(); r.shut = document.getElementById(g[0].getAttribute('aria-controls')).hidden;
      setTab('orgs', false); r.gone = !n.getClientRects().length; setTab('dash', false, true); return r; });
    ok('대시보드 하위 목록이 왼쪽 메뉴 안에(묶음 접기·펴기, 다른 탭에서 숨김)', Object.values(nv).every(Boolean), JSON.stringify(nv));
    await page.setViewportSize({ width: 1000, height: vp.height });
    ok('좁은 화면: 하위 목록이 화면 위 가로 줄로', await page.waitForFunction(() => document.querySelector('#dzNav').parentElement.matches('.dz') && document.querySelector('.dz-item').getClientRects().length > 0, null, { timeout: 5000 }).then(() => true, () => false));
    await page.setViewportSize({ width: vp.width, height: vp.height });
  }
  ok('요약에 시트 바로가기', (await page.locator('#dzBody .qk').count()) === 6);   // 앱에서 만든 쪽(계약 → 입금 흐름)은 빼고 엑셀 시트만
  // 월말 대시보드: 기준 달 드롭다운('2026-09' 꼴, 맨 위 = 최신) → 노랑 줄·그 달 기준일 → 최신으로 (최신과 같은 달은 뺀다)
  const opt = page.locator('#dzAsof option'), pressed = async (i) => (await page.inputValue('#dzAsof')) === (i ? '' : '2025-12');
  ok('기준 달 드롭다운(YYYY-MM, 최신 + 지난 월말)', (await opt.count()) === 3 && (await opt.nth(0).textContent()).startsWith('2026-01 (최신') && (await opt.nth(1).textContent()) === '2025-12' && (await opt.nth(2).textContent()) === '2025-11' && await pressed(1));
  ok('환율에 기준일(오른쪽 끝)', /기준일\s*2026-01-01/.test(await page.textContent('#dzMain .dz-top .dz-meta')));
  ok('차트 막대 움직임 키(data-k·data-f)', (await page.locator('#dzBody svg.ch[data-ck] path[data-k][data-f]').count()) > 0);
  await page.selectOption('#dzAsof', '2025-12');
  await page.locator('#dzMain .dz-past').waitFor();
  ok('지난 월말 보기: 노랑 줄·그 달 기준일', (await page.textContent('#dzMain .dz-lead')).includes('2025-12-31') && (await page.textContent('#dzMain .dz-past')).includes('2025년 12월말')
    && (await page.locator('#dzMain .kc').count()) === 2 && await pressed(0));
  await page.locator('#dzMain .kc-d:not(.kc-ly)').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok('지표 카드에 전월 말 대비(같은 해)', (await page.locator('#dzMain .kc-d:not(.kc-ly)').count()) === 2 && (await page.textContent('#dzMain .kc-d:not(.kc-ly)')).includes('2025년 11월 말 대비'));
  // 요약만 있는 달(A3 PDF 에서 옮김): 안내 문구·엑셀 원본 보기 없음·시트 하나·근거 서랍 없음
  await page.selectOption('#dzAsof', '2025-11');
  await page.waitForFunction(() => (document.querySelector('#dzMain .dz-past') || {}).textContent?.includes('2025년 11월말'), null, { timeout: 5000 }).catch(() => {});
  ok('요약만 있는 달: 안내·엑셀 원본 없음', (await page.textContent('#dzMain .dz-past')).includes('가상 11월 말은 요약만') && (await page.locator('#dzMain .dz-seg button[data-m="g"]').count()) === 0
    && (await page.locator('#dzMain .kc').count()) >= 1 && (await page.locator('#dzBody .dd-c').count()) === 0 && (vp.width < 760 || (await page.locator('.dz-item').count()) === 1));
  await page.locator('#dzLive').click();
  await page.locator('#dzMain .kc-d').first().waitFor({ timeout: 5000 }).catch(() => {});
  ok('최신으로 돌아오기', (await page.locator('#dzMain .dz-past').count()) === 0 && (await page.textContent('#dzMain .dz-lead')).includes('2026-01-01') && await pressed(1));
  ok('해가 바뀐 첫 달: 누계 카드는 지난해와 견주지 않음', (await page.locator('#dzMain .kc-d:not(.kc-ly)').count()) === 0);
  { // 그 밖에 ④(2026-12-21): 작년 같은 날까지 Cash(지표 카드·월별 수익 작년 선) · 지난 월말 이후 바뀐 것(요약 칩 → 목록 → 표에서 보기 = 새로·바뀜만) · 청구 일정 이번 달부터
    const ly = await page.evaluate(() => [...document.querySelectorAll('#dzBody .kc-ly')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    ok(`지표 카드: 작년 같은 날까지 Cash 대비(수익 이력 몫)(${vp.name})`, ly.length === 1 && ly[0] === '+11.50억원 작년 같은 날(1/1)까지 0.80억원 대비', JSON.stringify(ly));
    const ln = await page.evaluate(() => { const sv = document.querySelector('#dzBody svg.ch[data-ck="mo"]'), blk = sv && sv.closest('.blk');
      return { path: sv ? sv.querySelectorAll('path.ln').length : -1, dots: sv ? sv.querySelectorAll('circle.lnd').length : -1,
        lab: blk ? [...blk.querySelectorAll('.lg span.ln, .dt.vt tr.vt-ln th, .dt.vt th.vt-ln')].map((x) => x.textContent.trim()).join() : '', vals: blk ? [...blk.querySelectorAll('.dt.vt tr.vt-ln td')].map((x) => x.textContent).join() : '' }; });
    ok(`월별 수익 차트에 작년 Cash 점선(범례 또는 값 표)(${vp.name})`, ln.path === 1 && ln.dots === 3 && ln.lab === '2025 Cash' && (vp.width >= 760 || ln.vals === '0.8,2.0,1.2,4.0'), JSON.stringify(ln));
    const cg = await page.evaluate(() => [...document.querySelectorAll('#dzBody .chg .chg-c')].map((x) => x.querySelector('b').textContent + ':' + x.querySelector('span').textContent).join('|'));
    ok(`지난 월말 이후 바뀐 것: 표별 새로·바뀜·빠짐(${vp.name})`, cg === '가상 계약 현황:바뀜 1|가상 기관별 약정:새로 1 · 바뀜 1|가상 청구 일정:새로 1 · 바뀜 1 · 빠짐 1', cg);
    ok(`바뀐 것 패널 = 지표 카드 바로 아래 한 줄 전체(${vp.name})`, await page.evaluate(() => { const k = document.querySelector('#dzBody .kcards'), c = document.querySelector('#dzBody .chg');
      return !!k && !!c && k.nextElementSibling === c && !c.closest('.prow') && c.getBoundingClientRect().width >= document.querySelector('#dzBody').clientWidth - 4; }));
    await page.locator('#dzBody .chg .chg-c', { hasText: '가상 청구 일정' }).click();
    const li = await page.evaluate(() => [...document.querySelectorAll('#dzBody .chg-l li')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()));
    ok(`바뀐 것 목록: 새로·바뀜(전 → 지금)·빠짐(${vp.name})`, li.length === 3 && li[0].startsWith('새로Lattice Credit Fund II') && li[0].includes('2026년 2월')
      && li[1].startsWith('바뀜Orbit Growth Fund I') && li[1].includes('상태 예상 → 수취 완료') && li[2].startsWith('빠짐Lattice Credit Fund II') && li[2].includes('2026년 3월'), JSON.stringify(li));
    await page.locator('#dzBody .chg-go').click();
    await page.locator('#dzMain h2', { hasText: '가상 청구 일정' }).waitFor();
    const it = vp.width < 760 ? '#dzBody article.cd' : '#dzBody tr.r';
    const t1 = await page.evaluate((sel) => ({ n: document.querySelector('#dzBody .tb-n').textContent.trim(), chg: (document.querySelector('#dzBody .tb-chg') || {}).getAttribute?.('aria-pressed'),
      tags: [...document.querySelectorAll(sel)].map((x) => (x.querySelector('.chg-tg') || {}).textContent || '').join(), was: (document.querySelector('#dzBody .was, #dzBody .cd-was') || {}).textContent || '',
      fold: document.querySelectorAll('#dzBody .fold-r').length }), it);
    ok(`표에서 보기 → 새로·바뀜만(꼬리표·전 값)·접지 않음(${vp.name})`, t1.n.startsWith('2건') && t1.chg === 'true' && t1.tags === '바뀜,새로' && /전\s*예상/.test(t1.was) && t1.fold === 0, JSON.stringify(t1));
    await page.locator('#dzBody .tb-x').click();
    const t2 = await page.evaluate((sel) => ({ n: document.querySelector('#dzBody .tb-n').textContent.trim(), rows: document.querySelectorAll(sel).length,
      fold: (document.querySelector('#dzBody .fold-r') || {}).textContent || '', late: [...document.querySelectorAll('#dzBody .late .late-b')].map((x) => x.textContent).join('|'),
      heads: [...document.querySelectorAll('#dzBody [data-sh]')].map((x) => x.dataset.sh).join(), jump: [...document.querySelectorAll('#dzBody .tb-jump [data-jump]')].map((x) => x.textContent.replace(/\s+/g, ' ').trim()).join('|'),
      from: [...document.querySelectorAll('#dzBody .tb-from button')].map((x) => x.textContent + ':' + x.getAttribute('aria-pressed')).join(),
      foot: [...document.querySelectorAll('#dzBody tfoot tr.tf, #dzBody .cd-ft.tf')].map((x) => x.textContent).join('|'), nw: document.querySelectorAll('#dzBody .cx-n').length }), it);
    ok(`청구 일정 이번 달부터: 지난 달 접음·완료 아닌 지난 행은 위에·바로 가기·보이는 합계(${vp.name})`, t2.n.startsWith('6건') && t2.rows === 6 && t2.fold.includes('지난 달 2건 접음')
      && t2.fold.includes('2025년 11월 ~ 2025년 12월') && t2.fold.includes('수취 완료 2') && t2.late === '기준월 전 · 수취 완료 아님 1건' && t2.heads === '2025-11,2026-01,2026-02,2026-03,2026-04'
      && t2.jump === '1월 2건 · 0.02억|2월 1건 · 0.02억|3월 1건 · 0.01억|4월 1건 · 0.03억' && t2.from === '이번 달부터:true,전체 기간:false' && t2.foot.includes('보이는 6건 합계') && t2.nw === 1, JSON.stringify(t2));
    await page.locator('#dzBody .tb-jump [data-jump="2026-04"]').click();
    const jp = await page.evaluate(() => { const e = document.querySelector('#dzBody [data-sh="2026-04"]'), r = e.getBoundingClientRect(); return { hit: e.classList.contains('hit'), vis: r.top >= 0 && r.bottom <= innerHeight }; });
    ok(`이번 달·다음 달 바로 가기 → 그 달 머리로(${vp.name})`, jp.hit && jp.vis, JSON.stringify(jp));
    await page.locator('#dzBody [data-unfold]').click();
    const t3 = await page.evaluate((sel) => ({ n: document.querySelector('#dzBody .tb-n').textContent.trim(), fold: document.querySelectorAll('#dzBody .fold-r').length, rows: document.querySelectorAll(sel).length,
      all: (document.querySelector('#dzBody .tb-from [data-from="0"]') || {}).getAttribute?.('aria-pressed'), late: document.querySelectorAll('#dzBody .late').length }), it);
    ok(`접은 지난 달 펼치기 → 전체 기간(${vp.name})`, t3.n.startsWith('8건') && t3.fold === 0 && t3.rows === 8 && t3.all === 'true' && t3.late === 0, JSON.stringify(t3));
    await page.locator('#dzBody .tb-from [data-from="1"]').click();
    ok(`이번 달부터 다시 접기(${vp.name})`, (await page.locator('#dzBody .fold-r').count()) === 1);
    await page.locator('#dzBody .tb-pick [data-p="2025"]').click();
    ok(`지난 연도만 고르면 접지 않음(${vp.name})`, (await page.locator('#dzBody .fold-r').count()) === 0 && (await page.locator('#dzBody .tb-from').count()) === 0 && (await page.textContent('#dzBody .tb-n')).startsWith('3건'));
    await page.locator('#dzBody .tb-pick [data-p="전체"]').click();
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-dash-cf.png`), fullPage: vp.width < 760 });
    await pickSheet('__sum');
    await page.locator('#dzBody .chg').waitFor();
  }
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-dash.png`), fullPage: vp.width < 760 });
  await page.fill('#gq', 'Demo Partners'); await page.waitForTimeout(400);
  ok('전체 찾기', (await page.locator('#dzBody .gres li').count()) >= 6 && (await page.textContent('#dzBody .gres')).includes('샘플 수익표'));
  await page.locator('#dzBody [data-go]').first().click();
  await page.locator('#dzBody .tb-q').waitFor();
  ok('찾은 시트로 이동·검색어 유지', (await page.inputValue('#dzBody .tb-q')) === 'Demo Partners' && (await page.textContent('#dzBody .tb-n')).startsWith('13건'));
  await page.locator('#dzBody .tb-x').click();
  ok('조건 지우기', (await page.textContent('#dzBody .tb-n')).startsWith('40건'));
  const item = vp.width < 760 ? '#dzBody article.cd' : '#dzBody tr.r';
  ok(vp.width < 760 ? '휴대폰은 카드 목록' : 'PC는 표', (await page.locator(item).count()) === 40);
  ok('묶음 머리·묶음 합계', (await page.locator(vp.width < 760 ? '#dzBody .sec-h' : '#dzBody tr.sec').count()) === 2 && (await page.textContent('#dzBody')).includes('상반기 합계'));
  await page.locator('#dzBody .fchip[data-f="st"][data-v="미수금"]').click();
  ok('필터 칩 → 선택 합계', (await page.textContent('#dzBody .tb-n')).startsWith('10건') && (await page.textContent('#dzBody')).includes('선택한 10건 합계'));
  await page.locator('#dzBody .tb-x').click();
  await page.locator(item).first().click();
  ok('펼치면 세부 내역', (await page.locator('#dzBody .xd .dt.mini thead tr, #dzBody .xd .dt.mini tbody tr').count()) === 3);
  if (vp.width >= 760) {   // 펼친 줄이 640px 로 묶여 오른쪽이 비던 것(2026-12-11 사용자 지적) — 표 틀의 보이는 폭 전체를 쓰고, 안쪽 표는 가로로 넘치지 않음
    const xw = await page.evaluate(() => { const x = document.querySelector('#dzBody tr.xrow .xin'), w = x && x.closest('.dtw'), m = x && x.querySelector('.xd .dtw');
      return x ? { xin: x.getBoundingClientRect().width, box: w.clientWidth, mo: m ? m.scrollWidth - m.clientWidth : 0 } : null; });
    ok('펼친 줄 = 표 폭 전체·안쪽 표 넘침 없음', !!xw && xw.box > 640 && Math.abs(xw.xin - xw.box) <= 2 && xw.mo <= 1);
  }
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-dash-sheet.png`) });
  await page.locator('.dz-seg button[data-m="g"]').click();
  await page.locator('#xs td').first().waitFor();
  ok('엑셀 원본 표', (await page.locator('#xs tr').count()) >= 40);
  await page.locator('#xs tr.fz').first().waitFor({ timeout: 3000 }).catch(() => {});   // 고정은 다음 화면 프레임에 붙는다
  ok('원본 머리글 행 고정', (await page.locator('#xs tr.fz').count()) === 1 && (await page.locator('#xs tr.fz').textContent()).includes('운용사'));
  await page.fill('#shq', 'Demo Partners'); await page.waitForTimeout(350);
  ok('원본 안 찾기', /^1\/\d+$/.test((await page.textContent('#shn')).trim()) && (await page.locator('#xs td.cur').count()) === 1);
  await page.locator('#xs td.nt').first().click();
  ok('셀 누르면 메모 말풍선(엑셀 메모처럼)·수식 입력줄', await page.locator('#fbar').isVisible() && (await page.textContent('#xwrap .xnote')).includes('가상 메모'));
  const xf = await page.evaluate(() => { const w = document.querySelector('#xwrap'), t = document.querySelector('#xs');
    return { t: Math.round(t.getBoundingClientRect().width), w: w.clientWidth, n: t.querySelectorAll('thead .xfh').length, f: !!t.querySelector('.xfill') }; });
  // 표가 틀보다 좁으면 빈 열로 틀 폭까지, 넓으면(휴대폰) 빈 열 없이 옆으로 넘김
  ok(`표 오른쪽 빈 곳 = 빈 열(엑셀처럼) ${JSON.stringify(xf)}`, xf.t >= xf.w - 2 && (xf.f ? xf.t <= xf.w + 2 && xf.n > 0 : xf.n === 0));
  // 엑셀처럼(사용자 요청 2026-12-14): 열 머리·행 번호(숨긴 행 건너뜀)·이름 상자·수식 입력줄·F2 참조 상자·방향키·수식 표시·다른 시트 참조로 이동
  const xh = await page.evaluate(() => ({ c: [...document.querySelectorAll('#xs thead th.xch:not(.xfh)')].map((x) => x.textContent).join(','),
    r: [...document.querySelectorAll('#xs tbody th.xrh')].map((x) => x.textContent).slice(6, 10).join(',') }));
  ok(`엑셀 열 머리·행 번호(숨긴 행 건너뜀) ${JSON.stringify(xh)}`, xh.c === 'B,C,D,E' && xh.r === '8,9,11,12');
  const fb = async () => ({ a: await page.inputValue('#fbNm'), f: (await page.textContent('#fbV')).trim() });
  await page.locator('#xs tbody tr:last-child td[data-c="3"]').click();
  let fx = await fb();
  ok(`칸 누르면 주소·수식 ${JSON.stringify(fx)}`, fx.a === 'E45' && fx.f === '=SUBTOTAL(9,E4:E44)');
  await page.locator('#fbF2').click();
  const box = await page.evaluate(() => { const b = document.querySelector('#xwrap .xbox'), a = document.querySelector('#xs tbody tr:nth-child(3) td[data-c="3"]'), z = document.querySelector('#xs tbody tr:nth-child(42) td[data-c="3"]');
    if (!b) return null; const r = b.getBoundingClientRect(), p = a.getBoundingClientRect(), q = z.getBoundingClientRect();
    return { n: document.querySelectorAll('#xwrap .xbox').length, ed: (document.querySelector('#xwrap .xedit') || {}).textContent, top: Math.abs(r.top - p.top) < 3, bot: Math.abs(r.bottom - q.bottom) < 3, col: Math.abs(r.left - p.left) < 3 }; });
  ok(`참조 보기(F2) → 칸 안 수식 + 참조 범위 색 상자(E4:E44) ${JSON.stringify(box)}`, !!box && box.n === 1 && box.ed === '=SUBTOTAL(9,E4:E44)' && box.top && box.bot && box.col
    && (await page.locator('#fbV .xr.k0').count()) === 1);
  if (vp.width >= 760) {   // 키보드(PC)
    await page.keyboard.press('Escape');
    ok('Esc → 참조 보기 닫힘', (await page.locator('#xwrap .xedit, #xwrap .xbox').count()) === 0);
    await page.keyboard.press('ArrowUp'); fx = await fb();
    ok(`↑ → 윗칸 수식 ${JSON.stringify(fx)}`, fx.a === 'E44' && fx.f === '=E43+1234567');
    await page.keyboard.press('ArrowLeft'); fx = await fb();
    ok(`← → 값 칸 ${JSON.stringify(fx)}`, fx.a === 'D44' && fx.f === '환차손익');
    await page.keyboard.press('Control+ArrowUp'); fx = await fb();
    ok(`Ctrl+↑ → 데이터 끝 ${JSON.stringify(fx)}`, fx.a === 'D3');
    await page.keyboard.press('F2');
    ok('F2 → 값 칸은 칸 안에 값(참조 상자 없음)', (await page.locator('#xwrap .xedit').textContent()) === '구분' && (await page.locator('#xwrap .xbox').count()) === 0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+Backquote');
    ok('Ctrl+` → 칸에 수식 표시', (await page.locator('#xs td.fsh').count()) === 41 && (await page.textContent('#xs tbody tr:last-child')).includes('=SUBTOTAL(9,E4:E44)'));
    await page.keyboard.press('Control+Backquote');
    ok('Ctrl+` 다시 → 값', (await page.locator('#xs td.fsh').count()) === 0);
    await page.fill('#fbNm', 'e10'); await page.press('#fbNm', 'Enter'); fx = await fb();
    ok(`이름 상자 → 그 칸(숨긴 행이면 다음 칸) ${JSON.stringify(fx)}`, fx.a === 'E11' && fx.f === '=E10+1234567');
  }
  await page.locator('.dz-seg button[data-m="v"]').click();
  await pickSheet('__sum');
  await page.locator('.dz-seg button[data-m="g"]').click();
  await page.locator('#xs td').first().waitFor();
  ok('요약의 원본(화면 배치 시트)은 머리글 고정 없음', (await page.locator('#xs tr.fz').count()) === 0);
  await page.locator('#xs tbody tr:nth-child(2) td[data-c="1"]').click();
  fx = await fb();
  ok(`다른 시트 참조 수식 ${JSON.stringify(fx)}`, fx.a === 'C3' && fx.f === "='샘플 수익표'!E45/100000000");
  await page.locator('#fbF2').click();
  await page.locator('#fbV .xr').click();
  await page.locator('#xs td.pick').waitFor();
  fx = await fb();
  ok(`참조 누르면 그 시트·칸으로 ${JSON.stringify(fx)}`, fx.a === 'E45' && fx.f === '=SUBTOTAL(9,E4:E44)' && (await page.textContent('#dzMain h2')).includes('샘플'));
  await page.locator('#fbBack').click();
  await page.locator('#xs td.pick').waitFor();
  fx = await fb();
  ok(`↩ 돌아가기 → 요약 원본 C3 ${JSON.stringify(fx)}`, fx.a === 'C3' && (await page.textContent('#dzMain h2')).includes('요약'));
  await page.locator('.dz-seg button[data-m="v"]').click();

  // 연도별 묶음(tabs, KPI 실적 요약): 처음엔 최근 연도, 단추로 그 해 카드·근거·목록으로 바뀐다
  await pickSheet('가상 연도별');
  await page.locator('#dzBody .yseg button').first().waitFor();
  const ypanel = () => page.textContent('#dzBody .ypanel');
  ok('달러 금액에 억원 함께(기준일 환율 안내 포함)', /≈ [\d,.]+억원/.test(await page.textContent('#dzBody .ypanel .kc-k')) && (await page.locator('#dzBody .krwnote').count()) === 1);
  ok('연도 단추·처음엔 최근 연도', (await page.locator('#dzBody .yseg button').count()) === 2
    && (await page.getAttribute('#dzBody .yseg button[data-k="2026"]', 'aria-pressed')) === 'true' && (await ypanel()).includes('가상 근거 2026'));
  await page.locator('#dzBody .yseg button[data-k="2025"]').click();
  ok('연도 바꾸기', (await ypanel()).includes('가상 근거 2025') && !(await ypanel()).includes('가상 근거 2026')
    && (await page.textContent('#dzBody .ypanel .fold summary')).includes('2건'));
  await page.locator('#dzBody .ypanel .fold summary').click();
  ok('그 해 목록 펼치기', (await page.textContent('#dzBody .ypanel .fold')).includes('가상 GP 2025-2'));
  ok('연도 화면 가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await pickSheet('__sum');

  // 리서치 탭: 자산군 단추·지표 카드·차트·시사점·국내 LP 수요(수요판 연결), PDF 받기(A4 1쪽)
  await openTab("research");
  await page.locator('#rsMain .rs-seg button').first().waitFor();
  ok('리서치: 자산군 단추·지표 카드·표', (await page.locator('#rsMain .rs-seg button').count()) === 2 && (await page.locator('#rsKpi .kc').count()) === 2
    && (await page.textContent('#rsMain .rs-hl')).includes('가상 종합 헤드라인') && (await page.locator('#rsMain .rs-tbl tbody tr').count()) === 1);
  ok('리서치 한눈에 표: 휴대폰은 줄마다 카드(칸 이름 = data-l), PC 는 표', vp.width < 760
    ? (await page.locator('#rsMain .rs-tbl thead').isHidden()) && (await page.locator('#rsMain .rs-tbl td[data-l]').count()) > 0 && (await page.locator('#rsMain .rs-tbl tr').first().evaluate((e) => getComputedStyle(e).display)) === 'block'
    : await page.locator('#rsMain .rs-tbl thead').isVisible());
  await page.locator('#rsMain .rs-seg button[data-k="fa"]').click();
  ok('리서치: 자산군 바꾸기·차트·시사점·국내 LP 수요', (await page.textContent('#rsMain .rs-hl')).includes('가상 자산군 헤드라인') && (await page.locator('#rsCh svg rect').count()) === 2
    && (await page.textContent('#rsMain .rs-ins')).includes('가상 시사점 둘') && (await page.locator('#rsMain .rs-st[data-strat="PE Buyout"]').count()) === 1);
  { // 그 밖에 ③: 국내 LP 수요는 최근 6개월 신호만(샘플공제회 PD/DL 진행 2026-01-15 = 6개월 넘음 → 흐리게 따로), 라인업 펀드 = 이 자산군 전략과 맞는 모집 중·상시 모집
    const r = await page.evaluate(async () => { for (let i = 0; i < 50 && !document.querySelector('#rsLu:not([hidden]) .rs-luf'); i++) await new Promise((res) => setTimeout(res, 100));
      return { dm: document.querySelector('#rsMain .rs-dmh span').textContent,
        st: [...document.querySelectorAll('#rsMain .rs-st')].map((b) => b.dataset.strat + ':' + [...b.querySelectorAll('.sg')].map((x) => x.textContent + (x.classList.contains('old') ? '(흐림)' : '')).join(',')),
        lu: [...document.querySelectorAll('#rsLu .rs-luf')].map((b) => b.dataset.lu + ':' + b.querySelector('b').textContent + ':' + b.querySelector('small').textContent + ':' + b.querySelector('.lu-pill').textContent) }; });
    ok('리서치 국내 LP 수요: 최근 6개월 신호만 세고 6개월 넘은 신호는 흐리게 따로', r.dm.includes('최근 6개월 관심 이상 0개 기관') && r.dm.includes('6개월 넘은 신호만 1개 기관')
      && r.st.join('|') === 'PE Buyout:진행 0,관심 0,약정 0|PD/DL:진행 0,관심 0,약정 0,6개월 넘음 1(흐림)', JSON.stringify(r));
    ok('리서치 라인업 펀드: 이 자산군 전략과 맞는 모집 중·상시 모집(모집 완료·다른 자산군 제외)', r.lu.length === 2 && r.lu[0].startsWith('1:Sample Fund I:') && r.lu[0].endsWith(':모집 중')
      && r.lu[1].startsWith('2:Demo Fund II:') && r.lu[1].endsWith(':상시 모집') && r.lu.every((x) => x.includes('PD/DL')), JSON.stringify(r.lu));
    await page.locator('#rsLu [data-lu="1"]').click();
    const t = await page.locator('#luDd:not([hidden]) #luDdT').textContent({ timeout: 5000 }).catch(() => '');
    await page.locator('#luDd .dd-h [data-x]').click();
    ok('리서치 라인업 펀드 → 펀드 연동 서랍(닫으면 리서치 그대로)', t === 'Sample Fund I' && await page.locator('#luDd').isHidden() && !(await page.locator('#p-research').evaluate((e) => e.hidden)));
  }
  ok('리서치 화면 가로 넘침 없음', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  {
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 10000 }), page.click('#rsPdf')]);
    const f = join(ROOT, 'tests', `_dl-${vp.width}.pdf`); await dl.saveAs(f);
    const pdf = readFileSync(f); unlinkSync(f);
    ok('리서치: PDF 받기(A4 1쪽·영문 파일 이름)', dl.suggestedFilename() === 'KB_GIS_Research_2026Q1_FakeAsset.pdf' && pdf.subarray(0, 5).toString() === '%PDF-'
      && (pdf.toString('latin1').match(/\/Type\s*\/Page(?![s\w])/g) || []).length === 1);
  }
  await page.locator('#rsMain .rs-st[data-strat="PE Buyout"]').click();
  ok('리서치 → 전략 수요판으로 이동', !(await page.locator('#p-demand').evaluate((e) => e.hidden)) && (await page.inputValue('#dStrat')) === 'PE Buyout');

  // 운용보고서 탭: 요약(지표 줄·주의 사항·펀드 현황 표) → 펀드 한 장(휴대폰은 기록 → 뒤로) → 이슈자산(공통·펼침·필터) → 비교표 → 공시·확인
  // 펀드 고르기 = PC(1180px~) 왼쪽 목록 #rpNav · 그보다 좁으면 머리의 선택 상자 #rpFsel
  const noX = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
  const rpPicked = async (id) => (await page.inputValue('#rpFsel')) === id && (vp.width < 1180 || (await page.getAttribute(`#rpNav .rp-ni[data-scope="${id}"]`, 'aria-current')) === 'true');
  await page.locator(`${tabSel}[data-tab="reports"]`).click();
  await page.locator('#rpBody .rp-stat').first().waitFor();
  ok('운용보고서: 요약 지표 줄·펀드 현황 표', (await page.locator('#rpBody .rp-stat').count()) === 6 && (await page.locator('#rpBody .rp-ovr').count()) === 2
    && (await page.textContent('#rpTop .rp-head')).includes('기준일') && (await page.locator('#rpTop .rp-tabs [data-v]').count()) === 6);
  ok('운용보고서: 요약의 분기 변동(방향별 펀드)', (await page.locator('#rpBody .rp-tb-d > div').count()) === 2 && (await page.textContent('#rpBody .rp-tb')).includes('가상 펀드 2개'));
  ok('운용보고서: 주의 사항(Non-accrual·높음·여러 펀드 공통 차주)·기준일 차이 안내', (await page.locator('#rpBody .rp-att-r').count()) === 3
    && (await page.textContent('#rpBody .rp-att')).includes('Shared Borrower') && (await page.locator('#rpBody .rp-asof').count()) === 1);
  ok('운용보고서: 펀드 고르기(PC 왼쪽 목록·좁으면 선택 상자)', (await page.locator('#rpNav .rp-ni').count()) === 3 && (await page.locator('#rpNav').isVisible()) === (vp.width >= 1180)
    && (await page.locator('#rpFsel').isVisible()) === (vp.width < 1180) && (await rpPicked('')));
  ok('운용보고서 요약 가로 넘침 없음', await noX());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reports.png`), fullPage: vp.width < 760 });
  await page.locator('#rpBody .rp-ovr[data-row="fake-feeder-1q26"]').click();
  await page.locator('#rpMain h2').waitFor({ state: 'visible' });
  ok('운용보고서: 펀드 현황 줄 → 그 펀드 한 장(핵심 지표·이슈자산·A~J·바로가기)', (await page.textContent('#rpMain h2')) === '가상 재간접 1호' && (await page.locator('#rpMain .rp-fact').count()) === 8
    && (await page.locator('#rpMain details.rp-is:not(.rp-refs *)').count()) === 3 && (await page.textContent('#rpMain')).includes('H · I · J') && (await page.locator('#rpMain .rp-jump button').count()) >= 5);
  ok('운용보고서: 펀드 고르기에 그 펀드·보기 탭 숨김', (await rpPicked('fake-feeder-1q26')) && (await page.locator('#rpTop .rp-tabs').count()) === 0);
  ok('운용보고서: 펀드 쪽 이슈자산에 다른 펀드에도 있는 자산 표시', (await page.locator('#rpMain .rp-is .rp-sh').count()) === 1);
  { // 이슈자산 = 운용사 분류(cls·GP 보고서 기재 목록)만, 나머지는 접힌 '그 외 모니터링'(건수에 안 넣음)
    const R = page.locator('#rpj-iss details.rp-refs');
    ok('운용보고서: 이슈자산은 운용사 분류만 — 분류 표시·나머지는 접힌 그 외 모니터링(건수 제외)', (await page.locator('#rpj-iss .rp-cls').allTextContents()).join('|') === '이슈자산|GP Watchlist 등급 4|Non-accrual'
      && (await R.count()) === 1 && !(await R.evaluate((e) => e.open)) && (await R.locator('details.rp-is').count()) === 1 && (await page.textContent('#rpMain .rp-jump [data-jump="iss"]')) === '이슈자산 3',
      JSON.stringify([await page.locator('#rpj-iss .rp-cls').allTextContents(), await page.textContent('#rpMain .rp-jump [data-jump="iss"]')]));
    await R.locator('> summary').click(); await R.locator('details.rp-is > summary').click();
    ok('운용보고서: 소재지 — 이름 아래 국가·지역(본사 표시), 없으면 미기재', (await page.locator('#rpj-iss .rp-loc').allTextContents()).join('|') === '독일 · 가상주 가상시|미국 · 가상주 본사|소재지 미기재|소재지 미기재', JSON.stringify(await page.locator('#rpj-iss .rp-loc').allTextContents()));
    ok('운용보고서: 그 외 모니터링 펼치면 분류하지 않은 까닭 · 가로 넘침 없음', (await R.locator('.rp-meta').innerText()).includes('가상 회신 이슈자산 목록에 없음') && (await noX()));
    const nw = await R.locator('.rp-news').evaluate((n) => { const s = n.previousElementSibling, a = n.querySelector('a'), c = (e) => getComputedStyle(e).color; return { t: n.textContent, below: n.getBoundingClientRect().top >= s.getBoundingClientRect().bottom, sum: s.className, diff: c(n) !== c(s), href: a.href, rel: a.rel, tg: a.target }; });
    ok('운용보고서: 보도 참고 — 현황 바로 밑, 다른 글씨 색, 매체·날짜 링크 · 펼치면 보도 확인', nw.t === '참고 · 보도 가상 차주가 가상 자산을 대주에 넘긴다는 보도 (가상 매체 26.4.17)' && nw.below && nw.sum === 'rp-sum' && nw.diff
      && nw.href === 'https://example.com/virtual' && nw.rel === 'noopener noreferrer' && nw.tg === '_blank' && (await page.locator('#rpj-iss .rp-news').count()) === 1 && (await R.locator('.rp-meta').innerText()).includes('가상 보고서와 이름·위치·대주가 같음'), JSON.stringify(nw));
    await R.locator('details.rp-is > summary').click(); await R.locator('> summary').click();
  }
  ok('운용보고서: 펀드 쪽 GP 보고서 기재(바로가기·출처 칸)', (await page.textContent('#rpMain .rp-jump [data-jump="gp"]')) === 'GP 보고서 기재 2' && (await page.locator('#rpj-gp td.c-src .rp-pub').allTextContents()).join('|') === 'SEC 공시|투자자 한정');
  ok('운용보고서: 펀드 쪽 GP 보고서 기재 — 출처 칸이 안 잘리고 메모가 이름표 칸에 갇히지 않음', await page.evaluate(() => { const t = document.querySelector('#rpj-gp .rp-tw'), m = t.querySelector('.rp-sub'), c = m.closest('td'); return t.scrollWidth <= t.clientWidth && m.parentElement !== c && m.getBoundingClientRect().left >= c.getBoundingClientRect().left && (getComputedStyle(c).display !== 'grid' || m.getBoundingClientRect().left - c.getBoundingClientRect().left > 80); }));
  ok('운용보고서: 펀드 쪽 맨 위 부실·Watchlist 줄', (await page.textContent('#rpMain .rp-npl')).includes('Non-accrual 1건') && (await page.locator('#rpMain .rp-npl--bad').count()) === 1);
  ok('운용보고서: 펀드 쪽 변동 추이(지표 × 분기·변화·KB증권 지분)', (await page.locator('#rpj-tr table.rp-tq tbody tr').count()) === 5 && (await page.locator('#rpj-tr thead th').count()) === 4
    && (await page.locator('#rpj-tr .rp-tr--worse', { hasText: '-1.5%p' }).count()) === 1 && (await page.locator('#rpj-tr .rp-tr--worse', { hasText: '+1건' }).count()) === 1
    && (await page.locator('#rpj-tr svg.rp-spk').count()) === 4 && (await page.textContent('#rpj-tr .rp-kb')).includes('XIRR 3.50%') && (await page.locator('#rpMain .rp-jump [data-jump="tr"]').count()) === 1);
  ok('운용보고서: 펀드 쪽 직전 분기 비교(묶음 2·줄 3·변화 색)', (await page.locator('#rpj-qc table.rp-qc').count()) === 2 && (await page.locator('#rpj-qc tbody tr').count()) === 3
    && (await page.locator('#rpj-qc .rp-tr--worse', { hasText: '-1.02%' }).count()) === 1 && (await page.locator('#rpj-qc .rp-tr--better', { hasText: '개선' }).count()) === 1
    && (await page.locator('#rpMain .rp-jump [data-jump="qc"]').count()) === 1);
  {
    const Q = page.locator('#rpj-qa details.rp-qi'), q1 = Q.first();
    ok('운용보고서: 펀드 쪽 심사부 Q&A(질문 2 — 접힌 채 한 줄 답·바로가기)', (await Q.count()) === 2 && (await page.locator('#rpj-qa details[open]').count()) === 0
      && (await q1.locator('summary').innerText()).includes('가상 한 줄 답 하나') && (await Q.nth(1).locator('.rp-qi-t b').textContent()) === '가상 만기 <연장>은?'
      && (await page.textContent('#rpMain .rp-jump [data-jump="qa"]')) === '심사부 Q&A 2');
    await q1.locator('summary').click();
    const t = await q1.locator('.rp-qi-x').innerText(), hh = await q1.locator('summary').evaluate((e) => e.getBoundingClientRect().height);
    ok('운용보고서: 심사부 Q&A 펼치면 답·근거 2·보고서에 없는 것·물어볼 문구', ['가상 자세한 답', '가상 의미', '가상 질문 뜻', '가상 미기재 항목', '가상 확인 문구를 알려 주십시오.'].every((x) => t.includes(x))
      && (await q1.locator('.rp-hist li').count()) === 2 && hh >= 36, `${hh}px`);
    ok('운용보고서: 심사부 Q&A 용어 풀이 접힘 · 가로 넘침 없음', (await page.locator('#rpj-qa details.rp-hx:not([open]) dt').count()) === 1 && (await noX()));
    await q1.locator('summary').click();
  }
  await page.locator('#rpMain [data-jump="a"]').click();
  ok('운용보고서: 바로가기(A~J)', await page.waitForFunction(() => { const r = document.querySelector('#rpj-a').getBoundingClientRect(); return r.top < innerHeight / 2 && r.top > 0; }, null, { timeout: 3000 }).then(() => true, () => false));
  await page.locator('#rpMain .rp-pn [data-fund="fake-multi-3q26"]').click();
  ok('운용보고서: 다음 펀드 ▶', (await page.textContent('#rpMain h2')) === '가상 멀티 2호' && (await rpPicked('fake-multi-3q26')));
  ok('운용보고서 펀드 쪽 가로 넘침 없음', await noX());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reports-fund.png`), fullPage: vp.width < 760 });
  if (vp.width < 760) {
    ok('운용보고서(휴대폰): 펀드 쪽은 기록을 쌓음', await page.locator('#p-reports').evaluate((e) => e.classList.contains('detail')));
    await page.goBack();
    ok('운용보고서(휴대폰): 뒤로가기 → 요약으로', await page.waitForFunction(() => !document.querySelector('#p-reports').classList.contains('detail') && !!document.querySelector('#rpBody .rp-ovr'), null, { timeout: 3000 }).then(() => true, () => false));
    await page.selectOption('#rpFsel', 'fake-multi-3q26');
    await page.locator('#rpMain h2').waitFor({ state: 'visible' });
    ok('운용보고서(휴대폰): 펀드 선택 상자 → 그 펀드 한 장', (await page.textContent('#rpMain h2')) === '가상 멀티 2호');
    await page.locator('#rpTop [data-back]').click();
    ok('운용보고서(휴대폰): 펀드 한 장 → 전체', await page.waitForFunction(() => !document.querySelector('#p-reports').classList.contains('detail') && !!document.querySelector('#rpBody .rp-ovr'), null, { timeout: 3000 }).then(() => true, () => false));
  } else {
    await page.locator('#rpNav .rp-ni[data-scope=""]').click();
    ok('운용보고서(PC): 왼쪽 목록 전체 개요 → 요약', (await page.locator('#rpBody .rp-ovr').count()) === 2 && (await page.locator('#rpTop .rp-tabs').count()) === 1 && (await rpPicked('')));
  }
  // 변동 추이: 지표 하나를 펀드 × 분기 표로(값이 있는 분기만 칸), 지표 바꾸기·방향 거르기
  await page.locator('#rpTop [data-v="trend"]').click();
  await page.locator('#rpBody table.rp-trt').waitFor();
  ok('운용보고서: 변동 추이 표(역외 IRR — 값 있는 분기 2칸·펀드 2줄·요약)', (await page.locator('#rpBody .rp-trt tbody tr').count()) === 2 && (await page.locator('#rpBody .rp-trt thead th.c-q').count()) === 2
    && (await page.textContent('#rpBody .rp-tb')).includes('가상 미수령 보고서') && (await page.textContent('#rpBody .rp-trt')).includes('이 지표 없음'));
  await page.locator('#rpBody [data-tm="bp"]').click();
  ok('운용보고서: 변동 추이 지표 바꾸기(기준가 — 4분기)', (await page.locator('#rpBody .rp-trt thead th.c-q').count()) === 4 && (await page.locator('#rpBody .rp-trt .rp-tr--better', { hasText: '+1.9%' }).count()) === 1);
  await page.locator('#rpBody [data-tdir="악화"]').click();
  ok('운용보고서: 변동 추이 방향 거르기(악화)', (await page.locator('#rpBody .rp-trt tbody tr').count()) === 1);
  ok('운용보고서 변동 추이 가로 넘침 없음', await noX());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reports-trend.png`), fullPage: vp.width < 760 });
  await page.locator('#rpBody [data-tdir=""]').click();
  await page.locator('#rpBody [data-tm="gIrr"]').click();
  await page.locator('#rpTop [data-v="issue"]').click();
  await page.locator('#rpBody details.rp-is').first().waitFor();
  ok('운용보고서: 이슈자산 펀드별 묶음(기본) — 펀드 2묶음·공통 자산 표시', (await page.locator('#rpBody .rp-ig').count()) === 2 && (await page.locator('#rpBody .rp-ig details.rp-is').count()) === 4
    && (await page.locator('#rpBody .rp-is .rp-sh').count()) === 2 && (await page.textContent('#rpTop [data-v="issue"]')).includes('3') && (await page.locator('#rpBody details.rp-refs:not([open]) details.rp-is').count()) === 2);
  { // 건별 출처: 줄의 src·asOf → 없으면 같은 이름 이슈자산의 분류 근거(cls) → 없으면 미기재. 10-Q 등 SEC 서류면 'SEC 공시', 아니면 '투자자 한정'
    const G = page.locator('#rpBody .rp-gpt'), src = (await G.locator('td.c-src').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
    ok('운용보고서: GP 보고서 기재 목록 — 건별 출처·기준일·공개 여부', (await page.textContent('#rpBody .rp-blk:has(.rp-gpt) h3')).startsWith('GP 보고서 기재 목록') && !(await page.textContent('#rpBody')).includes('GP 공시 목록')
      && src.join('|') === 'SEC 공시가상 BDC 10-Q 12쪽 2026-03-31 기준|투자자 한정가상 GP 보고서 15쪽 분류 2026-03-31 기준|미기재', JSON.stringify(src));
  }
  await page.locator('#rpBody [data-ig="lv"]').click();
  ok('운용보고서: 이슈자산 수준순(펀드를 가로질러 같은 자산 한 줄)', (await page.locator('#rpBody details.rp-is:not(.rp-refs *)').count()) === 3 && (await page.locator('#rpBody .rp-is .rp-sh').count()) === 1 && (await page.locator('#rpBody .rp-ig').count()) === 0);
  await page.locator('#rpBody details.rp-is >> nth=0 >> summary').click();
  ok('운용보고서: 이슈자산 펼치기(핵심 수치·경과·GP 대응·LP 확인 질문)', (await page.textContent('#rpBody details.rp-is[open]')).includes('가상 LP 확인 질문') && (await page.locator('#rpBody details.rp-is[open] .rp-hist li').count()) === 2);
  await page.locator('#rpBody [data-f="lv"][data-fv="high"]').click();
  ok('운용보고서: 수준 필터(높음)', (await page.locator('#rpBody details.rp-is').count()) === 1);
  await page.locator('#rpBody [data-f="lv"][data-fv=""]').click();
  ok('운용보고서: 이슈자산 펼치면 소재지의 기준·근거', (await page.locator('#rpBody details.rp-is[open] .rp-meta').first().innerText()).replace(/\s+/g, ' ').includes('소재지 독일 · 가상주 가상시 — 자산 위치, 가상 국문 보고서 3쪽'));
  const locF = await page.locator('#rpBody [data-f="loc"]').allTextContents();
  await page.locator('#rpBody [data-f="loc"][data-fv="유럽"]').click();
  ok('운용보고서: 소재지 거르기(있는 권역만 단추로 · 유럽)', locF.join('|') === '전체|유럽1|북미1' && (await page.locator('#rpBody details.rp-is').count()) === 1 && (await page.textContent('#rpBody details.rp-is')).includes('독일'), JSON.stringify(locF));
  await page.locator('#rpBody [data-f="loc"][data-fv=""]').click();
  await page.locator('#rpBody [data-ig="fund"]').click();
  ok('운용보고서 이슈자산 가로 넘침 없음', await noX());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reports-issue.png`), fullPage: vp.width < 760 });
  await page.locator('#rpTop [data-v="cmp"]').click();
  if (vp.width < 760) { await page.locator('#rpBody details.rp-cg').first().waitFor(); ok('운용보고서(휴대폰): 비교표는 항목 묶음별 카드', (await page.locator('#rpBody details.rp-cg').count()) === 10 && (await page.locator('#rpBody .rp-cmp').count()) === 0); }
  else { await page.locator('#rpBody table.rp-cmp').waitFor(); ok('운용보고서(PC): 비교표(펀드 2열·항목 묶음 10)', (await page.locator('#rpBody .rp-cmp thead th').count()) === 3 && (await page.locator('#rpBody .rp-cmp tr.rp-grp').count()) === 10); }
  await page.locator('#rpBody [data-pk="fake-multi-3q26"]').click();
  ok('운용보고서: 비교할 펀드 고르기', vp.width < 760 ? (await page.locator('#rpBody .rp-cr >> nth=0 >> .rp-cr-v').count()) === 1 : (await page.locator('#rpBody .rp-cmp thead th').count()) === 2);
  await page.locator('#rpBody [data-pk="fake-multi-3q26"]').click();
  ok('운용보고서 비교표 가로 넘침 없음', await noX());
  await page.locator('#rpTop [data-v="disc"]').click();
  await page.locator('#rpBody .rp-dc').first().waitFor();
  ok('운용보고서: 공시·확인(펀드 단위 이슈·누락·확인)', (await page.locator('#rpBody .rp-fl').count()) === 1 && (await page.locator('#rpBody .rp-dc').count()) === 2 && (await page.textContent('#rpBody')).includes('가상 공시 누락 하나'));
  { // 확인 요청(그 밖에 ③): 운용사 → 펀드 → 요청(LP 확인 질문 높음부터 · 펀드 단위 · 공시 누락 · 수치 확인), '답 받음' 체크는 이 기기에만, 운용사별 복사는 답 받지 않은 것만
    await page.evaluate(() => { try { localStorage.removeItem('kbnote-rpask'); localStorage.removeItem('kbnote-rpaskall'); } catch (e) {} Reports._reset(); });
    await page.locator('#rpTop [data-v="ask"]').click();
    await page.locator('#rpBody .rp-askg').first().waitFor();
    const st = () => page.evaluate(() => ({ g: [...document.querySelectorAll('#rpBody .rp-askg h3')].map((x) => x.textContent), badge: document.querySelector('#rpTop [data-v="ask"] span').textContent,
      it: [...document.querySelectorAll('#rpBody .rp-aski')].map((li) => li.querySelector('.rp-askk').textContent + ':' + ((li.querySelector('.rp-lv') || {}).className || '').replace(/.*rp-lv--/, '') + (li.classList.contains('done') ? ':done' : '')),
      rs: (document.querySelector('#rpBody .rp-askr summary') || {}).textContent || '', all: !!document.querySelector('#rpAskAll') }));
    const a = await st();
    ok('운용보고서 확인 요청: 운용사별 묶음 · 질문 높음부터 → 공시 누락 → 수치 확인 · 지난 요청 중 해소 · 탭 건수', a.g.length === 1 && a.g[0].startsWith('샘플자산운용')
      && a.it.join('|') === '이슈자산:high|이슈자산:mid|펀드 단위:mid|모니터링:|공시 누락:|수치 확인:' && a.badge === '6' && a.rs === '지난 요청 중 해소 1' && !a.all, JSON.stringify(a));
    await page.locator('#rpBody .rp-aski input >> nth=0').click();   // check() 는 다시 그린 뒤 '첫 칸'이 다음 항목이 되어 계속 누름 — click 하고 건수로 기다린다
    await page.waitForFunction(() => document.querySelectorAll('#rpBody .rp-aski').length === 5 && document.querySelector('#rpAskAll'), null, { timeout: 3000 }).catch(() => {});
    const b = await st(), saved = await page.evaluate(() => JSON.parse(localStorage.getItem('kbnote-rpask') || '[]').length);
    ok('확인 요청: 답 받음 체크 → 목록에서 빠지고 건수 줄어듦(이 기기에 저장)', b.it.length === 5 && b.badge === '5' && b.all && saved === 1 && b.g[0].includes('5건'), JSON.stringify(b));
    await page.locator('#rpAskAll').click();
    await page.waitForFunction(() => document.querySelectorAll('#rpBody .rp-aski').length === 6, null, { timeout: 3000 }).catch(() => {});
    const c = await st();
    ok('확인 요청: 답 받은 것도 보기(체크된 채 흐리게)', c.it.length === 6 && c.it[0] === '이슈자산:high:done' && (await page.locator('#rpBody .rp-aski.done input:checked').count()) === 1, JSON.stringify(c));
    const cp = await page.evaluate(async () => { let got = ''; const w = navigator.clipboard.writeText, sh = navigator.share; navigator.clipboard.writeText = async (t) => { got = t; }; navigator.share = undefined;
      document.querySelector('#rpBody [data-askcp="0"]').click(); await new Promise((res) => setTimeout(res, 150)); navigator.clipboard.writeText = w; navigator.share = sh; return got; });
    const cl = cp.split('\n');
    ok('확인 요청: 운용사별 복사(답 받지 않은 것만 — 펀드·기준일·번호·구분)', /^샘플자산운용 — 운용보고서 확인 요청 \(\d{4}-\d{2}-\d{2}\)$/.test(cl[0]) && cl.includes('■ 가상 재간접 1호 (1Q26 · 기준일 2026-03-31)')
      && cl.filter((l) => /^\d+\. /.test(l)).length === 5 && cl.some((l) => /^1\. \[이슈자산 · Shared Borrower LLC\] /.test(l)) && cl.some((l) => l.startsWith('2. [펀드 단위 · 가상 펀드 단위 이슈] '))
      && cl.some((l) => l.startsWith('3. [모니터링 · 가상 모니터링자산] ')) && cl.some((l) => l.startsWith('4. [공시 누락] ')) && cl.some((l) => l.startsWith('5. [수치 확인] ')), cp);
    ok('운용보고서 확인 요청 가로 넘침 없음', await noX());
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reports-ask.png`), fullPage: vp.width < 760 });
    await page.evaluate(() => { try { localStorage.removeItem('kbnote-rpask'); localStorage.removeItem('kbnote-rpaskall'); } catch (e) {} Reports._reset(); });
    await page.locator('#rpTop [data-v="disc"]').click();
  }
  await page.click('#gsq');
  await page.fill('#gsq', '가상 승인 언제인지');
  ok('통합 검색: 심사부 Q&A 질문 → 그 펀드(질문·한 줄 답이 보임)', await page.waitForFunction(() => { const b = [...document.querySelectorAll('#gsBody [data-grp]')];
    return b.length === 1 && b[0].textContent.includes('가상 재간접 1호') && b[0].textContent.includes('심사부 Q&A'); }, null, { timeout: 5000 }).then(() => true, () => false));
  await page.fill('#gsq', '소재지 유럽');
  ok('통합 검색: 소재지로도 이슈자산이 걸림', await page.waitForFunction(() => { const b = [...document.querySelectorAll('#gsBody [data-grp]')];
    return b.some((x) => x.textContent.includes('가상 손상자산') && x.textContent.includes('독일')); }, null, { timeout: 5000 }).then(() => true, () => false));
  await page.fill('#gsq', 'Shared Borrower');
  await page.locator('#gsBody [data-grp]', { hasText: 'Shared Borrower' }).first().waitFor({ timeout: 5000 });
  ok('통합 검색: 운용보고서 이슈자산도', (await page.locator('#gsBody [data-grp]').count()) === 1 && (await page.textContent('#gsBody')).includes('운용보고서'));
  await page.locator('#gsBody [data-grp]').first().click();
  await page.locator('#gs').waitFor({ state: 'hidden' });
  ok('통합 검색 결과 → 이슈자산 펼쳐서(펀드별 묶음이면 그 자산이 나오는 펀드마다)', await page.locator('#rpBody details.rp-is[open]', { hasText: 'Shared Borrower' }).first().waitFor({ timeout: 3000 }).then(() => true, () => false)
    && (await page.locator('#rpBody details.rp-is[open]', { hasText: 'Shared Borrower' }).count()) === 2
    && (await page.getAttribute('#rpTop [data-v="issue"]', 'aria-pressed')) === 'true');
  await page.click('#gsq'); await page.fill('#gsq', '가상 모니터링자산');
  await page.locator('#gsBody [data-grp]').first().waitFor({ timeout: 5000 });
  ok('통합 검색: 그 외 모니터링은 모니터링 표시로 → 접힌 묶음을 펼쳐서', (await page.locator('#gsBody [data-grp]').count()) === 1 && (await page.locator('#gsBody [data-grp] .rp-tag').textContent()) === '모니터링'
    && (await page.locator('#gsBody [data-grp]').click(), await page.locator('#rpBody details.rp-refs[open] details.rp-is[open]', { hasText: '가상 모니터링자산' }).waitFor({ timeout: 3000 }).then(() => true, () => false)));
  await page.locator('#rpTop [data-v="sum"]').click();

  // 라인업 탭(가상 라인업 4개): 자산군·상태·최근 수정·검색, 모든 칸이 누르지 않고 바로 보임
  await page.locator(`${tabSel}[data-tab="lineup"]`).click();
  await page.locator('#luBody .lu-f').first().waitFor();
  ok('라인업: 가상 펀드 4개·자산군 2개', (await page.locator('#luBody .lu-f').count()) === 4 && (await page.locator('#luBody .lu-sec').count()) === 2);
  ok('라인업 지표 카드 4개', (await page.locator('#luKpi .kc').count()) === 4);
  ok('라인업: 누르지 않아도 모든 칸(주요 실적·투자지역·비고 — 비고가 '-'면 줄을 안 만듦)', await page.locator('#luBody .lu-f').first().locator('.lu-track').isVisible()
    && await page.locator('#luBody .lu-f').first().locator('.lu-geo').isVisible() && await page.locator('#luBody .lu-f[data-no="2"] .lu-details').isVisible() && (await page.locator('#luBody .lu-f').first().locator('.lu-details').count()) === 0
    && (await page.locator('#luBody .lu-f').first().textContent()).includes('가상 1호 Net IRR 9%'));
  ok('라인업: 펼치기 단추 없음', (await page.locator('#luBody details, #luBody summary').count()) === 0);
  await page.fill('#luq', '가상 인프라');
  ok('라인업 검색(여러 단어 모두 포함·표시)', (await page.locator('#luBody .lu-f').count()) === 1 && (await page.locator('#luBody mark').count()) >= 1);
  await page.fill('#luq', '');
  await page.locator('#luNew').click();
  ok('라인업: 이번 갱신만(가상 diff — 칸이 바뀐 펀드 1 + 새 펀드 1)', (await page.locator('#luBody .lu-f').count()) === 2 && /이번 갱신\s*2/.test(await page.textContent('#luNew')));
  await page.locator('#luNew').click();
  await page.selectOption('#luSt', '모집 완료');
  ok('라인업: 상태 거르기', (await page.locator('#luBody .lu-f').count()) === 1);
  await page.selectOption('#luSt', '');
  await page.locator('.lu-seg button[data-ac="Infrastructure"]').click();
  ok('라인업: 자산군 고르기', (await page.locator('#luBody .lu-f').count()) === 1);
  await page.locator('.lu-seg button[data-ac=""]').click();
  ok('라인업 가로 넘침 없음', await noX());
  { // 거르기·정렬·이번 갱신 변동·담기(그 밖에 ②, 2026-12-21) — 셀 글자는 그대로 두고 칸 글자에서 읽기만
    const r = await page.evaluate(async () => {
      const D = await Lineup.data(), W = ["'27.03", "'26.Q2", "'27.1Q", "'26.06.15", "'27초", "'26말", "'26.H2", "'26.03초", "'26.03 중순", "'26.13", '미정'].map((s) => { const w = Lineup.when(s); return w ? w.d + (w.exact ? '!' : '') : '-'; });
      const R = Lineup.when("'26말~'27초"), T = D.funds.map((f) => { const t = Lineup.tags(f); return `${f.no}:${t.cur.join('+')}/${t.geo.join('+')}/${t.str}`; });
      const td = window.today, at = (d) => { window.today = () => d; const c = Lineup.nextCl(D.funds[0]); return c ? [c.n && c.n.raw, c.F && c.F.raw, c.key].join('|') : '-'; };
      const C = [at('2026-05-01'), at('2026-12-21'), at('2027-04-01')]; window.today = td;
      return { W, R: R.raw + '|' + R.d, T, C };
    });
    ok("라인업 일정 읽기: '27.03·'26.Q2·'27.1Q·'26.06.15·'27초·'26말·'26.H2·'26.03초·'26.03 중순 → 정렬 날짜, 범위는 글자 그대로", r.W.join() === '2027-03-31,2026-06-30,2027-03-31,2026-06-15!,2027-02-28,2026-12-31,2026-12-31,2026-03-05,2026-03-15,-,-' && r.R === "'26말~'27초|2026-12-31", JSON.stringify(r));
    ok('라인업 꼬리표: 통화(목표규모·일정·구조의 $·€)·지역(글로벌·OECD 묶음)·구조', r.T.join('|') === '1:USD/북미/Closed-end|2:/글로벌·OECD/Open-end·Evergreen|3:EUR/유럽/Closed-end|4:/글로벌·OECD/Open-end·Evergreen', r.T.join('|'));
    ok('다음 클로징: 지난 일정은 빼고 이른 것(다음 클로징 → Final close → 다 지나면 없음)', r.C.join(' ; ') === "'26.06|'27.03|2026-06-30 ; |'27.03|2027-03-31 ; -", r.C.join(' ; '));
    const nos = () => page.evaluate(() => [...document.querySelectorAll('#luBody .lu-f')].map((e) => e.dataset.no).join());
    await page.selectOption('#luCur', 'EUR'); const a1 = await nos(), c1 = await page.locator('#luClr').isVisible();
    await page.selectOption('#luCur', ''); await page.selectOption('#luGeo', '글로벌·OECD'); const a2 = await nos();
    await page.selectOption('#luStr', 'Closed-end'); const a3 = await page.locator('#luBody .empty').isVisible();
    await page.locator('#luClr').click(); const a4 = await nos();
    ok("라인업 거르기: 통화·지역·구조(겹치면 모두 맞는 것), '조건 지우기'로 처음 목록", a1 === '3' && c1 && a2 === '2,4' && a3 && a4 === '1,2,3,4'
      && (await page.evaluate(() => ['#luCur', '#luGeo', '#luStr'].map((s) => document.querySelector(s).value).join(''))) === '', [a1, c1, a2, a3, a4].join(' / '));
    await page.evaluate(() => { window.__td = window.today; window.today = () => '2026-12-21'; });
    await page.selectOption('#luSort', 'close');
    const secs = () => page.evaluate(() => [...document.querySelectorAll('#luBody .lu-sec')].map((x) => x.querySelector('h3').firstChild.textContent.trim() + ':' + [...x.querySelectorAll('.lu-f')].map((e) => e.dataset.no).join()));
    const so = await secs(), cl = await page.locator('#luBody .lu-f[data-no="1"] .lu-cl').textContent().catch(() => '');
    await page.selectOption('#luSort', 'lm'); const sl = await secs();
    await page.selectOption('#luSort', '');
    await page.evaluate(() => { window.today = window.__td; delete window.__td; });
    ok("라인업 정렬: 클로징 가까운 순(일정 없음·지남은 아래 — 모집 중·상시·완료 순)·최근 수정 순, 카드에 다가오는 클로징", so.join('|') === '다가오는 클로징 가까운 순:1|클로징 일정 없음·지남:4,2,3'
      && cl === "Final close '27.03" && sl.join('|') === '최근 수정 순:1,2,3,4' && (await page.locator('#luBody .lu-sec').count()) === 2, JSON.stringify({ so, cl, sl }));
    const cg = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#luChg .lu-cr')].map((b) => b.dataset.cgo + ':' + b.querySelector('.k').textContent.trim()),
      sub: document.querySelector('#luChg .bu').textContent, del: document.querySelector('#luChg .lu-del').textContent,
      cx: [...document.querySelectorAll('#luBody .lu-f[data-no="1"] .lu-cx')].map((e) => [...e.classList].filter((c) => c !== 'lu-c' && c !== 'lu-cx').join()),
      nw: !!document.querySelector('#luBody .lu-f[data-no="2"] .lu-cxt.nw'), other: document.querySelectorAll('#luBody .lu-f:not([data-no="1"]) .lu-cx').length }));
    ok('이번 갱신 변동: 새 펀드 먼저·바뀐 칸 이름·빠진 펀드, 카드에 바뀐 칸만 표시', cg.rows.join('|') === '2:새 펀드|1:모집 일정·현황' && /바뀐 펀드 1개 · 칸 1개 · 새 펀드 1개 · 빠진 펀드 1개/.test(cg.sub)
      && cg.del.includes('가상 Old Fund III') && cg.cx.join() === 'lu-timeline' && cg.nw && cg.other === 0, JSON.stringify(cg));
    await page.locator('#luBody .lu-f[data-no="1"] .lu-timeline .lu-pv').click();
    const pvb = page.locator('#luBody .lu-f[data-no="1"] .lu-timeline .lu-pvb');
    ok("바뀐 칸 '이전 글자' → 전 갱신 글자(서랍은 안 열림)", await pvb.isVisible() && (await pvb.textContent()).includes("1st close '26.06") && (await pvb.textContent()).includes('2026.11.10') && !(await page.locator('#luDd').isVisible().catch(() => false)));
    await page.locator('#luChg [data-cgo="1"]').click();
    const hit = await page.evaluate(() => [...document.querySelectorAll('#luBody .lu-f.lu-hit')].map((e) => e.dataset.no).join());
    await page.locator('#luBody .lu-f[data-no="1"] .lu-lk').click();
    await page.locator('#luS-lchg dl').waitFor({ timeout: 5000 }).catch(() => {});
    const cd = await page.locator('#luS-lchg').textContent().catch(() => '');
    await page.locator('#luDd .dd-h [data-x]').click();
    ok("변동 줄 → 그 펀드 카드로, 서랍 '이번 갱신 변경'(이전 → 지금)", hit === '1' && cd.includes('모집 일정·현황') && cd.includes("이전1st close '26.06") && cd.includes("지금1st close '26.06 / Final close '27.03 예정"), hit + ' ' + cd);
    // 담기 → LP용 요약: 카톡·메일 글(칸 글자 그대로 + 엑셀 각주, 원본 파일·수정일·비고 없음)·A4 인쇄
    await page.locator('#luBody .lu-f[data-no="1"] .lu-add').click();
    await page.locator('#luBody .lu-f[data-no="3"] .lu-add').click();
    const ct = await page.evaluate(async () => { let got = ''; const w = navigator.clipboard.writeText; navigator.clipboard.writeText = async (t) => { got = t; };
      document.querySelector('#luCCopy').click(); await new Promise((res) => setTimeout(res, 150)); navigator.clipboard.writeText = w;
      return { got, bar: document.querySelector('#luCart').textContent, on: [...document.querySelectorAll('#luBody .lu-add[aria-pressed="true"]')].map((b) => b.dataset.add).join(), dd: !!(document.querySelector('#luDd') && !document.querySelector('#luDd').hidden) }; });
    const L = ct.got.split('\n');
    ok('담기(카드 단추 — 서랍은 안 열림) → 아래 막대 담은 펀드 2', ct.on === '1,3' && /담은 펀드 2/.test(ct.bar) && ct.bar.includes('Sample Fund I · 가상 Senior Loan Fund II') && !ct.dd, JSON.stringify(ct));
    ok('요약 복사: 제목·기준일, 펀드마다 칸 글자 그대로(- 칸은 뺌), 끝에 엑셀 각주 — 원본 파일·수정일·비고는 안 넣음', L[0] === '[가상] Fund Line-up' && L[1] === '선택 펀드 2개 · 기준일 2026.11.17'
      && L.includes('■ 1. Sample Fund I') && L.includes('■ 2. 가상 Senior Loan Fund II') && L.includes('· 목표규모: €2bn') && L.includes("· 모집 일정: 1st close '26.06 / Final close '27.03 예정")
      && L.filter((l) => l.startsWith('· 투자대상')).length === 1 && L[L.length - 1] === "※ '-' 표기는 미공개 또는 확인되지 않은 항목입니다." && !/가상_라인업|'26\.11\.17|분기 환매/.test(ct.got), ct.got);
    await page.locator('#luCPrint').click();
    const pr = await page.evaluate(() => { const el = document.querySelector('#luPrint'); return { vis: !el.hidden, n: el.querySelectorAll('.lu-pf').length, s: el.querySelector('.lu-ph .s').textContent,
      src: /가상_라인업|'26\.11\.17/.test(el.textContent), set: el.querySelector('#luPSet').value, on: document.body.classList.contains('lu-printing'), go: document.activeElement && document.activeElement.id }; });
    await page.keyboard.press('Escape');
    await page.locator('#luPrint').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    ok('라인업 A4 인쇄: 담은 펀드 2개(출처 없음, 인쇄 단추에 초점) · Esc 로 닫으면 라인업 그대로', pr.vis && pr.n === 2 && pr.s === '해외 대체투자 펀드 라인업 | 총 2개 펀드 · 1개 자산군 | 기준일: 2026.11.17' && pr.set === 'cart' && !pr.src && pr.on && pr.go === 'luPGo'
      && await page.locator('#luPrint').isHidden() && !(await page.evaluate(() => document.body.classList.contains('lu-printing'))) && await page.locator('#luBody .lu-f').first().isVisible(), JSON.stringify(pr));
    await page.locator('#luBody .lu-f[data-no="2"] .lu-lk').click();
    await page.locator('#luDd .lu-add').click();
    const c3 = await page.evaluate(() => [document.querySelector('#luDd .lu-add').textContent, document.querySelector('#luCart b').textContent].join('|'));
    await page.locator('#luDd .dd-h [data-x]').click();
    await page.locator('#luCClr').click();
    ok("서랍에서도 담기 · '비우기'로 막대 사라짐", c3 === '담음|담은 펀드 3' && await page.locator('#luCart').isHidden() && (await page.locator('#luBody .lu-add[aria-pressed="true"]').count()) === 0, c3);
    ok('라인업 거르기·담기 뒤 가로 넘침 없음', await noX());
  }
  { // 개요 줄 나눔(2026-12-24): 글자는 그대로, 화면에서만 [펀드] 이름표·①② 한 줄씩(괄호 안 ①은 나누지 않음)
    const ov = await page.evaluate(() => { const e = document.querySelector('#luBody .lu-f[data-no="1"] .lu-overview .lu-v') || document.querySelector('#luBody .lu-f[data-no="1"] .lu-overview');
      return { t: e.textContent, or: [...e.querySelectorAll('.lu-or')].map((x) => x.textContent), ol: [...e.querySelectorAll('.lu-ol')].map((x) => x.textContent), li: e.querySelectorAll('.lu-ln.li').length }; });
    ok('라인업 개요: 펀드 설명·투자 포인트를 줄로 나누고 셀 글자는 그대로', ov.t.includes('[펀드] 가상 선순위 대출 펀드\n[투자 포인트] ① 가상 포인트 하나 (① 근거) ② 가상 포인트 둘') && ov.or.length === 1 && ov.ol.length === 1 && ov.li === 2, JSON.stringify(ov));
    // A4 인쇄: 머리줄 인쇄 단추 → 엑셀 '마케팅 라인업' 시트 모양 세로 쪽. 기본 = 모집 완료·자료 없는(하이라이트 없는) 펀드 제외, 전체로 바꾸면 자산군마다 새 쪽
    await page.click('#printBtn').catch(() => {}); if (!(await page.locator('#luPrint').isVisible().catch(() => false))) await page.click('#luA4');
    await page.locator('#luPrint .lu-pg').first().waitFor({ timeout: 5000 });
    const rd = () => page.evaluate(() => { const el = document.querySelector('#luPrint'), pg = [...el.querySelectorAll('.lu-pg')], p = pg[0].getBoundingClientRect();
      return { set: el.querySelector('#luPSet').value, opt: [...el.querySelectorAll('#luPSet option')].map((o) => o.textContent), nos: pg.map((x) => [...x.querySelectorAll('.lu-pf')].map((t) => t.dataset.no).join('+')).join('|'), hd: pg.every((x) => x.querySelector('.lu-xh')),
        rt: Math.round(p.height / p.width * 100) / 100, t: el.querySelector('.lu-ph .t').textContent, bd: [...el.querySelectorAll('.lu-pb')].map((x) => x.textContent), n: [...el.querySelectorAll('.lu-pno')].map((x) => x.textContent).join(),
        rs: (el.querySelector('.lu-pf[data-no="1"] .nm') || {}).rowSpan, hi: [...el.querySelectorAll('.lu-pf[data-no="1"] b')].map((x) => x.textContent), fall: (el.querySelector('.lu-pf[data-no="4"]') || {}).textContent, nt: el.querySelectorAll('.lu-pn p').length, x: el.scrollWidth <= el.clientWidth }; });
    const a = await rd(); await page.selectOption('#luPSet', 'all'); const b = await rd();
    ok('라인업 A4 인쇄: 세로 쪽·쪽마다 표 머리·자산군마다 새 쪽·펀드 고르기(기본 모집 완료 제외)', a.set === 'lp' && a.opt.join() === '모집 완료 제외 2개,전체 4개' && a.nos === '1|4' && b.nos === '1+2+3|4' && a.hd && b.hd && a.rt === 1.41 && a.n === '1 / 2,2 / 2' && a.x, JSON.stringify({ a, b }));
    ok("라인업 A4 인쇄: 제목·띠·병합·굵은 하이라이트·각주, 시트 칸이 없는 펀드는 라인업 칸으로", a.t === '가상 Fund Line-up (2026.11)' && a.bd.join() === '■ Private Credit · 1개 펀드,■ Infrastructure / 가상 · 1개 펀드' && a.rs === 7 && a.hi.join() === 'Sample Fund I,가상 강점' && a.nt === 2 && a.fall.includes('가상 인프라 코어 펀드') && a.fall.includes('Net 8~10%'), JSON.stringify(a));
    await page.emulateMedia({ media: 'print' });
    ok('라인업 A4 인쇄: 종이에는 쪽만(도구줄·화면은 숨김)', await page.evaluate(() => getComputedStyle(document.querySelector('.lu-ptools')).display === 'none' && getComputedStyle(document.querySelector('#luMain').closest('body > *')).display === 'none' && Math.abs(document.querySelector('.lu-pg').getBoundingClientRect().width - 793.7) < 1));
    await page.emulateMedia({ media: null });
    await page.keyboard.press('Escape'); await page.locator('#luPrint').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
  // 판매·라인업 펀드 기사(가상 5건): 탭 위 목록 3건 + 더 보기, 판매·라인업 표시, javascript: 주소는 링크로 만들지 않음
  if (vp.width < 760) {   // 휴대폰: 목록은 한 줄(건수·최근 기사)로 접혀 있다가 누르면 펼침
    await page.locator('#luNOpen').waitFor({ timeout: 5000 });
    ok('휴대폰 라인업: 펀드 기사는 한 줄로 접힘(누르면 펼침)', /판매·라인업 펀드 기사 5건/.test(await page.textContent('#luNOpen')));
    await page.locator('#luNOpen').click();
  }
  await page.locator('#luNews .lu-news').waitFor({ timeout: 5000 });
  ok('펀드 기사: 목록 3건 + 2건 더 보기', (await page.locator('#luNews .lu-ml > li').count()) === 3 && /2건 더 보기/.test(await page.locator('#luNMore').textContent()));
  ok('펀드 기사: 영문 기사는 한글 제목·원문 링크(새 창)', (await page.locator('#luNews a.lu-mi[href="https://example.com/news/t1"][target="_blank"]', { hasText: '샘플 캐피탈' }).count()) === 1);
  ok('펀드 기사: 판매·라인업 표시', (await page.locator('#luNews .lu-nf', { hasText: '판매 · Sample Capital' }).count()) === 1 && (await page.locator('#luNews button.lu-nf[data-lno="3"]').count()) === 1);
  await page.locator('#luNMore').click();
  ok('펀드 기사: 더 보기 → 5건, 이상한 주소는 링크 없음', (await page.locator('#luNews .lu-ml > li').count()) === 5 && (await page.locator('#luNews a[href^="javascript"]').count()) === 0);
  await page.locator('#luNMore').click();
  ok('펀드 기사 가로 넘침 없음', await noX());
  await page.locator('#luNews button.lu-nf[data-lno="3"]').click();
  await page.locator('#luS-lnw').waitFor({ timeout: 5000 });
  ok('펀드 기사 → 라인업 서랍 관련 기사(그 펀드 것만)', (await page.locator('#luS-lnw li').count()) === 1 && (await page.locator('#luS-lnw', { hasText: '선순위 대출 2호' }).count()) === 1);
  await page.keyboard.press('Escape');
  // 펀드 연동 정보(가상: Sample Fund I ↔ 가상 기관별 약정 2건·수수료, 운용사 미팅). 번호가 다른 Test Fund III 는 붙지 않아야
  const lk1 = page.locator('#luBody .lu-f[data-no="1"] .lu-lk');
  await page.waitForFunction(() => /약정/.test((document.querySelector('#luBody .lu-f[data-no="1"] .lu-lk') || {}).textContent || ''), null, { timeout: 8000 }).catch(() => {});
  const lkT = await lk1.textContent();
  ok('라인업 연동 요약(약정 2곳·미팅)', /약정\s*2\s*곳/.test(lkT) && /미팅\s*\d/.test(lkT));
  await page.locator('#luBody .lu-f[data-no="1"] .lu-overview').click();   // 카드 아무 곳이나 → 서랍
  await page.locator('#luS-lc .blk').first().waitFor({ timeout: 5000 });
  const ddT = await page.locator('#luDd .lu-dd').textContent();
  ok('연동 서랍: 약정 기관(가상기관B·샘공)·기관별 수수료', ddT.includes('가상기관B') && ddT.includes('샘공') && ddT.includes('2,500.00') && ddT.includes('2,000.00'));
  ok('연동 서랍: 번호가 다른 펀드(Test Fund III)는 빼기', !ddT.includes('Test Fund III') && !ddT.includes('3,000.00'));
  ok('연동 서랍: USD 펀드는 약정 통화 칸 없음', !ddT.includes('수수료 합계(EUR') && !ddT.includes('약정 통화'));
  ok('연동 서랍: 운용사 미팅 → 누르면 그 미팅', (await page.locator('#luDd [data-mid]').count()) >= 1);
  ok('연동 서랍: 약정 기관 → 기관 상세 단추', (await page.locator('#luDd button[data-oid]').count()) >= 1);
  ok('연동 서랍: 약정내역 행으로 맞은 판매 펀드 기사(관련 기사 1건)', (await page.locator('#luS-lnw li').count()) === 1 && (await page.locator('#luS-lnw', { hasText: '샘플 캐피탈' }).count()) === 1 && /기사\s*1\s*건/.test(lkT));
  ok('연동 서랍 가로 넘침 없음', await page.evaluate(() => { const a = document.querySelector('#luDd .lu-dd'); return a.scrollWidth <= a.clientWidth + 1; }) && await noX());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-lineup-link.png`) });
  await page.keyboard.press('Escape');
  ok('연동 서랍: Esc 로 닫기', await page.locator('#luDd').isHidden());
  { // 전작 약정 기관(그 밖에 ②): 가상 후속 펀드(Sample Harbor Fund II)와 대시보드 약정내역 행(이전 호수 I — 가상기관C·샘공, 이번 호수 II — 샘공)을 잠깐 넣으면
    //   이전 호수 약정 기관이 재약정 후보로(이번 호수도 약정한 기관은 아래). 이름이 운용사 이름·일반어뿐이라 번호만 맞는 경우(가상 Sample Fund II ← Sample Fund I)는 붙이지 않는다
    const pv = await page.evaluate(async () => {
      const D = await Lineup.data(), dz = await Dash.data(), base = { gp: 'Sample Capital', ac: 'Private Credit', type: 'Debt', strategy: 'Direct Lending', target: '-', geo: '북미', structure: 'Closed-end', size: '-', ret: '-', status: '모집 예정', timeline: '-', overview: '가상 후속 펀드', details: '-', track: '-', lastmod: "'26.11.17", lm: '2026-11-17' };
      const cm = dz.sheets.flatMap((x) => x.view || []).find((v) => v.id === 'cm');
      const row = (ab, lp, am, ym) => ({ c: { ab, lp, gp: 'Sample Capital', cy: 'USD', am, ym, st: '수취완료', u2025: am, f2025: am / 1000, r2025: 0.001, ft: am / 1000 } });
      cm.secs.push({ h: 'Sample Harbor Fund I', s: 'Sample Capital', rows: [row('Sample Harbor Fund I', '샘공', 4e6, '2024-05'), row('Sample Harbor Fund I', '가상기관C', 6e6, '2023-11')] },
        { h: 'Sample Harbor Fund II', s: 'Sample Capital', rows: [row('Sample Harbor Fund II', '샘공', 3e6, '2026-02')] });
      D.funds.push({ ...base, no: 5, fund: 'Sample Harbor Fund II' }, { ...base, no: 6, fund: 'Sample Fund II' });
      const wait = async (fn) => { for (let i = 0; i < 60 && !fn(); i++) await new Promise((res) => setTimeout(res, 100)); };
      Lineup._reset(); Lineup.openLink(5);
      await wait(() => document.querySelector('#luS-lpv li'));
      const out = { rows: [...document.querySelectorAll('#luS-lpv li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()), oid: [...document.querySelectorAll('#luS-lpv [data-oid]')].map((b) => b.dataset.oid).join(),
        bu: (document.querySelector('#luS-lpv .bu') || {}).textContent || '' };
      Lineup.openLink(6);
      await wait(() => (document.querySelector('#luDdT') || {}).textContent === 'Sample Fund II' && document.querySelector('#luDdB .lu-dsec'));
      out.weak = document.querySelectorAll('#luS-lpv').length;
      document.querySelector('#luDd .dd-h [data-x]').click();
      D.funds.splice(-2); cm.secs.splice(-2); Lineup._reset(); Lineup.render();
      return out;
    });
    ok("펀드 서랍 '전작 약정 기관': 같은 운용사·이전 호수 약정 기관 = 재약정 후보(호수·약정연월·금액 — 금액 큰 순, 이번 호수도 약정한 기관은 아래, 앱 기관은 누르면 기관 상세) · 번호만 맞는 이름은 붙이지 않음",
      pv.rows.join('|') === '가상기관C 재약정 후보 Sample Harbor Fund I · 2023-11 · USD 6M|샘플공제회공제회 이번 호수도 약정 Sample Harbor Fund I · 2024-05 · USD 4M'
      && pv.oid === 'sample' && /기관 2곳 · 이번 호수 아직 1곳/.test(pv.bu) && pv.weak === 0, JSON.stringify(pv));
    await page.locator('#luBody .lu-f[data-no="4"]').waitFor({ timeout: 5000 });
  }
  { // 논의한 펀드(그 밖에 ②): 미팅 기록 funds(가상 — 샘플공제회 1/15: Sample Fund I 관심 · Demo Fund II 자료 요청, 원문에 이름이 없어 고른 '추정')
    ok("라인업 연동 요약: 논의 1건 · '미팅'은 논의 미팅을 뺀 수", /논의\s*1\s*건/.test(lkT) && /미팅\s*1\s*건/.test(lkT), lkT);
    await page.locator('#luBody .lu-f[data-no="2"] .lu-lk').click();
    await page.locator('#luS-ltk li').first().waitFor({ timeout: 5000 }).catch(() => {});
    const tk = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#luS-ltk li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()), q: document.querySelectorAll('#luS-ltk li .fq').length,
      kpi: [...document.querySelectorAll('#luDd .kc')].map((k) => k.textContent.replace(/\s+/g, ' ').trim()).find((t) => t.includes('제안·논의')) || '' }));
    ok("펀드 서랍 '제안·논의 이력': 기관·날짜·반응(원문에 펀드 이름이 없으면 '추정' + 근거)", tk.rows.length === 1 && tk.rows[0].includes('2026.01.15') && tk.rows[0].includes('샘플공제회') && tk.rows[0].includes('자료 요청')
      && tk.rows[0].includes('(가상 — 원문에 운용사·전략만)') && tk.q === 1 && /제안·논의\s*1\s*건/.test(tk.kpi) && /자료 요청 1/.test(tk.kpi), JSON.stringify(tk));
    await page.locator('#luS-ltk [data-mid="20260115-sample-lp"]').click();
    await page.locator('#mMain .mfd').waitFor({ timeout: 5000 }).catch(() => {});
    const mf = await page.evaluate(() => [...document.querySelectorAll('#mMain .mfd .mfd-b')].map((b) => b.dataset.lufd + ':' + b.querySelector('.mfd-t').textContent.trim()));
    ok("논의 이력 → 그 미팅 · 미팅 상세 '논의한 라인업 펀드'(반응·추정)", await page.locator('#luDd').isHidden() && mf.join('|') === 'Sample Fund I:관심|Demo Fund II:자료 요청추정', mf.join('|'));
    await page.locator('#mMain .mfd-b[data-lufd="Sample Fund I"]').click();
    const t1 = await page.locator('#luDd:not([hidden]) #luDdT').textContent({ timeout: 5000 }).catch(() => '');
    await page.locator('#luS-ltk li').first().waitFor({ timeout: 5000 }).catch(() => {});
    const tr = await page.evaluate(() => [...document.querySelectorAll('#luS-ltk li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim() + (li.querySelector('.fq') ? '+q' : '')));
    await page.locator('#luDd .dd-h [data-x]').click();
    ok('미팅 상세 펀드 칸 → 그 펀드 연동 서랍(논의 이력), 닫으면 미팅 그대로', t1 === 'Sample Fund I' && tr.length === 1 && tr[0].includes('관심') && !tr[0].endsWith('+q')
      && await page.locator('#luDd').isHidden() && (await page.locator('#mMain .mfd').count()) === 1, JSON.stringify({ t1, tr }));
    await page.locator(`${tabSel}[data-tab="lineup"]`).click();
    await page.locator('#luBody .lu-f').first().waitFor();
  }
  // EUR 약정 펀드(가상 Demo Fund II: EUR 10M, 2025 USD 환산 11M·수수료 USD 11,000) → 수수료를 EUR 로도(11,000 × 10M ÷ 11M = EUR 10,000), USD 환산은 그대로
  await page.locator('#luBody .lu-f[data-no="2"] .lu-lk').click();
  await page.locator('#luS-lc .blk').first().waitFor({ timeout: 5000 });
  const eurT = await page.locator('#luDd .lu-dd').textContent();
  ok('연동 서랍: EUR 펀드는 수수료·약정을 EUR 로도(USD 환산 함께)', eurT.includes('수수료 합계(EUR, 2022~)') && eurT.includes('EUR 10,000.00') && eurT.includes('EUR 10,000,000') && !eurT.includes('EUR 10,000,000.00')
    && eurT.includes('11,000.00') && /USD 11M 환산/.test(eurT));   // 약정금액은 소수점 없이, 수수료는 둘째 자리
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-lineup-eur.png`) });
  if (vp.width >= 1000) {   // 표: 통화는 따로 '통화' 열, 금액 칸은 숫자만(사용자 요청 2026-12-14)
    const cy = await page.evaluate(() => {
      const el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;width:900px;visibility:hidden'; document.body.appendChild(el);
      Dash.blocks([{ t: 'table', id: 'zcy', title: 't', compact: 1, cols: [{ k: 'lp', l: '기관' }, { k: 'am', l: '총약정금액', f: 'amt2' }],
        rows: [{ _i: 0, c: { lp: 'A', am: 1000, cy: 'EUR' } }, { _i: 1, c: { lp: 'B', am: 2000, cy: 'EUR' } }] }], el, 'zcy');
      const t = el.querySelector('table.dt'); const out = t && { h: [...t.tHead.rows[0].cells].map((c) => c.textContent.trim()), r: [...t.tBodies[0].rows[0].cells].map((c) => c.textContent.trim()), f: t.tFoot ? [...t.tFoot.rows[0].cells].map((c) => c.textContent.trim()) : [] };
      el.remove(); return out; });
    ok('표: 통화 열 따로 · 금액은 숫자만', !!cy && cy.h.join('|') === '기관|통화|총약정금액' && cy.r[1] === 'EUR' && cy.r[2] === '1,000.00' && cy.f[1] === 'EUR' && cy.f[2] === '3,000.00');
    if (!cy || cy.r[1] !== 'EUR') console.log(JSON.stringify(cy));
  }
  await page.keyboard.press('Escape');
  await page.locator('#luBody .lu-f[data-no="1"] .lu-lk').click();
  await page.locator('#luDd [data-oid]').first().waitFor({ timeout: 5000 });
  await page.locator('#luDd button[data-oid]').first().click();
  ok('연동 서랍 → 기관 상세(서랍 닫힘)', await page.locator('#p-orgs').waitFor({ timeout: 3000 }).then(() => true, () => false) && await page.locator('#luDd').isHidden()
    && (await page.locator('#oMain h2').textContent().catch(() => '')).includes('샘플공제회'));
  // 라인업 펀드 ↔ 수요 기관(2026-12-21 '2단계' 7번): 펀드 전략 → 수요판 전략, 제안 후보 기관(이미 약정한 기관 뺌)·기관 상세 '제안할 펀드'
  const st7 = await page.evaluate(() => {
    const S = (x) => Lineup.strats(Object.assign({ type: '', strategy: '', target: '', structure: '' }, x)).join(',');
    return [S({ ac: 'Private Credit', strategy: 'NAV Financing (GP Solutions)' }), S({ ac: 'Private Credit', strategy: 'Direct Lending (BDC)', structure: 'Perpetual BDC' }),
      S({ ac: 'Private Equity', strategy: 'Secondaries (LP·GP-led)' }), S({ ac: 'Infrastructure', type: 'Debt', strategy: 'Infrastructure Debt' }), S({ ac: 'Real Estate', type: 'Equity', strategy: 'Value-Add' }),
      S({ ac: 'Private Credit', strategy: 'Structured Credit (CLO Equity)' }), S({ ac: 'Aviation', strategy: 'Aircraft Leasing' })];
  });
  ok('라인업 → 수요판 전략 맞추기', st7.join('|') === 'GP Financing|PD/DL,Open-end/BDC|PE Secondary|인프라 Debt|부동산 Equity|ABF/CLO/구조화|항공기', st7.join('|'));
  await page.evaluate(() => { const o = O.find((x) => x.name === '샘플공제회'); o.signals['인프라 Equity'] = { s: '관심', note: '가상 인프라 관심', date: today() }; o.signals['Open-end/BDC'] = { s: '불가', note: '가상 환매 이슈', date: today() }; renderOMain(); });
  await page.locator('#oFit:not([hidden]) .fitrow').first().waitFor({ timeout: 8000 }).catch(() => {});
  const fit = await page.evaluate(() => [...document.querySelectorAll('#oFit .fitrow')].map((b) => b.dataset.lu + ':' + b.textContent.replace(/\s+/g, ' ')));
  ok('기관 상세 제안할 펀드: 신호 맞는 모집 중 펀드(가상 Core Fund) · 오픈엔드 불가 표시', fit.some((x) => x.startsWith('4:') && /가상 Core Fund/.test(x) && /관심/.test(x) && /오픈엔드 불가/.test(x)), JSON.stringify(fit));
  ok('기관 상세 제안할 펀드: 이미 약정한 펀드(Sample Fund I)·모집 완료 펀드는 빼기', !fit.some((x) => /^(1|3):/.test(x)));
  await page.locator('#oFit .fitrow[data-lu="4"]').click();
  await page.locator('#luDd .lu-fit .lu-fo').first().waitFor({ timeout: 8000 }).catch(() => {});
  const fd = await page.locator('#luDd .lu-fit').textContent().catch(() => '');
  ok('펀드 서랍 제안 후보 기관: 샘플공제회 관심(최근)·오픈엔드 불가', /샘플공제회/.test(fd) && /관심/.test(fd) && /오픈엔드 불가/.test(fd) && /최근 6개월 1곳/.test(fd), fd.slice(0, 200));
  await page.locator('#luDd .lu-fit button[data-oid]').first().click();
  ok('제안 후보 기관 → 기관 상세(서랍 닫힘)', await page.locator('#luDd').isHidden() && (await page.locator('#oMain h2').textContent().catch(() => '')).includes('샘플공제회'));
  await page.evaluate(() => { const o = O.find((x) => x.name === '샘플공제회'); delete o.signals['인프라 Equity']; delete o.signals['Open-end/BDC']; renderOMain(); });
  await page.locator(`${tabSel}[data-tab="lineup"]`).click();
  await page.locator('#luBody .lu-f').first().waitFor();
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-lineup.png`), fullPage: vp.width < 760 });
  if (vp.width >= 1000) {   // 넓은 PC: 엑셀처럼 한 줄 = 펀드 하나(머리줄 + 모든 열)
    await page.setViewportSize({ width: 1920, height: 1000 });
    ok('라인업 넓은 PC: 한 줄 표(머리줄·열 6개)', await page.locator('#luBody .lu-hd').first().isVisible()
      && (await page.locator('#luBody .lu-f').first().evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length)) === 6);
    ok('라인업 넓은 PC 가로 넘침 없음', await noX());
    await page.screenshot({ path: join(ROOT, 'tests/_1920-lineup.png') });
    await page.setViewportSize({ width: vp.width, height: vp.height });
  }
  await page.click('#gsq');
  await page.fill('#gsq', 'Senior Loan');
  await page.locator('#gsBody [data-glu]').first().waitFor({ timeout: 5000 });
  ok('통합 검색: 라인업 펀드도', (await page.locator('#gsBody [data-glu]').count()) === 1);
  await page.locator('#gsBody [data-glu]').first().click();
  await page.locator('#gs').waitFor({ state: 'hidden' });
  ok('통합 검색 결과 → 라인업 그 펀드로', await page.locator('#luBody .lu-f.lu-hit', { hasText: '가상 Senior Loan Fund II' }).waitFor({ timeout: 3000 }).then(() => true, () => false));
  await page.locator(`${tabSel}[data-tab="dash"]`).click();
  await page.locator(vp.width < 760 ? '#dzNav .dz-pick select' : '#dzNav .dz-item').first().waitFor();

  // 기억하기 → 새로고침해도 바로 열림. 새로고침 = 머리줄(PC 넓으면 왼쪽 메뉴)의 'KB증권 | GIS' 로고(사용자 요청 2026-12-14)
  await Promise.all([page.waitForEvent('load'), page.locator('[data-reload]:visible').first().click()]);
  await page.locator('#mCnt', { hasText: '2건' }).waitFor({ state: 'attached' });
  ok('기억된 키로 자동 열림', !(await page.locator('#gate').isVisible()));
  ok('로고 누르면 새로고침 → 보던 탭(대시보드) 그대로', await page.locator('#p-dash').isVisible() && await page.locator(`${tabSel}[data-tab="dash"][aria-selected="true"]`).count() === 1);
  await page.locator('#asofLn:not([hidden])', { hasText: '대시보드' }).waitFor({ timeout: 5000 }).catch(() => {});
  { const t = await page.textContent('#asofLn');
    ok('탭별 기준일: 대시보드 탭은 대시보드 업데이트·기준일, 오래되면 오래됨', t.includes('대시보드') && t.includes('2026-01-01 09:00') && t.includes('기준일 2026-01-01') && t.includes('오래됨(보통 평일 매일)')); }
  ok('다크 모드 기억', (await theme()).startsWith('dark'));
  await page.click('#themeBtn');
  ok('라이트 모드로 되돌리기', (await theme()) === 'light rgb(255, 255, 255)');

  // 읽기 기능: 구분 칩·검색 강조·미리보기·이전/다음·뒤로가기·글자 크기·연락처 링크
  await page.locator(vp.width < 760 ? '.bnav button[data-tab="meetings"]' : '.tab[data-tab="meetings"]').click();
  await page.locator('#mQuick [data-cat="GP"]').click();
  ok('구분 칩(GP)으로 거르기', (await page.textContent('#mCnt')).startsWith('1건'));
  await page.locator('#mQuick [data-cat=""]').click();
  ok('미리보기에 시사점', (await page.locator('#mList .pv').first().textContent()).includes('하반기 재접촉'));
  ok('월 구분 머리', (await page.locator('#mList .mhead').first().textContent()).includes('2026년 1월'));
  const cnt = async (q) => { await page.fill('#mq', q); return (await page.textContent('#mCnt')).split('건')[0]; };
  ok('약칭으로 검색(샘공→샘플공제회)', (await cnt('샘공')) === '1');
  ok('여러 단어 검색(모두 포함)', (await cnt('샘공 PD')) === '1' && (await cnt('샘공 Buyout')) === '0');
  ok('한·영 표기 검색(바이아웃→Buyout)', (await cnt('바이아웃')) === '1');
  ok('직급 약어 검색(팀장↔TJ)', await page.evaluate(() => terms('팀장')[0].includes('tj') && terms('TJ')[0].includes('팀장')));
  { const t = await page.textContent('#asofLn');
    ok('탭별 기준일: 미팅노트 탭 = DB 업데이트 시각·최근 미팅·오래됨', t.includes('미팅노트 DB') && t.includes('2026-01-01 09:00') && t.includes('최근 미팅 1/15') && (await page.locator('#asofLn.old .al-old').count()) === 1
      && (await page.evaluate(() => asofHtml('lineup', today(), ''))).indexOf('al-old') < 0); }
  { const r = await page.evaluate(() => { const s0 = M.map((m) => m.source), p0 = P[0].source, t0 = tab;
      M[0].source = '카톡 가상방 · 2026-01-15 게시 · 테스트 차장'; M[1].source = '직접 입력 · 2026-01-10 · 테스트'; P[0].source = '미팅노트 2026-01-15; 메일 서명 2026-01-12';
      asofBar(); const t = document.querySelector('#asofLn').textContent, n = document.querySelectorAll('#asofLn .al-old').length;
      tab = 'people'; asofBar(); const tp = document.querySelector('#asofLn').textContent; tab = t0;
      M.forEach((m, i) => { m.source = s0[i]; }); P[0].source = p0; asofBar(); return { t, n, tp }; });
    ok('기준일 줄: 입력 경로별 최근(카톡·직접 입력·메일 서명), 새 미팅 입력이 3주 넘게 없으면 오래됨(하나만)', r.t.includes('입력 카톡 1/15 · 직접 1/10') && r.t.includes('새 미팅 입력') && r.n === 1 && r.tp.includes('메일 서명 반영 1/12')); }
  if (vp.width >= 760) {
    await page.fill('#mq', ''); await page.evaluate(() => document.activeElement.blur());
    await page.keyboard.press('/');
    ok("PC '/' 키로 검색창", await page.evaluate(() => document.activeElement.id === 'mq'));
  }
  await page.fill('#mq', 'PD 2건');
  ok('검색어 강조(목록)', (await page.locator('#mList mark').count()) > 0);
  await page.locator('#mList .item').first().click();
  ok('시사점은 적힌 자리(본문 끝)에', (await page.locator('#mMain .memo .sec:last-child > :last-child').getAttribute('class')) === 'take');
  ok('검색어 강조(상세)', (await page.locator('#mMain mark').count()) > 0);
  ok('본문 문장 그대로(덧붙인 강조 없음)', (await page.locator('#mMain .memo li', { hasText: '올해 PD 2건 검토 중 (건당 USD 30mn)' }).count()) === 1 && (await page.locator('#mMain .memo b').count()) === 0);
  ok('요약정리가 먼저, 원문은 두 번째 탭', await page.locator('#mMain .memo').isVisible() && !(await page.locator('#mMain .raw').isVisible())
    && (await page.locator('#mMain .seg button').allInnerTexts()).join('|') === '요약정리|원문');
  await page.locator('#mMain [data-view="raw"]').click();
  ok('원문 탭(쓴 그대로)', await page.locator('#mMain .raw').isVisible() && (await page.textContent('#mMain .raw')).includes('1/15(목) 샘플공제회 대체투자팀 홍길동TJ') && !(await page.locator('#mMain .memo').isVisible()));
  ok('원문 탭엔 카톡 머리 대신 올린 사람 이름만', !(await page.textContent('#mMain .raw')).includes('2026년 1월 15일 오후') && (await page.textContent('#mMain .raw .rawwho')) === '테스트 차장');
  await page.locator('#mMain [data-view="memo"]').click();
  if (vp.width < 760) await page.locator('#mMain [data-back]').click();
  await page.fill('#mq', '');
  await page.locator('#mList .item').first().click();
  await page.locator('#mMain [data-nav]').first().click();
  ok('이전/다음 미팅', (await page.locator('#mMain h2').textContent()).includes('Sample Capital'));
  if (vp.width < 760) {
    await page.goBack();
    ok('뒤로가기로 상세 닫힘', !(await page.locator('#p-meetings').evaluate((e) => e.classList.contains('detail'))) && await page.locator('#mList').isVisible());
  }
  { // 1단계(2026-12-21): 참석자 → 인물, 같은 기관 미팅 흐름, 다음 액션 후속·날짜 지남
    await page.evaluate(() => gotoMeeting('20260115-sample-lp'));
    await page.locator('#mMain .att-p').first().waitFor({ timeout: 3000 }).catch(() => {});
    const a = await page.evaluate(() => ({ n: document.querySelectorAll('#mMain .att-p').length, who: document.querySelector('#mMain .att-p')?.textContent, cnt: document.querySelector('#mMain .att-n')?.textContent || '',
      of: document.querySelector('#mMain .oflow')?.textContent || '', bound: attPeople('홍길동TJ', P).length === 1 && attPeople('홍길동수 과장', P).length === 0 && attPeople('김가상, 홍길동', P).length === 1 }));
    ok('참석자 → 인물: 같은 기관 인물 이름은 단추·미팅 n회(이름은 낱말로만), 같은 기관 흐름 칸', a.n === 1 && a.who === '홍길동' && a.cnt.includes('미팅 1회') && a.bound && a.of.includes('이번이 처음') && a.of.includes('샘플공제회 상세'));
    const f = await page.evaluate(() => { M.push({ id: 'flow-tmp', date: '2026-01-20', org: '샘공', category: 'LP', body: '*근황\n- 가상 후속 미팅\n--> 가상 요지', attendees: '홍길동 팀장', assets: [] }); M.sort((x, y) => y.date.localeCompare(x.date));
      renderMList(); renderMMain(); const r = { of: document.querySelector('#mMain .oflow').textContent, nx: document.querySelector('#mMain .oflow .of-b.next')?.dataset.nav, fol: !!document.querySelector('#mMain .next.fol .nx-go[data-nav="flow-tmp"]'),
        chip: document.querySelector('#mActOnly span').textContent, cnt: document.querySelector('#mMain .att-n').textContent };
      actOnly = true; renderMList(); r.open = document.querySelectorAll('#mList .item').length; actAll = true; renderMList(); r.all = document.querySelectorAll('#mList .item.fol').length; actOnly = actAll = false;
      M.splice(M.findIndex((x) => x.id === 'flow-tmp'), 1); renderMList(); renderMMain(); r.after = !document.querySelector('#mMain .next.fol'); return r; });
    ok(`같은 기관 미팅 흐름(n건 중 몇 번째·다음 미팅 요지) + 후속 미팅이 있는 다음 액션은 흐리게·열림에서 빠짐 ${JSON.stringify({ ...f, of: undefined })}`, f.of.includes('2건 중 1번째') && f.of.includes('가상 요지') && f.nx === 'flow-tmp' && f.fol && f.chip === '0' && f.open === 0 && f.all === 1 && f.cnt.includes('미팅 2회') && f.after);
    ok('다음 액션 날짜(M/D): 12월 미팅의 1월 = 다음 해·가장 늦은 날짜·날짜 없으면 빈칸', await page.evaluate(() => actDue({ date: '2026-12-10', nextAction: '1/15까지 회신' }) === '2027-01-15'
      && actDue({ date: '2026-10-21', nextAction: '10/21 심의 결과·11/23~24 워크숍' }) === '2026-11-23' && actDue({ date: '2026-08-13', nextAction: '약 10M 상정, PE/PD 검토' }) === '' && actLate({ date: '2026-01-15', nextAction: '1/30 자료 송부' }) === '2026-01-30'));
    await page.locator('#mMain .att-p').first().click();
    await page.locator('#pMain h2', { hasText: '홍길동' }).waitFor({ timeout: 3000 }).catch(() => {});
    ok('참석자 이름 누르면 인물 상세(참석한 미팅)', (await page.textContent('#pMain h2')).includes('홍길동') && (await page.textContent('#pMain')).includes('참석한 미팅'));
    if (vp.width < 760) await page.locator('#pMain [data-back]').first().click();
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    if (vp.width < 760) await page.locator('#mMain [data-back]').click();
  }
  { // 3단계(2026-12-21) 14번: 주소 = 보는 것(#탭/항목) · 기관 → 미팅 → 뒤로 = 그 기관 · 탭을 바꾼 뒤 뒤로 = 앞 탭 · 상세의 '링크 복사'
    const mob = vp.width < 760, hash = () => page.evaluate(() => location.hash);
    const until = (fn) => page.waitForFunction(fn, null, { timeout: 3000 }).then(() => true, () => false);
    await page.locator(`${tabSel}[data-tab="orgs"]`).click();
    if (mob && await page.locator('#p-orgs.detail').count()) await page.locator('#oMain [data-back]').first().click();
    await page.locator('#oList .item[data-id="sample"]').click();
    await page.locator('#oMain h2', { hasText: '샘플공제회' }).waitFor();
    ok('주소: 기관 상세 = #orgs/기관', (await hash()) === '#orgs/sample');
    await page.locator('#oMain .o-tl .tl[data-mid="20260115-sample-lp"]').click();
    await page.locator('#p-meetings').waitFor();
    ok('주소: 기관 → 미팅 = #meetings/미팅', (await hash()) === '#meetings/20260115-sample-lp' && (await page.textContent('#mMain h2')).includes('샘플공제회'));
    await page.evaluate(() => { window.__cp = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__cp = t; } } }); });
    await page.locator('#mMain [data-link] >> visible=true').first().click();
    ok('링크 복사: 이 미팅 주소', await until(() => window.__cp === location.origin + location.pathname + '#meetings/20260115-sample-lp'));
    await page.goBack();
    ok('뒤로가기: 미팅 → 들어온 기관 상세(미팅 목록 아님)', await until(() => location.hash === '#orgs/sample' && !document.querySelector('#p-orgs').hidden
      && /샘플공제회/.test(document.querySelector('#oMain h2')?.textContent || '') && (innerWidth >= 760 || document.querySelector('#p-orgs').classList.contains('detail'))));
    await openTab("demand");
    ok('주소: 탭 = #탭', (await hash()) === '#demand');
    await page.goBack();
    ok('뒤로가기: 탭을 바꾼 뒤 = 앞 탭·항목(앱이 닫히지 않음)', await until(() => location.hash === '#orgs/sample' && !document.querySelector('#p-orgs').hidden && document.querySelector('#p-demand').hidden));
    await page.goForward();
    ok('앞으로가기도 그 탭', await until(() => location.hash === '#demand' && !document.querySelector('#p-demand').hidden));
    await page.goBack();
    await until(() => location.hash === '#orgs/sample');
    if (mob) {
      await page.locator('#oMain [data-back]').first().click();
      ok('목록 단추: 목록에서 연 상세는 기록을 되돌림(#orgs)', await until(() => location.hash === '#orgs' && !document.querySelector('#p-orgs').classList.contains('detail')));
      await page.locator('#oList .item[data-id="sample"]').click();
      await page.locator('#oMain .o-tl .tl[data-mid="20260115-sample-lp"]').click();
      await page.locator('#mMain [data-back]').click();
      ok('목록 단추: 다른 탭에서 바로 연 상세는 그 자리를 목록으로(뒤로 = 기관)', await until(() => location.hash === '#meetings' && !document.querySelector('#p-meetings').classList.contains('detail')));
      await page.goBack();
      ok('… 그 뒤 뒤로가기 = 기관 상세', await until(() => location.hash === '#orgs/sample' && !document.querySelector('#p-orgs').hidden));
    }
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    if (mob && await page.locator('#p-meetings.detail').count()) await page.locator('#mMain [data-back]').click();
  }
  await page.click('#fsBtn');
  ok('글자 크기 크게', await page.evaluate(() => document.documentElement.dataset.fs) === 'l');
  await page.click('#fsBtn'); await page.click('#fsBtn');
  { // GP 캘린더(2026-12-22): 달력 막대·날짜 미정 칸·목록·거르기·달 고르기·통합 검색
    const G = '#gcMain', nav = vp.width < 760 ? '#bnMore button' : '.tab';   // 휴대폰은 '전체'에 든 탭의 끝
    ok('GP 캘린더: 메뉴 맨 아래(끝)', await page.evaluate((q) => { const b = [...document.querySelectorAll(q)]; return b[b.length - 1].dataset.tab === 'gpcal'; }, nav));
    await openTab("gpcal"); await page.locator(`${G} .gc-g`).waitFor();
    const S = () => page.evaluate(() => ({ h: location.hash, mt: document.querySelector('#gcMain .gc-mt h3').textContent, bars: [...document.querySelectorAll('#gcMain .gc-b')].map((b) => b.dataset.gc + '@' + b.style.gridColumn.replace(/ /g, '')), tbd: [...document.querySelectorAll('#gcMain .gc-tbd button')].map((b) => b.dataset.gc), li: [...document.querySelectorAll('#gcMain .gc-list li[data-id]')].map((x) => x.dataset.id), w: document.documentElement.scrollWidth <= innerWidth }));
    const a = await S();
    ok('GP 캘린더: 다음 행사의 달을 열고 정해진 날짜만 막대로, 날짜 미정은 점선 칸', a.h === '#gpcal' && a.mt === '2027년 3월' && a.bars.join() === '2027-a@4/5,2027-c@3/7' && a.tbd.join() === '2027-b' && a.li.join() === '2027-a,2027-b,2027-c,2027-d,2027-e' && a.w, JSON.stringify(a));
    const li = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#gcMain .gc-list li[data-id]')].map((x) => [x.dataset.id, x.textContent.replace(/\s+/g, ' ').trim()])));
    ok('GP 캘린더: 목록 줄 = 날짜·요일·상태·장소', li['2027-a'].includes('3/10') && li['2027-a'].includes('수') && li['2027-a'].includes('확정') && li['2027-a'].includes('서울 · 가상 호텔') && li['2027-b'].startsWith('3월 중순') && li['2027-b'].includes('예상') && li['2027-c'].includes('3/30~4/2'), JSON.stringify(li));
    ok('GP 캘린더: 공식 페이지는 새 창 링크', await page.evaluate(() => { const x = document.querySelector('#gcMain li[data-id="2027-a"] a'); return x.href === 'https://example.com/aim' && x.target === '_blank' && x.rel.includes('noopener'); }));
    ok('GP 캘린더: 못 찾은 행사는 접어 둠(작년 날짜)', await page.evaluate(() => { const d = document.querySelector('#gcMain .gc-wt'); return !!d && !d.open && d.textContent.includes('지난 개최 2026년 4/17'); }));
    await page.click(`${G} [data-mv="1"]`); const n1 = await S();
    ok('GP 캘린더: 다음 달 — 달을 넘긴 행사가 이어짐', n1.mt === '2027년 4월' && n1.bars.join() === '2027-c@3/7' && n1.li.length === 5, JSON.stringify(n1));
    await page.click(`${G} .gc-mo [data-m="2027-05"]`); const m5 = await S();
    ok('GP 캘린더: 달 고르기 — 그 달만, 겹친 날은 두 줄', m5.li.join() === '2027-d,2027-e' && m5.bars.join() === '2027-d@3/5,2027-e@4/5' && await page.evaluate(() => { const [x, y] = [...document.querySelectorAll('#gcMain .gc-b')].map((b) => b.getBoundingClientRect()); return y.top >= x.bottom; }), JSON.stringify(m5));
    await page.click(`${G} .gc-mo [data-m=""]`); await page.click(`${G} [data-k="gp"]`); const gp = await S();
    await page.click(`${G} [data-sure]`); const su = await S(); await page.click(`${G} [data-sure]`); await page.click(`${G} [data-k="all"]`); await page.click(`${G} [data-asia]`); const as = await S(); await page.click(`${G} [data-asia]`);
    ok('GP 캘린더: 거르기(GP 행사·확정만·한국·아시아)', gp.li.join() === '2027-a,2027-b' && su.li.join() === '2027-a' && as.li.join() === '2027-a,2027-b,2027-d,2027-e', JSON.stringify([gp.li, su.li, as.li]));
    await page.click(`${G} [data-dep]`); const dp = await S(), dn = await page.locator(`${G} [data-k="all"] small`).textContent(); await page.click(`${G} [data-dep]`);
    ok('GP 캘린더: 부서 관련 = GP 행사 + 정해 둔 업계 주최', dp.li.join() === '2027-a,2027-b,2027-c,2027-d' && dn === '4' && dp.w && (await S()).li.length === 5, JSON.stringify([dp, dn]));
    await page.click(`${G} li[data-id="2027-e"] [data-go]`); const go = await S();
    ok('GP 캘린더: 목록 날짜 → 달력 그 달·강조', go.mt === '2027년 5월' && await page.evaluate(() => document.querySelector('#gcMain .gc-b.on').dataset.gc === '2027-e'), JSON.stringify(go));
    await page.evaluate(() => { document.querySelector('#gsq').value = 'Demo APAC'; gsOpen(); }); await page.waitForFunction(() => { gsRun(); return !!document.querySelector('[data-ggc]'); });
    await page.click('[data-ggc="2027-b"]'); await page.waitForFunction(() => document.querySelector('#gs').hidden && document.querySelector('#gcMain li.on'));
    ok('GP 캘린더: 통합 검색 → 그 행사', (await S()).mt === '2027년 3월' && await page.evaluate(() => document.querySelector('#gcMain li.on').dataset.id === '2027-b' && document.querySelector('#gsq').value === 'Demo APAC'));
    await page.evaluate(() => { document.querySelector('#gsq').value = ''; });
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-gpcal.png`) });
    await page.evaluate(() => setTab('meetings'));
  }
  { // 지방이전(2026-12-23): 지도 칸 = 기관 수·마우스 말풍선·지역 고르기·검색·기관 화면 연결·통합 검색
    const R = '#rlMain', nav = vp.width < 760 ? '.bnav button' : '.tab', mob = vp.width < 760;
    await openTab("reloc"); await page.locator(`${R} .rl-map svg`).waitFor();
    const S = () => page.evaluate(() => { const q = (s) => [...document.querySelectorAll('#rlMain ' + s)]; return { h: location.hash, cells: q('.rl-s').length, inv: q('.rl-s.inv').length, hit: q('.rl-s.hit').length, side: document.querySelector('#rlMain .rl-side').textContent.replace(/\s+/g, ' '), w: document.documentElement.scrollWidth <= innerWidth && !q('.rl-side *').some((e) => e.getBoundingClientRect().right > innerWidth + 1) }; });
    const a = await S();
    ok('지방이전: 지도 칸 = 이전 기관 + 서울 잔류, 노란 칸 = 주요 기관(서울 잔류 포함)', a.h === '#reloc' && a.cells === 53 && a.inv === 3 && a.side.includes('주요 기관 3') && a.side.includes('샘플공제') && a.side.includes('가상 잔류은행') && !a.side.includes('가상 감독원') && a.w, JSON.stringify(a));
    if (!mob) {
      await page.locator(`${R} .rl-m[data-r="busan"] .rl-t`).hover();
      ok('지방이전(PC): 지역에 마우스 → 그 지역 명단 말풍선', await page.evaluate(() => { const t = document.querySelector('.rl-tip'), b = t.getBoundingClientRect(); return !t.hidden && t.textContent.includes('부산') && t.textContent.includes('가상 부산기술원') && b.right <= innerWidth && b.bottom <= innerHeight; }));
      await page.locator(`${R} .rl-m[data-r="jeonbuk"] .rl-s`).nth(1).hover();
      ok('지방이전(PC): 칸에 마우스 → 기관 하나', await page.evaluate(() => { const t = document.querySelector('.rl-tip'); return t.classList.contains('one') && t.textContent.includes('가투공') && t.textContent.includes('가상 메모'); }));
    }
    await page.locator(`${R} .rl-m[data-r="jeonbuk"] .rl-t`).click(); await page.waitForTimeout(mob ? 500 : 50); const j = await S();
    ok('지방이전: 지역을 누르면 옆(휴대폰 아래)에 전체 명단', j.side.includes('전북') && j.side.includes('가상 전북연구원 4가상시') && !j.side.includes('부산') && j.w && await page.evaluate(() => document.querySelector('#rlMain .rl-dh').getBoundingClientRect().top < innerHeight - 60), JSON.stringify(j));
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-reloc.png`) });
    ok('지방이전: DB 에 있는 기관만 기관 화면으로 연결', (await page.locator(`${R} .rl-go`).allTextContents()).join() === '샘플공제회');
    await page.locator(`${R} .rl-go`).click(); await page.waitForFunction(() => /^#orgs\//.test(location.hash));
    await page.evaluate(() => history.back()); await page.waitForFunction(() => location.hash === '#reloc'); const bk = await S();
    ok('지방이전: 기관 화면에서 뒤로 → 보던 지역 그대로', bk.side.includes('가상 전북연구원 4'), JSON.stringify(bk));
    await page.fill(`${R} .rl-find input`, '부산 기술원'); const f = await S();
    ok('지방이전: 검색 → 맞는 칸만 남음', f.hit === 1 && f.side.includes('1곳') && f.side.includes('세종에서') && f.w, JSON.stringify(f));
    await page.click(`${R} .rl-x`);
    await page.evaluate(() => { setTab('meetings'); document.querySelector('#gsq').value = '샘공'; gsOpen(); }); await page.waitForFunction(() => { gsRun(); return !!document.querySelector('[data-grl]'); });
    await page.click('[data-grl]'); await page.waitForFunction(() => document.querySelector('#gs').hidden && location.hash === '#reloc'); const g = await S();
    ok('지방이전: 통합 검색(기관 약칭) → 지도에서 그 지역', g.side.includes('전북') && g.side.includes('샘플공제회'), JSON.stringify(g));
    await page.evaluate(() => { document.querySelector('#gsq').value = ''; setTab('meetings'); });
  }
  { // GP 한국 오피스(2026-12-23): 인물·조직도 탭의 두 번째 갈래 — 위계 순서·이음선·인사 변동·검색·기관 화면 연결·통합 검색·주소
    const nav = vp.width < 760 ? '.bnav button' : '.tab', mob = vp.width < 760, G = '#gkMain';
    await page.locator(`${nav}[data-tab="people"]`).click(); await page.click('[data-pv="gp"]'); await page.locator(`${G} .gk-r`).first().waitFor();
    const S = () => page.evaluate(() => { const q = (s) => [...document.querySelectorAll('#gkMain ' + s)], vis = (s) => { const e = document.querySelector(s); return !!e && e.getClientRects().length > 0; };
      return { h: location.hash, names: q('.gk-chart .gk-n b').map((e) => e.textContent).join(), rows: q('.gk-r').length, list: vis('#pList'), pm: vis('#pMain'), asof: vis('#asofLn') && document.querySelector('#asofLn').textContent, text: document.querySelector('#gkMain').textContent.replace(/\s+/g, ' '), w: document.documentElement.scrollWidth <= innerWidth && !q('.gk *').some((e) => e.getBoundingClientRect().right > innerWidth + 1) }; });
    const a = await S();
    ok('GP 한국 오피스: 갈래를 누르면 위계 순서대로(총괄 → 부문 대표·파트너 → 상무·이사)', a.h === '#people/gp-korea' && a.names === '가상하나,가상둘,가상셋,가상넷,Demo Person' && a.rows === 2 && !a.list && !a.pm && /GP 한국 오피스.*2026-01-10/.test(a.asof) && a.w && a.text.includes('한국 대표 공석') && a.text.includes('떠난 사람가상다섯') && a.text.includes('가상에쿼티'), JSON.stringify(a));
    const pos = await page.evaluate(() => { const r = (l) => document.querySelector(`#gkMain .gk-r[data-k="alpha"] .gk-t[data-l="${l}"] .gk-p`).getBoundingClientRect(); const b = [r(1), r(2), r(3)]; return { x: b.map((v) => Math.round(v.left)), y: b.map((v) => Math.round(v.top)), hd: getComputedStyle(document.querySelector('#gkMain .gk-hd')).display }; });
    ok(`GP 한국 오피스: ${mob ? '휴대폰은 위에서 아래로' : 'PC 는 왼쪽에서 오른쪽으로'}`, mob ? pos.hd === 'none' && pos.y[0] < pos.y[1] && pos.y[1] < pos.y[2] && pos.x[0] === pos.x[2] : pos.hd === 'grid' && pos.x[0] < pos.x[1] && pos.x[1] < pos.x[2] && pos.y[0] === pos.y[2], JSON.stringify(pos));
    await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-gpkorea.png`) });
    await page.locator(`${G} .gk-seg button`).nth(1).click();
    ok('GP 한국 오피스: 인사 변동 = 최근 것부터, 떠난 사람 포함', (await page.locator(`${G} .gk-mv .gk-mt b`).allTextContents()).join() === '가상둘,가상다섯,Demo Person');
    await page.locator(`${G} .gk-seg button`).nth(0).click(); await page.fill(`${G} .gk-find input`, '가상은행'); const f = await S();
    ok('GP 한국 오피스: 전 직장으로 검색 → 그 사람만', f.names === '가상둘' && f.rows === 1, JSON.stringify(f)); await page.click(`${G} .gk-x`);
    ok('GP 한국 오피스: DB 에 있는 운용사만 기관 화면으로 연결', await page.locator(`${G} .gk-f.go`).count() === 1);
    await page.click(`${G} .gk-f.go`); await page.waitForFunction(() => /^#orgs\//.test(location.hash));
    await page.evaluate(() => history.back()); await page.waitForFunction(() => location.hash === '#people/gp-korea'); ok('GP 한국 오피스: 기관 화면에서 뒤로 → 위계도', (await S()).rows === 2);
    await page.evaluate(() => history.back()); await page.waitForFunction(() => location.hash.startsWith('#people') && !location.hash.includes('gp-korea')); const o = await S();
    ok('GP 한국 오피스: 한 번 더 뒤로 → 기관 조직도', o.list && !o.names.includes('x') && await page.evaluate(() => document.querySelector('#gkMain').hidden && document.querySelector('[data-pv="org"]').getAttribute('aria-pressed') === 'true'), JSON.stringify(o));
    await page.evaluate(() => { setTab('meetings'); document.querySelector('#gsq').value = '가상셋'; gsOpen(); }); await page.waitForFunction(() => { gsRun(); return !!document.querySelector('[data-ggk]'); });
    await page.click('[data-ggk]'); await page.waitForFunction(() => document.querySelector('#gs').hidden && location.hash === '#people/gp-korea'); const g = await S();
    ok('GP 한국 오피스: 통합 검색 → 위계도에서 그 운용사', g.rows === 1 && g.text.includes('가상셋') && !g.list, JSON.stringify(g));
    await page.click(`${G} .gk-x`); await page.evaluate(() => { gotoPerson('p-test1'); }); ok('GP 한국 오피스: 다른 화면에서 인물을 열면 기관 조직도 갈래로', await page.evaluate(() => document.querySelector('#gkMain').hidden && /홍길동/.test(document.querySelector('#pMain h2').textContent)));
    await page.evaluate(() => { document.querySelector('#gsq').value = ''; pSel = null; closeDetail(true); setTab('meetings'); });
  }
  ok('글자 크기 보통으로 돌아옴', await page.evaluate(() => document.documentElement.dataset.fs) === 'm');
  if (vp.width < 760) {   // 3단계(2026-12-21) 16번: 아래 메뉴 글자 = 글자 크기 설정을 따름 · 알림은 아래 메뉴 위
    const bf = () => page.evaluate(() => getComputedStyle(document.querySelector('#bnAll')).fontSize);
    const f0 = await bf(); await page.click('#fsBtn'); const f1 = await bf(); await page.click('#fsBtn'); const f2 = await bf(); await page.click('#fsBtn');
    ok(`아래 메뉴 글자 11.5px → 크게·아주 크게 따라 커짐(${f0}·${f1}·${f2})`, f0 === '11.5px' && parseFloat(f1) > 11.5 && parseFloat(f2) >= parseFloat(f1) && (await page.evaluate(() => document.documentElement.dataset.fs)) === 'm');
    await page.evaluate(() => toast('가상 알림'));
    ok('알림(toast)은 아래 메뉴 위', await page.evaluate(() => { const t = document.querySelector('#toast').getBoundingClientRect(); return t.height > 0 && t.bottom <= document.querySelector('.bnav').getBoundingClientRect().top; }));
  }
  { // 3단계(2026-12-21) 17번: 메뉴로 돌아온 탭은 그린 그대로(다시 그리지 않음) · 다른 곳에서 상태를 바꿔 열거나 글자 크기를 바꾸면 다시 그림
    const mark = (sel) => page.evaluate((s) => { const e = document.querySelector(s); if (e) e.__keep = 1; return !!e; }, sel);
    const kept = (sel) => page.evaluate((s) => !!(document.querySelector(s) || {}).__keep, sel);
    await page.locator(`${tabSel}[data-tab="orgs"]`).click();   // 글자 크기를 바꾼 뒤라 한 번은 다시 그림
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    if (vp.width < 760 && await page.locator('#p-meetings.detail').count()) await page.locator('#mMain [data-back]').click();
    await mark('#mList .item');
    await page.locator(`${tabSel}[data-tab="orgs"]`).click();
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    ok('탭: 메뉴로 돌아오면 그린 그대로(미팅 목록 다시 안 그림)', await kept('#mList .item'));
    await page.evaluate(() => gotoMeeting('20260110-sample-gp'));
    ok('탭: 다른 곳에서 항목을 바꿔 열면 다시 그림', !(await kept('#mList .item')));
    if (vp.width < 760) await page.locator('#mMain [data-back]').click();
    await page.locator(`${tabSel}[data-tab="dash"]`).click();
    await page.locator('#dzMain > *').first().waitFor();
    await mark('#dzMain > *');
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    await page.locator(`${tabSel}[data-tab="dash"]`).click();
    ok('탭: 대시보드도 메뉴로 돌아오면 그대로', await kept('#dzMain > *'));
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    await page.click('#fsBtn'); await page.click('#fsBtn'); await page.click('#fsBtn');
    await page.locator(`${tabSel}[data-tab="dash"]`).click();
    ok('탭: 글자 크기를 바꾸고 오면 다시 그림', !(await kept('#dzMain > *')) && (await page.evaluate(() => document.documentElement.dataset.fs)) === 'm');
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
  }

  // 긴 목록 이동: 월 이동 상자 · 맨 위로 단추 · 탭을 오가도 보던 자리 · 현재 탭 다시 누르면 맨 위 · 누르는 대상 크기
  ok('월 이동: 한 달뿐이면 숨김', await page.locator('#mJump').isHidden());
  await page.evaluate(() => jumpFill({ '2026-01': 2, '2025-12': 1 }));
  ok('월 이동: 두 달 이상이면 달 목록', await page.locator('#mJump').isVisible() && (await page.locator('#mJump option').count()) === 3
    && (await page.locator('#mJump option').nth(1).textContent()).startsWith('2026년 1월'));
  await page.evaluate(() => { renderMList(); document.body.style.minHeight = '4000px'; scrollTo(0, 1500); });
  ok('길게 내려가면 맨 위로 단추', await page.locator('#topBtn').waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false));
  await page.locator(`${tabSel}[data-tab="orgs"]`).click();
  await page.locator(`${tabSel}[data-tab="meetings"]`).click();
  ok('탭을 다녀와도 보던 자리', Math.abs((await page.evaluate(() => scrollY)) - 1500) < 5);
  await page.click('#topBtn');
  ok('맨 위로 단추를 누르면 맨 위(단추는 사라짐)', await page.waitForFunction(() => scrollY === 0 && document.querySelector('#topBtn').hidden, null, { timeout: 4000 }).then(() => true, () => false));
  await page.evaluate(() => scrollTo(0, 1200));
  await page.locator(`${tabSel}[data-tab="meetings"]`).click();
  ok('현재 탭을 다시 누르면 맨 위로', await page.waitForFunction(() => scrollY === 0, null, { timeout: 4000 }).then(() => true, () => false));
  await page.evaluate(() => { document.body.style.minHeight = ''; });
  if (vp.width < 760) ok('휴대폰: 누르는 대상 36px 이상', (await page.locator('.iconbtn, #mQuick .qbtn').evaluateAll((a) => Math.min(...a.map((e) => e.getBoundingClientRect().height).filter((x) => x > 0)))) >= 36);

  // 관심(★)·다음 액션 모아보기·기관 약정·수수료·통합 검색(가상 데이터)
  await page.evaluate(() => scrollTo(0, 0));
  await page.locator('#mActOnly').click();
  ok('다음 액션 모아보기(다음 액션이 적힌 미팅만, 미리보기는 다음 액션)', (await page.locator('#mList .item').count()) === 1 && (await page.textContent('#mList .pv.act')).includes('자료 송부'));
  await page.locator('#mActBy [data-by="org"]').click();
  ok('다음 액션 기관별로 묶기', (await page.locator('#mList .mhead').first().textContent()).startsWith('샘플공제회'));
  await page.locator('#mActOnly').click();
  await page.locator('#mList .item').first().click();
  await page.locator(vp.width < 760 ? '#mMain .backbar [data-sk]' : '#mMain .actions [data-sk]').click();
  ok('미팅 관심(★) 표시', await page.evaluate(() => JSON.parse(localStorage.getItem('kbnote-star')).m.length === 1) && (await page.locator('#mList .smark').count()) === 1);
  if (vp.width < 760) await page.locator('#mMain [data-back]').click();
  await page.evaluate(() => gotoOrg('샘플공제회'));
  await page.locator('#oDash:not([hidden])').waitFor({ timeout: 5000 });
  const od = await page.textContent('#oDash');
  ok('기관 상세에 대시보드 약정·수수료(약칭·괄호 표기로 맞춤, 다른 기관 제외)', (await page.locator('#oDash .dzr').count()) === 3 && od.includes('2건') && od.includes('USD 31M')
    && od.includes('Test Fund III') && od.includes('수수료 2025 USD 11,000.00') && !od.includes('USD 5M'));
  ok('약정 금액에 억원 함께', /≈ [\d,.]+억/.test(await page.textContent('#oDash .dzk')));
  ok('기관 상세: 맨 위 열린 다음 액션·인물 카드 미팅 n회', (await page.textContent('#oMain .o-nx')).includes('자료 송부') && (await page.textContent('#oMain .pcard .pc-n')).includes('미팅 1회'));
  ok('기관 상세에 조직·인사 변동(최근 것 먼저·이전 → 이후·보도 표시)', (await page.locator('#oMain .o-rg .rg-i').count()) === 2 && (await page.textContent('#oMain .o-rg .rg-i >> nth=0')).includes('가상 해외투자부')
    && (await page.locator('#oMain .o-rg .rg-i.rep').count()) === 1 && (await page.locator('#oMain .o-rg .rg-ft .ar').count()) === 1);
  ok('기관 상세에 지분·그룹 관계(주무부처·인수 예정·이 기관)', (await page.textContent('#oMain .o-own .own-me')).includes('샘플공제회') && (await page.textContent('#oMain .own-n.reg')).includes('가상부')
    && (await page.locator('#oMain .own-n.pend', { hasText: '51%' }).count()) === 1 && (await page.textContent('#oMain .own-ev')).includes('가상 계약 체결'));
  { // 해외대체 위탁 공고 이력(orgs[].rfp): 최근 8건 + 전체 보기, 자산군 거르기, 펼치면 조건·결과 단계·출처, KB 약정 표시
    await page.locator('#oMain .o-rfp .rf-i').first().waitFor();
    const n0 = await page.locator('#oMain .o-rfp .rf-i').count(), more = await page.textContent('#oMain .o-rfp .rf-more');
    const top = await page.textContent('#oMain .o-rfp .rf-i >> nth=0');
    await page.locator('#oMain .o-rfp [data-rfac="Infra"]').click();
    const nI = await page.locator('#oMain .o-rfp .rf-i').count();
    await page.locator('#oMain .o-rfp .rf-i >> nth=0 >> summary').click();
    const body = await page.textContent('#oMain .o-rfp .rf-i >> nth=0 >> .rf-body');
    await page.locator('#oMain .o-rfp [data-rfac=""]').click(); await page.locator('#oMain .o-rfp .rf-more').click();
    const nAll = await page.locator('#oMain .o-rfp .rf-i').count(), kbo = await page.locator('#oMain .o-rfp .rf-i.kbonly').count();
    ok('기관 상세에 해외대체 위탁 공고(최근 8건·자산군 거르기·펼침·KB 약정·전체 보기)', n0 === 8 && /전체 10건/.test(more) && top.includes('우선협상') && top.includes('Sample Infra Partners') && top.includes('KB 약정')
      && nI === 3 && body.includes('가상 조건 1') && body.includes('정량평가') && body.includes('가상자산운용') && body.includes('가상 게시판') && nAll === 10 && kbo === 1); }
  { // 기관 상세(그 밖에 ①, 2026-12-21): 바로가기 줄·최근 미팅·약정 행 → 흐름·라인업 서랍·브리핑 복사·휴대폰 인물 2열·운용사 라인업 펀드
    await page.locator('#oDash .dzb[data-lu]').first().waitFor({ timeout: 8000 }).catch(() => {});
    const r = await page.evaluate(() => ({ jump: [...document.querySelectorAll('#oMain .o-jump [data-oj]')].map((b) => b.dataset.oj),
      rc: [...document.querySelectorAll('#oMain .o-rc .tl')].map((b) => b.dataset.mid), rcAll: !!document.querySelector('#oMain .o-rcall'),
      rows: [...document.querySelectorAll('#oDash .dzr')].map((e) => e.querySelector('.m b').textContent + '=' + [...e.querySelectorAll('.dzb')].map((b) => (b.dataset.fl ? 'fl' : 'lu' + b.dataset.lu)).join('+')),
      cols: getComputedStyle(document.querySelector('#oMain .o-ppl .pgrid')).gridTemplateColumns.split(' ').length }));
    const J = r.jump, at = (k) => J.indexOf(k);
    ok('기관 상세 바로가기 줄: 있는 칸만 휴대폰 순서(스탠스 → 최근 미팅 → 지분 → 조직·인사 → 신호 → … → 약정 → 위탁 공고 → 인물 → 미팅 이력)',
      J[0] === 'st' && J[1] === 'rc' && at('own') === 2 && at('rg') === 3 && at('sig') === 4 && at('dz') > at('sig') && at('rfp') === at('dz') + 1 && at('ppl') === at('rfp') + 1 && J[J.length - 1] === 'tl', J.join(','));
    ok('기관 상세 최근 미팅: 스탠스 바로 아래 3건까지(전체 이력 단추는 4건부터)', r.rc.length === 1 && r.rc[0] === '20260115-sample-lp' && !r.rcAll);
    ok('약정 행 → 흐름 서랍(약정내역 행)·라인업 서랍(라인업 펀드와 맞는 행)', r.rows.join('|') === 'Sample Capital · Test Fund III=fl|Demo Partners · Demo Fund II=fl+lu2|Sample Capital · Sample Fund I=fl+lu1', r.rows.join('|'));
    if (vp.width < 760) ok('휴대폰 기관 상세: 인물 카드 2열', r.cols === 2, r.cols);
    await page.evaluate(() => { document.body.style.minHeight = (document.documentElement.scrollHeight + innerHeight) + 'px'; });   // 마지막 칸(미팅 이력)도 줄 바로 아래까지 올라갈 자리
    await page.locator('#oMain .o-jump [data-oj="tl"]').click();
    const j = await page.waitForFunction(() => { const t = document.querySelector('#oMain .o-tl').getBoundingClientRect().top, b = document.querySelector('#oMain .o-jump').getBoundingClientRect().bottom;
      return Math.abs(t - b - 14) <= 3 && document.querySelector('#oMain .o-jump [aria-current="true"]').dataset.oj === 'tl'; }, null, { timeout: 4000 }).then(() => true, () => false);
    ok('바로가기 줄 → 그 칸이 줄 바로 아래로(줄은 머리줄 아래 붙어 있음, 지금 칸 표시)', j && await page.evaluate(() => Math.abs(document.querySelector('#oMain .o-jump').getBoundingClientRect().top - stickTop()) <= 2));
    await page.evaluate(() => { document.body.style.minHeight = ''; scrollTo(0, 0); });
    await page.locator('#oDash .dzr', { hasText: 'Test Fund III' }).locator('.dzb[data-fl]').click();
    const fl = await page.locator('#flDd:not([hidden]) #flDdT').textContent({ timeout: 3000 }).catch(() => '');
    await page.keyboard.press('Escape');
    ok('약정 행 흐름 → 계약 → 입금 서랍(그 펀드), 닫으면 기관 상세 그대로', fl === 'Test Fund III' && await page.locator('#flDd').isHidden() && (await page.textContent('#oMain h2')).includes('샘플공제회'));
    await page.locator('#oDash .dzb[data-lu="1"]').click();
    const lu = await page.locator('#luDd:not([hidden]) #luDdT').textContent({ timeout: 3000 }).catch(() => '');
    await page.locator('#luDd .dd-h [data-x]').click();
    ok('약정 행 라인업 → 펀드 연동 서랍, 닫으면 기관 상세 그대로', lu === 'Sample Fund I' && await page.locator('#luDd').isHidden() && (await page.textContent('#oMain h2')).includes('샘플공제회'));
    const cp = await page.evaluate(async () => { let got = ''; const w = navigator.clipboard.writeText, sh = navigator.share; navigator.clipboard.writeText = async (t) => { got = t; }; navigator.share = undefined;
      document.querySelector('#oBrief').click(); await new Promise((res) => setTimeout(res, 150)); navigator.clipboard.writeText = w; navigator.share = sh; return got; });
    const cl = cp.split('\n');
    ok('브리핑 복사: 화면 데이터만 정해진 순서(기관·스탠스·티켓·진행 신호·최근 미팅·다음 액션·약정·만난 담당자)', cl[0].startsWith('[기관 브리핑] 샘플공제회 (공제회) · 약칭 샘공')
      && cl.indexOf('■ 최신 스탠스: 테스트용 가상 기관') === 1 && cl.includes('- PD/DL 진행 (2026-01-15 · 6개월 넘음) — 검토 중') && cl.includes('- 2026-01-15 대체투자팀 · 홍길동 팀장, 김예시 과장 — 하반기 재접촉 필요')
      && cl.includes('- 자료 송부 (2026-01-15 미팅)') && cl.some((l) => /^■ 약정 \(대시보드 [\d-]+\): 2건 · 2024~2025 · USD 31M 환산/.test(l)) && cl[cl.length - 1] === '■ 최근 만난 담당자: 홍길동 팀장 (대체투자팀) 1/15', cp);
    ok('브리핑 복사: 논의한 라인업 펀드(최근 미팅 다음 — 날짜·반응·추정)', cl.indexOf('■ 논의한 라인업 펀드') > cl.findIndex((l) => l.startsWith('■ 최근 미팅'))
      && cl.includes('- Sample Fund I — 2026-01-15 관심') && cl.includes('- Demo Fund II — 2026-01-15 자료 요청(추정)'), cp);
    const tko = await page.evaluate(() => ({ rows: [...document.querySelectorAll('#oMain .o-tk .tkrow')].map((b) => b.dataset.lufd + ':' + b.querySelector('small').textContent + ':' + b.querySelector('.k').textContent),
      fd: [...document.querySelectorAll('#oMain .tl .s.fd')].map((e) => e.textContent.trim()), jump: [...document.querySelectorAll('#oMain .o-jump [data-oj]')].map((b) => b.dataset.oj) }));
    ok("기관 상세 '논의한 라인업 펀드'(펀드별 날짜·반응)·미팅 줄의 논의 펀드·바로가기", tko.rows.join('|') === 'Sample Fund I:2026-01-15 관심:관심|Demo Fund II:2026-01-15 자료 요청 (추정):자료 요청추정'
      && tko.fd.length === 2 && tko.fd[0] === '논의 펀드 Sample Fund I · 관심 / Demo Fund II · 자료 요청 (추정)' && tko.jump.indexOf('tk') > tko.jump.indexOf('sig'), JSON.stringify(tko));
    await page.locator('#oMain .o-tk .tkrow[data-lufd="Demo Fund II"]').click();
    const t2 = await page.locator('#luDd:not([hidden]) #luDdT').textContent({ timeout: 5000 }).catch(() => '');
    await page.locator('#luDd .dd-h [data-x]').click();
    ok('기관 상세 논의 펀드 → 펀드 연동 서랍, 닫으면 기관 상세 그대로', t2 === 'Demo Fund II' && await page.locator('#luDd').isHidden() && (await page.textContent('#oMain h2')).includes('샘플공제회'));
    const g = await page.evaluate(async () => { O.push({ id: 'gp-tmp', name: 'Sample Capital', type: 'GP', aliases: [], signals: {} }); oSel = 'gp-tmp'; oMode = 'view'; renderOMain();
      for (let i = 0; i < 40 && document.querySelector('#oLuf').hidden; i++) await new Promise((res) => setTimeout(res, 100));
      const out = { rows: [...document.querySelectorAll('#oLuf .fitrow')].map((b) => b.dataset.lu + ':' + b.querySelector('.f b').textContent + ':' + b.querySelector('.k').textContent), jump: [...document.querySelectorAll('#oMain .o-jump [data-oj]')].map((b) => b.dataset.oj) };
      O.pop(); oSel = 'sample'; renderOMain(); return out; });
    ok('운용사 기관 상세: 이 운용사 라인업 펀드(이름·모집 상태 → 연동 서랍)·바로가기', g.rows.join('|') === '1:Sample Fund I:모집 중' && g.jump.includes('luf'), JSON.stringify(g));
  }
  { // 기관 상세 '운용보고서' ↔ 운용보고서 '보유 기관'(그 밖에 ③, 2026-12-21): 가상 재간접 1호의 피투자펀드(Fake Credit Fund · GP Demo Partners) 약정내역 행을 잠깐 넣으면
    //   샘공(이 보고서 운용사 샘플자산운용 경유) = 보유 기관, KB증권 PI(보고서 hold.vi 의 다른 표기 '샘플에이엠' 경유) = 당사, 가상기관B(직접투자) = 다른 경로 · 그 GP 와 한 미팅 = 관련 미팅
    await page.evaluate(async () => {
      const dz = await Dash.data(), cm = dz.sheets.flatMap((x) => x.view || []).find((v) => v.id === 'cm');
      const row = (lp, vi, am, ym) => ({ c: { lp, vi, ab: 'Fake Credit Fund', fn: 'Fake Credit Fund LP', gp: 'Demo Partners', cy: 'USD', am, ym, st: '수취완료' } });
      cm.secs.push({ h: 'Fake Credit Fund', s: 'Demo Partners', rows: [row('샘공', '샘플자산운용', 4e6, '2025-06'), row('가상기관B', '직접투자', 1e6, '2025-07'), row('KB증권 PI', '샘플에이엠', 2e5, '')] });
      M.push({ id: 'smk-rp', date: '2026-02-01', org: 'Demo Partners', category: 'GP', attendees: '', body: '- 가상 분기 보고 설명', raw: '' });
      DZ = null; Reports._reset(); Lineup._reset(); oSel = 'sample'; oMode = 'view'; renderOMain();
    });
    await page.locator('#oDash .dzb[data-rpf]').first().waitFor({ timeout: 8000 }).catch(() => {});
    await page.locator('#oRp:not([hidden]) .rprow').first().waitFor({ timeout: 8000 }).catch(() => {});
    const r = await page.evaluate(() => ({ rp: [...document.querySelectorAll('#oRp .rprow')].map((b) => b.dataset.rpf + ':' + b.querySelector('small').textContent + ':' + b.querySelector('.k').textContent),
      h: (document.querySelector('#oRp .h-sub') || {}).textContent || '', jump: [...document.querySelectorAll('#oMain .o-jump [data-oj]')].map((b) => b.dataset.oj),
      btn: [...document.querySelectorAll('#oDash .dzr')].map((e) => e.querySelector('.m b').textContent + '=' + [...e.querySelectorAll('.dzb')].map((b) => (b.dataset.fl ? 'fl' : b.dataset.lu ? 'lu' + b.dataset.lu : 'rp:' + b.dataset.rpf + ':' + b.textContent)).join('+')) }));
    ok("기관 상세 '운용보고서': 약정한 피투자펀드의 보고서(경유·약정연월·금액·기준일·부실 건수) · 바로가기 약정 다음", r.rp.length === 1
      && r.rp[0] === 'fake-feeder-1q26:약정 · 샘플자산운용 경유 · 2025-06 USD 4M · 1Q26 · 기준일 2026-03-31:Non-accrual 1높음 1중간 2' && r.h.startsWith('약정한 펀드 1개 · 보고서 1개')
      && r.jump.indexOf('rp') === r.jump.indexOf('dz') + 1, JSON.stringify(r));
    ok("약정 행 '운용보고서'(그 피투자펀드 행에만, 다른 행 단추는 그대로)", r.btn.join('|') === 'Sample Capital · Test Fund III=fl|Demo Partners · Demo Fund II=fl+lu2|Demo Partners · Fake Credit Fund=rp:fake-feeder-1q26:운용보고서|Sample Capital · Sample Fund I=fl+lu1', r.btn.join('|'));
    await page.locator('#oRp .rprow').first().click();
    await page.locator('#rpj-lk:not([aria-busy])').waitFor({ timeout: 8000 }).catch(() => {});
    const f = await page.evaluate(() => ({ h2: document.querySelector('#rpMain h2').textContent, hash: location.hash, cnt: document.querySelector('#rpj-lk h3').textContent,
      ho: [...document.querySelectorAll('#rpj-lk > .rp-hos .rp-ho')].map((b) => b.textContent + (b.dataset.oid ? '@' + b.dataset.oid : '')),
      hx: [...document.querySelectorAll('#rpj-lk .rp-hx .rp-ho')].map((b) => b.textContent + (b.dataset.oid ? '@' + b.dataset.oid : '')),
      mt: [...document.querySelectorAll('#rpj-lk .lu-mi')].map((b) => b.dataset.mid + ':' + b.querySelector('.lu-mk').textContent),
      j0: document.querySelector('#rpMain .rp-jump button').textContent, sub: document.querySelector('#rpj-lk .rp-bh-s').textContent }));
    ok("운용보고서 '보유 기관': 이 운용사(hold.vi 다른 표기 포함) 경유 약정 기관(당사는 뒤·점선) · 직접투자는 다른 경로 · GP 미팅 · 바로가기 맨 앞",
      f.h2 === '가상 재간접 1호' && f.hash === '#reports/fake-feeder-1q26' && f.cnt === '보유 기관 1곳 · 당사 1' && f.ho.join('|') === '샘플공제회공제회2025-06 USD 4M@sample|KB증권 PI당사USD 0.2M'
      && f.hx.join('|') === '가상기관B2025-07 USD 1M · 직접투자' && f.mt.join('|') === 'smk-rp:GP 미팅' && f.j0 === '보유 기관 2' && f.sub.includes('샘플자산운용 · 샘플에이엠 경유') && await noX(), JSON.stringify(f));
    if (vp.width === 1280) await page.locator('#rpj-lk').screenshot({ path: join(ROOT, 'tests', '_1280-reports-holders.png') });
    await page.locator('#rpj-lk .rp-ho[data-oid="sample"]').click();
    await page.locator('#p-orgs:not([hidden]) #oMain h2').waitFor({ timeout: 5000 }).catch(() => {});
    const o1 = await page.evaluate(() => [location.hash, document.querySelector('#oMain h2').textContent].join(' '));
    await page.goBack(); await page.locator('#p-reports:not([hidden]) #rpMain h2').waitFor({ timeout: 5000 }).catch(() => {});
    const b1 = await page.evaluate(() => [location.hash, document.querySelector('#rpMain h2').textContent].join(' '));
    await page.goBack(); await page.locator('#p-orgs:not([hidden]) #oMain h2').waitFor({ timeout: 5000 }).catch(() => {});
    const b2 = await page.evaluate(() => [location.hash, document.querySelector('#oMain h2').textContent].join(' '));
    ok('보유 기관 → 기관 상세, 뒤로 → 그 보고서 → 처음 기관 상세', o1 === '#orgs/sample 샘플공제회' && b1 === '#reports/fake-feeder-1q26 가상 재간접 1호' && b2 === '#orgs/sample 샘플공제회', [o1, b1, b2].join(' | '));
    const c = await page.evaluate(async () => { const dz = await Dash.data(), cm = dz.sheets.flatMap((x) => x.view || []).find((v) => v.id === 'cm');
      cm.secs.splice(cm.secs.findIndex((x) => x.h === 'Fake Credit Fund'), 1); M.splice(M.findIndex((m) => m.id === 'smk-rp'), 1);
      DZ = null; Reports._reset(); Lineup._reset(); oSel = 'sample'; oMode = 'view'; renderOMain();
      for (let i = 0; i < 40 && !document.querySelector('#oDash .dzb[data-lu]'); i++) await new Promise((res) => setTimeout(res, 100));
      return document.querySelectorAll('#oDash .dzr').length + ':' + document.querySelectorAll('#oDash .dzb[data-rpf]').length; });
    ok('넣었던 가상 행·미팅 빼면 원래대로', c === '3:0' && await page.locator('#oMain .actions [data-sk]').isVisible(), c);
  }
  { // 기관 목록 정리: 업권 '개인'(기관이 아닌 사람)은 기관 목록·건수에서 빼고, 업권 '개인'·검색으로만
    const r = await page.evaluate(() => { O.push({ id: 'p-solo', name: '가상 개인 (전 가상운용)', type: '개인', aliases: [], signals: {} }); renderOList();
      const a = [...document.querySelectorAll('#oList .item')].some((b) => b.dataset.id === 'p-solo'), cnt = $('#oCnt').textContent;
      $('#oType').value = '개인'; renderOList(); const b = [...document.querySelectorAll('#oList .item')].map((x) => x.dataset.id);
      $('#oType').value = ''; $('#oq').value = '가상 개인'; renderOList(); const c = [...document.querySelectorAll('#oList .item')].some((x) => x.dataset.id === 'p-solo');
      $('#oq').value = ''; O.pop(); renderOList(); return { a, cnt, b, c, n: O.length }; });
    ok('기관 목록: 업권 개인은 기본 목록·건수에서 빠지고, 개인 고르기·검색으로는 보임', !r.a && r.cnt === `${r.n}곳` && r.b.length === 1 && r.b[0] === 'p-solo' && r.c);
  }
  { // 6개월 무미팅·정렬(2026-12-21 '2단계' 8번): 샘플공제회 = PD/DL 진행 신호 + 마지막 미팅 2026-01-15(180일 넘음) → 무미팅
    const r = await page.evaluate(() => { const q = quietOf(O.find((o) => o.name === '샘플공제회'));
      $('#oQuiet').click(); const a = [...document.querySelectorAll('#oList .item')].map((b) => b.dataset.id + ':' + ((b.querySelector('.qt') || {}).textContent || ''));
      const hd = [...document.querySelectorAll('#oList .oi-h > *')].map((x) => x.textContent).join('|'), row = document.querySelector('#oList .item').textContent;
      const chip = $('#oQuiet span').textContent, pressed = $('#oQuiet').getAttribute('aria-pressed'); $('#oQuiet').click();
      O.push({ id: 'q-tmp', name: '가나다 가상공제회', type: '공제회', aliases: [], signals: {} });
      $('#oSort').value = 'name'; $('#oSort').dispatchEvent(new Event('input')); const n = [...document.querySelectorAll('#oList .item')].map((x) => O.find((o) => o.id === x.dataset.id).name);
      O.pop(); $('#oSort').value = ''; $('#oSort').dispatchEvent(new Event('input')); let saved = ''; try { saved = localStorage.getItem('kbnote-osort'); } catch (e) {}
      return { q: !!q && q.sig, a, hd, row, chip, pressed, n, saved }; });
    ok('기관 목록 6개월 무미팅: 신호 있는 LP 의 마지막 미팅이 180일 넘으면 칩 숫자·거르기, 날수는 따로 선 무미팅 열에', r.q && r.chip === '1' && r.pressed === 'true' && r.a.length === 1 && /^sample:\d+일$/.test(r.a[0]) && r.hd === '기관|최근 미팅|무미팅' && !/무미팅/.test(r.row), JSON.stringify(r));
    ok('기관 목록 정렬: 이름순(기기에 기억, 되돌리면 최근 미팅순)', r.n.length >= 2 && r.n.every((t, i, a) => !i || a[i - 1].localeCompare(t, 'ko') <= 0) && r.saved === '', JSON.stringify(r.n));
  }
  { // 전략 신호: 6개월 넘은 신호는 흐리게, 신호 날짜 뒤 미팅에 나온 전략 = '신호 확인'
    const r = await page.evaluate(() => { const day = today(); M.push({ id: 'sig-tmp', date: day, org: '샘플공제회', category: 'LP', assets: ['PD/DL', '인프라 Debt'], body: '', attendees: '' });
      renderOMain(); const o = { old: !!document.querySelector('#oMain .sigrow.old'), up: [...document.querySelectorAll('#oMain .sigup-r')].map((b) => b.textContent), mid: (document.querySelector('#oMain .sigup-r') || {}).dataset?.mid };
      M.pop(); renderOMain(); o.after = document.querySelectorAll('#oMain .sigup-r').length; o.fresh = sigOld({ date: day }); return o; });
    ok('전략 신호: 오래된 신호 흐리게 + 새 미팅에 나온 전략은 신호 확인', r.old && !r.fresh && r.up.length === 2 && r.up[0].includes('PD·DL') && r.up[0].includes('진행') && r.up[1].includes('신호 없음') && r.mid === 'sig-tmp' && r.after === 0);
  }
  await page.locator('#oMain .actions [data-sk]').click();
  await page.locator('#oDzGo').click();
  await page.locator('#dzMain .tb-q').first().waitFor();
  ok('대시보드에서 보기 → 그 기관으로 거른 시트', (await page.textContent('#dzMain h2')) === '가상 기관별 약정' && (await page.inputValue('#dzBody .tb-q >> nth=0')) === '샘공'
    && (await page.textContent('#dzBody .tb-n >> nth=0')).startsWith('2건'));
  await page.fill('#dzBody .tb-q >> nth=1', '');
  await page.locator('#dzBody .tb-n >> nth=1', { hasText: '6건' }).waitFor({ timeout: 3000 });
  const fs2 = (await page.locator('#dzBody tr.sf.ss, #dzBody .cd-ft.ss').allInnerTexts()).filter((t) => /Sample Fund I 합계/.test(t));
  ok('약정내역 펀드별 묶음 + 펀드 합계 줄(약정 통화별·수수료)', fs2.length === 1 && fs2[0].includes('USD 7,000,000.00') && fs2[0].includes('4,500.00')
    && (await page.locator('#dzBody tr.sf.ss, #dzBody .cd-ft.ss').count()) === 2 && (await page.locator('#dzBody tr.sec .sec-n:not(.sec-lm), #dzBody .sec-h .sec-n:not(.sec-lm)').count()) === 4);
  { // 대시보드 기관 이름 → 기관 상세 + 무미팅 날수는 따로 선 열(180일 넘으면 주황, 사용자 요청 2026-12-24)
    const r = await page.evaluate(() => { const bs = [...document.querySelectorAll('#dzBody .dz-org')];
      return { n: bs.length, ids: [...new Set(bs.map((b) => b.dataset.oid))].join(), lm: [...document.querySelectorAll('#dzBody .dz-lm.old')].map((x) => x.textContent), tip: (bs[0] || {}).title || '', inl: bs.some((b) => /무미팅|미팅 없음/.test(b.parentElement.textContent)),
        th: [...document.querySelectorAll('#dzBody th')].filter((x) => /무미팅/.test(x.textContent)).length, tb: document.querySelectorAll('#dzBody table').length,
        no: [...document.querySelectorAll('#dzBody .tx, #dzBody .cd-2')].some((x) => /가상기관B/.test(x.textContent) && x.querySelector('.dz-org') && /가상기관B/.test(x.querySelector('.dz-org').textContent)) }; });
    ok('대시보드 기관 이름 → 앱 기관(약칭 샘공) 연결 + 무미팅은 별도 열(앱에 없는 기관은 글자만)', r.n >= 2 && r.ids === 'sample' && r.lm.length >= 1 && r.lm.every((t) => /^\d+일$/.test(t.trim()) || /^무미팅\s*\d+일$/.test(t.trim())) && !r.inl && (!r.tb || r.th >= 1 || r.lm.some((t) => /무미팅/.test(t)))
      && /최근 미팅 2026-01-\d\d/.test(r.tip) && !r.no, JSON.stringify(r));
    await page.locator('#dzBody .dz-org').first().click();
    await page.locator('#p-orgs').waitFor({ timeout: 4000 }).catch(() => {});
    ok('대시보드 기관 이름 누르면 기관 상세', await page.locator('#p-orgs').isVisible() && (await page.textContent('#oMain h2')).includes('샘플공제회'));
    const bar = await page.evaluate(() => { const b = { t: 'bars', id: 'tmp-lp', title: '기관별 약정 Top 3 [가상]', sub: 'USD M', f: 'eok1', rank: true, items: [{ l: '샘공', v: 3 }, { l: '샘플공제회', v: 2 }, { l: '없는기관', v: 1 }] };
      const el = document.createElement('div'); document.body.appendChild(el); Dash.blocks([b], el, 'tmp-lp');
      const o = { link: [...el.querySelectorAll('.hb-r:not(.hb-f) .dz-org')].map((x) => x.dataset.oid).join(), m: [...el.querySelectorAll('.hb-r:not(.hb-f) .hb-m')].map((x) => x.textContent).join('|'), org: !!el.querySelector('.hb.org'), sub: el.textContent.includes('끝 칸 = 최근 미팅') };
      const g = Object.assign({}, b, { title: 'Top 3 GP', items: [{ l: 'Sample Capital', v: 3 }, { l: '샘공', v: 2 }, { l: 'Demo Partners', v: 1 }] }); el.innerHTML = ''; Dash.blocks([g], el, 'tmp-gp');
      o.gp = el.querySelectorAll('.dz-org').length; el.remove(); return o; });
    ok('LP 순위 막대: 이름 → 기관 상세 + 끝 칸 최근 미팅(GP 순위는 그대로)', bar.link === 'sample,sample' && /^\d+일\|\d+일\|$/.test(bar.m) && bar.org && bar.sub && bar.gp === 0, JSON.stringify(bar));
    // 합병·사명 변경(사용자 요청 2026-12-22): 순위는 지금 회사로 합산(잘린 순위는 전체 목록 all 에서 합친 뒤 같은 개수), 기관 상세에 예전 이름 줄 — 목록은 DB ref.succ
    const sc = await page.evaluate(() => { const keep = SUCC; SUCC = [{ from: ['예전샘플생명'], to: '샘공', d: '2020-01', how: '합병' }];
      const b = { t: 'bars', id: 'tmp-sc', title: '연도별 수익 기여 Top 2 [가상]', sub: 'USD천', f: 'usdk', rank: true, def: '전체',
        sets: { '전체': [{ l: '가상기관B', v: 5 }, { l: '샘공', v: 4 }] }, all: { '전체': [{ l: '가상기관B', v: 5 }, { l: '샘공', v: 4 }, { l: '예전샘플생명', v: 3 }] } };
      const el = document.createElement('div'); document.body.appendChild(el); Dash.blocks([b], el, 'tmp-sc');
      const o = { ys: [...el.querySelectorAll('.hb-r:not(.hb-f) .hb-y')].map((x) => x.textContent).join('|'), tip: (el.querySelector('.hb-r .hb-y') || {}).title || '', sub: el.textContent.includes('합병·사명 변경 전 이름 합산') };
      el.remove(); oSel = 'sample'; oMode = 'view'; renderOMain(); o.line = (document.querySelector('#oMain .succ') || {}).textContent || '';
      SUCC = keep; renderOMain(); o.after = !!document.querySelector('#oMain .succ'); return o; });
    ok('합병 합산: 순위는 지금 회사로(전체 목록에서 합친 뒤 같은 개수) + 기관 상세에 예전 이름 줄', sc.ys === '샘공*|가상기관B' && sc.sub && /예전샘플생명/.test(sc.tip) && /예전 이름 예전샘플생명/.test(sc.line) && !sc.after, JSON.stringify(sc));
  }
  await page.locator(`${tabSel}[data-tab="meetings"]`).click();
  await page.locator('#mStarOnly').click();
  ok('관심 모아보기(관심 기관 + 관심 미팅)', (await page.locator('#mList .so').count()) === 1 && (await page.locator('#mList .item').count()) === 1);
  await page.locator('#mStarOnly').click();
  await page.click('#gsq');
  await page.fill('#gsq', '샘공');
  await page.locator('#gsBody .gs-g', { hasText: '대시보드' }).waitFor({ timeout: 5000 });
  ok('통합 검색: 미팅·기관·인물·대시보드를 한 번에(약칭으로)', (await page.locator('#gsBody .gs-gh b').allInnerTexts()).join(',').startsWith('미팅노트,기관,인물') && (await page.locator('#gsBody .gs-gh b', { hasText: '대시보드' }).count()) === 1 &&(await page.locator('#gsBody [data-gm]').count()) === 1
    && (await page.locator('#gsBody [data-go]').count()) === 1 && (await page.locator('#gsBody [data-gd]').count()) >= 1);
  await page.fill('#gsq', '헤드라인');
  await page.locator('#gsBody [data-gr]').first().waitFor({ timeout: 5000 });
  ok('통합 검색: 리서치 글도', (await page.locator('#gsBody [data-gr]').count()) >= 1);
  { // 3단계(2026-12-21) 15번: 묶음 줄 · 묶음마다 휴대폰 3건/PC 5건 + 모두 보기(이 자리에서 펼침) · 태핑 플랜·위탁 공고·조직 변동도 찾음
    const LIM = vp.width < 760 ? 3 : 5, until = (fn) => page.waitForFunction(fn, null, { timeout: 3000 }).then(() => true, () => false);
    await page.fill('#gsq', '샘공');
    await page.locator('#gsBody [data-gk="rf"]').waitFor({ timeout: 5000 });
    const g = await page.evaluate(() => ({ jump: [...document.querySelectorAll('#gsBody .gs-jump [data-gj]')].map((b) => b.dataset.gj).join(),
      rf: document.querySelectorAll('#gsBody [data-gk="rf"] .gs-it').length, rg: document.querySelectorAll('#gsBody [data-gk="rg"] .gs-it').length, tp: document.querySelectorAll('#gsBody [data-gk="tp"] .gs-it').length,
      more: document.querySelector('#gsBody [data-gmore="rf"]')?.textContent || '' }));
    ok(`통합 검색: 묶음 줄 + 태핑 플랜·위탁 공고·조직 변동 + 묶음마다 ${LIM}건·모두 보기 ${JSON.stringify(g)}`, g.jump.startsWith('m,o,p,tp,rf,rg') && g.rf === LIM && g.rg === 2 && g.tp === 1 && g.more === '10건 모두 보기');
    await page.locator('#gsBody [data-gmore="rf"]').click();
    ok('통합 검색: 모두 보기 = 이 자리에서 펼침·접기', (await page.locator('#gsBody [data-gk="rf"] .gs-it').count()) === 10 && (await page.textContent('#gsBody [data-gmore="rf"]')) === '접기');
    await page.locator('#gsBody .gs-jump [data-gj="rg"]').click();
    ok('통합 검색: 묶음 줄 → 그 묶음으로', await until(() => { const B = document.querySelector('#gsBody'), g = B.querySelector('[data-gk="rg"]').getBoundingClientRect(), b = B.getBoundingClientRect();
      return B.scrollTop > 0 && g.top >= b.top - 2 && g.top < b.bottom - 30; }));
    await page.locator('#gsBody [data-grf]').nth(1).click();
    await page.locator('#gs').waitFor({ state: 'hidden' });
    ok('통합 검색: 위탁 공고 → 기관 상세의 그 공고(펼침)', await until(() => location.hash === '#orgs/sample' && document.querySelectorAll('#oRfp li.rf-i')[1]?.querySelector('details')?.open === true));
    await page.fill('#gsq', '해외투자부 신설');
    await page.locator('#gsBody [data-grg]').first().click();
    ok('통합 검색: 조직 변동 → 인물·조직도 탭의 그 기관 조직도(그 변동 강조)', await until(() => location.hash === '#people/@sample' && !!document.querySelector('#pMain .oc-rgsec .rg-i.gs-hit')));
    await page.fill('#gsq', '내년 DL');
    await page.locator('#gsBody [data-gtp]').first().click();
    ok('통합 검색: 태핑 플랜 → 그 자산군 표의 그 기관 줄', await until(() => location.hash === '#tap' && !!document.querySelector('#tpMain tr.tp-hit [data-go="sample"]')));
    await page.locator(`${tabSel}[data-tab="meetings"]`).click();
    if (vp.width < 760 && await page.locator('#p-meetings.detail').count()) await page.locator('#mMain [data-back]').click();
  }
  await page.fill('#gsq', '샘공');
  await page.locator('#gsBody [data-gm]').first().click();
  await page.locator('#gs').waitFor({ state: 'hidden' });
  ok('통합 검색 결과 → 그 미팅(검색어 강조)', (await page.textContent('#mMain h2')).includes('샘플공제회') && (await page.inputValue('#mq')) === '샘공');
  if (vp.width < 760) { await page.goBack(); ok('통합 검색에서 연 상세도 뒤로가기로 목록', await page.waitForFunction(() => !document.querySelector('#p-meetings').classList.contains('detail'), null, { timeout: 3000 }).then(() => true, () => false)); }
  await page.keyboard.press('Control+k');
  ok('Ctrl+K 로 통합 검색', await page.locator('#gs').isVisible());
  await page.goBack();
  ok('뒤로가기로 검색 창 닫힘', await page.locator('#gs').waitFor({ state: 'hidden', timeout: 3000 }).then(() => true, () => false));
  await page.fill('#mq', '');
  await page.evaluate(() => { localStorage.removeItem('kbnote-star'); STAR.m.clear(); STAR.o.clear(); renderMList(); });

  await page.evaluate(() => { $('#pOrg').value = '샘플공제회'; $('#pOrg').dispatchEvent(new Event('input')); });
  ok('조직도(기관 → 부서 카드 → 팀 → 인물)', (await page.textContent('#pMain .oc-root')).includes('샘플공제회') && (await page.locator('#pMain .oc-d').count()) >= 1 && (await page.locator('#pMain .oc-m, #pMain .oc-head').count()) >= 1);
  { const r = await page.evaluate(() => {   // 직급 위계: CEO·CIO 는 맨 위 경영진 줄, 부서장 = 실장·본부장급, 사람은 직급 순
      const ord = ['CEO', 'CIO(실장)', '전무', '본부장', '실장', '팀장', '부장', '수석매니저', '선임매니저', '매니저', '대리', '주임', '사원', ''].map((t) => rankOf({ title: t }));
      const mk = (id, title, dept = '', team = '') => ({ id, name: '가상' + id, org: '가상위계', title, dept, team, role: '', ext: '', phone: '', mobile: '', email: '', note: '' });
      const add = [mk('a', '매니저', '인프라'), mk('b', '선임매니저', '인프라'), mk('c', '실장', '인프라'), mk('d', 'CIO'), mk('e', 'CEO'), mk('f', '대리', '부동산')];
      P.push(...add); const el = document.createElement('div'); el.innerHTML = chartHtml('가상위계'); P.splice(P.length - add.length, add.length);
      return { sorted: ord.every((v, i) => !i || v >= ord[i - 1]), x: [...el.querySelectorAll('.oc-x b')].map((b) => b.textContent), head: el.querySelector('.oc-d .oc-head b')?.textContent,
        mem: [...el.querySelectorAll('.oc-d')][0].querySelectorAll('.oc-m b')[0]?.textContent, d0: el.querySelector('.oc-dt b').textContent,
        multi: rankOf({ title: '대표이사 사장' }) === 0 && rankOf({ title: '부사장 CIO' }) === 1 && rankOf({ title: 'Vice President' }) === 7 && rankOf({ title: '선임 매니저' }) === 7
          && rankOf({ title: 'Assistant Vice President' }) >= 7 && rankOf({ title: 'Managing Director' }) === 2 && rankOf({ title: '아시아 IR 대표' }) === 4 }; });
    ok('조직도 위계: CEO·CIO 맨 위, 실장 = 부서장, 선임매니저 > 매니저, 여러 낱말 직급(대표이사 사장·부사장 CIO)', r.sorted && r.x.join() === '가상e,가상d' && r.head === '가상c' && r.mem === '가상b' && r.d0 === '인프라' && r.multi); }
  { const r = await page.evaluate(() => {   // 재직 상태(사용자 요청 2026-12-21 '데이터가 덜 새게' 20번): 퇴사·이동 = 부서 상자에서 빼고 맨 아래 '떠난 사람', 휴직 = 자리 그대로 + 표시
      const mk = (id, title, dept, status) => ({ id: 'st-' + id, name: '가상재직' + id, org: '가상재직', title, dept, team: '', role: '', ext: '', phone: '', mobile: '', email: '', note: '', ...(status ? { status, statusAt: '2026-11-01' } : {}) });
      const add = [mk('a', '팀장', '인프라'), mk('b', '과장', '인프라', '휴직'), mk('c', '대리', '인프라', '퇴사'), mk('d', '차장', '부동산', '이동')];
      P.push(...add); const el = document.createElement('div'); el.innerHTML = chartHtml('가상재직');
      const sel0 = pSel, q0 = $('#pq').value, o0 = $('#pOrg').value; $('#pq').value = '가상재직'; $('#pOrg').value = ''; renderPList();
      const list = { gone: [...document.querySelectorAll('#pList .item.gone .ttl')].map((t) => t.textContent), tags: document.querySelectorAll('#pList .item .pst').length };
      pSel = 'st-c'; pMode = 'view'; renderPMain();
      const det = { h2: (document.querySelector('#pMain h2 .pst') || {}).textContent, kv: (document.querySelector('#pMain .kv') || {}).textContent || '' };
      P.splice(P.length - add.length, add.length); $('#pq').value = q0; $('#pOrg').value = o0; pSel = sel0; renderPList(); renderPMain();
      return { box: [...el.querySelectorAll('.oc-d .oc-m b, .oc-d .oc-head b, .oc-x b')].map((b) => b.textContent), gone: [...el.querySelectorAll('.oc-gone .oc-m b')].map((b) => b.textContent),
        leave: (el.querySelector('.oc-d [data-pid="st-b"] .pst') || {}).textContent, depts: [...el.querySelectorAll('.oc-dt b')].map((b) => b.textContent),
        root: el.querySelector('.oc-root div span').textContent, sum: el.querySelector('.oc-gone > summary').textContent, open: el.querySelector('.oc-gone').open, list, det }; });
    ok('재직 상태: 퇴사·이동은 조직도 부서 상자에서 빼고 맨 아래 접힌 \'떠난 사람\'(그 사람만 있던 부서는 상자 없음), 휴직은 자리 그대로 + 표시', r.box.join() === '가상재직a,가상재직b' && r.gone.join() === '가상재직c,가상재직d'
      && r.leave === '휴직' && r.depts.join() === '인프라' && r.root === '부서 1 · 팀 0 · 2명' && r.sum.includes('떠난 사람') && r.sum.includes('2명') && !r.open, JSON.stringify(r));
    ok('재직 상태: 인물 목록은 떠난 사람을 기관 안 맨 뒤·흐리게 + 표시, 상세는 이름 옆 표시와 \'재직\' 줄(확인한 날)', r.list.gone.length === 2 && r.list.gone.some((t) => t.includes('가상재직c') && t.includes('퇴사')) && r.list.gone.some((t) => t.includes('가상재직d') && t.includes('이동'))
      && r.list.tags === 3 && r.det.h2 === '퇴사' && r.det.kv.includes('재직퇴사 (2026-11-01 확인)') && r.det.kv.includes('떠난 사람'), JSON.stringify(r)); }
  ok('조직도 설명: 노란 네모 = 팀장·부서장', (await page.textContent('#pMain')).includes('노란 네모'));
  if (vp.width < 760) await page.goBack();
  await page.evaluate(() => gotoPerson('p-test1'));
  const links = await page.locator('#pMain a.contact').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  ok('전화·메일 링크', links.includes('tel:01000000000') && links.includes('mailto:hong@example.com'));
  ok('인물 메모: 부서·직급 되풀이·메일 서명 기록은 빼고 보임', (await page.textContent('#pMain')).includes('가상 인물')
    && (await page.evaluate(() => pNote({ dept: '인프라', team: '', title: '선임매니저', note: '인프라 담당 / 2026-10-27 메일 서명: title 선임 → 선임매니저 / PE/PD 재개 보고서 작성 중' }))) === 'PE/PD 재개 보고서 작성 중'
    && (await page.evaluate(() => pNote({ dept: '대체투자팀', title: '팀장', note: '대체투자팀장' }))) === '');

  // 잠그기 → 다시 비밀번호 화면
  await page.click('#lockBtn');
  await page.locator('#gate').waitFor({ state: 'visible' });
  ok('잠그기 후 비밀번호 다시 요구', await page.locator('#gate').isVisible());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-gate.png`) });

  ok('콘솔 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
{ // 3단계(2026-12-21) 14번: 받은 링크(#orgs/기관)로 열면 비밀번호 뒤 그 항목 · 새로고침해도 보던 상세 · 주소를 고치면 그 항목
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true });   // 손가락(pointer:coarse) — 16번 누르는 자리
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const until = (fn, t = 4000) => page.waitForFunction(fn, null, { timeout: t }).then(() => true, () => false);
  await page.goto(URL_ + '#orgs/sample');
  await page.locator('#gate').waitFor({ state: 'visible' });
  await page.fill('#pw', PW); await page.click('#unlock');
  await page.locator('#gate').waitFor({ state: 'hidden' });
  ok('주소: 링크(#orgs/기관)로 열면 비밀번호 뒤 그 기관 상세', await until(() => !document.querySelector('#p-orgs').hidden && document.querySelector('#p-orgs').classList.contains('detail')
    && /샘플공제회/.test(document.querySelector('#oMain h2')?.textContent || '')));
  await page.evaluate(() => gotoMeeting('20260110-sample-gp'));
  ok('주소: 미팅 상세(#meetings/미팅)', (await page.evaluate(() => location.hash)) === '#meetings/20260110-sample-gp');
  await page.reload();
  ok('주소: 새로고침해도 보던 미팅 상세(기억된 키)', await until(() => document.body.classList.contains('ready') && !document.querySelector('#p-meetings').hidden
    && document.querySelector('#p-meetings').classList.contains('detail') && /Sample Capital/.test(document.querySelector('#mMain h2')?.textContent || ''), 8000));
  await page.goBack();
  ok('주소: 새로고침 뒤에도 뒤로가기 = 앞 항목(기관 상세)', await until(() => location.hash === '#orgs/sample' && !document.querySelector('#p-orgs').hidden && document.querySelector('#p-orgs').classList.contains('detail')));
  await page.evaluate(() => { location.hash = '#people/p-test1'; });
  ok('주소: 손으로 고치면(#people/인물) 그 인물 상세', await until(() => !document.querySelector('#p-people').hidden && /홍길동/.test(document.querySelector('#pMain h2')?.textContent || '')));
  await page.evaluate(() => { location.hash = '#people/@sample'; });
  ok('주소: #people/@기관 = 그 기관 조직도', await until(() => !document.querySelector('#p-people').hidden && /샘플공제회/.test(document.querySelector('#pMain .oc-root')?.textContent || '')));
  await page.evaluate(() => { location.hash = '#meetings/no-such-id'; });
  ok('주소: 없는 항목이면 그 탭 목록(오류 없이)', await until(() => !document.querySelector('#p-meetings').hidden && !document.querySelector('#p-meetings').classList.contains('detail') && location.hash === '#meetings'));
  await page.evaluate(() => { location.hash = '#dash'; });
  ok('주소: #dash = 대시보드 탭', await until(() => !document.querySelector('#p-dash').hidden));
  await page.evaluate(() => setTab('tap'));
  ok('손가락: 작은 글자 단추(태핑 플랜 근거 미팅 날짜)는 6px 위를 눌러도 그 단추', await page.evaluate(() => { const b = document.querySelector('#tpMain .tp-src'); if (!b || !matchMedia('(pointer:coarse)').matches) return false;
    b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top - 6) === b; }));
  ok('주소·링크 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
// 수수료 원장(fees.enc.json): 대시보드 탭에 '수수료 원장' 묶음으로 붙는다 — 엑셀 대시보드와 따로 열고, 없어도 대시보드는 그대로
serveFees = true;
for (const vp of [{ name: '휴대폰', width: 390, height: 844 }, { name: 'PC', width: 1280, height: 860 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(URL_);
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await page.locator(vp.width < 760 ? '.bnav button[data-tab="dash"]' : '.tab[data-tab="dash"]').click();
  await page.locator('#dzMain .kc').first().waitFor();
  const pick = (name) => dzPick(page, vp, name);
  const groups = await page.evaluate(() => [...document.querySelectorAll('#dzNav optgroup')].map((g) => g.label));
  ok(`수수료 입금 내역 묶음(${vp.name})`, groups.includes('수수료 입금 내역') && (await page.locator('#dzNav option[value="외화 수수료 입금 내역 (2025~)"]').count()) === 1);
  // 기관별 약정·약정내역 행에 입금결의일(약정 연결 키로 찾음): 최근 입금결의일(여럿이면 ' 외 n건'), 기간 안에 약정했는데 입금이 없으면 '없음', 펼치면 입금 건
  // 화면에 '원장'·'공동' 글자 없음(사용자 요청 2026-12-16)
  await pick('가상 기관별 약정');
  await page.locator('#dzBody .tb-q').first().waitFor();
  const ogTxt = await page.locator('#dzBody .blk >> nth=0').innerText();
  ok(`기관별 약정에 입금결의일(${vp.name})`, ogTxt.includes('입금결의일') && ogTxt.includes('2026-03-02 외 2건') && ogTxt.includes('없음') && ogTxt.includes('수취완료')
    && !ogTxt.includes('원장') && !ogTxt.includes('공동'));
  // 같은 키(운용사|약칭|기관) 약정내역 행이 둘(비히클·연도를 나눠 약정, 2026-12-17) → 입금은 수수료 연도로 나눠 붙음(2025 입금 → 2025 행, 2026 입금 → 2026 행)
  const spl = await page.evaluate(async () => {
    const d = await Dash.data(), out = [];
    const walk = (bs) => bs.forEach((b) => { if (b.t === 'row') walk(b.blocks); else if (b.t === 'tabs') b.items.forEach((x) => walk(x.blocks));
      else if (b.t === 'table' && b.id === 'cm') (b.secs || [{ rows: b.rows || [] }]).forEach((sec) => sec.rows.forEach((r) => { if (r.c.lp === '가상분할') out.push([r.c.am, r.c.rc, (r.x || []).filter((v) => v.ledger).map((v) => v.rows.length).join()]); })); });
    d.sheets.forEach((s) => walk(s.view || []));
    return out;
  });
  ok(`같은 키 약정 행 둘 → 입금을 수수료 연도로 나눔(${vp.name})`, JSON.stringify(spl) === JSON.stringify([[6000000, '2025-06-01', '1'], [1000000, '2026-05-01', '1']]));
  if (JSON.stringify(spl) !== JSON.stringify([[6000000, '2025-06-01', '1'], [1000000, '2026-05-01', '1']])) console.log('  got', JSON.stringify(spl));
  await page.locator('#dzBody .blk >> nth=0').locator('tr.r.ex, article.cd.ex', { hasText: '2026-03-02' }).first().click();
  ok(`입금결의일 펼치면 입금 건(${vp.name})`, (await page.locator('#dzBody .xd h4', { hasText: '수수료 입금 3건' }).count()) === 1);
  await pick('수수료 입금 내역 요약');
  await page.locator('#dzMain h2', { hasText: '입금 내역 요약' }).waitFor();
  ok('입금 내역 요약: 지표 카드(약정 연결 포함)·연도별 차트', (await page.locator('#dzBody .kc').count()) === 7 && (await page.textContent('#dzBody .kc')).includes('0.62')
    && (await page.textContent('#dzBody')).includes('약정 연결')
    && (await page.locator('#dzBody svg.ch').count()) === 1 && (await page.textContent('#dzMain .dz-lead')).includes('입금결의일 2025-02-10 ~ 2026-07-01') && !(await page.textContent('#dzMain')).includes('원장'));
  await pick('외화 수수료 입금 내역 (2025~)');
  await page.locator('#dzBody .tb-n').waitFor();
  ok('입금 내역: 7건·통화별 외화 합계·원화 합계', (await page.textContent('#dzBody .tb-n')).startsWith('7건')
    && (await page.textContent('#dzBody')).includes('USD 41,300.00 · EUR 2,000.00') && (await page.textContent('#dzBody')).includes('62,335,000'));
  ok('입금 내역: 관련 LP·약정금액·수수료율(대시보드 약정내역)', (await page.textContent('#dzBody')).includes('가상공제회') && (await page.textContent('#dzBody')).includes('USD 10M')
    && (await page.textContent('#dzBody')).includes('0.1%'));
  await page.fill('#dzBody .tb-q', 'Beta'); await page.waitForTimeout(300);
  ok('입금 내역 찾기', (await page.textContent('#dzBody .tb-n')).startsWith('2건'));
  await page.fill('#dzBody .tb-q', '가상공제회'); await page.waitForTimeout(300);
  await page.locator('#dzBody .ex').first().click();
  await page.locator('#dzBody', { hasText: '약정내역 연결' }).waitFor({ timeout: 4000 }).catch(() => {});
  ok('입금 내역: 눌러서 약정내역 연결 행', (await page.textContent('#dzBody')).includes('약정내역 연결') && (await page.textContent('#dzBody')).includes('2025 USD 10,000'));
  await page.fill('#dzBody .tb-q', ''); await page.waitForTimeout(250);
  await pick('펀드별 약정·입금');
  await page.locator('#dzBody .kc').first().waitFor();
  const fnd = await page.textContent('#dzBody');
  ok('펀드별 약정·입금: 펀드·판정·약정·입금', fnd.includes('가상 Alpha I') && fnd.includes('가상 Beta II') && fnd.includes('일부 입금') && fnd.includes('USD 30M'));
  await pick('정기수수료 연도별');
  await page.locator('#dzBody .kc').first().waitFor();
  const rec = await page.textContent('#dzBody');
  ok('정기수수료: 올해 입금·올해 아직 없음 묶음', rec.includes('입금 중') && rec.includes('올해 아직 없음') && rec.includes('가상 Gamma Fund'));
  await pick('영세율 신고기간별 대사');
  await page.locator('#dzBody .kc').first().waitFor();
  ok('신고기간별 대사: 건 없는 기간·메모·대사 상태', (await page.textContent('#dzBody')).includes('2025-2기 확정') && (await page.textContent('#dzBody')).includes('가상 기간 설명')
    && (await page.textContent('#dzBody')).includes('대사 완료') && (await page.textContent('#dzBody')).includes('신고 대사'));
  await pick('수수료 입금 내역 확인 필요');
  await page.locator('#dzBody .kc').first().waitFor();
  const ck = await page.textContent('#dzBody');
  ok('확인 필요: 추정·회계부 차이 묶음', ck.includes('추정 값') && ck.includes('회계부 신고액과 다른 건') && ck.includes('-10,000') && ck.includes('가상 확인 메모'));
  await pick('수수료 입금 내역 크로스체크');   // 앱메모 xcheck 가 있을 때만 생기는 7번째 쪽
  await page.locator('#dzMain h2', { hasText: '크로스체크' }).waitFor();
  const xc = await page.textContent('#dzBody');
  ok('크로스체크: 분할 일정·약정내역 대조·수익 이력 대조·인보이스 번호·메모', xc.includes('분할 일정') && xc.includes('가상 Alpha Fund I') && xc.includes('약정내역 ↔ 입금 내역')
    && xc.includes('가상 약정 대조 메모') && xc.includes('수익 이력') && xc.includes('가상 입금 내역에 없음') && !xc.includes('원장')
    && xc.includes('인보이스 번호') && xc.includes('가상 연내 계획 메모') && (await page.locator('#dzBody .kc').count()) === 4);
  // 계약 → 약정 → 청구 → 입금 흐름(사용자 요청 2026-12-16): ① 묶음 맨 앞 '계약 → 입금 흐름' 쪽 + 계약 표 행을 누르면 서랍(계약 조건·LP 약정·청구·입금)
  ok(`흐름 쪽이 ① 묶음 맨 앞(${vp.name})`, await page.evaluate(() => { const o = [...document.querySelectorAll('#dzNav [data-s], #dzNav option')].map((x) => x.dataset.s || x.value); return o.indexOf('계약 → 입금 흐름') >= 0 && o.indexOf('계약 → 입금 흐름') < o.indexOf('가상 계약서'); }));
  await pick('계약 → 입금 흐름');
  await page.locator('#dzMain h2', { hasText: '계약 → 입금 흐름' }).waitFor();
  const flT = await page.textContent('#dzBody');
  ok(`흐름 표: 단계·청구 방식(${vp.name})`, flT.includes('Test Fund III') && flT.includes('③ 청구 대기') && flT.includes('One-time') && flT.includes('협의중'));
  await pick('가상 계약서');
  await page.locator('#dzBody [data-fl]').first().waitFor();
  const ctT = await page.textContent('#dzBody');
  ok(`계약 표에 청구 방식·시작·기한·흐름 단계(${vp.name})`, ctT.includes('청구 방식') && ctT.includes('가상 첫 콜 후 30일 내') && ctT.includes('③ 청구 대기'));
  await page.locator('#dzBody [data-fl]', { hasText: 'Sample Capital' }).first().click();
  await page.locator('#flDd .fl-steps').waitFor({ timeout: 5000 });
  const dd = await page.textContent('#flDd');
  ok(`계약 서랍: ① 조건 → ② 약정 → ③ 청구 → ④ 입금(${vp.name})`, (await page.locator('#flDd .fl-steps li').count()) === 4 && dd.includes('가상 청구 시작 조건') && dd.includes('USD 3,000')
    && dd.includes('가상 유의 사항') && dd.includes('LP 약정') && dd.includes('샘공') && dd.includes('인보이스 청구') && dd.includes('Cash 입금'));
  ok(`계약 서랍 가로 넘침 없음(${vp.name})`, await page.evaluate(() => { const a = document.querySelector('#flDd .dd'); return a.scrollWidth <= a.clientWidth + 1; }));
  await page.keyboard.press('Escape');
  ok(`계약 서랍: Esc 로 닫힘(${vp.name})`, await page.locator('#flDd').isHidden());
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-fees.png`), fullPage: vp.width < 760 });
  if (vp.width >= 760) {   // 통합 검색이 입금 내역 표도 찾는다
    await page.click('#gsq'); await page.fill('#gsq', 'Epsilon');
    await page.locator('#gsBody', { hasText: '입금 내역' }).waitFor({ timeout: 5000 }).catch(() => {});
    ok('통합 검색: 수수료 입금 내역 행도', (await page.textContent('#gsBody')).includes('입금 내역'));
    await page.keyboard.press('Escape');
  }
  ok(`수수료 입금 내역(${vp.name}) 오류 없음` + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
serveFees = false;

// 한눈에(A3) 칸 근거 보기(사용자 요청 2026-12-11): 칸 누르기 → 서랍(엑셀 칸 vs 근거 합계 · 보기 드롭다운 · 막대 누르면 그 기간만 표) → Esc·뒤로가기로 닫힘
serveA3 = true;
for (const vp of [{ name: '휴대폰', width: 390, height: 844 }, { name: 'PC', width: 1280, height: 860 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(URL_);
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await page.locator(vp.width < 760 ? '.bnav button[data-tab="dash"]' : '.tab[data-tab="dash"]').click();
  // 처음 보기(2026-12-21): PC = 한눈에, 휴대폰 = 정리 화면(한눈에는 단추로 — 고른 보기는 이 기기에 기억)
  await page.locator('#dzMain .dz-seg button[aria-pressed="true"]').waitFor();
  const firstView = await page.getAttribute('#dzMain .dz-seg button[aria-pressed="true"]', 'data-m');
  { // 정리 화면 숫자 → 근거 서랍(사용자 요청 2026-12-21 '2단계' 11번): 지표 카드·차트 막대(마우스 = 바로, 손가락 = 말풍선 '근거')·순위 막대
    if (vp.width >= 760) await page.locator('#dzMain .dz-seg button[data-m="v"]').click();
    await page.locator('#dzBody .kc.dz-dk').first().waitFor();
    const ddv = async () => { await page.locator('#dd .dd').waitFor({ timeout: 4000 }).catch(() => {});
      const r = await page.evaluate(() => { const d = document.querySelector('#dd'); return d && !d.hidden ? { t: document.querySelector('#ddT').textContent, s: document.querySelector('#dd .dd-sum').textContent, n: document.querySelectorAll('#dd .dd-t tbody tr').length } : null; });
      await page.keyboard.press('Escape'); await page.locator('#dd').waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {}); return r; };
    const nk = await page.locator('#dzBody .kc.dz-dk').count();
    await page.locator('#dzBody .kc.dz-dk').first().click();
    const k1 = await ddv();
    ok(`정리 화면 지표 카드 → 근거 서랍(근거 규칙 있는 카드만)(${vp.name})`, nk === 2 && !!k1 && k1.s.includes('0.30억원') && k1.s.includes('엑셀 값과 일치') && k1.n === 2, JSON.stringify({ nk, k1 }));
    // 휴대폰: 차트가 화면 아래(고정 아래 메뉴 밑)에 있으면 마우스 누르기가 메뉴에 떨어진다 — 가운데로 올려 두고 잰다
    await page.locator('#dzBody .ch-blk[data-dr]').first().evaluate((x) => x.scrollIntoView({ block: 'center' }));
    const bb = await page.locator('#dzBody .ch-blk[data-dr] .cg[data-i="0"] path[data-k^="0|"]').boundingBox();
    await page.mouse.click(bb.x + bb.width / 2, bb.y + 3);
    const c1 = await ddv();
    ok(`차트 막대(마우스) → 그 달·그 계열 근거와 견줌(${vp.name})`, !!c1 && c1.t === 'Cash · 1월' && c1.s.includes('2026-01') && c1.s.includes('엑셀 값과 일치') && c1.n === 2, JSON.stringify(c1));
    const tp = await page.evaluate(() => { const g = document.querySelector('#dzBody .ch-blk[data-dr] .cg[data-i="0"]'), w = g.closest('.chw');
      w.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true })); g.querySelector('rect.hit').dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const t = w.querySelector('.tip'); return { act: t.classList.contains('act') && !t.hidden, go: [...t.querySelectorAll('.tip-go')].map((x) => x.dataset.j).join(), dd: !document.querySelector('#dd') || document.querySelector('#dd').hidden }; });
    await page.locator('#dzBody .tip.act .tip-go[data-j="1"]').click();
    const c2 = await ddv();
    ok(`차트 막대(손가락) → 말풍선 '근거' → 근거 서랍(${vp.name})`, tp.act && tp.go === '0,1' && tp.dd && !!c2 && c2.t === '발생 · 1월', JSON.stringify({ tp, c2 }));
    await page.locator('#dzBody .hb-r.hb-dr:not(.hb-f) .hb-v').first().click();
    const h1 = await ddv();
    ok(`순위 막대 줄 → 그 운용사 근거(운용사별 표 값과 견줌)(${vp.name})`, !!h1 && h1.t === 'Demo Partners' && h1.s.includes('엑셀 값과 일치') && (await page.locator('#dzBody .hb.rank').count()) >= 2
      && (await page.locator('#dzBody .hb-r.hb-dr').count()) === 2, JSON.stringify(h1));   // 근거 규칙 있는 'Top 5 GP (Cash)' 두 줄만(가상 'Top 3 GP'는 규칙 없음)
    if (vp.width >= 760) await page.locator('#dzMain .dz-seg button[data-m="a"]').click();
  }
  if (vp.width < 760) await page.locator('#dzMain .dz-seg button[data-m="a"]').click();
  await page.locator('#a3 .a3c').first().waitFor();
  ok(`한눈에: 띠의 기준일 글자가 판 배율을 따름(${vp.name})`, await page.evaluate(() => [...document.querySelectorAll('#a3 .a3c.meta')].every((e) => getComputedStyle(e).fontSize === getComputedStyle(e.querySelector('span')).fontSize)));
  ok(`요약 처음 보기: ${vp.width < 760 ? '휴대폰 = 정리 화면 → 고른 한눈에 기억' : 'PC = 한눈에'}(${vp.name})`, vp.width < 760
    ? firstView === 'v' && (await page.evaluate(() => JSON.parse(localStorage.getItem('kbnote-dzmode') || '{}').__sum)) === 'a' : firstView === 'a');
  ok(`한눈에: 쪽 머리에 이미 있는 띠(로고·제목·기준일·환율)는 전체 화면에서만(${vp.name})`, (await page.locator('#a3 .a3c.meta').count()) === 0);
  ok(`한눈에 칸 누를 수 있음(${vp.name})`, (await page.locator('#a3 .dd-c').count()) >= 8);
  await page.locator('#a3 [data-r="1"][data-c="0"]').click();
  await page.locator('#dd .dd').waitFor();
  const sum = await page.textContent('#dd .dd-sum');
  ok(`근거: 엑셀 칸과 근거 합계 일치(${vp.name})`, sum.includes('0.30억') && sum.includes('엑셀 값과 일치') && (await page.locator('#dd .dd-t tbody tr').count()) === 2);
  // 근거 표 정렬: 기본 = 날짜 오름차순(1월 위 → 12월 아래), 머리글 누르면 반대로·다시 누르면 원래대로, 금액 열은 큰 것부터
  const firstDate = () => page.locator('#dd .dd-t tbody tr').first().locator('td').first().innerText();
  ok(`근거 표: 기본 날짜 오름차순(${vp.name})`, (await firstDate()) === '2026-01-05' && (await page.getAttribute('#dd .dd-t th[data-k="b"]', 'aria-sort')) === 'ascending');
  await page.locator('#dd .dd-t th[data-k="b"]').click();
  ok(`근거 표: 머리글 누르면 시간 역순(${vp.name})`, (await firstDate()) === '2026-01-20' && (await page.getAttribute('#dd .dd-t th[data-k="b"]', 'aria-sort')) === 'descending');
  await page.locator('#dd .dd-t th[data-k="b"]').click();
  ok(`근거 표: 다시 누르면 시간순(${vp.name})`, (await firstDate()) === '2026-01-05');
  await page.locator('#dd .dd-t th[data-k="k"]').click();
  ok(`근거 표: 금액 열은 큰 것부터(${vp.name})`, (await page.locator('#dd .dd-t tbody tr').first().innerText()).includes('20,000,000') && (await page.locator('#dd .dd-t tbody tr').count()) === 2);
  ok(`근거: 보기 드롭다운(일자·주·월·분기)(${vp.name})`, (await page.locator('#ddG option').count()) === 4 && (await page.locator('#dd .dd-b').count()) === 2);
  await page.selectOption('#ddG', 'm');
  ok(`근거: 월별로 묶기(${vp.name})`, (await page.locator('#dd .dd-b').count()) === 1);
  await page.selectOption('#ddG', 'd');
  await page.locator('#dd .dd-b').first().click();
  ok(`근거: 막대 누르면 그 날만 표에(${vp.name})`, (await page.locator('#dd .dd-t tbody tr').count()) === 1 && (await page.locator('#ddU').count()) === 1);
  await page.check('#ddC');
  ok(`근거: 누적 선(${vp.name})`, (await page.locator('#dd .dd-cum').count()) === 1);
  await page.keyboard.press('Escape');
  ok(`근거: Esc 로 닫힘(${vp.name})`, await page.locator('#dd').isHidden());
  await page.locator('#a3 [data-r="5"][data-c="2"]').click();
  await page.locator('#dd .dd').waitFor();
  ok(`근거: 표 칸(행·열 이름으로 원본 행 고르기)(${vp.name})`, (await page.textContent('#dd h3')).includes('PE · 2026') && (await page.textContent('#dd .dd-sum')).includes('엑셀 값과 일치')
    && (await page.locator('#dd .dd-t tbody tr').count()) === 1);
  await page.screenshot({ path: join(ROOT, `tests/_${vp.width}-a3dd.png`) });
  await page.goBack();
  ok(`근거: 뒤로가기로 닫힘·대시보드 그대로(${vp.name})`, await page.locator('#dd').isHidden() && await page.locator('#a3 .a3c').first().isVisible());
  ok(`근거 보기(${vp.name}) 오류 없음` + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
serveA3 = false;

// 해 넘김: 연도 단추·빈 해 안내·바뀐 것(같은 해끼리)·빈 근거 서랍
serveYr = true;
for (const vp of [{ name: '휴대폰', width: 390, height: 844 }, { name: 'PC', width: 1280, height: 860 }]) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, serviceWorkers: 'block' });
  const page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(URL_);
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await page.locator(vp.width < 760 ? '.bnav button[data-tab="dash"]' : '.tab[data-tab="dash"]').click();
  await page.locator('#dzBody .chg').waitFor();
  const cg = await page.evaluate(() => [...document.querySelectorAll('#dzBody .chg .chg-c')].map((x) => x.querySelector('b').textContent + ':' + x.querySelector('span').textContent).join('|'));
  ok(`해 넘김: 나뉜 표와 예전 표를 해마다 견줌(${vp.name})`, cg === '가상 계약 현황:변동 없음|가상 기관별 약정:변동 없음|가상 청구 일정:변동 없음|가상 제안:새로 1 · 바뀜 1', cg);
  const kd = await page.evaluate(() => [...document.querySelectorAll('#dzBody .kc')].map((x) => [x.querySelector('.kc-v').textContent, ...[...x.querySelectorAll('.kc-d:not(.kc-ly)')].map((y) => y.textContent.replace(/\s+/g, ' ').trim())].join('/')).join('|'));
  ok(`해 넘김: 시딩손익만 앞 달과 견줌·0 은 '0억원'(${vp.name})`, kd === '0억원|4건|1.50억원/+0.50억원 2025년 12월 말 대비', kd);
  await page.locator('#dzBody .kc').first().click();
  ok(`내역이 없는 해의 근거 서랍(${vp.name})`, await page.locator('#dd .dd').isVisible() && (await page.textContent('#dd')).includes('아직 내역이 없습니다'));
  await page.keyboard.press('Escape');
  const yr = () => page.evaluate(() => ({ b: [...document.querySelectorAll('#dzBody .yseg button')].map((x) => x.textContent + (x.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(), n: document.querySelectorAll('#dzBody tr.r, #dzBody article.cd').length, e: (document.querySelector('#dzBody .empty') || {}).textContent || '' }));
  await dzPick(page, vp, '가상 입금'); await page.locator('#dzBody .yseg').waitFor();
  const a = await yr(); await page.locator('#dzBody .yseg button', { hasText: '2025년' }).click(); const b = await yr();
  ok(`연도 단추: 올해 먼저·빈 해 안내·지난해 행(${vp.name})`, a.b === '2026년*,2025년' && a.n === 0 && a.e.includes('2026년 수익 내역이 아직 없습니다') && b.b === '2026년,2025년*' && b.n === 1, JSON.stringify([a, b]));
  ok(`해 넘김(${vp.name}) 오류 없음` + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
serveYr = false;

// 설치 안내 페이지 — 기기별로 맞는 안내가 뜨는지
const UAS = {
  ios: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1', '#s-ios'],
  android: ['Mozilla/5.0 (Linux; Android 14; SM-S921N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Mobile Safari/537.36', '#s-android'],
  kakao: ['Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 25.8.0', '#s-inapp'],
  desktop: ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/129.0.0.0 Safari/537.36', '#s-desktop'],
};
for (const [name, [ua, sel]] of Object.entries(UAS)) {
  const ctx = await browser.newContext({ userAgent: ua, viewport: name === 'desktop' ? { width: 1280, height: 900 } : { width: 390, height: 844 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  await page.goto(URL_ + 'install.html', { waitUntil: 'domcontentloaded' });   // 카카오톡은 곧 외부 브라우저로 넘김
  await page.waitForTimeout(150);
  const shown = await Promise.all(['#s-ios', '#s-android', '#s-inapp', '#s-desktop'].map((s) => page.locator(s).isVisible()));
  ok(`설치 안내(${name}): ${sel}만 보임`, shown.filter(Boolean).length === 1 && await page.locator(sel).isVisible());
  if (name === 'android') ok('APK 내려받기 링크', /releases\/download\/android\/KB-GIS-Meeting-Note\.apk$/.test(await page.getAttribute('#apkBtn', 'href')) && await page.locator('#apkBtn').isVisible());
  ok(`설치 안내(${name}) 오류 없음` + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await page.screenshot({ path: join(ROOT, `tests/_install-${name}.png`), fullPage: true });
  await ctx.close();
}

// 보안: 기억은 30일까지, 비밀번호를 바꾸면(새 salt) 기억된 키를 지우고 다시 묻는다 — 열어 둔 화면도 돌아올 때(recheck)
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  // 기억된 키의 t(기억한 시각) 읽기·바꾸기 — op: undefined 읽기 · { t } 바꾸기 · { delT: 1 } 빼기 (eval 은 CSP 로 막혀 쓰지 않음)
  const idbT = (op) => page.evaluate((op) => new Promise((res) => { const o = indexedDB.open('kb-gis-meeting-note', 1); o.onsuccess = () => {
    const db = o.result, tx = db.transaction('keys', 'readwrite'), st = tx.objectStore('keys'), g = st.get('data'); let out = null;
    g.onsuccess = () => { const v = g.result; if (v) { out = v.t ?? null; if (op) { const n = { ...v }; if (op.delT) delete n.t; else n.t = op.t; st.put(n, 'data'); } } };
    tx.oncomplete = () => { db.close(); res(out); }; tx.onabort = () => { db.close(); res('abort'); }; }; }), op || null);
  const unlock = async (pw) => { await page.fill('#pw', pw); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' }); };
  await page.goto(URL_); await unlock(PW);
  ok('보안: 잠그기 단추에 기억 기한(30일)', /기억 \d+\/\d+까지/.test(await page.getAttribute('#lockBtn', 'title')) && (await page.textContent('label.remember')).includes('30일'));
  await idbT({ t: Date.now() - 31 * 864e5 });
  await page.reload(); await page.locator('#gate').waitFor({ state: 'visible' });
  ok('보안: 기억 기간(30일)이 지나면 비밀번호를 다시 묻는다', (await page.textContent('#gateMsg')).includes('기억 기간') && (await idbT()) === null);
  await unlock(PW);
  await idbT({ delT: 1 });
  await page.reload(); await page.locator('#mCnt', { hasText: '2건' }).waitFor({ state: 'attached' });
  const t0 = await idbT();
  ok('보안: 기한이 생기기 전에 기억한 키는 그대로 열리고 오늘부터 셈', !(await page.locator('#gate').isVisible()) && typeof t0 === 'number' && Math.abs(Date.now() - t0) < 60e3);
  serveRekeyed = true;   // 비밀번호를 바꾼 DB 가 올라옴 → 열어 둔 화면이 돌아올 때 잠김
  await page.evaluate(() => Vault.recheck(true)).catch(() => {});   // 다시 열리며 평가가 끊기는 것은 정상
  await page.locator('#gate').waitFor({ state: 'visible', timeout: 10000 });
  ok('보안: 비밀번호를 바꾸면 열어 둔 화면도 잠기고 까닭을 알림', (await page.textContent('#gateMsg')).includes('비밀번호가 바뀌었습니다') && (await idbT()) === null);
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gateMsg', { hasText: '맞지 않습니다' }).waitFor();
  await unlock(PW2);
  ok('보안: 새 비밀번호로 열림', (await page.locator('#mList .item').count()) === 2);
  serveRekeyed = false;   // 기억된 키(새 salt)와 다른 salt 의 DB → 기억 지우고 다시 묻기
  await page.reload(); await page.locator('#gate').waitFor({ state: 'visible' });
  ok('보안: 기억된 키와 salt 가 다르면 기억을 지우고 다시 묻는다', (await page.textContent('#gateMsg')).includes('비밀번호가 바뀌었습니다') && (await idbT()) === null);
  ok('보안 점검 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
// 캐시 우선 표시(사용자 요청 2026-12-21 '3단계' 13번): 서비스워커를 켠 창 — 두 번째부터는 저장한 사본으로 바로 열고, 늦게 온 새 데이터는
// 손대기 전이면 새로 열기 · 손댄 뒤면 아래 알림 줄 '반영' · 알림 줄이 있을 때 앱을 내리면 새로 열기 · 비밀번호를 바꾼 새 사본이면 잠금
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });   // serviceWorkers 기본 = 켬
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  await page.goto(URL_);
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20000 });
  await page.waitForFunction(async () => !!(await (await caches.open('kbnote-data')).match(new URL('data.enc.json', location).href)), null, { timeout: 20000 });
  ok('글꼴 세 벌을 뒤에서 미리 저장', await page.waitForFunction(async () => (await (await caches.open('kb-font-1')).keys()).length === 3, null, { timeout: 20000 }).then(() => true, () => false));
  // 저장한 사본을 '오래전에 확인한 것'으로(방금 확인한 사본이면 서비스워커가 네트워크를 기다리지 않음) · 앞 요청의 늦은 네트워크 확인이 끝날 때까지 기다림
  const age = () => page.evaluate(async () => { const c = await caches.open('kbnote-data'), k = new URL('data.enc.json', location).href, r = await c.match(k);
    if (r) await c.put(k, new Response(await r.arrayBuffer(), { headers: { 'content-type': 'application/json', 'x-kb-at': '0' } })); });
  const settle = async () => { for (let i = 0; i < 120 && inflight > 0; i++) await page.waitForTimeout(100); await page.waitForTimeout(300); };
  const nM = () => page.evaluate(() => M.length);
  const ready = () => page.locator('body.ready').waitFor({ timeout: 15000 });
  const n0 = await nM();
  const ver = await page.evaluate(async () => (await caches.keys()).join());
  ok('캐시 우선: 서비스워커가 앱 파일(버전 캐시)과 암호문(데이터 캐시)을 저장', /kbnote-v\d+/.test(ver) && ver.includes('kbnote-data'), ver);
  slowAll = 3000; await age();
  let t0 = Date.now(); await page.reload(); await ready();
  const dt = Date.now() - t0;
  ok('캐시 우선: 느린 망(응답마다 3초)에서도 저장한 사본으로 바로 열림(비밀번호 없이)', dt < 2600 && await page.locator('#gate').isHidden() && (await nM()) === n0, dt);
  await settle(); slowAll = 0;
  slowData = 2500; dataAlt = ENC2; await age();
  t0 = Date.now(); await page.reload(); await ready();
  const nStale = await nM(), nav1 = page.waitForEvent('load', { timeout: 15000 });
  await nav1; await ready();
  ok('캐시 우선: 저장한 사본으로 먼저 열고, 늦게 온 새 데이터는 손대기 전이면 새로 열어 반영', nStale === n0 && (await nM()) === n0 + 1, { nStale, n: await nM() });
  await settle(); dataAlt = ENC3; await age();
  t0 = Date.now(); await page.reload(); await ready();
  await page.keyboard.press('Shift');   // 손댐
  await page.locator('#fresh').waitFor({ state: 'visible', timeout: 15000 });
  const fb = await page.evaluate(() => { const f = document.querySelector('#fresh').getBoundingClientRect(), n = document.querySelector('.bnav').getBoundingClientRect();
    return { t: document.querySelector('#fresh').textContent, ok: f.bottom <= n.top + 1 && f.left >= 0 && f.right <= innerWidth }; });
  ok('캐시 우선: 손댄 뒤 온 새 데이터 → 아래 메뉴 위 알림 줄(지금 화면 그대로)', fb.t.includes('미팅노트') && fb.t.includes('반영') && fb.ok && (await nM()) === n0 + 1, fb);
  const nav2 = page.waitForEvent('load', { timeout: 15000 }); await page.click('#fresh .fr-go'); await nav2; await ready();
  ok("캐시 우선: 알림 줄 '반영' → 새로 열림(비밀번호 없이)", (await nM()) === n0 + 2 && await page.locator('#gate').isHidden());
  await settle(); dataAlt = ENC2; await age();
  await page.reload(); await ready();
  await page.keyboard.press('Shift');
  await page.locator('#fresh').waitFor({ state: 'visible', timeout: 15000 });
  const nav3 = page.waitForEvent('load', { timeout: 15000 });
  await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); document.dispatchEvent(new Event('visibilitychange')); });
  await nav3; await ready();
  ok('캐시 우선: 알림 줄이 있을 때 앱을 내리면(다른 앱·홈) 새로 열림', (await nM()) === n0 + 1);
  await settle(); dataAlt = null; serveRekeyed = true; slowData = 3500; await age();
  await page.reload(); await ready();   // 저장한 사본(예전 비밀번호)으로 먼저 열림
  await page.locator('#gate').waitFor({ state: 'visible', timeout: 15000 });   // 늦게 온 새 사본의 salt 가 다름 → 잠금
  ok('캐시 우선: 늦게 온 새 사본이 비밀번호를 바꾼 것이면 잠그고 까닭을 알림', (await page.textContent('#gateMsg')).includes('비밀번호가 바뀌었습니다'));
  serveRekeyed = false; slowData = 0;
  ok('캐시 우선 점검 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
// 그 밖에 ⑤(2026-12-21): 인쇄·PDF(보고 있는 상세만 A4 · 다크 모드여도 흰 종이 · 파일 이름 · 안드로이드 앱 KBApp.printPage) · 기관 '한 장 요약'
// · 정정 요청(바뀐 칸만 → 왼쪽 아래 '보낼 정정' → 복사·메일 → scripts/upsert.mjs fixes) · '연락처 있음' · 휴대폰 '공유'(요약 + 주소)
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block', colorScheme: 'dark' });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const until = (fn, t = 4000) => page.waitForFunction(fn, null, { timeout: t }).then(() => true, () => false);
  const toastT = () => page.evaluate(() => document.querySelector('#toast').textContent);
  await page.goto(URL_ + '#orgs/sample');
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await page.evaluate(() => { window.__cp = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { window.__cp = t; } } }); });
  await until(() => !!document.querySelector('#oPaper'));
  // 한 장 요약 — 브리핑과 같은 내용을 A4 한 쪽, 인쇄하면 요약만, 뒤로가기 = 닫기
  await page.click('#oPaper');
  const pp = await page.evaluate(() => { const el = document.querySelector('#paper');
    return { vis: !!el && !el.hidden, h1: el?.querySelector('h1')?.textContent, secs: [...(el?.querySelectorAll('section h2') || [])].map((x) => x.firstChild.textContent), st: history.state && history.state.pp }; });
  ok('한 장 요약: 기관 브리핑을 A4 한 쪽 보기로(최근 미팅·인물)', pp.vis && pp.h1 === '샘플공제회' && pp.secs.includes('최근 미팅') && pp.secs.includes('인물') && pp.st === 1, JSON.stringify(pp));
  await page.emulateMedia({ media: 'print' });
  const ppr = await page.evaluate(() => [...document.body.children].filter((x) => x.id !== 'paper' && !/^(SCRIPT|STYLE|LINK|TEMPLATE|NOSCRIPT)$/.test(x.tagName) && getComputedStyle(x).display !== 'none').map((x) => `${x.tagName}#${x.id}.${x.className}`));
  ok('한 장 요약: 인쇄하면 요약만(앱 화면은 숨김)', ppr.length === 0 && await page.evaluate(() => getComputedStyle(document.querySelector('#paper')).display !== 'none'), JSON.stringify(ppr));
  await page.emulateMedia({ media: null });
  await page.goBack();
  ok('한 장 요약: 뒤로가기 = 닫기(기관 상세 그대로)', await until(() => document.querySelector('#paper').hidden && !document.body.classList.contains('pp-printing') && location.hash === '#orgs/sample' && !!document.querySelector('#oPaper')));
  // 인쇄 — 보고 있는 미팅 상세만, 다크 모드여도 흰 종이 · 파일 이름 = 문서 제목 · 안드로이드 앱은 KBApp.printPage
  await page.evaluate(() => gotoMeeting('20260115-sample-lp'));
  await until(() => !!document.querySelector('#mPrint'));
  await page.emulateMedia({ media: 'print' });
  const pr = await page.evaluate(() => { const d = (s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).display : 'x'; }, c = getComputedStyle(document.querySelector('#mMain h2')).color.match(/\d+/g).slice(0, 3).map(Number);
    return { band: d('.band'), side: d('#p-meetings>.side'), orgs: d('#p-orgs'), tools: d('#mMain .m-tools'), main: d('#mMain'), bg: getComputedStyle(document.body).backgroundColor, ink: c[0] + c[1] + c[2] }; });
  ok('인쇄: 보고 있는 상세만(머리줄·목록·다른 탭·단추 숨김) · 다크 모드여도 흰 종이에 어두운 글자', pr.band === 'none' && pr.side === 'none' && pr.orgs === 'none' && pr.tools === 'none' && pr.main !== 'none'
    && pr.bg === 'rgb(255, 255, 255)' && pr.ink < 300, JSON.stringify(pr));
  await page.emulateMedia({ media: null });
  const nm = await page.evaluate(() => printName()), t0 = await page.title();
  await page.evaluate(() => { window.__pt = []; window.print = () => window.__pt.push(document.title); });
  await page.click('#printBtn');
  const pt = await page.evaluate(() => window.__pt.slice());
  await page.evaluate(() => dispatchEvent(new Event('afterprint')));
  ok('인쇄: 머리줄 인쇄 단추 — PDF 파일 이름 = 문서 제목(KB_GIS_미팅_날짜_기관), 인쇄 뒤 제목 되돌림', nm === 'KB_GIS_미팅_20260115_샘플공제회' && pt[0] === nm && (await page.title()) === t0, JSON.stringify({ nm, pt, t0 }));
  await page.evaluate(() => { window.__kp = []; window.KBApp = { printPage: (n) => window.__kp.push(n) }; });
  await page.click('#mPrint');
  ok('인쇄: 안드로이드 앱(KBApp.printPage)이면 앱의 인쇄 화면에 이름을 넘김', JSON.stringify(await page.evaluate(() => window.__kp)) === JSON.stringify([nm]));
  await page.evaluate(() => { delete window.KBApp; });
  // 연락처 있음 — 휴대폰·전화·메일 중 하나라도 있는 인물만 · 점 표시 · 기관 상세 인물 머리에 연락처 n명
  await page.evaluate(() => { P.push({ id: 'p-nocontact', name: '가상무연락', org: '샘플공제회', title: '과장', dept: '대체투자팀' }); setTab('people'); renderPList(); });
  await until(() => !document.querySelector('#p-people').hidden);
  const c0 = await page.textContent('#pCnt');
  await page.click('#pHasC');
  const c1 = await page.textContent('#pCnt'), dots = await page.locator('#pList .oc-has').count(), pr2 = await page.getAttribute('#pHasC', 'aria-pressed');
  ok("연락처: '연락처 있음'으로 연락처가 있는 인물만 · 점 표시", c0.startsWith('2명') && c1.startsWith('1명') && dots === 1 && pr2 === 'true', JSON.stringify({ c0, c1, dots, pr2 }));
  await page.click('#pHasC');
  await page.evaluate(() => gotoOrg('샘플공제회'));
  ok('연락처: 기관 상세 인물 머리에 연락처 n명', await until(() => /연락처 1명/.test(document.querySelector('#oMain .o-ppl h3')?.textContent || '')));
  await page.evaluate(() => { P.splice(P.findIndex((p) => p.id === 'p-nocontact'), 1); });
  // 정정 요청 — 미팅: 수정 화면을 정정 요청으로(요약정리·삭제 없음), 바뀐 칸만 담음
  await page.evaluate(() => gotoMeeting('20260115-sample-lp'));
  await until(() => !!document.querySelector('#mFix'));
  await page.click('#mFix');
  const ff = await page.evaluate(() => ({ eb: document.querySelector('#mFrm .frm-h')?.textContent, hint: !!document.querySelector('#mFrm .fx-hint'), body: !!document.querySelector('#fBody'),
    save: document.querySelector('#fSave')?.textContent, del: !!document.querySelector('#dDel'), dept: document.querySelector('#fDept')?.value }));
  ok('정정 요청: 미팅 — 수정 화면을 정정 요청으로(요약정리 칸·삭제 없음, 지금 값이 들어 있음)', ff.eb === '미팅노트 정정 요청' && ff.hint && !ff.body && ff.save === '정정 요청에 담기' && !ff.del && ff.dept === '대체투자팀', JSON.stringify(ff));
  await page.click('#fSave');
  ok('정정 요청: 바꾼 칸이 없으면 담지 않음', (await toastT()) === '바뀐 칸이 없습니다.' && (await page.evaluate(() => Fix.n())) === 0);
  await page.click('#mFix');
  await page.fill('#fDept', '대체투자2팀'); await page.fill('#fxNote', '가상 설명');
  await page.click('#fSave');
  const t1 = await toastT();
  ok("정정 요청: 바뀐 칸만 담음 → 왼쪽 아래 '보낼 정정 n건' · 단추 ✓", t1 === '정정 요청에 담았습니다(부서·팀) — 보낼 정정 1건' && await page.isVisible('#fixQ') && /1건/.test(await page.textContent('#fixQ'))
    && (await page.textContent('#mFix')) === '정정 요청 ✓' && JSON.stringify(await page.evaluate(() => Fix.L[0].set)) === '{"dept":"대체투자2팀"}', t1);
  await page.evaluate(() => { M.find((x) => x.id === '20260115-sample-lp').flags = ['이름 확인: 가상']; renderMMain(); });
  const wb = await page.evaluate(() => { const t = document.querySelector('#mMain').textContent + document.querySelector('#mList').textContent; M.find((x) => x.id === '20260115-sample-lp').flags = []; renderMMain(); return t; });
  ok("이름 확인·추정 같은 확인 메모는 화면에 적지 않음(사용자 요청 2026-12-24)", !/이름 확인|확인했음|확인 필요/.test(wb));
  await page.evaluate(() => gotoOrg('샘플공제회'));
  await until(() => !!document.querySelector('#oFix'));
  await page.click('#oFix');
  const ro = await page.getAttribute('#gName', 'readonly');
  await page.fill('#gPref', '가상 선호'); await page.click('#gSave');
  const t2 = await toastT();
  ok('정정 요청: 기관 — 이름은 고치지 않음(설명에) · 바뀐 칸만', ro !== null && t2 === '정정 요청에 담았습니다(선호·제약) — 보낼 정정 2건', t2);
  await page.evaluate(() => gotoPerson('p-test1'));
  await until(() => !!document.querySelector('#pFix'));
  await page.click('#pFix');
  await page.fill('#hMob', ''); await page.selectOption('#hSt', '휴직'); await page.click('#hSave');
  const t3 = await toastT();
  ok('정정 요청: 인물 — 빈칸으로 고치기(지우기)·재직 상태', /^정정 요청에 담았습니다\((재직·휴대폰|휴대폰·재직)\) — 보낼 정정 3건$/.test(t3), t3);
  const st1 = await page.evaluate(() => [!!localStorage.getItem('kbnote-fix'), !!sessionStorage.getItem('kbnote-fix')]);
  ok("정정 요청: '이 기기에서 기억하기'면 목록을 이 기기에(localStorage)", st1[0] && !st1[1], JSON.stringify(st1));
  // 보낼 정정 서랍 — 복사 = 사람이 읽는 목록 + upsert fixes JSON → 그 JSON 그대로 scripts/upsert.mjs 에(가상 DB 사본)
  await page.click('#fixQ');
  await until(() => !!document.querySelector('#fixDd') && !document.querySelector('#fixDd').hidden);
  ok('정정 요청: 보낼 정정 서랍 — 항목 3개', (await page.locator('#fixDd .fx-it').count()) === 3);
  await page.click('#fxCopy');
  await until(() => !!window.__cp);
  const cp = String(await page.evaluate(() => window.__cp) || '');
  let js = null; try { js = JSON.parse(cp.split('--- upsert fixes')[1].split('\n').slice(1).join('\n').split('--- 끝 ---')[0]); } catch {}
  ok('정정 요청: 복사 = 사람이 읽는 목록(지금 → 고칠 값) + upsert fixes JSON', cp.startsWith('[DB 정정] 3건') && cp.includes('부서·팀: 대체투자팀 → 대체투자2팀') && !cp.includes('이름 확인')
    && cp.includes('설명: 가상 설명') && cp.includes('휴대폰: 010-0000-0000 → (빈칸)') && !!js && js.fixes.length === 3, cp);
  {
    const d0 = JSON.parse(readFileSync(join(ROOT, 'tests/fixture.json'), 'utf8'));
    const fdb = join(ROOT, 'tests', '_fixe2e-db.json'), fpt = join(ROOT, 'tests', '_fixe2e-patch.json');
    writeFileSync(fdb, JSON.stringify(d0)); writeFileSync(fpt, JSON.stringify(js || {}));
    let out = ''; try { out = execFileSync(process.execPath, [join(ROOT, 'scripts/upsert.mjs'), fdb, fpt], { encoding: 'utf8', stdio: 'pipe' }); } catch (e) { out = 'ERR ' + String(e.stdout || '') + String(e.stderr || ''); }
    const D = JSON.parse(readFileSync(fdb, 'utf8')), m = D.meetings.find((x) => x.id === '20260115-sample-lp'), q = D.people.find((x) => x.id === 'p-test1');
    ok('정정 요청: 앱이 만든 JSON 그대로 upsert fixes 에 넣으면 반영(설명은 확인 줄)', !out.startsWith('ERR') && m.dept === '대체투자2팀' && D.orgs[0].prefs === '가상 선호'
      && q.mobile === '' && q.status === '휴직' && out.includes('확인  미팅 20260115-sample-lp: 가상 설명'), out);
    for (const x of [fdb, fpt]) { try { unlinkSync(x); } catch {} }
  }
  await page.click('#fixDd [data-fxgo="1"]');
  ok("정정 요청: 서랍 '보기' = 그 항목으로(서랍 닫힘)", await until(() => location.hash === '#orgs/sample' && document.querySelector('#fixDd').hidden && !!document.querySelector('#oFix')));
  await page.click('#fixQ');
  await until(() => !document.querySelector('#fixDd').hidden);
  await page.click('#fxDone');
  const arm = await page.evaluate(() => ({ t: document.querySelector('#fxDone').textContent, n: Fix.n() }));
  await page.click('#fxDone');
  const cl = await page.evaluate(() => ({ n: Fix.n(), q: !document.querySelector('#fixQ') || document.querySelector('#fixQ').hidden, ls: localStorage.getItem('kbnote-fix'), ss: sessionStorage.getItem('kbnote-fix') }));
  ok("정정 요청: '보냈음 · 비우기'는 두 번 눌러야 비움(안드로이드 앱은 확인 창이 안 뜸)", arm.t === '한 번 더 누르면 비움' && arm.n === 3 && cl.n === 0 && cl.q && cl.ls === null && cl.ss === null, JSON.stringify({ arm, cl }));
  await page.evaluate(() => { if (!document.querySelector('#fixDd').hidden) closeFixDd(); Fix.put('meeting', '20260115-sample-lp', { dept: '가상' }); });
  await page.click('#lockBtn');
  const lt = await toastT(), g1 = await page.locator('#gate').isVisible();
  await Promise.all([page.waitForEvent('load'), page.click('#lockBtn')]);
  await page.locator('#gate').waitFor({ state: 'visible' });
  const st2 = await page.evaluate(() => [localStorage.getItem('kbnote-fix'), sessionStorage.getItem('kbnote-fix')]);
  ok('정정 요청: 보낼 정정이 있으면 잠그기는 두 번 — 잠그면 이 기기의 목록도 지움', lt === '보낼 정정 1건이 지워집니다 — 한 번 더 누르면 잠급니다.' && !g1 && st2[0] === null && st2[1] === null, JSON.stringify({ lt, g1, st2 }));
  ok('인쇄·정정 요청 점검 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
{ // 휴대폰(손가락 화면): '공유' = 공유 창(카톡·메일)에 요약 + 이 항목 주소 · 인쇄는 상세의 단추 · 펀드 연동 서랍 '공유' = 펀드 요약
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', hasTouch: true });
  const page = await ctx.newPage(); const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/pretendard|ERR_|Failed to load resource/i.test(m.text())) errors.push(m.text()); });
  page.route(/cdn\.jsdelivr\.net/, (r) => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const until = (fn, t = 4000) => page.waitForFunction(fn, null, { timeout: t }).then(() => true, () => false);
  await page.addInitScript(() => { window.__sh = []; Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { window.__sh.push(d); } }); });
  await page.goto(URL_ + '#orgs/sample');
  await page.fill('#pw', PW); await page.click('#unlock'); await page.locator('#gate').waitFor({ state: 'hidden' });
  await until(() => !!document.querySelector('#oMain [data-link]'));
  const lb = await page.textContent('#oMain [data-link]');
  await page.click('#oMain [data-link]');
  await until(() => window.__sh.length > 0);
  const sh = await page.evaluate(() => window.__sh[0]);
  ok("공유: 휴대폰은 '공유' — 공유 창에 요약 + 이 항목 주소", lb === '공유' && !!sh && String(sh.url).endsWith('#orgs/sample') && sh.title === '샘플공제회' && String(sh.text).startsWith('[기관] 샘플공제회'), JSON.stringify({ lb, sh }));
  ok('인쇄: 휴대폰은 머리줄 인쇄 단추를 숨김', await page.evaluate(() => getComputedStyle(document.querySelector('#printBtn')).display === 'none'));
  await page.evaluate(() => gotoMeeting('20260115-sample-lp'));
  ok('인쇄: 휴대폰 미팅 상세에 인쇄·PDF 단추', await until(() => { const b = document.querySelector('#mPrint'); return !!b && b.getBoundingClientRect().width > 0; }));
  await page.evaluate(() => luOpenByName('Sample Fund I'));
  await until(() => !!document.querySelector('#luDd .lu-shr') && !document.querySelector('#luDd').hidden);
  const ls = await page.textContent('#luDd .lu-shr');
  await page.click('#luDd .lu-shr');
  await until(() => window.__sh.length > 1);
  const sh2 = await page.evaluate(() => window.__sh[1]);
  ok("공유: 펀드 연동 서랍 '공유' = 펀드 요약", ls === '공유' && !!sh2 && sh2.title === 'Sample Fund I' && String(sh2.text).includes('Sample Fund I') && !sh2.url, JSON.stringify({ ls, sh2 }));
  ok('공유 점검 오류 없음' + (errors.length ? ': ' + errors.join(' | ') : ''), errors.length === 0);
  await ctx.close();
}
rmSync(RKD, { recursive: true, force: true });

await browser.close();
server.close();
console.log(fail ? `\n${fail}개 실패` : '\n모두 통과');
process.exit(fail ? 1 : 0);
