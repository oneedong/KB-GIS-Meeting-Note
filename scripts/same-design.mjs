// 두 앱(KB GIS · KB GIS Market)이 함께 쓰는 디자인 파일이 글자까지 같은지 확인한다. 원본 = KB GIS Market.
//   node scripts/same-design.mjs <다른 앱의 폴더 또는 저장소 주소>     다르면 어느 파일인지 적고 종료 코드 1
// 고치는 법: KB GIS Market 의 파일을 고치고 KB GIS 로 그대로 복사해 두 저장소에 함께 올린다(이 파일도 두 저장소에 같음).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FILES = ['kb.css', 'relo.js', 'relo.css', 'gpk.js', 'gpk.css', 'fonts/plex-kr-400.woff2', 'fonts/plex-kr-600.woff2', 'fonts/plex-kr-700.woff2', 'fonts/LICENSE', 'scripts/same-design.mjs'];
const other = process.argv[2];
if (!other) { console.error('쓰는 법: node scripts/same-design.mjs <다른 앱의 폴더 또는 저장소 주소>'); process.exit(2); }
const git = (...a) => execFileSync('git', a, { stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64e6 });
const here = new URL('../', import.meta.url);
let tmp, read;
if (existsSync(other)) read = (f) => readFileSync(join(other, f));
else {
  tmp = mkdtempSync(join(tmpdir(), 'kb-design-'));
  git('clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout', other, tmp);   // 목록만 받고 견줄 파일만 내려받는다
  read = (f) => git('-C', tmp, 'show', `HEAD:${f}`);
}
const diff = FILES.filter((f) => { try { return !read(f).equals(readFileSync(new URL(f, here))); } catch { return true; } });
if (tmp) rmSync(tmp, { recursive: true, force: true });
if (diff.length) { console.error(`::error::두 앱의 디자인 파일이 다릅니다: ${diff.join(', ')} — KB GIS Market 의 파일을 KB GIS 로 복사해 함께 올려 주세요.`); process.exit(1); }
console.log(`두 앱의 디자인 파일이 같음: ${FILES.join(', ')}`);
