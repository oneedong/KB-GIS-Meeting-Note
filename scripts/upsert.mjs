#!/usr/bin/env node
// 평문 DB(data.json)에 새 미팅·인물·기관 레코드를 넣거나 고친다. 규칙은 docs/CONVERT.md.
//
//   node scripts/upsert.mjs <평문 data.json> <patch.json> [--dry-run] [--allow-edits] [--lineup <평문 lineup.json>]
//
// 근거 검사: 이번 patch 가 body(요약정리)를 준 미팅에 raw(원문)가 있으면
//   - body 의 숫자가 모두 raw 에 있는지 → 없으면 오류(요약에 숫자를 지어내지 않게). 사용자가 직접 고쳐 달라고 한 때만 --allow-edits
//   - body 의 영문 단어(3자 이상)가 raw 에 있는지 → 없으면 경고(GP명·용어를 잘못 옮겼는지 확인)
// 논의한 펀드(funds, docs/CONVERT.md): [{fund, r, q?}] 꼴·반응 값 검사. --lineup 을 주면 fund 가 라인업 펀드 이름 그대로인지도(아니면 가까운 이름 제안)
//
// patch.json 형식 (셋 다 선택):
//   { "meetings": [ {id, date, org, …전체 필드} ],          id 같으면 덮어쓰기(준 필드만), 없으면 추가
//     "people":   [ {name, org, title, note, lastSeen, …} ],  id 없으면 org|name 으로 찾음. 빈 연락처만 채우고
//                                                           note·source 는 덧붙이고, 더 최근 lastSeen 이면 직급 갱신
//     "orgs":     [ {id 또는 name, …바꿀 필드, signals:{전략:{s,note,date}}} ],  aliases 는 합치고 signals 는 전략별로 덮어쓰기
//     "delete":   { "meetings": [id…], "people": [id…], "orgs": [id…] },
//     "fixes":    [ {k:"meeting"|"org"|"person", id, set:{칸: 새 값}, resolve?:[지울 확인 표시], note?:"설명"} ] }
//   fixes = 앱의 '정정 요청'(그 밖에 ⑤, docs/CONVERT.md '앱 정정 요청'): set 은 준 값 그대로(빈 글자 = 지우기), 고칠 수 있는 칸만.
//   요약정리(body)·원문(raw)·출처·id 는 정정 요청으로 바꾸지 않는다(원문 대조는 meetings 로). 기관 이름은 scripts/org_rename.mjs.
//   note(설명)는 반영하지 않고 '확인' 줄로 보여 준다 — 사람이 읽고 따로 처리
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { deptNear } from './dept.mjs';
import { stratHints } from './strat.mjs';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const STRATS = ["PE Buyout","PE Secondary","Co-invest","Growth/VC","PD/DL","Opp Credit/SS","Credit Secondary","인프라 Debt","인프라 Equity","인프라 Secondary","부동산 Debt","부동산 Equity","항공기","Open-end/BDC","헤지펀드","ABF/CLO/구조화","GP Financing"];
const TYPES = ["연기금","공제회","보험","운용사","은행","증권","캐피탈","저축은행","기타","개인","GP","내부"];   // 개인 = 기관이 아닌 사람(기관 목록에는 안 보임)
const CATS = ["LP","GP","시장정보","내부"];
const STATES = ["약정","진행","관심","보류","불가"];
const FREACT = ["제안","관심","검토","자료 요청","보류","패스","약정","언급"];   // 미팅 funds[].r (lineup.js FR 와 같게)
const M_FIELDS = ["id","date","org","orgType","dept","category","attendees","kbAttendees","assets","body","nextAction","tags","flags","source"];

const AV = process.argv.slice(2), LUP = AV.includes('--lineup') ? AV[AV.indexOf('--lineup') + 1] : '';
const [dataPath, patchPath] = AV.filter((a, i) => !a.startsWith('--') && AV[i - 1] !== '--lineup');
const DRY = AV.includes('--dry-run'), ALLOW_EDITS = AV.includes('--allow-edits');
if (!dataPath || !patchPath) { console.error('사용법: node scripts/upsert.mjs <평문 data.json> <patch.json> [--dry-run]'); process.exit(2); }
const db = JSON.parse(readFileSync(resolve(dataPath), 'utf8'));
const patch = JSON.parse(readFileSync(resolve(patchPath), 'utf8'));
const now = new Date().toISOString();
const errors = [], warns = [], log = [];
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
// 라인업(선택): 논의한 펀드 이름 대조 — 이름이 같아야 앱이 바로 그 펀드에 붙인다(바뀐 이름은 연결 규칙으로 하나만 맞을 때만)
let LU = null, LuLink = null;
if (LUP) {
  LU = JSON.parse(readFileSync(resolve(LUP), 'utf8'));
  LuLink = createRequire(import.meta.url)('../lineup-link.js');
  LU.P = LU.funds.map(LuLink.prep);
}
const nkey = (s) => String(s || '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');
function checkFunds(m) {
  if (!Array.isArray(m.funds)) return errors.push(`미팅 ${m.id}: funds 는 [{fund, r, q?}] 목록`);
  const seen = new Set();
  m.funds.forEach((x, i) => {
    const at = `미팅 ${m.id}: funds[${i}]`;
    if (!x || typeof x !== 'object' || typeof x.fund !== 'string' || !x.fund.trim()) return errors.push(`${at} fund(라인업 펀드 이름) 없음`);
    const bad = Object.keys(x).filter((k) => !['fund', 'r', 'q'].includes(k));
    if (bad.length) errors.push(`${at} 모르는 칸 ${bad.join(',')} — fund·r·q 만`);
    if (!('r' in x)) x.r = '언급';
    if (!FREACT.includes(x.r)) errors.push(`${at} r "${x.r}" — ${FREACT.join('·')} 중 하나(원문에 적힌 반응만, 없으면 언급)`);
    if ('q' in x && (typeof x.q !== 'string' || !x.q.trim())) errors.push(`${at} q 는 원문 표기·고른 근거(글자) — 펀드 이름이 원문에 있으면 q 를 빼기`);
    const k = nkey(x.fund); if (seen.has(k)) errors.push(`${at} 같은 펀드 두 번 "${x.fund}"`); seen.add(k);
    if (LU && !LU.funds.some((f) => nkey(f.fund) === k)) {
      const sc = LU.P.map((F) => [F.f.fund, LuLink.score(F, x.fund)]).filter((y) => y[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
      warns.push(`${at} "${x.fund}" — 라인업에 같은 이름 없음${sc.length ? ` (가까운 이름: ${sc.map((y) => `"${y[0]}"`).join(', ')})` : ''} — 라인업 펀드 이름(lineup.json funds[].fund) 그대로`);
    }
  });
}
// body 에서 raw 에 없는 숫자·영문 단어
function unsupported(m) {
  if (!m.raw) return { nums: [], words: [] };
  const raw = m.raw.replace(/,/g, '').toLowerCase();
  const body = String(m.body || '').split(/\r?\n/).filter((l) => !/^\s*[-•·]?\s*\(원문 잘림/.test(l)).join('\n');
  const nums = [...new Set((body.replace(/,/g, '').match(/\d+(?:\.\d+)?/g) || []))].filter((n) => !raw.includes(n));
  const words = [...new Set(body.match(/[A-Za-z][A-Za-z'’-]{2,}/g) || [])].filter((w) => !raw.includes(w.toLowerCase()));
  return { nums, words };
}

// ── 삭제 ──
for (const col of ['meetings', 'people', 'orgs']) {
  for (const id of patch.delete?.[col] || []) {
    const i = db[col].findIndex((x) => x.id === id);
    if (i < 0) errors.push(`삭제할 ${col} ${id} 없음`); else { db[col].splice(i, 1); log.push(`삭제 ${col} ${id}`); }
  }
}

// ── 기관 ──
const orgByName = () => {
  const m = new Map();
  for (const o of db.orgs) { m.set(o.name, o); for (const a of o.aliases || []) if (!m.has(a)) m.set(a, o); }
  return m;
};
for (const p of patch.orgs || []) {
  let o = p.id ? db.orgs.find((x) => x.id === p.id) : orgByName().get(p.name);
  if (p.type && !TYPES.includes(p.type)) errors.push(`기관 ${p.name || p.id}: type "${p.type}"`);
  for (const [k, v] of Object.entries(p.signals || {})) {
    if (!STRATS.includes(k)) errors.push(`기관 ${p.name || p.id}: 전략 키 "${k}"`);
    if (v && !STATES.includes(v.s)) errors.push(`기관 ${p.name || p.id}: 시그널 "${v.s}"`);
  }
  if (!o) {
    if (!p.name || !p.type) { errors.push(`새 기관은 name·type 필요: ${JSON.stringify(p).slice(0, 80)}`); continue; }
    o = { id: p.id || 'o-' + createHash('sha1').update(p.name).digest('hex').slice(0, 8), name: p.name, type: p.type, aliases: [], summary: '', prefs: '', ticket: '', process: '', hr: '', signals: {}, basis: '', createdAt: now };
    db.orgs.push(o); log.push(`기관 추가 ${o.name}`);
  } else log.push(`기관 수정 ${o.name}`);
  const { signals, aliases, id, reorg, rfp, ...rest } = p;
  Object.assign(o, rest);
  // 해외대체 위탁 공고 이력(2026-12-18, 사용자 요청: 기관 홈페이지 RFP·선정 결과를 기관 프로필에) — 같은 공고일·제목이면 바꾸고 아니면 더한다(최근 것 먼저)
  if (rfp) {
    const AC = ['PE', 'PD', 'RE', 'Infra', 'HF', 'VC', '위탁관리'];
    const D = (x) => /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(x || ''));
    const cur = Array.isArray(o.rfp) ? o.rfp.slice() : [];
    for (const e of rfp) {
      const bad = !D(e.d) ? 'd(YYYY 또는 YYYY-MM 또는 YYYY-MM-DD)' : !e.t ? 't' : !AC.includes(e.ac) ? `ac "${e.ac}"` : !(Array.isArray(e.src) && e.src.length && e.src.every((x) => x.t && (x.url || x.date))) ? 'src[{t,url,date}]'
        : (e.res || []).some((r) => !D(r.d) || !r.k || !Array.isArray(r.gp)) ? 'res[{d,k,gp[]}]' : '';
      if (bad) { errors.push(`기관 ${o.name}: 위탁 공고 ${bad} 확인 — ${JSON.stringify(e).slice(0, 80)}`); continue; }
      const i = cur.findIndex((x) => x.d === e.d && x.t === e.t);
      if (i >= 0) cur[i] = e; else cur.push(e);
    }
    o.rfp = cur.sort((a, b) => b.d.localeCompare(a.d) || (a.t < b.t ? -1 : 1));
  }
  // 조직·인사 변동(기사로 확인한 조직개편·인사, 2026-12-02 사용자 요청): 같은 날짜·내용이면 바꾸고 아니면 더한다(최근 것 먼저)
  if (reorg) {
    const RK = ['조직개편', '신설', '통합', '폐지', '명칭 변경', '선임', '승진', '이동', '퇴임', '내정', '거론'];
    const cur = Array.isArray(o.reorg) ? o.reorg.slice() : [];
    for (const e of reorg) {
      const bad = !isDate(e.d) ? 'd(YYYY-MM-DD)' : !RK.includes(e.k) ? `k "${e.k}"` : !e.t ? 't' : !(Array.isArray(e.src) && e.src.length && e.src.every((x) => x.t && (x.url || x.date))) ? 'src[{t,url,date}]' : '';
      if (bad) { errors.push(`기관 ${o.name}: 조직·인사 변동 ${bad} 확인 — ${JSON.stringify(e).slice(0, 80)}`); continue; }
      if (['내정', '거론'].includes(e.k) && !e.st) e.st = '보도';
      const i = cur.findIndex((x) => x.d === e.d && x.t === e.t);
      if (i >= 0) cur[i] = e; else cur.push(e);
    }
    o.reorg = cur.sort((a, b) => b.d.localeCompare(a.d));
  }
  if (aliases) o.aliases = [...new Set([...(o.aliases || []), ...aliases])];
  if (signals) { o.signals = { ...(o.signals || {}) }; for (const [k, v] of Object.entries(signals)) { if (v === null) delete o.signals[k]; else o.signals[k] = v; } }
  o.updatedAt = now;
}

// ── 미팅 ──
const known = orgByName();
// 표시(flags)는 '원문 잘림'·'내부용' 둘뿐 — 이름·날짜 확인, 추정 같은 메모는 앱에 적지 않고 사용자에게 대화로 알린다(사용자 요청 2026-12-24)
const FLAG_OK = /^(원문 잘림|내부용)/, MEMO = /이름 확인|날짜 확인|부서 확인|확인 필요|STT|추정\)|\(추정|동일인/;
const keepFlags = (label, L) => (L || []).filter((x) => FLAG_OK.test(x) || (warns.push(`${label}: 확인 메모 "${x}" 는 앱에 넣지 않음 — 사용자에게 대화로 알리기`), false));
const memoIn = (label, r, ks) => ks.forEach((k) => { if (typeof r[k] === 'string' && MEMO.test(r[k])) warns.push(`${label}: ${k} "${r[k].slice(0, 60)}" — 확인·추정 메모는 앱에 적지 않음(빼고 대화로 알리기)`); });
for (const p of patch.meetings || []) {
  if (!p.id) { errors.push(`미팅 id 없음: ${p.date} ${p.org}`); continue; }
  if ('flags' in p) p.flags = keepFlags(`미팅 ${p.id}`, p.flags);
  memoIn(`미팅 ${p.id}`, p, ['dept', 'attendees', 'nextAction']);
  let m = db.meetings.find((x) => x.id === p.id);
  if (!m) {
    const miss = M_FIELDS.filter((k) => !(k in p));
    if (miss.length) { errors.push(`미팅 ${p.id}: 필드 누락 ${miss.join(',')}`); continue; }
    m = { truncated: false, truncAt: '', createdAt: now };
    db.meetings.push(m); log.push(`미팅 추가 ${p.id}`);
  } else log.push(`미팅 수정 ${p.id}`);
  // 원문·표시용 필드만 바뀌면(raw 붙이기, 논의한 펀드 소급 등) 수정 시각을 그대로 둔다 → 앱에 '수정' 표시가 뜨지 않게
  const META = new Set(['id', 'raw', 'rawShared', 'legacyBody', 'funds']);
  const changed = Object.keys(p).some((k) => !META.has(k) && JSON.stringify(m[k]) !== JSON.stringify(p[k]));
  Object.assign(m, p, changed || !m.updatedAt ? { updatedAt: now } : {});
  if (!isDate(m.date)) errors.push(`미팅 ${m.id}: date "${m.date}"`);
  if (!CATS.includes(m.category)) errors.push(`미팅 ${m.id}: category "${m.category}"`);
  if (!TYPES.includes(m.orgType)) errors.push(`미팅 ${m.id}: orgType "${m.orgType}"`);
  const bad = (m.assets || []).filter((a) => !STRATS.includes(a));
  if (bad.length) errors.push(`미팅 ${m.id}: 전략 키 ${bad.join(',')}`);
  if ('funds' in p) { if (p.funds === null || (Array.isArray(p.funds) && !p.funds.length)) delete m.funds; else checkFunds(m); }
  // 전략 칸이 빈 LP 미팅은 전략 수요판·신호 갱신 후보에서 빠진다('데이터가 덜 새게' 21번) — 요약정리에 전략 말이 있으면 확인(scripts/strat.mjs)
  if (m.category === 'LP' && !(m.assets || []).length && ('body' in p || 'assets' in p)) {
    const h = stratHints(m.body);
    if (h.length) warns.push(`미팅 ${m.id}: 전략 칸(assets)이 비었는데 요약정리에 ${h.map((x) => `'${x.w}'(${x.k}?)`).join(', ')} — 의향·계획이면 assets 에 전략 키(수요판·신호 후보에 들어감), 설명·안 한다는 말뿐이면 그대로`);
  }
  // 기관명 정리·중복 확인은 이번 patch 가 기관명·날짜를 준 미팅만(원문만 붙일 때 기존 레코드를 바꾸지 않게)
  const touchesOrg = 'org' in p || 'date' in p, canon = known.get(m.org);
  if (touchesOrg && canon && canon.name !== m.org) { warns.push(`미팅 ${m.id}: 기관 "${m.org}" → 표준명 "${canon.name}"`); m.org = canon.name; }
  if (touchesOrg && m.category !== '내부' && !canon) warns.push(`미팅 ${m.id}: 기관 "${m.org}" 프로필 없음 → orgs 에 추가하거나 aliases 에 넣기`);
  const { nums, words } = 'body' in p ? unsupported(m) : { nums: [], words: [] };
  if (nums.length) (ALLOW_EDITS ? warns : errors).push(`미팅 ${m.id}: 요약정리에 원문(raw)에 없는 숫자 ${nums.join(', ')}`);
  if (words.length) warns.push(`미팅 ${m.id}: 요약정리에 원문에 없는 영문 ${words.slice(0, 8).join(', ')} — 표기 확인`);
  if (!m.raw && 'body' in p) warns.push(`미팅 ${m.id}: raw(원문) 없음 — 원문 메시지를 raw 에 그대로 넣어 두면 앱에서 "원문"으로 볼 수 있다`);
  const dup = touchesOrg ? db.meetings.filter((x) => x !== m && x.date === m.date && x.org === m.org) : [];
  if (dup.length) warns.push(`미팅 ${m.id}: 같은 날·같은 기관 기존 레코드 ${dup.map((x) => x.id).join(',')} — 중복인지 확인`);
}
db.meetings.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

// ── 인물 ──
// note 에서 화면에 이미 보이는 것은 뺀다(사용자 요청 2026-12-18: '중복되는 것들은 다 없애줘') —
// 부서·팀·직급만 되풀이한 조각('인프라 담당'·'기업1팀 팀장'·'부동산투자부장')과 메일 서명 변경 기록. app.js pNote 와 같은 규칙
const cleanNote = (p) => {
  const sq = (s) => String(s || '').replace(/\s+/g, '').toLowerCase(), cut = (x) => x.replace(/(팀|부|실)$/, '');
  const d = sq(p.dept), t = sq(p.team), ti = sq(p.title);
  const same = new Set([d, t, ti, d + ti, t + ti, d + t, cut(d) + ti, cut(t) + ti].filter(Boolean));
  return String(p.note || '').split(/\s+\/\s+/).filter((s) => s.trim() && !/^\d{4}-\d{2}-\d{2} 메일 서명:/.test(s.trim()) && !same.has(sq(s).replace(/담당$/, ''))).join(' / ');
};
for (const p of patch.people || []) {
  if (!p.name || !p.org) { errors.push(`인물 name·org 필요: ${JSON.stringify(p).slice(0, 80)}`); continue; }
  memoIn(`인물 ${p.org} ${p.name}`, p, ['dept', 'team', 'title', 'note']);
  const org = known.get(p.org)?.name || p.org;
  const id = p.id || 'p-' + createHash('sha1').update(`${org}|${p.name}`).digest('hex').slice(0, 10);
  let q = db.people.find((x) => x.id === id) || db.people.find((x) => x.org === org && x.name === p.name);
  // 기관 프로필 없는 기관의 인물은 기관 상세·조직도·참석자 연결에서 빠진다('데이터가 덜 새게' 21번 — GP·PA 쪽 사람이 LP 미팅에 나왔을 때 자주) — 새 인물은 막고, 있던 인물은 경고
  if (!known.has(org)) (q ? warns : errors).push(`인물 ${org} ${p.name}: 기관 "${org}" 프로필 없음 — 이번 patch orgs 에 기관도 넣거나(GP·PA 면 type "GP", basis "미팅노트에서 자동 생성된 기관 — 프로필 미작성") 기존 기관 이름·약칭으로`);
  if (!q) {
    q = { id, name: p.name, org, dept: '', team: '', role: '', title: '', ext: '', phone: '', mobile: '', email: '', note: '', lastSeen: '', source: '', createdAt: now };
    db.people.push(q); log.push(`인물 추가 ${org} ${p.name}`);
  } else log.push(`인물 수정 ${org} ${p.name}`);
  for (const f of ['dept', 'team', 'role', 'ext', 'phone', 'mobile', 'email']) if (p[f]) q[f] = p[f];
  // 재직 상태(2026-12-21 '데이터가 덜 새게' 20번, docs/CONVERT.md '인물'): '휴직'·'퇴사'·'이동', 빈칸 = 재직으로 돌림. statusAt = 알게 된 날(없으면 lastSeen)
  if ('status' in p) {
    if (p.status && !['휴직', '퇴사', '이동'].includes(p.status)) errors.push(`인물 ${org} ${p.name}: status "${p.status}" — 휴직·퇴사·이동 또는 빈칸("")만`);
    else if (p.status) { q.statusAt = p.statusAt || (q.status === p.status && q.statusAt) || p.lastSeen || ''; q.status = p.status; }
    else { delete q.status; delete q.statusAt; }
  } else if (q.status && p.lastSeen && p.lastSeen > (q.statusAt || '')) warns.push(`인물 ${org} ${p.name}: 앱에는 '${q.status}'(${q.statusAt || '날짜 없음'})인데 그 뒤 미팅(${p.lastSeen})에 나옴 — 돌아왔으면 status: "", 아니면 그대로`);
  // 같은 기관 안에서 같은 부서를 다르게 쓰지 않게(사용자 지적 2026-11-27: '대체투자부(기업)'·'대체투자부(기업금융)'이 조직도에 두 부서로 뜸).
  // 하위 담당·파트는 team 에. 괄호·공백만 다르거나 한쪽이 다른 쪽 + 꼬리말이면 경고
  if (p.dept) {
    // + 짧은 이름 뒤에 일반어·단위만 붙은 것('인프라' ↔ '인프라투자실' — scripts/dept.mjs, 메일 서명 반영과 같은 규칙)
    const near = (a, b) => deptNear(a, b) || a.startsWith(b + ' ') || b.startsWith(a + ' ') || a.startsWith(b + '(') || b.startsWith(a + '(');
    const others = [...new Set(db.people.filter((x) => x !== q && x.org === org && x.dept && x.dept !== q.dept).map((x) => x.dept))].filter((x) => near(x, q.dept));
    if (others.length) warns.push(`인물 ${org} ${p.name}: 부서 "${q.dept}" ↔ 기존 "${others.join('", "')}" — 같은 부서면 dept 는 기존 이름 그대로, 담당·파트는 team 에`);
  }
  if (p.title && (!q.title || (p.lastSeen || '') >= (q.lastSeen || ''))) q.title = p.title;
  if (p.note && !(q.note || '').includes(p.note)) q.note = ((q.note || '') + ' / ' + p.note).replace(/^ \/ /, '');
  q.note = cleanNote(q);
  if ((p.lastSeen || '') > (q.lastSeen || '')) q.lastSeen = p.lastSeen;
  if (p.source && !(q.source || '').includes(p.source)) q.source = ((q.source || '') + '; ' + p.source).replace(/^; /, '');
  q.updatedAt = now;
}

// ── 앱 정정 요청(그 밖에 ⑤ 2026-12-21, docs/CONVERT.md '앱 정정 요청') ──
// 앱 폼에서 바뀐 칸만 모은 것 — 준 값 그대로 넣는다(빈 글자 = 지우기). 고칠 수 있는 칸은 앱 FXF 와 같다
const FX_OK = {
  meeting: ['date', 'org', 'dept', 'orgType', 'category', 'attendees', 'assets', 'nextAction', 'kbAttendees', 'tags', 'flags', 'truncated'],
  org: ['type', 'aliases', 'summary', 'prefs', 'ticket', 'process', 'hr', 'signals'],
  person: ['name', 'title', 'org', 'dept', 'team', 'role', 'status', 'phone', 'ext', 'mobile', 'email', 'note'],
};
const FX_NO = { body: '요약정리(body)는 정정 요청으로 바꾸지 않음 — 원문(raw)과 대조해 meetings 로', raw: '원문(raw)은 고치지 않음', legacyBody: '예전 정리본은 고치지 않음', source: '출처는 정정 요청으로 바꾸지 않음', id: 'id 는 바꾸지 않음', funds: '논의한 펀드는 meetings 의 funds 로(원문 근거)' };
const FX_ARR = new Set(['assets', 'tags', 'flags', 'aliases']);
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const show = (v) => (v === undefined ? '(없음)' : JSON.stringify(v));
const fixNotes = [];
for (const [i, f] of (patch.fixes || []).entries()) {
  const at = `정정 ${i + 1}`;
  const e0 = errors.length;
  if (!f || !FX_OK[f.k]) { errors.push(`${at}: k 는 meeting·org·person — ${JSON.stringify(f).slice(0, 80)}`); continue; }
  const col = { meeting: 'meetings', org: 'orgs', person: 'people' }[f.k], r = db[col].find((x) => x.id === f.id);
  if (!r) { errors.push(`${at}: ${f.k} ${f.id} 없음(이미 지웠거나 id 가 바뀜)`); continue; }
  const label = f.k === 'meeting' ? `미팅 ${r.id}` : f.k === 'org' ? `기관 ${r.name}` : `인물 ${r.org} ${r.name}`;
  const set = f.set && typeof f.set === 'object' ? f.set : {};
  let changed = false;
  for (const [k, v0] of Object.entries(set)) {
    if (f.k === 'org' && k === 'name') { errors.push(`${label}: 기관 이름 바꾸기는 정정 요청으로 하지 않음 — scripts/org_rename.mjs 로(미팅·인물·대시보드 연결까지 같이)`); continue; }
    if (FX_NO[k]) { errors.push(`${label}: ${k} — ${FX_NO[k]}`); continue; }
    if (!FX_OK[f.k].includes(k)) { errors.push(`${label}: 정정 요청으로 고칠 수 없는 칸 "${k}" — ${FX_OK[f.k].join('·')} 만`); continue; }
    let v = v0;
    if (FX_ARR.has(k)) { if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) { errors.push(`${label}: ${k} 는 글자 목록`); continue; } v = [...new Set(v.map((x) => x.trim()).filter(Boolean))]; }
    else if (k === 'truncated') { if (typeof v !== 'boolean') { errors.push(`${label}: truncated 는 true·false`); continue; } }
    else if (k === 'signals') { if (!v || typeof v !== 'object' || Array.isArray(v)) { errors.push(`${label}: signals 는 {전략: {s,note,date} 또는 null}`); continue; } }
    else if (typeof v !== 'string') { errors.push(`${label}: ${k} 는 글자`); continue; }
    else v = v.trim();
    // 값 검사
    if (k === 'date' && !isDate(v)) { errors.push(`${label}: date "${v}" — YYYY-MM-DD`); continue; }
    if (k === 'category' && !CATS.includes(v)) { errors.push(`${label}: category "${v}" — ${CATS.join('·')}`); continue; }
    if ((k === 'orgType' || k === 'type') && !TYPES.includes(v)) { errors.push(`${label}: ${k} "${v}" — ${TYPES.join('·')}`); continue; }
    if (k === 'assets' && v.some((a) => !STRATS.includes(a))) { errors.push(`${label}: 전략 키 ${v.filter((a) => !STRATS.includes(a)).join(',')}`); continue; }
    if (k === 'status' && v && !['휴직', '퇴사', '이동'].includes(v)) { errors.push(`${label}: status "${v}" — 휴직·퇴사·이동 또는 빈칸("")만`); continue; }
    if (k === 'name' && !v) { errors.push(`${label}: 이름을 비울 수 없음`); continue; }
    if (k === 'org' && !v) { errors.push(`${label}: 기관을 비울 수 없음`); continue; }
    if (k === 'signals') {
      const bad = Object.entries(v).filter(([s, x]) => !STRATS.includes(s) || (x !== null && (!x || !STATES.includes(x.s) || (x.date && !isDate(x.date)))));
      if (bad.length) { errors.push(`${label}: 전략 시그널 ${bad.map(([s, x]) => `${s}=${JSON.stringify(x)}`).join(', ')} — 전략 키·상태(${STATES.join('·')})·날짜 확인`); continue; }
      const sg = { ...(r.signals || {}) };
      for (const [s, x] of Object.entries(v)) {
        if (x === null) { if (s in sg) { log.push(`정정 ${label}: 전략 시그널 ${s} 지움 (${show(sg[s])})`); delete sg[s]; changed = true; } continue; }
        const nx = { s: x.s, note: String(x.note || '').trim(), date: x.date || today };
        if (JSON.stringify(sg[s]) !== JSON.stringify(nx)) { log.push(`정정 ${label}: 전략 시그널 ${s} ${show(sg[s])} → ${show(nx)}`); sg[s] = nx; changed = true; }
      }
      r.signals = sg; continue;
    }
    if (f.k === 'meeting' && k === 'org') {   // 표준 기관명으로
      const canon = orgByName().get(v);
      if (canon && canon.name !== v) { warns.push(`${label}: 기관 "${v}" → 표준명 "${canon.name}"`); v = canon.name; }
      if (!canon && (set.category || r.category) !== '내부') warns.push(`${label}: 기관 "${v}" 프로필 없음 → orgs 에 추가하거나 aliases 에 넣기`);
    }
    if (f.k === 'person' && k === 'org') {
      const canon = orgByName().get(v);
      if (!canon) { errors.push(`${label}: 기관 "${v}" 프로필 없음 — 기존 기관 이름·약칭으로(또는 orgs 에 먼저 추가)`); continue; }
      v = canon.name;
    }
    const cur = r[k] === undefined ? (FX_ARR.has(k) ? [] : k === 'truncated' ? false : '') : r[k];
    if (JSON.stringify(cur) === JSON.stringify(v)) { log.push(`정정 ${label}: ${k} 이미 ${show(v)} — 그대로`); continue; }
    log.push(`정정 ${label}: ${k} ${show(cur)} → ${show(v)}`);
    if (f.k === 'person' && k === 'status') { if (v) { r.status = v; r.statusAt = today; } else { delete r.status; delete r.statusAt; } }
    else if (f.k === 'meeting' && k === 'truncated') { r.truncated = v; if (!v) { r.truncAt = ''; warns.push(`${label}: '원문 잘림'을 풀었음 — 보완한 원문(raw)·요약정리(body)를 meetings 로 같이 넣었는지 확인`); } }
    else r[k] = v;
    changed = true;
  }
  if (f.resolve !== undefined) {
    if (f.k !== 'meeting' || !Array.isArray(f.resolve)) errors.push(`${label}: resolve 는 미팅의 확인 표시(flags) 목록`);
    else for (const t of f.resolve) {
      const fl = r.flags || [];
      if (fl.includes(t)) { r.flags = fl.filter((x) => x !== t); log.push(`정정 ${label}: 확인 표시 "${t}" 지움(확인했음)`); changed = true; }
      else if (!('flags' in set)) warns.push(`${label}: 지울 확인 표시 "${t}" 가 없음(이미 지워졌는지 확인)`);
    }
  }
  if (f.k === 'person' && ('name' in set || 'org' in set)) {
    const dup = db.people.filter((x) => x !== r && x.org === r.org && x.name === r.name);
    if (dup.length) errors.push(`${label}: 같은 기관에 같은 이름 인물 ${dup.map((x) => x.id).join(',')} — 같은 사람이면 하나로 합치기(따로 처리)`);
  }
  if (f.note) fixNotes.push(`${label}: ${f.note}`);
  if (changed) r.updatedAt = now;
  else if (!f.note && errors.length === e0) log.push(`정정 ${label}: 바뀐 칸 없음`);
}
if ((patch.fixes || []).length) db.meetings.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

db.generatedAt = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');
log.forEach((l) => console.log('  ' + l));
warns.forEach((w) => console.log('경고  ' + w));
fixNotes.forEach((n) => console.log('확인  ' + n + '  ← 정정 요청 설명 — 반영하지 않음: 읽고 따로 처리(요약정리·원문은 원문과 대조)'));
if (errors.length) { errors.forEach((e) => console.error('오류  ' + e)); console.error('오류가 있어 저장하지 않았습니다.'); process.exit(1); }
console.log(`미팅 ${db.meetings.length} · 기관 ${db.orgs.length} · 인물 ${db.people.length} (${db.generatedAt})`);
if ((patch.meetings || []).some((p) => Array.isArray(p.funds) && p.funds.length) && !LU) console.log('알림  논의한 펀드(funds) 이름은 대조하지 않았습니다 — --lineup <SP>/lineup.json 을 주면 라인업 이름 그대로인지 봅니다');
if (DRY) console.log('(dry-run — 저장 안 함)');
else writeFileSync(resolve(dataPath), JSON.stringify(db, null, 1) + '\n');
