/*
 * GP 한국 오피스 위계도 — KB GIS 와 KB GIS Market 이 함께 쓰는 화면 조각 (사용자 요청 2026-12-23: 앱에 반영, 디자인 통일, 위계도)
 *   왼쪽에서 오른쪽으로 운용사 → 한국 총괄 → 부문 대표·파트너 → 전무·상무·이사. 폭이 좁으면(휴대폰) 운용사 아래로 이어 내린다.
 *   모양은 KB GIS 의 조직도(.oc-*)를 따른다: 회색 머리 카드, 가는 이음선, 이끄는 사람 = 노란 네모, 인사 변동 = 이름 옆 날짜와 색 네모.
 * 두 저장소의 gpk.js·gpk.css 는 글자까지 같은 파일이다 — 한쪽을 고치면 다른 쪽에도 그대로 복사한다.
 *   원본 = KB-GIS-App(Market). 자료 = KB-GIS-App 의 gp-korea.json 하나뿐이고 KB GIS 도 그 파일을 읽는다.
 * 쓰는 법: const g = Gpk.mount(칸, { data, link, only, state }) → g.open({ firm | q | view }) · g.state() · g.relink() · g.destroy()
 *   link(운용사) = 그 앱에 운용사 화면이 있으면 여는 함수, 없으면 null · only = 운용사 하나만(프로필 화면 안에 넣을 때 — 검색·갈래 없음)
 */
const Gpk = (() => {
  const h = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const key = (s) => String(s ?? '').toLowerCase().replace(/[\s·.,()&]/g, '');
  const md = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d || ''); return m ? `${+m[2]}.${+m[3]}` : ''; };
  const KIND = { 선임: 'up', 승진: 'up', 영입: 'up', 이동: 'mv', 퇴사: 'mv' };   // 나머지(직책 변경 등)는 파랑
  const tone = (k) => KIND[k] || 'et';

  // 찾기 — 운용사(한글·영문·다른 이름)가 맞으면 그 운용사 전부, 아니면 맞는 사람만
  const hayF = (f) => key([f.n, f.en, ...(f.al || [])].join(' '));
  const hayP = (p) => key([p.n, p.t, p.u, p.note, p.c && p.c.k, p.c && p.c.t, p.k, p.x].filter(Boolean).join(' '));
  function find(D, q) {
    const T = String(q || '').trim().split(/\s+/).map(key).filter(Boolean);
    if (!T.length) return [];
    const out = [];
    D.firms.concat(D.open || []).forEach((f) => {
      const F = hayF(f), whole = T.every((t) => F.includes(t)), all = (f.p || []).concat((f.left || []).map((x) => ({ ...x, gone: true })));
      const p = whole ? all : all.filter((x) => { const s = F + ' ' + hayP(x); return T.every((t) => s.includes(t)); });
      if (whole || p.length) out.push({ f, whole, p });
    });
    return out;
  }
  // 인사 변동 — 재직자의 c 와 떠난 사람(left)을 모아 최근 것부터
  function moves(D) {
    const L = [];
    D.firms.concat(D.open || []).forEach((f) => {
      (f.p || []).forEach((p) => { if (p.c) L.push({ f, n: p.n, t: p.t, u: p.u, d: p.c.d, dl: p.c.dl, k: p.c.k, x: p.c.t, s: p.c.s }); });
      (f.left || []).forEach((p) => L.push({ f, ...p, gone: true }));
    });
    return L.map((x, i) => ({ ...x, i })).sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.i - b.i));
  }

  function mount(el, o) {
    const D = o.data, st = Object.assign({ view: 'chart', q: '' }, o.state), M = moves(D);
    const only = o.only ? D.firms.concat(D.open || []).filter((f) => f.gp === o.only || f.n === o.only) : null;
    const src = (k) => { const s = D.src[k]; return s ? `<a class="gk-s" href="${h(s[2])}" target="_blank" rel="noopener noreferrer">${h(s[0])}${s[1] ? ` ${md(s[1])}` : ''}</a>` : ''; };
    const when = (c) => c.dl || md(c.d);
    const chg = (c) => `<span class="gk-c ${tone(c.k)}">${h(when(c))} ${h(c.k)}</span>`;

    const person = (p) => `<div class="gk-p${p.l === 1 || /대표/.test(p.t) ? ' lead' : ''}"><div class="gk-n"><i aria-hidden="true"></i><b>${h(p.n)}</b> <span>${h(p.t)}</span>${p.c ? chg(p.c) : ''}</div>
      ${p.u ? `<div class="gk-u">${h(p.u)}</div>` : ''}${p.note ? `<div class="gk-o">${h(p.note)}</div>` : ''}${src(p.s)}</div>`;
    const firmHead = (f) => {
      const t = `<b>${h(f.n)}</b>${f.en && f.en !== f.n ? `<span>${h(f.en)}</span>` : ''}`;
      return o.link && !only && o.link(f) ? `<button type="button" class="gk-f go" data-f="${h(f.k || f.n)}">${t}</button>` : `<div class="gk-f">${t}</div>`;
    };
    // 운용사 한 줄: 단계(1~3)마다 한 칸. 빈 칸은 다음 칸까지 이음선만 지나간다
    function row(f, ps) {
      const last = Math.max(0, ...ps.map((p) => p.l));
      const cells = [1, 2, 3].map((l) => {
        const L = ps.filter((p) => p.l === l), v = l === 1 && !L.length && f.v;
        const cls = L.length ? '' : v ? ' has-v' : l < last ? ' pass' : ' none';
        return `<div class="gk-t${cls}" data-l="${l}">${L.length || v ? `<h4>${h(D.tiers[l - 1])}</h4>` : ''}${v ? `<div class="gk-p vac">${h(f.v)}${f.vs ? src(f.vs) : ''}</div>` : ''}${L.map(person).join('')}</div>`;
      }).join('');
      const left = (f.left || []).length ? `<div class="gk-left"><span>떠난 사람</span>${f.left.map((p) => `<div><b>${h(p.n)}</b> 전 ${h(p.t)}${chg(p)} <em>${h(p.x)}</em> ${src(p.s)}</div>`).join('')}</div>` : '';
      return `<section class="gk-r" data-k="${h(f.k)}" aria-label="${h(f.n)}">${firmHead(f)}${cells}${left}</section>`;
    }
    const openRow = (f) => `<li><b>${h(f.n)}</b><div>${h(f.t)} ${f.s ? src(f.s) : ''}${(f.left || []).map((p) => `<div class="gk-ol">${h(p.n)} 전 ${h(p.t)}${chg(p)} <em>${h(p.x)}</em> ${src(p.s)}</div>`).join('')}</div></li>`;
    const head = `<div class="gk-hd" aria-hidden="true"><span>운용사</span>${D.tiers.map((t) => `<span>${h(t)}</span>`).join('')}</div>`;

    function chart() {
      const hit = st.q ? find(D, st.q) : null;
      const pick = (x) => { const L = x.f.p.filter((p) => x.p.includes(p)); return L.length ? L : x.f.p; };   // 떠난 사람만 맞으면 그 운용사 전부
      const F = hit ? hit.filter((x) => x.f.p).map((x) => row(x.f, pick(x))) : D.firms.map((f) => row(f, f.p));
      const O = (hit ? hit.filter((x) => !x.f.p).map((x) => x.f) : D.open || []).map(openRow);
      if (!F.length && !O.length) return `<p class="gk-no">맞는 운용사나 사람이 없습니다.</p>`;
      return `${F.length ? `<div class="gk-chart">${head}${F.join('')}</div>` : ''}${O.length ? `<div class="gk-open"><h3>한국 책임자를 확인하지 못한 곳</h3><ul>${O.join('')}</ul></div>` : ''}`;
    }
    function list() {
      const T = st.q.trim().split(/\s+/).map(key).filter(Boolean);
      const L = M.filter((m) => { const s = hayF(m.f) + ' ' + hayP(m); return T.every((t) => s.includes(t)); });
      if (!L.length) return `<p class="gk-no">맞는 인사 변동이 없습니다.</p>`;
      return `<ol class="gk-mv">${L.map((m) => `<li><time>${h(m.dl ? `${m.d.slice(0, 4)} ${m.dl}` : m.d.slice(0, 10).replace(/-/g, '.'))}</time><span class="gk-c ${tone(m.k)}">${h(m.k)}</span><div class="gk-mf">${h(m.f.n)}</div><div class="gk-mt"><b>${h(m.n)}</b> ${m.gone ? `전 ${h(m.t)}. ` : ''}${h(m.x)} ${src(m.s)}</div></li>`).join('')}</ol>`;
    }
    function body() {
      const b = el.querySelector('.gk-b'); if (!b) return;
      b.innerHTML = only ? only.map((f) => (f.p ? row(f, f.p) : `<div class="gk-open"><ul>${openRow(f)}</ul></div>`)).join('') : st.view === 'moves' ? list() : chart();
      b.querySelectorAll('[data-f]').forEach((x) => { x.onclick = () => { const f = D.firms.find((y) => y.k === x.dataset.f), go = f && o.link(f); if (go) go(); }; });
      const n = el.querySelector('.gk-x'); if (n) n.hidden = !st.q;
      el.querySelectorAll('.gk-seg button').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.v === st.view)));
    }
    const people = D.firms.reduce((a, f) => a + f.p.length, 0);
    el.innerHTML = `<div class="gk${only ? ' one' : ''}">${only ? '' : `<div class="gk-top"><div class="gk-seg" role="group" aria-label="보기"><button type="button" data-v="chart">위계도 <small>${D.firms.length}곳 ${people}명</small></button><button type="button" data-v="moves">인사 변동 <small>${M.length}건</small></button></div>
      <label class="gk-find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="search" placeholder="운용사·이름·전 직장 검색" aria-label="운용사·이름 검색"><button type="button" class="gk-x" aria-label="검색 지우기">×</button></label></div>`}
      <div class="gk-b"></div>${only ? '' : `<div class="gk-ft">${[`${D.asof.replace(/-/g, '.')} 기준. ${D.notes[0]}`, ...D.notes.slice(1)].map((n) => `<p>${h(n)}</p>`).join('')}<p>노란 네모 = 대표 직함, 이름 옆 날짜 = 2026년에 보도된 인사 변동. 밑줄 친 신문 이름을 누르면 근거 기사가 열립니다.</p></div>`}</div>`;
    const inp = el.querySelector('.gk-find input');
    if (inp) {
      inp.value = st.q;
      inp.oninput = () => { st.q = inp.value; body(); };
      el.querySelector('.gk-x').onclick = () => { st.q = inp.value = ''; body(); inp.focus(); };
      el.querySelectorAll('.gk-seg button').forEach((b) => { b.onclick = () => { st.view = b.dataset.v; body(); }; });
    }
    body();
    return {
      open(t) { st.view = t.view || 'chart'; st.q = t.firm || t.q || ''; if (inp) inp.value = st.q; body(); },
      state: () => ({ ...st }),
      relink: body,
      destroy() { el.innerHTML = ''; },
    };
  }
  const of = (D, name) => (D ? D.firms.concat(D.open || []).find((f) => f.gp === name || f.n === name) || null : null);
  return { mount, find, moves, of };
})();
