#!/usr/bin/env node
// 명함 → 인물·조직도(그 밖에 ⑤ 2026-12-21, 개선 점검 45번: 연락처가 비어 있는 사람이 많음 — 명함·주소록에서 가져오기). 순서·원칙은 docs/MAILSIG.md '명함 → 인물'.
// 명함 앱(리멤버 등)·휴대폰 주소록에서 내보낸 파일을 메일 서명과 같은 규칙(scripts/mailsig.mjs --card)으로 평문 DB(data.json)의 people 에 넣는다.
//
//   node scripts/cards.mjs <평문 data.json> <명함 파일…> [--date YYYY-MM-DD] [--org "앱 기관 이름"] [--dry-run] [--parse-only]
//
// 명함 파일(평문 — 스크래치패드에만, 저장소에 넣지 않음 · .gitignore·CI 가 *.csv·*.xlsx·*.vcf·cards*.json 을 막음):
//   .csv·.tsv(UTF-8·UTF-16·EUC-KR) / .xlsx(첫 시트) — 첫 줄 = 머리글. 이름·회사·부서·직책·휴대폰·전화·내선·이메일·등록일 칸(한글·영문·구글·아웃룩 머리글)
//   .vcf(vCard — 휴대폰 주소록·명함 앱 내보내기) — FN/N·ORG(회사;부서;팀)·TITLE·ROLE·TEL(CELL=휴대폰)·EMAIL·REV(날짜)
//   .json { "cards": [ { raw(명함 글자 그대로), name, orgText, org?, dept?, team?, title?, role?, phone?, ext?, mobile?, email?, date? } ] }
//         — 명함 사진을 옮겨 적은 것. 모든 값은 raw 에 글자 그대로 있어야 한다(지어내지 않게 — mailsig 가 대조)
// 날짜 = 명함 등록일(칸이 있으면) → --date → 오늘. 앱에 그 날짜보다 최근 정보(메일 서명·미팅)가 있는 사람은 빈 칸만 채운다.
// 앱에 없는 기관은 넣지 않고 알린다(--org 를 주면 모든 명함을 그 기관으로). --parse-only = 읽은 명함만 보여 주고 끝.
import { readFileSync, writeFileSync, unlinkSync } from 'node:fs';
import { resolve, dirname, extname, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const AV = process.argv.slice(2), val = (k) => (AV.includes(k) ? AV[AV.indexOf(k) + 1] : '');
const pos = AV.filter((a, i) => !a.startsWith('--') && !['--date', '--org'].includes(AV[i - 1]));
const [dataPath, ...files] = pos;
const DRY = AV.includes('--dry-run'), PARSE = AV.includes('--parse-only'), FORG = val('--org');
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const DDEF = val('--date') || TODAY;
if (!dataPath || !files.length || !isDate(DDEF)) { console.error('사용법: node scripts/cards.mjs <평문 data.json> <명함 파일…> [--date YYYY-MM-DD] [--org "앱 기관 이름"] [--dry-run] [--parse-only]'); process.exit(2); }
const warns = [];

// ── 글자 읽기: BOM → UTF-8(틀리면 EUC-KR) ──
function text(buf) {
  if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) return buf.subarray(3).toString('utf8');
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder('utf-16le').decode(buf.subarray(2));
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder('utf-16be').decode(buf.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('euc-kr').decode(buf); }
}
// ── CSV·TSV: 따옴표·줄바꿈 칸, 구분자는 머리글 줄에서 가장 많은 것 ──
function parseDelim(t) {
  const head = t.split(/\r?\n/, 1)[0], sep = ['\t', ',', ';'].map((c) => [c, head.split(c).length]).sort((a, b) => b[1] - a[1])[0][0];
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === '') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}
// ── 엑셀(.xlsx): 첫 시트를 글자 칸으로(openpyxl) ──
function parseXlsx(path) {
  const py = 'import sys,json,openpyxl,datetime\nwb=openpyxl.load_workbook(sys.argv[1],read_only=True,data_only=True)\nws=wb.worksheets[0]\n' +
    'f=lambda v:"" if v is None else (v.strftime("%Y-%m-%d") if isinstance(v,(datetime.date,datetime.datetime)) else (str(int(v)) if isinstance(v,float) and v.is_integer() else str(v)))\n' +
    'print(json.dumps([[f(v) for v in r] for r in ws.iter_rows(values_only=True)],ensure_ascii=False))';
  return JSON.parse(execFileSync('python3', ['-I', '-c', py, path], { maxBuffer: 64 << 20 }).toString()).filter((r) => r.some((x) => String(x).trim()));
}
// ── 머리글 → 칸 ──
const nk = (s) => String(s || '').toLowerCase().replace(/[\s_\-.()·:/]+/g, '');
const HDR = {
  name: ['이름', '성명', '성함', 'name', 'fullname', 'displayname', '표시이름'],
  family: ['성', 'lastname', 'familyname', 'surname'],
  given: ['firstname', 'givenname'],
  org: ['회사', '회사명', '회사이름', '소속', '소속기관', '기관', '기관명', '직장', 'company', 'companyname', 'organization', 'organisation', 'organizationname', 'organization1name', 'org'],
  dept: ['부서', '부서명', '소속부서', 'department', 'organization1department', 'dept'],
  team: ['팀', '팀명', 'team'],
  title: ['직책', '직급', '직위', '직함', 'title', 'jobtitle', 'organization1title', 'position'],
  role: ['역할', 'role'],
  mobile: ['휴대폰', '휴대전화', '휴대폰번호', '휴대전화번호', '핸드폰', '핸드폰번호', '모바일', 'mobile', 'mobilephone', 'cell', 'cellphone', 'handphone'],
  phone: ['전화', '전화번호', '회사전화', '회사전화번호', '직장전화', '사무실', '사무실전화', '직통', '직통번호', '직통전화', '대표전화', 'tel', 'telephone', 'phone', 'workphone', 'businessphone', 'officephone', 'phonenumber', 'companyphone', 'companymainphone'],
  ext: ['내선', '내선번호', 'extension', 'ext'],
  email: ['이메일', '이메일주소', '메일', '메일주소', '전자우편', 'email', 'emailaddress', 'email1value', 'emailaddress1'],
  date: ['등록일', '등록일자', '명함등록일', '교환일', '받은날', '받은날짜', '날짜', 'date', 'created', 'createdat'],
};
const KEY = new Map(); for (const [k, a] of Object.entries(HDR)) for (const h of a) KEY.set(nk(h), k);
function rowsToCards(rows, src) {
  const [h, ...body] = rows, H = h.map((x) => nk(x)), col = {};
  H.forEach((x, i) => { const k = KEY.get(x); if (k && !(k in col)) col[k] = i; });
  if (col.name === undefined && col.family !== undefined && H.includes(nk('이름'))) col.given = H.indexOf(nk('이름'));   // '성'+'이름' 두 칸
  const telCols = H.map((x, i) => [x.match(/^phone(\d+)value$/), i]).filter((y) => y[0]).map(([m, i]) => ({ i, t: H.indexOf(`phone${m[1]}type`) }));   // 구글 'Phone 1 - Type/Value'
  const mailCols = H.map((x, i) => (/^email\d+value$/.test(x) ? i : -1)).filter((i) => i >= 0);
  if (col.name === undefined && col.family === undefined && col.given === undefined) { warns.push(`${src}: 이름 칸을 못 찾음(머리글: ${h.join(', ')})`); return []; }
  return body.map((r, n) => {
    const g = (k) => (col[k] === undefined ? '' : String(r[col[k]] ?? '').trim());
    const fam = g('family'), giv = g('given');
    const c = { src: `${src} ${n + 2}행`, name: g('name') || (/[가-힣]/.test(fam + giv) ? fam + giv : [giv, fam].filter(Boolean).join(' ')),
      orgText: g('org'), dept: g('dept'), team: g('team'), title: g('title'), role: g('role'), mobile: g('mobile'), phone: g('phone'), ext: g('ext'), email: g('email'), date: g('date') };
    for (const { i, t } of telCols) { const v = String(r[i] ?? '').trim(), ty = String(r[t] ?? '').toLowerCase(); if (!v || /fax|팩스/.test(ty)) continue;
      if (/mobile|cell|휴대/.test(ty)) c.mobile = c.mobile || v; else c.phone = c.phone || v; }
    if (!c.email) for (const i of mailCols) if (String(r[i] ?? '').trim()) { c.email = String(r[i]).trim(); break; }
    c.raw = h.map((x, i) => (String(r[i] ?? '').trim() ? `${x}: ${String(r[i]).trim()}` : '')).filter(Boolean).join('\n');
    return c;
  });
}
// ── vCard ──
function qp(s, cs) {
  const b = []; for (let i = 0; i < s.length; i++) { if (s[i] === '=' && /^[0-9A-F]{2}$/i.test(s.slice(i + 1, i + 3))) { b.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2; } else b.push(...Buffer.from(s[i], 'utf8')); }
  return new TextDecoder(/euc|ks_c|cp949/i.test(cs || '') ? 'euc-kr' : 'utf-8').decode(Uint8Array.from(b));
}
function parseVcf(t, src) {
  const L = [], raw = t.split(/\r?\n/);
  for (let i = 0; i < raw.length; i++) {
    let l = raw[i];
    if (/ENCODING=QUOTED-PRINTABLE/i.test(l)) while (l.endsWith('=') && i + 1 < raw.length) l = l.slice(0, -1) + raw[++i];   // QP 줄 이음
    if (/^[ \t]/.test(l) && L.length) L[L.length - 1] += l.slice(1); else L.push(l);   // 접힌 줄 펴기
  }
  const cards = []; let c = null, n = 0;
  const un = (v) => v.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1');
  for (const l of L) {
    if (/^BEGIN:VCARD/i.test(l)) { c = { src: `${src} ${++n}번째`, name: '', orgText: '', dept: '', team: '', title: '', role: '', mobile: '', phone: '', ext: '', email: '', date: '', lines: [] }; continue; }
    if (!c) continue;
    if (/^END:VCARD/i.test(l)) { c.raw = c.lines.join('\n'); delete c.lines; cards.push(c); c = null; continue; }
    const m = l.match(/^(?:[\w-]+\.)?([A-Za-z-]+)((?:;[^:]*)?):(.*)$/); if (!m) continue;
    const [, K0, P, V0] = m, K = K0.toUpperCase(), cs = (P.match(/CHARSET=([^;:]+)/i) || [])[1];
    let v = /ENCODING=QUOTED-PRINTABLE/i.test(P) ? qp(V0, cs) : V0;
    const parts = v.split(/(?<!\\);/).map((x) => un(x).trim());
    v = un(v).trim();
    if (K === 'FN') c.name = v;
    else if (K === 'N' && !c.name) c.name = /[가-힣]/.test(parts.join('')) ? (parts[0] || '') + (parts[1] || '') : [parts[1], parts[0]].filter(Boolean).join(' ');
    else if (K === 'ORG') { c.orgText = parts[0] || ''; c.dept = parts[1] || ''; c.team = parts[2] || ''; }
    else if (K === 'TITLE') c.title = v;
    else if (K === 'ROLE') c.role = v;
    else if (K === 'TEL') { if (/FAX/i.test(P)) continue; if (/CELL|MOBILE|IPHONE/i.test(P)) c.mobile = c.mobile || v; else c.phone = c.phone || v; }
    else if (K === 'EMAIL') c.email = c.email || v.replace(/^mailto:/i, '');
    else if (K === 'REV') c.date = v;
    else if (!['VERSION', 'PRODID', 'UID', 'PHOTO', 'LOGO', 'X-ABUID', 'CATEGORIES'].includes(K) && !K.startsWith('X-')) { /* 주소·메모 등은 raw 에만 */ }
    if (!['VERSION', 'PRODID', 'UID', 'PHOTO', 'LOGO', 'REV'].includes(K) && !K.startsWith('X-')) c.lines.push(`${K}: ${parts.filter(Boolean).join(' ')}`);
  }
  return cards;
}
// ── 칸 다듬기 ──
const RANKS = new Set(['사원', '주임', '대리', '과장', '차장', '부장', '이사', '상무', '전무', '부사장', '사장', '회장', '수석', '책임', '선임', '전임', '연구원', '선임연구원', '책임연구원', '수석연구원', '연구위원', '위원', '매니저', '시니어매니저', '상무보', '이사대우', '부부장', '부장대우', '차장대우', '과장대우', '계장', '주무관', '사무관', '서기관', 'Analyst', 'Associate', 'VP', 'Vice President', 'Director', 'Managing Director', 'MD', 'Principal', 'Partner']);
const ROLE = /^(팀장|본부장|실장|부서장|단장|센터장|부문장|그룹장|파트장|지점장|이사장|원장|처장|국장|대표|대표이사|CIO|CEO|CFO|COO|CRO|CRMO)$/i;
function splitTitle(t) {   // '부장/팀장'·'팀장(부장)'·'부장 겸 팀장' → 직급 + 직책
  const k = String(t || '').split(/\s*(?:\/|,|·|겸|\(|\)|\|)\s*/).map((x) => x.trim()).filter(Boolean);
  if (k.length === 2) { const r = k.filter((x) => ROLE.test(x)), o = k.filter((x) => !ROLE.test(x)); if (r.length === 1 && o.length === 1) return { title: o[0], role: r[0] }; }
  return { title: String(t || '').trim(), role: '' };
}
function splitDept(d) {   // '대체투자본부 인프라투자팀' → 부서 + 팀(조직도 규칙: 본부·부·실 → dept, 팀·파트·데스크 → team)
  const k = String(d || '').trim().split(/\s*(?:>|\/|\s)\s*/).filter(Boolean);
  if (k.length >= 2 && /(팀|파트|데스크|셀)$/.test(k[k.length - 1]) && /(본부|부|실|센터|단|그룹|부문|사업부)$/.test(k[k.length - 2])) return { dept: k.slice(0, -1).join(' '), team: k[k.length - 1] };   // 영문('Investment Team')은 나누지 않음
  return { dept: String(d || '').trim(), team: '' };
}
function tel(s) {   // 숫자만 보고 국내 번호는 하이픈 꼴, 해외 번호는 그대로. '내선 123'·'ext.123' 은 내선으로
  let v = String(s || '').trim(); if (!v) return { v: '', ext: '' };
  let ext = ''; const em = v.match(/(?:내선|ext\.?|x)\s*[:.]?\s*(\d{2,6})\s*\)?$/i); if (em) { ext = em[1]; v = v.slice(0, em.index).replace(/[\s(]+$/, ''); }
  const plus = v.trim().startsWith('+'); let d = v.replace(/\D/g, '');
  if (plus && !d.startsWith('82')) return { v: v.trim(), ext };
  if (d.startsWith('82') && (plus || d.length >= 11)) d = '0' + d.slice(2).replace(/^0/, '');
  const f = /^01\d{8,9}$/.test(d) ? d.replace(/^(01\d)(\d{3,4})(\d{4})$/, '$1-$2-$3')
    : /^02\d{7,8}$/.test(d) ? d.replace(/^(02)(\d{3,4})(\d{4})$/, '$1-$2-$3')
    : /^0\d{2}\d{7,8}$/.test(d) ? d.replace(/^(0\d{2})(\d{3,4})(\d{4})$/, '$1-$2-$3')
    : /^1[5-9]\d{6}$/.test(d) ? d.replace(/^(\d{4})(\d{4})$/, '$1-$2') : v.trim();
  return { v: f, ext };
}
function day(s, src) {
  const t = String(s || '').trim(); if (!t) return DDEF;
  const m = t.match(/^(\d{4})[-./년\s]*(\d{1,2})[-./월\s]*(\d{1,2})/) || t.match(/^(\d{4})(\d{2})(\d{2})/);
  const d = m ? `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}` : '';
  if (!isDate(d) || d > TODAY) { warns.push(`${src}: 날짜 "${t}" 를 못 읽음 → ${DDEF}`); return DDEF; }
  return d;
}

// ── 읽기 ──
let cards = [];
for (const f of files) {
  const ext = extname(f).toLowerCase(), name = f.split(/[\\/]/).pop();
  if (ext === '.json') {
    const j = JSON.parse(text(readFileSync(resolve(f))));
    (j.cards || []).forEach((c, i) => cards.push({ src: `${name} ${i + 1}번째`, ...c, given: true }));
  } else if (ext === '.vcf' || ext === '.vcard') cards.push(...parseVcf(text(readFileSync(resolve(f))), name));
  else if (ext === '.xlsx' || ext === '.xlsm') cards.push(...rowsToCards(parseXlsx(resolve(f)), name));
  else if (['.csv', '.tsv', '.txt'].includes(ext)) cards.push(...rowsToCards(parseDelim(text(readFileSync(resolve(f)))), name));
  else { console.error(`모르는 파일 형식: ${f} — .csv·.tsv·.xlsx·.vcf·.json`); process.exit(2); }
}
const mails = [], skip = [];
for (const [i, c] of cards.entries()) {
  const nm = String(c.name || '').trim();
  if (!nm) { skip.push(`${c.src}: 이름 없음`); continue; }
  const s = { raw: c.raw || '', name: /[가-힣]/.test(nm) ? nm.replace(/\s+/g, '') : nm.replace(/\s+/g, ' '), orgText: String(c.orgText || '').trim() };
  if (c.given) {   // 옮겨 적은 명함(JSON): 준 칸 그대로(raw 대조는 mailsig)
    for (const k of ['org', 'dept', 'team', 'title', 'role', 'phone', 'ext', 'mobile', 'email', 'en']) if (c[k]) s[k] = String(c[k]).trim();
    if (!s.raw) { skip.push(`${c.src}: raw(명함 글자 그대로) 없음`); continue; }
  } else {
    const dt = c.team ? { dept: String(c.dept || '').trim(), team: String(c.team).trim() } : splitDept(c.dept);
    const tt = c.role ? { title: String(c.title || '').trim(), role: String(c.role).trim() } : splitTitle(c.title);
    const mo = tel(c.mobile), ph = tel(c.phone);
    Object.assign(s, { dept: dt.dept, team: dt.team, title: tt.title, role: tt.role, mobile: mo.v, phone: ph.v, ext: String(c.ext || '').trim() || ph.ext || mo.ext,
      email: String(c.email || '').split(/[;,\s]+/).find((x) => x.includes('@')) || '' });
    if (s.mobile && !/^01\d-/.test(s.mobile) && !s.phone) { s.phone = s.mobile; s.mobile = ''; }   // 휴대폰 칸에 사무실 번호
    for (const k of Object.keys(s)) if (s[k] === '') delete s[k];
    if (!s.raw) s.raw = [s.name, s.orgText, s.dept, s.team, s.title, s.role, s.mobile, s.phone, s.ext, s.email].filter(Boolean).join(' / ');
  }
  if (FORG) s.org = FORG;
  if (!s.orgText && !s.org && !s.email) { skip.push(`${c.src} ${s.name}: 회사·메일 주소가 없어 기관을 정할 수 없음`); continue; }
  mails.push({ id: `card-${i + 1}`, date: day(c.date, c.src), from: s.email || '', subject: `명함 ${c.src}`, sigs: [s] });
}
console.log(`명함 ${cards.length}장 읽음 · 넣을 것 ${mails.length} · 건너뜀 ${skip.length}`);
skip.forEach((x) => console.log('건너뜀  ' + x));
warns.forEach((x) => console.log('경고  ' + x));
if (PARSE) { console.log(JSON.stringify({ mails }, null, 1)); process.exit(0); }
if (!mails.length) process.exit(0);
// mailsig --card 로(같은 규칙: 값 대조·기관 찾기·부서 표기 맞춤·이동·승진). 임시 파일은 data.json 옆(스크래치패드)에 두고 지운다
const tmp = join(dirname(resolve(dataPath)), `.cards-sig-${process.pid}.json`);
writeFileSync(tmp, JSON.stringify({ mails }));
let code = 0;
try { execFileSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), 'mailsig.mjs'), resolve(dataPath), tmp, '--card'].concat(DRY ? ['--dry-run'] : []), { stdio: 'inherit' }); }
catch (e) { code = e.status || 1; }
finally { try { unlinkSync(tmp); } catch (e) {} }
process.exit(code);
