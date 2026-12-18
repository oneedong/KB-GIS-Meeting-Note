/*
 * 암호화된 미팅노트 사본(data.enc.json) 열기 — AES-256-GCM, 키는 PBKDF2-SHA256으로 비밀번호에서 만든다.
 * 비밀번호 자체는 어디에도 저장하지 않는다. "이 기기에서 기억하기"를 켜면 만들어진 키만
 * 내보낼 수 없는(non-extractable) 형태로 이 기기의 IndexedDB에 둔다. 잠그기를 누르면 지운다.
 * 기억은 비밀번호를 넣은 날부터 KEEP_DAYS(30일)까지 — 쓰는 동안 늘어나지 않는다(사용자 요청 2026-12-18, 잃어버린 기기 대비).
 * 비밀번호를 바꾸면(scripts/rekey.mjs → 새 salt) 기억된 키는 지우고 다시 묻는다. 열어 둔 화면도 앱으로 돌아올 때(1시간 넘게 떠나 있었으면)
 * 암호문을 다시 받아 salt 가 바뀌었거나 기억 기간이 지났으면 잠근다(recheck).
 * 파일 형식은 scripts/vault.mjs 와 같아야 한다.
 */
const Vault = (() => {
  const DATA = "data.enc.json", IDB = "kb-gis-meeting-note", STORE = "keys", SLOT = "data";
  const KEEP_DAYS = 30, DAY = 864e5, RECHECK_MIN = 60;
  const el = (s) => document.querySelector(s);
  let cur = null;   // 지금 열린 DB의 키(메모리에만) — 같은 비밀번호로 잠근 추가 파일(대시보드)을 여는 데 쓴다
  let keptAt = 0;   // 이 기기에 기억한 시각(기억 안 했으면 0)
  const expired = (t) => { const age = (Date.now() - t) / DAY; return age > KEEP_DAYS || age < -1; };   // 시계를 뒤로 돌린 것도 만료
  const md = (t) => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(IDB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); res(req && req.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  const getKey = () => idb("readonly", (st) => st.get(SLOT)).catch(() => null);
  const putKey = (v) => idb("readwrite", (st) => st.put(v, SLOT)).catch(() => {});
  const delKey = () => idb("readwrite", (st) => st.delete(SLOT)).catch(() => {});

  async function derive(pw, env) {
    const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", hash: "SHA-256", salt: b64(env.salt), iterations: env.iter },
      base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  }
  async function decrypt(key, env) {
    // 키가 틀리면 여기서 OperationError
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64(env.iv) }, key, b64(env.ct));
    let buf = pt;
    if (env.z === "gzip") {
      if (typeof DecompressionStream !== "function") throw new Error("이 브라우저는 너무 오래되어 열 수 없습니다. OS·브라우저를 업데이트해 주세요.");
      buf = await new Response(new Blob([pt]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
    }
    return JSON.parse(new TextDecoder().decode(buf));
  }

  function showGate(env, onData, note) {
    const gate = el("#gate"), form = el("#gateForm"), pw = el("#pw"), btn = el("#unlock"), msg = el("#gateMsg");
    gate.hidden = false;
    el("#gateAsof").textContent = env && env.generatedAt ? `${env.generatedAt} 업데이트` : "";
    msg.textContent = note || "";
    if (!env) { form.querySelectorAll("input,button").forEach((x) => x.disabled = true); return; }
    setTimeout(() => pw.focus(), 50);
    const show = el("#pwShow");
    show.onclick = () => { const on = pw.type === "password"; pw.type = on ? "text" : "password"; show.textContent = on ? "숨기기" : "보기"; show.setAttribute("aria-pressed", String(on)); pw.focus(); };
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (!pw.value) return;
      btn.disabled = true; msg.textContent = "여는 중…";
      try {
        const key = await derive(pw.value, env);
        const data = await decrypt(key, env);
        cur = { key, salt: env.salt, iter: env.iter };
        if (el("#remember").checked) { keptAt = Date.now(); await putKey({ key, salt: env.salt, iter: env.iter, t: keptAt }); }
        else { keptAt = 0; await delKey(); }
        lockTitle();
        pw.value = ""; pw.type = "password"; msg.textContent = ""; gate.hidden = true;
        onData(data);
      } catch (err) {
        msg.textContent = err && err.name === "OperationError" ? "비밀번호가 맞지 않습니다." : "열지 못했습니다. " + ((err && err.message) || "");
        btn.disabled = false; pw.select();
      }
    };
  }

  // 잠그기 단추 설명에 기억 기한
  function lockTitle() {
    const b = el("#lockBtn"); if (!b) return;
    const t = keptAt ? `잠그기 · 이 기기 기억 ${md(keptAt + KEEP_DAYS * DAY)}까지` : "잠그기";
    b.title = t; b.setAttribute("aria-label", t + " (이 기기에서 비밀번호 지우기)");
  }
  const NOTE = "kbnote-locknote";   // 잠근 까닭 → 다시 열린 비밀번호 화면에 한 번 보여 줌
  const lockNow = async (why) => { await delKey(); try { if (typeof why === "string") sessionStorage.setItem(NOTE, why); } catch (e) {} location.reload(); };
  const PWCHG = "비밀번호가 바뀌었습니다. 새 비밀번호를 넣어 주세요.", EXPIRED = `기억 기간(${KEEP_DAYS}일)이 지났습니다. 비밀번호를 한 번 다시 넣어 주세요.`;

  // 열어 둔 화면: 앱으로 돌아올 때 기억 기간·비밀번호 변경을 다시 본다(force = 시간 조건 없이 — 점검용)
  let hiddenAt = 0, checking = false;
  async function recheck(force) {
    if (!cur || checking) return false;
    if (keptAt && expired(keptAt)) { await lockNow(EXPIRED); return true; }
    if (!force && !(hiddenAt && Date.now() - hiddenAt >= RECHECK_MIN * 6e4)) return false;
    if (!navigator.onLine) return false;
    checking = true;
    try {
      const r = await fetch(DATA, { cache: "no-store" });
      if (!r.ok) return false;
      const env = await r.json();
      if (env.salt && (env.salt !== cur.salt || env.iter !== cur.iter)) { await lockNow(PWCHG); return true; }
    } catch (e) { /* 네트워크 문제면 그대로 둔다 */ }
    finally { checking = false; }
    return false;
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") hiddenAt = Date.now();
    else { recheck(false); hiddenAt = 0; }
  });

  async function boot(onData) {
    el("#lockBtn").onclick = lockNow;
    if (!(window.crypto && crypto.subtle)) return showGate(null, onData, "보안 연결(https) 주소에서만 열 수 있습니다.");
    let env;
    try {
      const r = await fetch(DATA, { cache: "no-store" });
      if (!r.ok) throw new Error(String(r.status));
      env = await r.json();
    } catch (e) {
      return showGate(null, onData, "데이터 파일을 불러오지 못했습니다. 인터넷 연결을 확인하고 다시 열어 주세요.");
    }
    const saved = await getKey();
    let note = "";
    try { note = sessionStorage.getItem(NOTE) || ""; sessionStorage.removeItem(NOTE); } catch (e) {}
    if (saved && saved.key) {
      if (saved.salt !== env.salt || saved.iter !== env.iter) { await delKey(); note = PWCHG; }
      else if (saved.t && expired(saved.t)) { await delKey(); note = EXPIRED; }
      else {
        try {
          const data = await decrypt(saved.key, env);
          cur = { key: saved.key, salt: env.salt, iter: env.iter };
          keptAt = saved.t || Date.now();
          if (!saved.t) await putKey({ key: saved.key, salt: env.salt, iter: env.iter, t: keptAt });   // 기한이 생기기 전에 기억한 키 → 오늘부터 셈
          lockTitle();
          onData(data); return;
        } catch (e) { await delKey(); note = PWCHG; }
      }
    }
    showGate(env, onData, note);
  }

  // 같은 비밀번호·salt 로 잠근 추가 파일 열기(대시보드). 파일 없음/비밀번호 다름은 구분해서 돌려준다.
  async function openExtra(file) {
    if (!cur) return { error: "locked" };
    let env;
    try {
      const r = await fetch(file, { cache: "no-store" });
      if (r.status === 404) return { error: "missing" };
      if (!r.ok) throw new Error(String(r.status));
      env = await r.json();
    } catch (e) { return { error: "network" }; }
    if (env.salt !== cur.salt || env.iter !== cur.iter) return { error: "mismatch", env };
    try { return { data: await decrypt(cur.key, env), env }; }
    catch (e) { return { error: e && e.name === "OperationError" ? "mismatch" : "broken", env }; }
  }

  return { boot, openExtra, recheck, KEEP_DAYS };
})();
