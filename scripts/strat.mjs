// 요약정리 글에서 전략 말 찾기 — 전략 칸(assets)이 빈 LP 미팅 점검용 힌트(사용자 요청 2026-12-21 '데이터가 덜 새게' 21번:
// 전략 칸이 비면 그 미팅은 전략 수요판·신호 갱신 후보에서 빠진다). upsert.mjs 경고·lint.mjs 점검이 같이 쓴다.
// 확정이 아니라 '확인해 볼 말' — 키는 사람이 고른다(docs/CONVERT.md '전략 키'). 의향·계획 없이 포트폴리오 설명·안 한다는 말뿐이면 빈 칸 그대로.
// 같은 말이 여러 전략일 수 있으면(예: 'Secondary') 바로 앞 말로 좁히고, 못 좁히면 가장 흔한 쪽을 '?'로 보인다.
// 선례: 부동산 세컨더리 = 부동산 Equity, Private Credit GP 펀드 = PD/DL.
export const STRAT_HINTS = [
  ['PE Buyout', /바이아웃|buy-?out/i],
  ['Credit Secondary', /(credit|크레딧)\s*(secondary|세컨더리)/i],
  ['인프라 Secondary', /(인프라|infra)\s*(secondary|세컨더리)/i],
  ['부동산 Equity', /(부동산|real estate)\s*(secondary|세컨더리|equity|에쿼티|지분)/i],
  ['PE Secondary', /(?<!(인프라|infra|credit|크레딧|부동산|estate)\s?)(세컨더리|secondary|GP-?led|LP-?led|continuation fund)/i],
  ['Co-invest', /co-?invest|코인베|공동투자/i],
  ['Growth/VC', /growth|그로스|벤처|\bVC\b/i],
  ['PD/DL', /\bPD\b|private (debt|credit)|사모대출|direct lending|다이렉트\s?렌딩/i],
  ['Opp Credit/SS', /opportunistic|special situation|스페셜\s?시츄|디스트레스|distress|capital solution/i],
  ['인프라 Debt', /(인프라|infra)\s*(debt|대출|데트|선순위)/i],
  ['인프라 Equity', /(인프라|infra)\s*(equity|에쿼티|지분)/i],
  ['부동산 Debt', /(부동산|real estate)\s*(debt|대출|데트|선순위)/i],
  ['항공기', /항공기|aviation|aircraft/i],
  ['Open-end/BDC', /open-?end|오픈엔드|\bBDC\b|evergreen|에버그린/i],
  ['헤지펀드', /헤지\s*펀드|hedge fund/i],
  ['ABF/CLO/구조화', /\bABF\b|\bCLO\b|asset-?based|\bSRT\b/i],
  ['GP Financing', /GP\s*(financing|파이낸싱|stake|스테이크)|NAV\s*(loan|대출|financing)/i],
];

// [{k: 전략 키, w: 글에 나온 말}] — 같은 키는 한 번
export function stratHints(text) {
  const t = String(text || ''), out = [];
  for (const [k, re] of STRAT_HINTS) { const x = re.exec(t); if (x && !out.some((o) => o.k === k)) out.push({ k, w: x[0] }); }
  return out;
}
