/*
 * GP 한국 오피스 — 인물·조직도 탭의 두 번째 갈래 (사용자 요청 2026-12-23: 앱에 반영, 디자인 통일, 위계도)
 *   위계도·인사 변동·검색 화면은 gpk.js·gpk.css 가 그린다. 두 파일은 KB GIS Market(oneedong/KB-GIS-App)과 글자까지 같은 사본이고 원본은 Market 이다.
 *   자료는 이 저장소에 두지 않는다(공개 저장소에 인물 이름을 쓰지 않는 규칙) — Market 앱이 공개한 gp-korea.json 을 같은 사이트에서 읽는다.
 *     서비스워커(sw.js PUB)가 마지막 사본을 기기에 남겨 오프라인에서도 열린다.
 *   여기서는 기관 화면 연결(DB 에 있는 운용사만)·통합 검색만 맡는다. 자세한 것은 docs/GPKOREA.md
 */
const GpKorea = (() => {
  const SRC = "../KB-GIS-App/gp-korea.json", PATH = "KB-GIS-App/gp-korea.json";
  const el = () => document.querySelector("#gkMain");
  let D = null, state = "idle", loadP = null, view = null, want = null;

  function get() {
    return fetch(SRC, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((j) => (j && Array.isArray(j.firms) ? j : null)).catch(() => null);
  }
  function ensure() {
    if (D) return Promise.resolve(D);
    if (loadP) return loadP;
    state = "loading"; paint();
    loadP = get().then((j) => { loadP = null; if (j) { D = j; state = "ready"; } else state = "error"; paint(); return D; });
    return loadP;
  }
  // DB 에 있는 운용사면 그 기관 화면으로(한글 이름 → 영문 → 다른 이름 순서로 찾음)
  function link(f) {
    const o = [f.n, f.en, ...(f.al || [])].filter(Boolean).map((n) => orgOf(n)).find(Boolean);
    return o ? () => goOrg(o.id) : null;
  }
  function paint() {
    const m = el(); if (!m) return;
    if (!D) {
      m.innerHTML = state === "error" ? '<div class="empty">한국 오피스 자료를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.<br><button type="button" class="btn" data-retry>다시 시도</button></div>' : '<div class="empty">GP 한국 오피스를 여는 중…</div>';
      const b = m.querySelector("[data-retry]"); if (b) b.onclick = () => ensure();
      return;
    }
    if (!view) view = Gpk.mount(m, { data: D, link }); else view.relink();
    if (want) { view.open(want); want = null; }
  }
  function render() { if (!D && state !== "loading") ensure(); else paint(); }
  function open(t) { want = t; }   // 통합 검색에서 고른 운용사 — 갈래를 열 때(render) 그 운용사만 보인다
  // 통합 검색용: 사람 한 명 = 한 줄(떠난 사람 포함)
  const list = () => (D ? D.firms.concat(D.open || []).flatMap((f) => (f.p || []).concat((f.left || []).map((p) => ({ ...p, gone: true }))).map((p) => ({ f, p }))) : []);

  // 서비스워커가 저장본을 먼저 주고 새 자료가 늦게 왔을 때 — 보던 갈래·검색어 그대로 바꿔 그린다
  if ("serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", (e) => {
    const m = e.data || {}; if (m.t !== "kb-data" || m.path !== PATH || !D) return;
    get().then((j) => { if (!j) return; const st = view && view.state(); if (view) view.destroy(); D = j; view = st ? Gpk.mount(el(), { data: D, link, state: st }) : null; });
  });
  return { render, open, list, data: () => ensure().catch(() => null) };
})();
