#!/usr/bin/env node
// 라인업 '이번 갱신에서 바뀐 칸'(사용자 요청 2026-12-21 '그 밖에' — 개선 점검 22번: '최근 수정 46'은 거의 전체라 무엇이 바뀌었는지 모름).
// 새로 만든 평문 lineup.json(scripts/lineup_build.py 출력)을 직전 갱신(기준일이 다른 가장 최근 lineup.enc.json — git 기록)과 칸 단위로 비교해
// 같은 파일에 적는다: 펀드마다 chg:[{k, a}](바뀐 칸 키, 이전 글자 그대로) · 새 펀드 nw:1 · 맨 위 diff:{from, to, n, cells, add, del:[{fund, gp, ac, status}]}.
// 셀 글자는 그대로(비교만 공백 차이 무시). 같은 날 두 번째 갱신이면 그 전 기준일과 비교(하루 동안 바뀐 것 모두).
//
//   MEETING_DB_PASSWORD=… node scripts/lineup_diff.mjs <SP>/lineup.json [--prev <SP>/이전.json] [--dry-run]
//   (--prev 가 없으면 git 기록의 lineup.enc.json 을 메모리에서만 풀어 찾는다 — 평문 파일을 만들지 않음)
// lineup_build.py 가 MEETING_DB_PASSWORD 가 있으면 끝에 이 스크립트를 부른다. 그다음 vault.mjs encrypt.
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FIELDS = ['fund', 'note', 'gp', 'ac', 'type', 'strategy', 'target', 'geo', 'structure', 'size', 'ret', 'status', 'timeline', 'overview', 'details', 'track'];
const LABEL = { fund: '펀드명', note: '펀드명 보조', gp: '운용사', ac: '자산군', type: '투자유형', strategy: '전략', target: '투자대상', geo: '투자지역', structure: '펀드구조',
  size: '목표규모', ret: '목표수익률', status: '상태', timeline: '모집 일정·현황', overview: '개요', details: '비고', track: '주요 실적' };

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--prev');
const pi = args.indexOf('--prev'), prevFile = pi >= 0 ? args[pi + 1] : null, dry = args.includes('--dry-run');
if (!file) { console.error('사용법: node scripts/lineup_diff.mjs <lineup.json> [--prev <이전.json>] [--dry-run]'); process.exit(2); }

const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const KEYS = new Map();
async function openEnv(env, pw) {
  const kk = env.salt + '|' + env.iter;
  if (!KEYS.has(kk)) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
    KEYS.set(kk, await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(env.salt), iterations: env.iter }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']));
  }
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, KEYS.get(kk), unb64(env.ct)));
  return JSON.parse((env.z === 'gzip' ? gunzipSync(pt) : Buffer.from(pt)).toString('utf8'));
}

const cur = JSON.parse(readFileSync(resolve(file), 'utf8'));
if (cur.kind !== 'lineup' || !Array.isArray(cur.funds)) { console.error('라인업 평문(kind "lineup")이 아닙니다.'); process.exit(1); }

let prev = null;
if (prevFile) prev = JSON.parse(readFileSync(resolve(prevFile), 'utf8'));
else {
  const pw = process.env.MEETING_DB_PASSWORD;
  if (!pw) { console.error('MEETING_DB_PASSWORD 환경변수가 없어 직전 라인업을 풀 수 없습니다(--prev 로 직접 줄 수도 있음).'); process.exit(1); }
  const shas = execFileSync('git', ['log', '--format=%H', '--', 'lineup.enc.json'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const sha of shas.slice(0, 40)) {
    let env;
    try { env = JSON.parse(execFileSync('git', ['show', `${sha}:lineup.enc.json`], { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 })); } catch (e) { continue; }
    let d;
    try { d = await openEnv(env, pw); } catch (e) { continue; }   // 예전 비밀번호로 잠긴 판은 건너뜀
    if (d && d.asof && d.asof !== cur.asof) { prev = d; console.log(`직전 갱신: ${sha.slice(0, 7)} · 기준일 ${d.asof}`); break; }
  }
  if (!prev) { console.log('기준일이 다른 직전 라인업을 git 기록에서 찾지 못했습니다 — 변동 표시 없이 둡니다.'); process.exit(0); }
}

const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
const fk = (s) => String(s ?? '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');
cur.funds.forEach((f) => { delete f.chg; delete f.nw; });
delete cur.diff;

const P = prev.funds.slice(), used = new Set(), pair = new Map();
cur.funds.forEach((f) => { const i = P.findIndex((p, j) => !used.has(j) && fk(p.fund) === fk(f.fund)); if (i >= 0) { used.add(i); pair.set(f, P[i]); } });
// 이름이 바뀐 펀드: 같은 운용사·자산군의 남은 펀드가 하나뿐일 때만 같은 펀드로
cur.funds.filter((f) => !pair.has(f)).forEach((f) => {
  const c = P.map((p, j) => [p, j]).filter(([p, j]) => !used.has(j) && fk(p.gp) === fk(f.gp) && p.ac === f.ac);
  const mine = cur.funds.filter((g) => !pair.has(g) && fk(g.gp) === fk(f.gp) && g.ac === f.ac);
  if (c.length === 1 && mine.length === 1) { used.add(c[0][1]); pair.set(f, c[0][0]); }
});

let cells = 0;
const lines = [];
cur.funds.forEach((f) => {
  const p = pair.get(f);
  if (!p) { f.nw = 1; lines.push(`  + 새 펀드 No.${f.no}`); return; }
  const chg = FIELDS.filter((k) => norm(f[k]) !== norm(p[k])).map((k) => ({ k, a: p[k] ?? '' }));
  if (chg.length) { f.chg = chg; cells += chg.length; lines.push(`  ~ No.${f.no}: ${chg.map((c) => LABEL[c.k]).join(', ')}`); }
});
const del = P.filter((p, j) => !used.has(j)).map((p) => ({ fund: p.fund, gp: p.gp, ac: p.ac, status: p.status }));
cur.diff = { from: prev.asof, to: cur.asof, n: cur.funds.filter((f) => f.chg).length, cells, add: cur.funds.filter((f) => f.nw).length, del };

console.log(`라인업 변동 ${prev.asof} → ${cur.asof}: 바뀐 펀드 ${cur.diff.n}개(칸 ${cells}개) · 새 펀드 ${cur.diff.add}개 · 빠진 펀드 ${del.length}개`);
lines.forEach((l) => console.log(l));
del.forEach((d) => console.log(`  - 빠진 펀드 (${d.ac})`));
if (dry) console.log('(--dry-run: 파일은 그대로)');
else { writeFileSync(resolve(file), JSON.stringify(cur, null, 1) + '\n'); console.log(`→ ${file} 에 chg·nw·diff 를 적었습니다. 이제 vault.mjs encrypt.`); }
