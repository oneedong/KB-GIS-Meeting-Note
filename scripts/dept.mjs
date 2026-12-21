// 같은 기관 안의 부서·팀 표기 맞추기 — 메일 서명(mailsig.mjs)이 기존 표기를 고르고, 미팅노트 변환(upsert.mjs)이 경고할 때 함께 쓴다.
// (사용자 요청 2026-12-21 '데이터가 덜 새게' 18번: 매시 도는 메일 서명 반영이 '인프라'·'인프라투자실'처럼 같은 부서를 두 부서로 쪼갤 수 있음)
//
// 같은 부서로 보는 것:
//  1) 괄호 안·띄어쓰기·가운뎃점·마침표·쉼표·빗금·하이픈만 다름 ('대체투자부(기업)' = '대체투자부 (기업금융)' = '대체투자부')
//  2) 짧은 쪽이 긴 쪽의 앞부분이고, 남는 꼬리가 일반어·조직 단위뿐 ('인프라' = '인프라투자실' = '인프라 투자부문')
//     — 짧은 쪽이 일반어뿐이면('투자부'·'운용') 맞추지 않는다. 앞에 붙은 말('LDI 인프라' vs '인프라')·단위가 다른 것('여신운용부' vs '여신운용본부',
//       '대체투자부' vs '대체투자부문')은 다른 부서일 수 있어 같은 부서로 보지 않는다(본부와 그 아래 부가 함께 있는 기관이 많다).
export const deptBase = (s) => String(s || '').replace(/\(.*?\)/g, '').replace(/[\s·・‧.,/\-]/g, '').toLowerCase();

const UNIT = ['사업본부', '사업부', '본부', '부문', '그룹', '센터', '파트', '데스크', '실', '부', '팀', '단', '국', '처', '과', '셀',
  'division', 'department', 'dept', 'group', 'team', 'desk', 'office', 'unit'];
const WORD = ['투자', '운용', '금융', '사업', '관리', '영업', '전략', 'investments', 'investment', 'management', 'finance', 'business', 'strategy'];
const TOK = [...UNIT, ...WORD];

// t 가 일반어·조직 단위로만 이루어졌는지(빈 글자는 참)
function generic(t) {
  const ok = new Array(t.length + 1).fill(false); ok[0] = true;
  for (let i = 0; i < t.length; i++) if (ok[i]) for (const w of TOK) if (t.startsWith(w, i)) ok[i + w.length] = true;
  return ok[t.length];
}

export function deptNear(a, b) {
  const A = deptBase(a), B = deptBase(b);
  if (!A || !B) return false;
  if (A === B) return true;
  const [s, l] = A.length <= B.length ? [A, B] : [B, A];
  if (s.length < 2 || !l.startsWith(s) || generic(s)) return false;
  return generic(l.slice(s.length));
}

// 기관의 부서(또는 팀) 표기 목록 → 같은 부서로 보이는데 다르게 적힌 쌍(이미 갈라진 것 알리기용 — 조직도는 적힌 글자 그대로 묶어 띄어쓰기만 달라도 두 칸)
export function deptSplits(names) {
  const u = [...new Set(names.filter(Boolean))], out = [];
  for (let i = 0; i < u.length; i++) for (let j = i + 1; j < u.length; j++) if (deptNear(u[i], u[j])) out.push([u[i], u[j]]);
  return out;
}
