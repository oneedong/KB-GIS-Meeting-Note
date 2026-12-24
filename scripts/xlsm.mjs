#!/usr/bin/env node
// 대시보드 엑셀 원본 함께 쓰기 — 여러 대화가 같은 최신본 하나를 받아 고치고 다시 올린다(사용자 요청 2026-12-24 '너도 같이 관리해').
// 원본(xlsm)과 엑셀 도구(uno_daily.py 등)를 앱과 같은 비밀번호·salt 로 잠가, main 이 아니라 브랜치 dash-xlsm 의 파일 하나(dash.xlsm.enc.json)로 둔다.
// 올릴 때마다 기록 없는 커밋 하나로 바꿔 최신본만 남긴다(저장소가 커지지 않게). 순서·규칙은 docs/DASHBOARD.md '엑셀 원본 함께 쓰기'.
//
//   node scripts/xlsm.mjs info                                    지금 원본의 이름·올린 곳·시각·메모(파일은 안 만듦)
//   node scripts/xlsm.mjs pull <폴더>                             원본과 도구를 <폴더>에(저장소 밖). <폴더>/.xlsm-base = 받은 판
//   node scripts/xlsm.mjs push <파일.xlsm> --base <pull 한 폴더> --by <올리는 곳> --note <바꾼 것> [--tools <폴더>] [--trailer <커밋 끝 줄>]…
//        내가 받은 뒤 다른 곳이 먼저 올렸으면 올리지 않고 멈춘다(끝 코드 3) → 다시 pull 해서 그 파일에 고친다.
//        파일 이름은 'YYYYMMDD_…_vN.xlsm', 지금 원본보다 날짜나 vN 이 커야 한다. --tools 를 안 주면 도구는 지금 것 그대로.
//   node scripts/xlsm.mjs push <파일.xlsm> --first --by … --note …   맨 처음 한 번(이미 있으면 멈춤)
//   node scripts/xlsm.mjs rekey                                   비밀번호를 바꾼 뒤(rekey.mjs 다음) — MEETING_DB_PASSWORD=<예전> MEETING_DB_PASSWORD_NEW=<새>
//
// 비밀번호는 환경변수 MEETING_DB_PASSWORD 로만. 평문 xlsm 은 저장소 밖에만 두고 쓰고 나면 지운다.
// 점검용(tests/smoke.mjs): --remote=<git 주소> --data=<salt 를 맞출 암호문>
import { webcrypto as crypto, createHash } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, realpathSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { join, dirname, resolve, basename, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const REF = 'refs/heads/dash-xlsm', FILE = 'dash.xlsm.enc.json', BASEF = '.xlsm-base';
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const sha = (buf) => createHash('sha256').update(buf).digest('hex');
const die = (msg, code = 1) => { console.error(msg); process.exit(code); };

const [cmd, ...rest] = process.argv.slice(2);
const opt = { trailer: [] }, pos = [];
for (let i = 0; i < rest.length; i++) {
  const m = /^--([a-z]+)(?:=(.*))?$/.exec(rest[i]);
  if (!m) { pos.push(rest[i]); continue; }
  const v = m[1] === 'first' ? true : m[2] !== undefined ? m[2] : rest[++i];
  if (m[1] === 'trailer') opt.trailer.push(v); else opt[m[1]] = v;
}
const REMOTE = opt.remote || 'origin', DATA = resolve(opt.data || join(ROOT, 'data.enc.json'));

const git = (args, o = {}) => execFileSync('git', ['-C', ROOT, ...args], { maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...o });
const remoteSha = () => (git(['ls-remote', REMOTE, REF]).toString().split(/\s/)[0] || '');

async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function open(env, pw) {
  const key = await deriveKey(pw, unb64(env.salt), env.iter);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct)));
  return JSON.parse(gunzipSync(pt).toString('utf8'));
}
async function seal(j, pw) {   // 앱 암호문과 같은 비밀번호인지 확인하고 같은 salt 로
  const d = JSON.parse(readFileSync(DATA, 'utf8')), salt = unb64(d.salt), key = await deriveKey(pw, salt, d.iter);
  try { await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(d.iv) }, key, unb64(d.ct)); }
  catch { die('비밀번호가 앱(data.enc.json)과 다릅니다 — 올리지 않았습니다.'); }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, gzipSync(Buffer.from(JSON.stringify(j), 'utf8'), { level: 9 })));
  return { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter: d.iter, salt: b64(salt), iv: b64(iv), z: 'gzip', ct: b64(ct) };
}
const password = (k = 'MEETING_DB_PASSWORD') => process.env[k] || die(`${k} 환경변수를 지정하세요.`);

function fetchEnv() {   // 지금 원격에 있는 판 — { at: 커밋, env } 또는 null
  if (!remoteSha()) return null;
  git(['fetch', '-q', '--no-tags', '--depth=1', REMOTE, REF]);
  const at = git(['rev-parse', 'FETCH_HEAD']).toString().trim();
  return { at, env: JSON.parse(git(['cat-file', 'blob', `${at}:${FILE}`]).toString('utf8')) };
}
async function current(pw) {
  const r = fetchEnv();
  if (!r) return null;
  try { return { at: r.at, j: await open(r.env, pw) }; }
  catch (e) { if (e && e.name === 'OperationError') die('원본이 이 비밀번호로 열리지 않습니다 — 비밀번호를 바꿨다면 xlsm.mjs rekey 를 했는지 확인.'); throw e; }
}
const nameKey = (n) => { const m = /^(\d{8})_.*_v(\d+)\.xlsm$/i.exec(n.normalize('NFC')); return m ? [Number(m[1]), Number(m[2])] : null; };
const newer = (a, b) => a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
const line = (j) => `${j.name} · ${j.by || '-'} · ${j.at || '-'}${j.note ? ` · ${j.note}` : ''} · ${(Buffer.from(j.xlsm, 'base64').length / 1048576).toFixed(2)}MB · 도구 ${Object.keys(j.tools || {}).length}개`;
const nowKst = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ');

// 기록 없는 커밋 하나로 바꾼다. --force-with-lease 가 '내가 받은 그 판일 때만'을 서버에서 지킨다(동시에 올려도 하나만 성공).
function publish(env, base) {
  const blob = git(['hash-object', '-w', '--stdin'], { input: JSON.stringify(env) + '\n' }).toString().trim();
  const tree = git(['mktree'], { input: `100644 blob ${blob}\t${FILE}\n` }).toString().trim();
  const msg = 'xlsm: 대시보드 엑셀 원본 (암호문, 최신본 하나)' + (opt.trailer.length ? '\n\n' + opt.trailer.join('\n') : '') + '\n';
  const has = (k) => { try { return !!git(['config', k]).toString().trim(); } catch { return false; } };
  const who = has('user.name') && has('user.email') ? {} : { GIT_AUTHOR_NAME: 'KB GIS', GIT_AUTHOR_EMAIL: 'noreply@localhost', GIT_COMMITTER_NAME: 'KB GIS', GIT_COMMITTER_EMAIL: 'noreply@localhost' };   // git 사용자 설정이 없는 환경
  const commit = (parent) => git(['commit-tree', tree, ...(parent ? ['-p', parent] : [])], { input: msg, env: { ...who, ...process.env } }).toString().trim();
  const push = (c, lease) => { try { git(['push', '-q', ...(lease ? [`--force-with-lease=${REF}:${base}`] : []), REMOTE, `${c}:${REF}`]); return ''; } catch (e) { return String(e.stderr || e.message); } };
  let c = commit(''), err = push(c, true);
  if (err && remoteSha() !== base) die('그 사이 다른 곳에서 먼저 올렸습니다 — 올리지 않았습니다. 다시 pull 해서 그 파일에 고친 뒤 올리세요.', 3);
  if (err && base) { c = commit(base); err = push(c, false); }   // 덮어쓰는 push 를 막아 둔 환경 — 앞 판 뒤에 이어 붙인다
  if (err) die('올리지 못했습니다:\n' + err);
  if (remoteSha() !== c) die('올린 뒤 확인 실패 — 원격의 판이 방금 올린 것과 다릅니다.', 3);
  return c;
}

if (cmd === 'info') {
  const r = await current(password());
  console.log(r ? line(r.j) : '아직 올린 원본이 없습니다.');
  if (!r) process.exit(4);
} else if (cmd === 'pull') {
  if (!pos[0]) die('받을 폴더를 적어 주세요.', 2);
  const dir = resolve(pos[0]), inRepo = (d) => (d + sep).startsWith(realpathSync(ROOT) + sep) || (d + sep).startsWith(resolve(ROOT) + sep);
  if (inRepo(dir) || (mkdirSync(dir, { recursive: true }), inRepo(realpathSync(dir)))) die('평문은 저장소 밖에만 — 다른 폴더를 적어 주세요.', 2);
  const r = await current(password());
  if (!r) die('아직 올린 원본이 없습니다.', 4);
  const buf = Buffer.from(r.j.xlsm, 'base64'), name = basename(r.j.name);
  if (sha(buf) !== r.j.sha256 || !nameKey(name)) die('받은 파일이 올린 것과 다릅니다.');
  writeFileSync(join(dir, name), buf);
  const tools = Object.entries(r.j.tools || {});
  if (tools.length) mkdirSync(join(dir, 'tools'), { recursive: true });
  for (const [k, v] of tools) writeFileSync(join(dir, 'tools', basename(k)), Buffer.from(v, 'base64'));
  writeFileSync(join(dir, BASEF), r.at + '\n');
  console.log(`${join(dir, name)}\n${line(r.j)}`);
} else if (cmd === 'push') {
  const file = pos[0] && resolve(pos[0]);
  if (!file || !existsSync(file)) die('올릴 xlsm 파일이 없습니다.', 2);
  if (!opt.by || !opt.note) die('--by(올리는 곳)와 --note(바꾼 것)를 적어 주세요.', 2);
  const name = basename(file).normalize('NFC'), k = nameKey(name), buf = readFileSync(file);
  if (!k) die(`파일 이름은 'YYYYMMDD_…_vN.xlsm' 이어야 합니다: ${name}`, 2);
  if (buf.readUInt32BE(0) !== 0x504b0304 || !buf.includes('xl/vbaProject.bin')) die('매크로가 든 xlsm 이 아닙니다(저장할 때 매크로가 빠졌는지 확인) — 올리지 않았습니다.');
  const pw = password();
  let base = '', prev = null;
  if (opt.first) { if (remoteSha()) die('이미 올린 원본이 있습니다 — pull 해서 --base 로 올리세요.', 3); }
  else {
    if (!opt.base) die('--base <pull 한 폴더> 또는 --first 가 필요합니다.', 2);
    base = readFileSync(join(resolve(opt.base), BASEF), 'utf8').trim();
    prev = await current(pw);
    if (!prev || prev.at !== base) die('그 사이 다른 곳에서 먼저 올렸습니다 — 올리지 않았습니다. 다시 pull 해서 그 파일에 고친 뒤 올리세요.', 3);
    if (!newer(k, nameKey(prev.j.name))) die(`지금 원본(${prev.j.name})보다 뒤 이름이어야 합니다 — 같은 날이면 다음 vN.`, 2);
  }
  let tools = prev?.j.tools || {};
  if (opt.tools) {
    const td = resolve(opt.tools);
    tools = Object.fromEntries(readdirSync(td).filter((f) => /\.(py|mjs|sh)$/.test(f) && statSync(join(td, f)).isFile()).sort().map((f) => [f, b64(readFileSync(join(td, f)))]));
    if (!Object.keys(tools).length) die('--tools 폴더에 스크립트가 없습니다.', 2);
  }
  const j = { kind: 'dash-xlsm', v: 1, name, by: opt.by, note: opt.note, at: nowKst(), sha256: sha(buf), xlsm: b64(buf), tools };
  const env = await seal(j, pw);
  if (sha(Buffer.from((await open(env, pw)).xlsm, 'base64')) !== j.sha256) die('잠근 뒤 확인 실패 — 올리지 않았습니다.');
  const at = publish(env, base);
  if (opt.base) writeFileSync(join(resolve(opt.base), BASEF), at + '\n');
  console.log(`올림 — ${line(j)}`);
} else if (cmd === 'rekey') {
  const r = await current(password());
  if (!r) { console.log('올린 원본이 없습니다 — 할 일 없음.'); process.exit(0); }
  publish(await seal(r.j, password('MEETING_DB_PASSWORD_NEW')), r.at);
  console.log('원본을 새 비밀번호로 다시 잠가 올렸습니다.');
} else die('사용법: node scripts/xlsm.mjs info|pull|push|rekey … (파일 머리 주석 참고)', 2);
