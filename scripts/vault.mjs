#!/usr/bin/env node
// 미팅노트 DB 암호화·복호화 — 형식은 vault.js(앱)와 같아야 한다.
// AES-256-GCM, 키는 PBKDF2-SHA256 600,000회, 평문은 gzip 후 암호화.
//
//   node scripts/vault.mjs decrypt [data.enc.json] <평문 출력.json>   암호문 → 평문(저장소 밖에 둘 것)
//   node scripts/vault.mjs encrypt <평문.json> [data.enc.json]       평문 → 암호문
//   node scripts/vault.mjs check   [data.enc.json]                  풀어서 건수만 확인
//   node scripts/vault.mjs encrypt <SP>/dash.json dash.enc.json --salt-from data.enc.json
//        대시보드(kind:"dashboard")는 미팅노트 DB와 같은 salt 로 잠가야 앱이 기억된 키로 바로 연다.
//   node scripts/vault.mjs encrypt <SP>/research.json research.enc.json --salt-from data.enc.json   리서치(kind:"research")도 같은 방식
//   node scripts/vault.mjs encrypt <SP>/reports.json reports.enc.json --salt-from data.enc.json     운용보고서(kind:"reports")도 같은 방식
//   node scripts/vault.mjs encrypt <SP>/lineup.json lineup.enc.json --salt-from data.enc.json       라인업(kind:"lineup")도 같은 방식
//   node scripts/vault.mjs encrypt <SP>/fees.json fees.enc.json --salt-from data.enc.json           수수료 원장(kind:"fees")도 같은 방식
//   node scripts/vault.mjs encrypt <SP>/fundnews.new.json fundnews.enc.json --salt-from data.enc.json 판매·라인업 펀드 기사(kind:"fundnews", scripts/fundnews.mjs)
//   node scripts/vault.mjs encrypt <SP>/gpcal.new.json gpcal.enc.json --salt-from data.enc.json     GP 캘린더(kind:"gpcal", scripts/gpcal.mjs)
//   대시보드 암호문 겉에는 기준일(asof, 날짜만)도 적는다 → scripts/dash_hist.mjs(월말 대시보드 보관)
//
// 비밀번호: 환경변수 MEETING_DB_PASSWORD, 없으면 터미널에서 입력받는다(화면에 안 보임).
// 같은 비밀번호로 다시 암호화하면 기존 salt 를 그대로 써서, 휴대폰에 기억된 키가 계속 맞는다.
// 비밀번호를 바꾸면 salt 도 새로 만들고, 모든 기기에서 새 비밀번호를 한 번 다시 넣어야 한다.
// 평문 파일은 절대 저장소에 올리지 않는다(.gitignore).
import { webcrypto as crypto } from 'node:crypto';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { gzipSync, gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';

const ITER = 600000;
const b64 = (u8) => Buffer.from(u8).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));

async function askPassword(prompt) {
  if (process.env.MEETING_DB_PASSWORD) return process.env.MEETING_DB_PASSWORD;
  if (!process.stdin.isTTY) throw new Error('MEETING_DB_PASSWORD 환경변수를 지정하세요.');
  process.stdout.write(prompt);
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise((res) => {
    let pw = '';
    process.stdin.on('data', function on(ch) {
      if (ch === '\r' || ch === '\n' || ch === '\u0004') {
        process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on);
        process.stdout.write('\n'); res(pw);
      } else if (ch === '\u0003') { process.exit(130); }
      else if (ch === '\u007f') { pw = pw.slice(0, -1); }
      else pw += ch;
    });
  });
}

async function deriveKey(pw, salt, iter) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: iter },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

async function open(env, pw) {
  const key = await deriveKey(pw, unb64(env.salt), env.iter);
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.ct)));
  return JSON.parse((env.z === 'gzip' ? gunzipSync(pt) : Buffer.from(pt)).toString('utf8'));
}

async function openFile(file, pw) {
  try { return await open(JSON.parse(readFileSync(file, 'utf8')), pw); }
  catch (e) { if (e && e.name === 'OperationError') { console.error('비밀번호가 맞지 않습니다.'); process.exit(1); } throw e; }
}

const counts = (j) => j.kind === 'gpcal' ? `GP 캘린더 ${j.items?.length ?? 0}건 (${j.generatedAt || ''})` : j.kind === 'fundnews' ? `판매·라인업 펀드 기사 ${j.items?.length ?? 0}건 (${j.generatedAt || ''})` : j.kind === 'fees' ? `수수료 원장 ${j.n ?? 0}건 · 쪽 ${j.sheets?.length ?? 0}개 · ${(j.range || []).join(' ~ ')} (${j.generatedAt || ''})` : j.kind === 'lineup' ? `라인업 펀드 ${j.funds?.length ?? 0}개 · 기준일 ${j.asof || '-'} (${j.generatedAt || ''})` : j.kind === 'reports' ? `운용보고서 펀드 ${j.funds?.length ?? 0}개 (${j.generatedAt || ''})` : j.kind === 'research' ? `리서치 ${j.reports?.length ?? 0}개 · ${j.title || ''} ${j.period || ''} (${j.generatedAt || ''})` : j.kind === 'dashboard' ? `대시보드 시트 ${j.sheets?.length ?? 0}개 · 기준일 ${j.asof || '-'} (${j.generatedAt || ''})` : `미팅 ${j.meetings?.length ?? 0} · 기관 ${j.orgs?.length ?? 0} · 인물 ${j.people?.length ?? 0} (${j.generatedAt || '기준시각 없음'})`;
const usage = () => { console.error('사용법: node scripts/vault.mjs decrypt|encrypt|check … (파일 머리 주석 참고)'); process.exit(2); };

const [cmd, ...args] = process.argv.slice(2);

if (cmd === 'check') {
  const data = await openFile(resolve(args[0] || 'data.enc.json'), await askPassword('비밀번호: '));
  console.log('OK —', counts(data));
} else if (cmd === 'decrypt') {
  const [inp, out] = args.length >= 2 ? args : ['data.enc.json', args[0]];
  if (!out) usage();
  const data = await openFile(resolve(inp), await askPassword('비밀번호: '));
  writeFileSync(resolve(out), JSON.stringify(data, null, 1) + '\n');
  console.log(`복호화 → ${out}  ${counts(data)}`);
} else if (cmd === 'encrypt') {
  const fi = args.indexOf('--salt-from'); const saltFrom = fi >= 0 ? resolve(args[fi + 1]) : null;
  if (fi >= 0) args.splice(fi, 2);
  if (!args[0]) usage();
  const out = resolve(args[1] || 'data.enc.json');
  const data = JSON.parse(readFileSync(resolve(args[0]), 'utf8'));
  if (data.kind === 'dashboard') { if (!Array.isArray(data.sheets)) throw new Error('sheets 배열이 없습니다'); }
  else if (data.kind === 'research') { if (!Array.isArray(data.reports)) throw new Error('reports 배열이 없습니다'); }
  else if (data.kind === 'reports') { if (!Array.isArray(data.funds)) throw new Error('funds 배열이 없습니다'); }
  else if (data.kind === 'fees') { if (!Array.isArray(data.sheets) || !data.sheets.length) throw new Error('sheets 배열이 없습니다'); }
  else if (data.kind === 'lineup') { if (!Array.isArray(data.funds) || !data.funds.length) throw new Error('funds 배열이 없습니다'); }
  else if (data.kind === 'fundnews') { if (!Array.isArray(data.items)) throw new Error('items 배열이 없습니다'); }
  else if (data.kind === 'gpcal') { if (!Array.isArray(data.items)) throw new Error('items 배열이 없습니다'); }
  else for (const k of ['meetings', 'orgs', 'people']) if (!Array.isArray(data[k])) throw new Error(`${k} 배열이 없습니다`);
  const pw = await askPassword('비밀번호: ');
  if (pw.length < 8) { console.error('비밀번호는 8자 이상으로 해 주세요.'); process.exit(1); }

  // 기존 암호문과 같은 비밀번호면 salt 유지
  let salt = null, iter = ITER, reused = false;
  if (saltFrom) {
    const prev = JSON.parse(readFileSync(saltFrom, 'utf8'));
    try { await open(prev, pw); } catch { console.error(`비밀번호가 ${saltFrom} 와 다릅니다 — 앱에서 열 수 없게 됩니다.`); process.exit(1); }
    salt = unb64(prev.salt); iter = prev.iter; reused = true;
  } else if (existsSync(out)) {
    try {
      const prev = JSON.parse(readFileSync(out, 'utf8'));
      await open(prev, pw);
      salt = unb64(prev.salt); iter = prev.iter; reused = true;
    } catch { /* 다른 비밀번호이거나 형식이 다름 → 새 salt */ }
  }
  if (!salt) salt = crypto.getRandomValues(new Uint8Array(16));

  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(pw, salt, iter);
  const plain = gzipSync(Buffer.from(JSON.stringify(data), 'utf8'), { level: 9 });
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  const env = { v: 1, alg: 'AES-256-GCM', kdf: 'PBKDF2-SHA256', iter, salt: b64(salt), iv: b64(iv), z: 'gzip', generatedAt: data.generatedAt || '', ct: b64(ct) };
  // 대시보드는 기준일(날짜만)을 겉에 — scripts/dash_hist.mjs 가 비밀번호 없이 그 달 보관 파일을 고른다(월말 대시보드, 2026-11-23)
  if (data.kind === 'dashboard' && /^\d{4}-\d{2}-\d{2}/.test(String(data.asof || ''))) env.asof = String(data.asof).slice(0, 10);

  // 써 넣기 전에 되풀어서 확인
  if (JSON.stringify(await open(env, pw)) !== JSON.stringify(data)) throw new Error('복호화 검증 실패');
  writeFileSync(out, JSON.stringify(env) + '\n');
  console.log(`암호화 → ${out}  ${counts(data)}`);
  console.log(`  ${reused ? '기존 salt 유지 — 기기에 기억된 키 그대로 사용' : '새 salt — 모든 기기에서 비밀번호를 한 번 다시 입력'}`);
} else usage();
