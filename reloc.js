/*
 * 지방이전 탭 — 2차 공공기관 지방이전 지도 (사용자 요청 2026-12-23)
 *   지도·명단·검색 화면은 relo.js·relo.css 가 그린다. 두 파일은 KB GIS Market(oneedong/KB-GIS-App)과 글자까지 같은 사본이고 원본은 Market 이다.
 *   명단은 이 저장소에 두지 않는다(공개 저장소에 기관 이름을 쓰지 않는 규칙) — Market 앱이 공개한 relocation.json 을 같은 사이트에서 읽는다.
 *     서비스워커(sw.js RELO)가 마지막 사본을 기기에 남겨 오프라인에서도 열린다. 새 사본이 늦게 오면 보던 자리 그대로 바꿔 그린다.
 *   여기서는 기관 화면 연결(DB 에 있는 기관만 밑줄)·통합 검색·주소 이동만 맡는다. 자세한 것은 docs/RELOC.md
 */
const Reloc = (() => {
  const SRC = "../KB-GIS-App/relocation.json", PATH = "KB-GIS-App/relocation.json";
  const el = () => document.querySelector("#rlMain");
  let D = null, L = [], state = "idle", loadP = null, map = null, want = null;

  function get() {
    return fetch(SRC, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && Array.isArray(j.regions) ? j : null)).catch(() => null);
  }
  function ensure() {
    if (D) return Promise.resolve(D);
    if (loadP) return loadP;
    state = "loading"; paint();
    loadP = get().then((j) => { loadP = null; if (j) { D = j; L = Relo.flat(j); state = "ready"; } else state = "error"; paint(); return D; });
    return loadP;
  }
  // DB 에 있는 기관이면 그 기관 화면으로(정식 이름 → 줄임말 → 다른 이름 순서로 찾음)
  function link(x) {
    const o = [x.n, x.s, ...(x.al || [])].filter(Boolean).map((n) => orgOf(n)).find(Boolean);
    return o ? () => goOrg(o.id) : null;
  }
  function paint() {
    const m = el(); if (!m) return;
    if (!D) {
      m.innerHTML = state === "error" ? '<div class="empty">이전 명단을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.<br><button type="button" class="btn" data-retry>다시 시도</button></div>' : '<div class="empty">지방이전 지도를 여는 중…</div>';
      const b = m.querySelector("[data-retry]"); if (b) b.onclick = () => ensure();
      return;
    }
    if (!map) map = Relo.mount(m, { data: D, link }); else map.relink();
    if (want) { map.open(want); want = null; }
  }
  function render() { if (!D && state !== "loading") ensure(); else paint(); }
  function open(t) { want = t; }   // 통합 검색에서 고른 기관 — 탭을 열 때(render) 그 지역을 펼친다

  // 서비스워커가 저장본을 먼저 주고 새 명단이 늦게 왔을 때
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
    const m = e.data || {}; if (m.t !== "kb-data" || m.path !== PATH || !D) return;
    get().then((j) => { if (!j) return; const st = map && map.state(); if (map) map.destroy(); D = j; L = Relo.flat(j); map = st ? Relo.mount(el(), { data: D, link, state: st }) : null; });
  });
  return { render, open, data: () => ensure().catch(() => null), list: () => L };
})();
