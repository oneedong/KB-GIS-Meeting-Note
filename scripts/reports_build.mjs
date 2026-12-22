#!/usr/bin/env node
// 운용보고서 탭 데이터 만들기 — 펀드별 정리(JSON)를 검사·정리해 앱이 읽는 reports.json 으로 묶는다.
//   node scripts/reports_build.mjs <SP>/reports.src.json <SP>/reports.json
//   node scripts/reports_build.mjs <SP>/reports-src/ <SP>/reports.json      (폴더면 그 안의 *.json 하나하나가 펀드 1개, _head.json 은 머리)
// 그다음: node scripts/vault.mjs encrypt <SP>/reports.json reports.enc.json --salt-from data.enc.json
// 형식·작성 원칙은 docs/REPORTS.md. 평문(src·reports.json·운용보고서 PDF)은 스크래치패드에만 둔다.
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, basename } from 'node:path';

const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('사용법: node scripts/reports_build.mjs <src.json|폴더> <reports.json>'); process.exit(2); }

let head = {}, funds = [];
const p = resolve(src);
if (statSync(p).isDirectory()) {
  // _head.json = 머리(제목·추이 요약 trendSummary), 그 밖의 *.json 하나하나가 펀드
  const fs = readdirSync(p).filter((f) => f.endsWith('.json')).sort();
  if (fs.includes('_head.json')) head = JSON.parse(readFileSync(join(p, '_head.json'), 'utf8'));
  funds = fs.filter((f) => !f.startsWith('_')).map((f) => ({ id: basename(f, '.json'), ...JSON.parse(readFileSync(join(p, f), 'utf8')) }));
} else {
  const j = JSON.parse(readFileSync(p, 'utf8'));
  if (Array.isArray(j)) funds = j; else { ({ funds = [], ...head } = j); }
}

const LV = ['high', 'mid', 'low'], TR = ['악화', '신규', '유지', '개선', '비교불가'], HL = ['ok', 'watch', 'concern'], TDIR = ['악화', '혼조', '유지', '개선', '신규', '비교불가'],
  AREA = ['유럽', '북미', '아시아', '중남미', '중동'], LKIND = ['자산', '본사', '사업지역', '포트폴리오'];
const CATS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
const errs = [], warns = [];
const arr = (x) => (Array.isArray(x) ? x : []);
const str = (x) => (x == null ? null : String(x).trim() || null);
const ids = new Set();

const clean = funds.map((f, i) => {
  const at = `${f.short || f.id || '#' + (i + 1)}`;
  const e = (m) => errs.push(`${at}: ${m}`), w = (m) => warns.push(`${at}: ${m}`);
  if (!f.id || !/^[a-z0-9][a-z0-9-]*$/.test(f.id)) e(`id 는 영문 소문자·숫자·- 로 (지금 '${f.id ?? ''}')`);
  if (ids.has(f.id)) e(`id 가 겹칩니다 (${f.id})`); ids.add(f.id);
  for (const k of ['short', 'manager', 'fundName', 'period']) if (!str(f[k])) e(`${k} 가 비었습니다`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(f.asOf || '')) e(`asOf 는 YYYY-MM-DD (지금 '${f.asOf ?? ''}')`);
  if (!['feeder', 'multi'].includes(f.structure)) e(`structure 는 feeder 또는 multi`);
  const o = {
    id: f.id, order: Number.isFinite(+f.order) ? +f.order : i + 1, short: str(f.short), manager: str(f.manager), underlying: str(f.underlying),
    fundName: str(f.fundName), structure: f.structure, asOf: f.asOf, period: str(f.period), asOfNote: str(f.asOfNote),
    fileName: str(f.fileName), updatedAt: str(f.updatedAt || f.addedAt) ? String(f.updatedAt || f.addedAt).slice(0, 10) : null,
  };
  CATS.forEach((c) => { const g = f[c] && typeof f[c] === 'object' ? f[c] : {}; o[c] = Object.fromEntries(Object.entries(g).map(([k, v]) => [k, str(v)])); if (!f[c]) w(`${c} 항목이 없습니다`); });
  o.holdings = arr(f.holdings).map((h, j) => {
    if (!str(h.name)) e(`holdings[${j}] name 이 비었습니다`);
    if (!HL.includes(h.level)) e(`holdings[${j}] level 은 ${HL.join('|')} (지금 '${h.level}')`);
    return { name: str(h.name), type: str(h.type), size: str(h.size), terms: str(h.terms), asOf: str(h.asOf), level: h.level, status: str(h.status) };
  });
  // 출처(선택): src 자료 이름·쪽, asOf 그 자료의 기준일, pub 공개 여부(true = SEC 제출 서류 등 누구나, false = 투자자 한정) — 없으면 화면이 같은 이름 이슈자산의 cls 로 채운다
  const srcOf = (n, k) => {
    if (str(n.asOf) && !/^\d{4}-\d{2}-\d{2}$/.test(str(n.asOf))) e(`${k} '${n.name}' asOf 는 YYYY-MM-DD (지금 '${n.asOf}')`);
    if (n.pub != null && typeof n.pub !== 'boolean') e(`${k} '${n.name}' pub 은 true 또는 false (지금 '${n.pub}')`);
    if ((str(n.asOf) || n.pub != null) && !str(n.src)) w(`${k} '${n.name}' 에 asOf·pub 만 있고 src(자료 이름)가 없습니다`);
    return { ...(str(n.src) ? { src: str(n.src) } : {}), ...(str(n.asOf) ? { asOf: str(n.asOf) } : {}), ...(typeof n.pub === 'boolean' ? { pub: n.pub } : {}) };
  };
  o.nonaccrual = arr(f.nonaccrual).map((n) => ({ name: str(n.name), ind: str(n.ind), principal: str(n.principal), fv: str(n.fv), pct: str(n.pct), note: str(n.note), ...srcOf(n, 'nonaccrual') }));
  o.watchlist = arr(f.watchlist).map((x) => ({ name: str(x.name), ind: str(x.ind), principal: str(x.principal), pct: str(x.pct), rating: x.rating == null || x.rating === '' ? null : Number(x.rating), tag: str(x.tag), ...srcOf(x, 'watchlist') }));
  o.issues = arr(f.issues).map((x, j) => {
    if (!str(x.asset)) e(`issues[${j}] asset 이 비었습니다`);
    if (!LV.includes(x.level)) e(`issues[${j}] level 은 ${LV.join('|')} (지금 '${x.level}')`);
    const trend = x.trend || '비교불가';
    if (!TR.includes(trend)) e(`issues[${j}] trend 는 ${TR.join('|')} (지금 '${x.trend}')`);
    if (!str(x.summary)) w(`이슈자산 '${x.asset}' 요약(summary)이 없습니다`);
    // cls = 운용사 분류(있어야 '이슈자산'으로 셈) · noCls = 분류가 없는 까닭(없으면 '그 외 모니터링'으로 접힘) — docs/REPORTS.md '이슈자산 기준'
    let cls = null;
    if (x.cls != null) {
      if (typeof x.cls !== 'object' || Array.isArray(x.cls)) e(`issues[${j}] cls 는 { t, who, asOf, src }`);
      else { cls = { t: str(x.cls.t), who: str(x.cls.who), asOf: str(x.cls.asOf), src: str(x.cls.src) };
        for (const k of ['t', 'who', 'src']) if (!cls[k]) e(`이슈자산 '${x.asset}' cls.${k}(${{ t: '분류', who: '분류한 운용사', src: '근거 자료' }[k]})가 비었습니다`); }
      if (str(x.noCls)) e(`이슈자산 '${x.asset}' 에 cls 와 noCls 가 함께 있습니다`);
    } else if (!str(x.noCls)) w(`'${x.asset}' 운용사 분류(cls)가 없어 '그 외 모니터링'으로 갑니다 — 까닭(noCls)을 적어 주세요`);
    // loc = 소재지 { a 권역, c 국가, r 지역(모르면 빈칸), k 기준, src 근거 } — docs/REPORTS.md '이슈자산 소재지'
    let loc = null;
    if (x.loc != null) {
      if (typeof x.loc !== 'object' || Array.isArray(x.loc)) e(`issues[${j}] loc 는 { a, c, r, k, src }`);
      else { loc = { a: str(x.loc.a), c: str(x.loc.c), r: str(x.loc.r), k: str(x.loc.k), src: str(x.loc.src) };
        if (!AREA.includes(loc.a)) e(`이슈자산 '${x.asset}' loc.a(권역)는 ${AREA.join('|')} (지금 '${loc.a || ''}')`);
        if (!LKIND.includes(loc.k)) e(`이슈자산 '${x.asset}' loc.k(기준)는 ${LKIND.join('|')} (지금 '${loc.k || ''}')`);
        for (const k of ['c', 'src']) if (!loc[k]) e(`이슈자산 '${x.asset}' loc.${k}(${{ c: '국가', src: '근거 자료' }[k]})가 비었습니다`); }
    } else w(`이슈자산 '${x.asset}' 소재지(loc)가 없습니다 — 화면에 '소재지 미기재'`);
    // news = 보도 참고 { t 한 줄, x 확인 내용(자산 일치 근거·보도에 없는 것), src: [{ t 매체, date, url }] } — docs/REPORTS.md '보도 참고'
    let news = null;
    if (x.news != null) {
      news = { t: str(x.news.t), x: str(x.news.x), src: (Array.isArray(x.news.src) ? x.news.src : []).map((s) => ({ t: str(s && s.t), date: str(s && s.date), url: str(s && s.url) })) };
      for (const k of ['t', 'x']) if (!news[k]) e(`이슈자산 '${x.asset}' news.${k}(${{ t: '참고 한 줄', x: '자산이 같다는 근거' }[k]})가 비었습니다`);
      if (!news.src.length || news.src.some((s) => !s.t || !/^\d{4}-\d{2}-\d{2}$/.test(s.date || '') || !/^https:\/\//.test(s.url || ''))) e(`이슈자산 '${x.asset}' news.src 는 [{ t 매체, date YYYY-MM-DD, url https:// }] 하나 이상`);
    }
    return { asset: str(x.asset), type: arr(x.type).map(str).filter(Boolean), level: x.level, trend, exposure: str(x.exposure), asOf: str(x.asOf),
      summary: str(x.summary), metrics: arr(x.metrics).map(str).filter(Boolean), history: arr(x.history).filter((hh) => hh && (hh.d || hh.t)).map((hh) => ({ d: str(hh.d), t: str(hh.t) })),
      gp: str(x.gp), question: str(x.question), related: str(x.related), ...(loc ? { loc } : {}), ...(news ? { news } : {}), ...(cls ? { cls } : {}), ...(str(x.noCls) ? { noCls: str(x.noCls) } : {}) };
  });
  o.flags = arr(f.flags).map((x, j) => {
    if (!LV.includes(x.level)) e(`flags[${j}] level 은 ${LV.join('|')}`);
    if (!str(x.title)) e(`flags[${j}] title 이 비었습니다`);
    return { level: x.level, title: str(x.title), target: str(x.target), detail: str(x.detail), response: str(x.response), question: str(x.question) };
  });
  for (const k of ['gaps', 'checks', 'derived']) o[k] = arr(f[k]).map(str).filter(Boolean);
  // 보유 기관 맞춤 보정(그 밖에 ③ — docs/REPORTS.md '보유 기관'): ab = 대시보드 약정내역 약칭(보고서 표기와 달라 안 맞을 때), vi = '국내재간접 운용사' 칸 표기(manager 와 다를 때)
  if (f.hold != null) {
    if (typeof f.hold !== 'object' || Array.isArray(f.hold)) e('hold 는 { ab: [..], vi: [..] }');
    else {
      const ab = arr(f.hold.ab).map(str).filter(Boolean), vi = arr(f.hold.vi).map(str).filter(Boolean);
      Object.keys(f.hold).filter((k) => k !== 'ab' && k !== 'vi').forEach((k) => e(`hold.${k} 는 쓰지 않습니다(ab·vi 만)`));
      if (ab.length || vi.length) o.hold = { ...(ab.length ? { ab } : {}), ...(vi.length ? { vi } : {}) };
    }
  }
  // 지난 확인 요청 중 이번 보고서에서 풀린 것 — '확인 요청' 보기의 '지난 요청 중 해소'(t = 요청 글, by = 풀린 보고서 분기, note = 한 줄)
  const rs = arr(f.resolved).map((x, j) => {
    const t = str(typeof x === 'string' ? x : x && x.t);
    if (!t) { e(`resolved[${j}] t(요청 글)가 비었습니다`); return null; }
    return typeof x === 'string' ? { t } : { t, by: str(x.by), note: str(x.note) };
  }).filter(Boolean);
  if (rs.length) o.resolved = rs;
  // 변동 추이: q[] = 분기별 수치(보고서 그대로 — 숫자 칸은 숫자, 그 밖은 글자), cols = 펀드 한 장 표의 칸 [키, 이름, 단위]
  if (f.trend && typeof f.trend === 'object') {
    const t = f.trend, dir = t.dir || '비교불가';
    if (!TDIR.includes(dir)) e(`trend.dir 은 ${TDIR.join('|')} (지금 '${t.dir}')`);
    const cols = arr(t.cols).filter((c) => Array.isArray(c) && str(c[0])).map((c) => [str(c[0]), str(c[1]) || str(c[0]), str(c[2]) || '']);
    const q = arr(t.q).map((r, j) => {
      if (!str(r && r.q)) { e(`trend.q[${j}] q(분기 이름)가 비었습니다`); return null; }
      const o2 = { q: str(r.q), d: str(r.d), off: str(r.off), ev: str(r.ev) };
      for (const [k, v] of Object.entries(r)) if (!(k in o2) && v != null && v !== '') {
        if (typeof v === 'number') { if (!Number.isFinite(v)) e(`trend.q[${j}].${k} 숫자가 아닙니다`); o2[k] = v; } else o2[k] = str(v);
      }
      return o2;
    }).filter(Boolean);
    if (!q.length) w('trend.q 가 비었습니다');
    for (const c of cols) if (!q.some((r) => r[c[0]] != null)) w(`trend 칸 '${c[0]}' 값이 하나도 없습니다`);
    const kb = t.kb && typeof t.kb === 'object' ? Object.fromEntries(Object.entries(t.kb).map(([k, v]) => [k, typeof v === 'number' ? v : str(v)])) : null;
    o.trend = { dir, note: str(t.note), points: arr(t.points).map(str).filter(Boolean), cols, q, kb };
  } else w('변동 추이(trend)가 없습니다');
  // 직전 분기 비교(선택): { a, b(분기 이름), aD, bD, lead, groups[{ t, rows[{ k 항목, a, b, c 변화, n 해석·출처, tone better|worse|flat }] }], points[] }
  if (f.qcmp && typeof f.qcmp === 'object') {
    const c = f.qcmp;
    if (!str(c.a) || !str(c.b)) e('qcmp.a·b(비교 분기 이름)가 비었습니다');
    const groups = arr(c.groups).map((g, j) => ({ t: str(g && g.t) || `묶음 ${j + 1}`, rows: arr(g && g.rows).filter((r) => r && str(r.k)).map((r) => {
      const tone = r.tone || 'flat'; if (!['better', 'worse', 'flat'].includes(tone)) e(`qcmp '${r.k}' tone 은 better|worse|flat`);
      return { k: str(r.k), a: str(r.a), b: str(r.b), c: str(r.c), n: str(r.n), tone }; }) })).filter((g) => g.rows.length);
    if (!groups.length) w('qcmp 에 줄이 없습니다');
    o.qcmp = { a: str(c.a), b: str(c.b), aD: str(c.aD), bD: str(c.bD), lead: str(c.lead), groups, points: arr(c.points).map(str).filter(Boolean) };
  }
  // 심사부 Q&A(선택): { title, date(정리한 날), asOf(근거 보고서 기준일), lead, items[{ q 질문, s 한 줄 답, ans 답, why, mean 질문 뜻, ev[{ d 분기·문서, t 요약 }], unk 보고서에 없는 것, ask 물어볼 문구 }], notes[], terms[{ k, v }], src }
  if (f.qa != null) {
    const c = f.qa;
    if (typeof c !== 'object' || Array.isArray(c)) e('qa 는 { title, date, asOf, items: [..] }');
    else {
      for (const k of ['date', 'asOf']) if (str(c[k]) && !/^\d{4}-\d{2}-\d{2}$/.test(c[k])) e(`qa.${k} 는 YYYY-MM-DD`);
      const items = arr(c.items).map((x, j) => {
        for (const k of ['q', 's']) if (!str(x && x[k])) e(`qa.items[${j}] ${k}(${k === 'q' ? '질문' : '한 줄 답'})가 비었습니다`);
        return { q: str(x && x.q), s: str(x && x.s), ans: str(x && x.ans), why: str(x && x.why), mean: str(x && x.mean),
          ev: arr(x && x.ev).filter((v) => v && str(v.t)).map((v) => ({ d: str(v.d), t: str(v.t) })), unk: str(x && x.unk), ask: str(x && x.ask) };
      });
      if (!items.length) e('qa.items 가 비었습니다');
      o.qa = { title: str(c.title) || '심사부 Q&A', date: str(c.date), asOf: str(c.asOf), lead: str(c.lead), items, notes: arr(c.notes).map(str).filter(Boolean),
        terms: arr(c.terms).filter((t) => t && str(t.k) && str(t.v)).map((t) => ({ k: str(t.k), v: str(t.v) })), src: str(c.src) };
    }
  }
  return o;
}).sort((a, b) => a.order - b.order);

// 화면에 'undefined'·'NaN' 이 찍히지 않게
const txt = JSON.stringify(clean);
if (/\bundefined\b|\bNaN\b/.test(txt)) errs.push("'undefined' 또는 'NaN' 글자가 들어 있습니다");
if (!clean.length) errs.push('펀드가 하나도 없습니다');

warns.forEach((m) => console.warn('경고  ' + m));
if (errs.length) { errs.forEach((m) => console.error('오류  ' + m)); process.exit(1); }

const kst = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const data = {
  kind: 'reports', title: head.title || '운용보고서', generatedAt: head.generatedAt || kst,
  notice: head.notice || '내부용 — 운용보고서·GP 자료를 LP 관점으로 요약한 것입니다. 외부 배포 금지.',
  ...(head.trendSummary && typeof head.trendSummary === 'object' ? { trendSummary: { asOf: str(head.trendSummary.asOf), lead: str(head.trendSummary.lead),
    points: arr(head.trendSummary.points).map(str).filter(Boolean), missing: arr(head.trendSummary.missing).map(str).filter(Boolean) } } : {}),
  funds: clean,
};
writeFileSync(resolve(out), JSON.stringify(data, null, 1) + '\n');
const n = (k) => clean.reduce((a, f) => a + f[k].length, 0);
console.log(`운용보고서 → ${out}  펀드 ${clean.length}개 · 이슈자산(운용사 분류) ${clean.reduce((a, f) => a + f.issues.filter((x) => x.cls).length, 0)}건 · 그 외 모니터링 ${clean.reduce((a, f) => a + f.issues.filter((x) => !x.cls).length, 0)}건 · 펀드 이슈 ${n('flags')}건 · 편입자산 ${n('holdings')}건 · 추이 ${clean.filter((f) => f.trend).length}개 · 기준일 ${[...new Set(clean.map((f) => f.asOf))].sort().join(', ')}`);
