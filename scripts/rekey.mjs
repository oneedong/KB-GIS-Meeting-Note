#!/usr/bin/env node
// 비밀번호 바꾸기 — 저장소의 암호문 전부(미팅노트·대시보드·수수료·리서치·운용보고서·라인업·월말 대시보드 보관본)를
// 새 비밀번호·새 salt 하나로 다시 잠근다(사용자 요청 2026-12-18: 비밀번호를 바꾸면 모든 기기가 잠기게).
// 앱은 salt 가 바뀐 것을 보고 기억된 키를 지우고 새 비밀번호를 묻는다(vault.js). 형식은 scripts/vault.mjs 와 같다.
//
//   MEETING_DB_PASSWORD=<지금> MEETING_DB_PASSWORD_NEW=<새 비밀번호> node scripts/rekey.mjs [--dry-run]
//   (환경변수가 없으면 터미널에서 입력받는다 — 화면에 안 보임. 비밀번호를 파일·명령 기록·커밋에 남기지 않는다)
//
// 순서: 전부 지금 비밀번호로 풀어 보고(하나라도 안 풀리면 아무것도 안 씀) → 새 비밀번호로 잠가 → 되풀어 원래 내용과 같은지 확인 → 한꺼번에 씀.
// 바이트가 같던 파일(그 달 보관본 = dash.enc.json)은 바꾼 뒤에도 같은 바이트로 쓴다(dash_hist.mjs 와 같음).
// 겉의 generatedAt·asof 등은 그대로 둔다.
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync, readdirSync, renameSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ITER = 600000, MIN_LEN = 12, GOOD_LEN = 16;
const FILES = ['data.enc.json', 'dash.enc.json', 'fees.enc.json', 'research.enc.json', 'reports.enc.json', 'lineup.enc.json', 'fundnews.enc.json', 'gpcal.enc.json'];
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const dry = process.argv.includes('--dry-run');
const rootArg = process.argv.slice(2).find((a) => a.startsWith('--root='));
const BASE = rootArg ? rootArg.slice(7) : ROOT;   // 점검용(tests/smoke.mjs)

async function ask(prompt, envName) {
  if (process.env[envName]) return process.env[envName];
  if (!process.stdin.isTTY) throw new Error(`${envName} 환경변수를 지정하세요.`);
  process.stdout.write(prompt);
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise((res) => {
    let pw = '';
    process.stdin.on('data', function on(ch) {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on); process.stdout.write('\n'); res(pw); }
      else if (ch === '\u0003') process.exit(130);
      else if (ch === '\u007f') pw = pw.slice(0, -1);
      else pw += ch;
    });
  });
}
async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function openWith(key, env) {
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct)));
  return env.z === 'gzip' ? gunzipSync(pt) : Buffer.from(pt);
}

const list = FILES.filter((f) => existsSync(join(BASE, f)));
const hist = join(BASE, 'dash-hist');
if (existsSync(hist)) for (const f of readdirSync(hist).sort()) if (/\.enc\.json$/.test(f)) list.push(join('dash-hist', f));
if (!list.includes('data.enc.json')) { console.error('data.enc.json 이 없습니다 — 저장소 맨 위에서 실행하세요.'); process.exit(1); }

const oldPw = await ask('지금 비밀번호: ', 'MEETING_DB_PASSWORD');
const newPw = await ask('새 비밀번호: ', 'MEETING_DB_PASSWORD_NEW');
if (!process.env.MEETING_DB_PASSWORD_NEW) { const again = await ask('새 비밀번호 한 번 더: ', '__none__'); if (again !== newPw) { console.error('새 비밀번호가 서로 다릅니다.'); process.exit(1); } }
if (newPw === oldPw) { console.error('새 비밀번호가 지금과 같습니다.'); process.exit(1); }
if (newPw.length < MIN_LEN) { console.error(`새 비밀번호는 ${MIN_LEN}자 이상으로 해 주세요(암호문이 공개 저장소에 있어 짧으면 대입 공격에 약함).`); process.exit(1); }

// 1) 전부 풀어 보기 — 키는 salt·iter 별로 한 번만 만든다
const keys = new Map(), items = [], seen = new Map();
for (const f of list) {
  const bytes = readFileSync(join(BASE, f));
  const env = JSON.parse(bytes.toString('utf8'));
  if (!env.ct || !env.iv || !env.salt) { console.error(`${f}: 암호문 형식이 아닙니다`); process.exit(1); }
  const kk = env.salt + '|' + env.iter;
  if (!keys.has(kk)) keys.set(kk, await deriveKey(oldPw, unb64(env.salt), env.iter));
  let plain;
  try { plain = await openWith(keys.get(kk), env); }
  catch (e) { console.error(`${f}: 지금 비밀번호로 열리지 않습니다 — 아무 파일도 바꾸지 않았습니다.`); process.exit(1); }
  const same = seen.get(bytes.toString('base64'));
  items.push({ f, env, plain, same });
  if (!same) seen.set(bytes.toString('base64'), f);
}
if (keys.size > 1) console.log(`참고: 지금 salt 가 ${keys.size}가지 — 새 salt 하나로 맞춥니다.`);

// 2) 새 salt 하나로 다시 잠그고 되풀어 확인
const salt = crypto.getRandomValues(new Uint8Array(16));
const key = await deriveKey(newPw, salt, ITER);
const out = new Map();
for (const it of items) {
  if (it.same) { out.set(it.f, out.get(it.same)); continue; }
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const z = it.env.z === 'gzip' ? gzipSync(it.plain, { level: 9 }) : it.plain;
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, z));
  const env = { ...it.env, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(ct) };
  const back = await openWith(key, env);
  if (!back.equals(it.plain)) { console.error(`${it.f}: 다시 잠근 뒤 확인 실패 — 아무 파일도 바꾸지 않았습니다.`); process.exit(1); }
  out.set(it.f, JSON.stringify(env) + '\n');
}

// 3) 한꺼번에 쓰기(임시 파일 → 이름 바꾸기)
for (const it of items) console.log(`${dry ? '(점검) ' : ''}${it.f}${it.same ? `  = ${it.same} 와 같은 바이트` : ''}`);
if (dry) { console.log(`점검만 — ${items.length}개 파일 모두 지금 비밀번호로 열리고 새 비밀번호로 다시 잠글 수 있습니다.`); process.exit(0); }
for (const [f, s] of out) writeFileSync(join(BASE, f) + '.rekey.tmp', s);
for (const f of out.keys()) renameSync(join(BASE, f) + '.rekey.tmp', join(BASE, f));
console.log(`\n${items.length}개 파일을 새 비밀번호·새 salt 로 다시 잠갔습니다.${newPw.length < GOOD_LEN ? `\n주의: ${GOOD_LEN}자 이상(낱말 여러 개를 이은 문장 등)을 권합니다.` : ''}
다음:
  1. 환경 설정의 MEETING_DB_PASSWORD 를 새 비밀번호로 바꾼다(예약 작업·다른 세션도 같은 값을 씀). MEETING_DB_PASSWORD_NEW 는 지운다.
  2. git add ${[...out.keys()].join(' ')} → 커밋 'data: 비밀번호 변경' → push
     이어서 node scripts/xlsm.mjs rekey (대시보드 엑셀 원본, 브랜치 dash-xlsm — 예전·새 비밀번호 환경변수 그대로, 바로 올라감)
  3. 모든 기기가 다음에 열 때(열어 둔 화면은 1시간 넘게 떠났다 돌아올 때) 새 비밀번호를 묻는다.
  ※ 예전 커밋의 암호문은 git 기록에 남아 있어 예전 비밀번호로 그때까지의 내용은 열린다(공개 저장소).`);
