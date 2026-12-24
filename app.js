const STRATS=["PE Buyout","PE Secondary","Co-invest","Growth/VC","PD/DL","Opp Credit/SS","Credit Secondary","인프라 Debt","인프라 Equity","인프라 Secondary","부동산 Debt","부동산 Equity","항공기","Open-end/BDC","헤지펀드","ABF/CLO/구조화","GP Financing"];
const SHORT={"PE Buyout":"Buyout","PE Secondary":"PE Sec.","Co-invest":"Co-inv","Growth/VC":"Growth·VC","PD/DL":"PD·DL","Opp Credit/SS":"Opp·SS","Credit Secondary":"Credit Sec.","인프라 Debt":"인프라 D","인프라 Equity":"인프라 E","인프라 Secondary":"인프라 Sec.","부동산 Debt":"부동산 D","부동산 Equity":"부동산 E","항공기":"항공기","Open-end/BDC":"OE·BDC","헤지펀드":"HF","ABF/CLO/구조화":"ABF·CLO","GP Financing":"GP Fin."};
const STATES=["진행","관심","약정","보류","불가"];
const STATE_DESC={"약정":"올해 약정 완료(Re-up·추가 후보)","진행":"실사·심의·선정 진행 중","관심":"검토 의향 있음","보류":"일시 중단·재개 대기","불가":"규정·방침상 어려움"};
const TYPES=["연기금","공제회","보험","운용사","은행","증권","캐피탈","저축은행","기타","개인","GP","내부"];   /* 개인 = 기관이 아닌 사람(퇴사 후 PA 등) — 기관 목록·건수에서 빼고 업권 '개인'·검색으로만 */

const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let db=null, canWrite=false;
const C={meetings:null,orgs:null,people:null};
let M=[],O=[],P=[];
let tab="meetings", mSel=null, mMode="view", oSel=null, oMode="view", pSel=null, pOrg="", pMode="view", pView="org", confirmDel=false, cellSel=null;   /* pView = 인물·조직도 탭의 갈래(org 기관 조직도 · gp GP 한국 오피스) */
let cutOnly=false, showMatrix=false, starOnly=false, actOnly=false, actAll=false, actBy="date", oStarOnly=false, oQuiet=false, dRecent=false; const listY={};
const mq=matchMedia("(max-width:760px)"); const isMob=()=>mq.matches;
const BACK=`<div class="backbar"><button class="btn sm k-bk" type="button" data-back>목록</button></div>`;
function fabSync(){$("#fab").hidden=!(tab==="meetings"&&canWrite&&!$("#p-meetings").classList.contains("detail"))}
function openDetail(){if(!isMob()||!["meetings","orgs","people","reports"].includes(tab))return;const sec=$("#p-"+tab);if(!sec.classList.contains("detail")){listY[tab]=scrollY;sec.classList.add("detail")}scrollTo({top:0});fabSync();syncSoon()}
/* 주소 = 지금 보는 것(사용자 요청 2026-12-21 '3단계' 14번: 기관 → 미팅 → 뒤로가 미팅 목록으로, 탭을 바꾼 뒤 뒤로가 앱 닫힘, 새로고침하면 보던 상세가 사라짐)
   #탭 · #탭/항목(미팅·기관·인물 id, 인물 탭 조직도 = @기관 id, 운용보고서 펀드 id). 누르기로 보기가 바뀌면 기록 하나(한 번 누름 = 하나 — navTick 으로 묶음),
   검색어·거르기로 바뀐 것과 이전/다음 미팅은 주소만 바꿈(replace). 뒤로가기(popstate)·주소 고침(hashchange) = route → 그 탭·항목, 새로고침·링크 = load 끝 route.
   휴대폰 상세는 주소에 항목이 있으면 열림, 없으면 목록. '← 목록' = 바로 앞 기록이 이 탭 목록이면 뒤로, 아니면 이 기록을 목록으로. 상세의 '링크 복사' = 이 주소. */
const TABS=["meetings","orgs","demand","tap","people","dash","research","reports","lineup","reloc","gpcal"];
let routing=false,awaitPop=false,navTick=false,navClick=false,urlQ=false;
function stateHash(){const det=k=>!isMob()||$("#p-"+k).classList.contains("detail"),e=encodeURIComponent;
  if(tab==="meetings"&&mSel&&det(tab)&&M.some(x=>x.id===mSel))return`meetings/${e(mSel)}`;
  if(tab==="orgs"&&oSel&&det(tab)&&O.some(x=>x.id===oSel))return`orgs/${e(oSel)}`;
  if(tab==="people"&&pView==="gp")return"people/gp-korea";
  if(tab==="people"&&det(tab)){if(pSel&&P.some(x=>x.id===pSel))return`people/${e(pSel)}`;const o=$("#pOrg").value&&orgOf($("#pOrg").value);if(o)return`people/@${e(o.id)}`}
  if(tab==="reports"&&typeof Reports!=="undefined"&&Reports.scope&&Reports.scope())return`reports/${e(Reports.scope())}`;
  return tab}
function syncUrl(push){urlQ=false;if(routing||awaitPop||!document.body.classList.contains("ready"))return;const h="#"+stateHash();if(h===location.hash)return;
  try{if(push&&!navTick){history.pushState({nav:1,from:location.hash},"",h);navTick=true;setTimeout(()=>{navTick=false},0)}else history.replaceState(history.state,"",h)}catch(e){}}
function syncSoon(){if(urlQ)return;urlQ=true;queueMicrotask(()=>{if(urlQ)syncUrl(navClick)})}
const navMark=()=>{navClick=true;setTimeout(()=>{navClick=false},0)};
addEventListener("click",navMark,true);addEventListener("click",()=>queueMicrotask(()=>syncUrl(true)));
addEventListener("input",e=>{if(e.target&&e.target.id==="pOrg")navMark()},true);   /* 인물 탭 기관 고르기 = 조직도로 이동 */
addEventListener("change",e=>{if(e.target&&e.target.id==="rpFsel"&&!(Reports.scope&&Reports.scope()))navMark()},true);   /* 운용보고서 전체 → 펀드 상자로 펀드 = 이동(펀드 → 펀드 는 옆으로) */
function route(h){const s=String(h||"").replace(/^#/,""),i=s.indexOf("/"),t=i<0?s:s.slice(0,i);let id="";try{id=i<0?"":decodeURIComponent(s.slice(i+1))}catch(e){}
  if(!TABS.includes(t)||stateHash()===s)return;routing=true;let ok=false;   /* ok = 주소의 항목이 있음(없는 id 면 그 탭 목록 — 주소는 syncSoon 이 고침) */
  if(t==="people"){const v=id==="gp-korea"?"gp":"org";if(v!==pView){pView=v;tabStale(t)}}   /* 인물·조직도 탭의 갈래 */
  try{
    if(t==="meetings"&&id&&M.some(x=>x.id===id)){mSel=id;mMode="view";ok=true}
    else if(t==="orgs"&&id&&O.some(x=>x.id===id)){oSel=id;oMode="view";ok=true}
    else if(t==="people"&&id&&pView==="org"){const o=id[0]==="@"&&O.find(x=>x.id===id.slice(1));if(o){pOrg=o.name;pSel=null;pMode="view";$("#pOrg").value=o.name;ok=true}
      else{const p=P.find(x=>x.id===id),f=$("#pOrg");if(p){pSel=id;pMode="view";ok=true;if(f.value&&f.value!==p.org){f.value=p.org;pOrg=p.org}}}}
    const rch=t==="reports"&&typeof Reports!=="undefined"&&Reports.go?Reports.go(id):false;
    const sec=$("#p-"+t),dk=isMob()&&["meetings","orgs","people"].includes(t);
    if(dk&&ok&&!sec.classList.contains("detail")){if(tab===t)listY[t]=scrollY;sec.classList.add("detail")}
    if(t!==tab)setTab(t,false,!id&&!rch);else renderTab();   /* 항목 없이 탭만 바뀌면 그린 그대로(17번) */
    if(dk){if(ok)scrollTo({top:0});else if(sec.classList.contains("detail"))closeDetail(true)}
  }finally{routing=false}
  fabSync();syncSoon()}
// 휴대폰 뒤로가기(안드로이드 버튼·제스처)·브라우저 뒤로 = 앞 기록의 탭·항목(route). 통합 검색 창·대시보드 근거 서랍 등 덮개는 같은 주소라 route 는 그대로
addEventListener("popstate",()=>{const own=awaitPop;awaitPop=false;if(GS.after){const f=GS.after;GS.after=null;f();return}   /* 통합 검색 결과를 눌러 닫은 뒤 이동 */
  if(!$("#gs").hidden){gsClose(true);return}if(own){syncUrl(false);return}route(location.hash)});   /* own = '← 목록'이 되돌린 기록 — 화면이 이미 그 자리(그사이 다른 것을 눌렀으면 주소만 맞춤) */
function closeDetail(fromPop){const sec=$("#p-"+tab);if(!sec)return;const was=sec.classList.contains("detail");sec.classList.remove("detail");
  if(was&&!fromPop&&!routing){if(tab==="reports"&&Reports.go){Reports.go("");Reports.render()}   /* 화면을 먼저 목록으로(돌아온 popstate 는 주소만 맞춤) */
    const st=history.state;   /* '← 목록'·탭 다시 누름: 바로 앞 기록이 이 탭 목록이면 뒤로 */
    if(st&&st.nav&&st.from==="#"+tab){awaitPop=true;setTimeout(()=>{awaitPop=false},800);try{history.back()}catch(e){awaitPop=false}}
    else syncUrl(false)}   /* 다른 탭에서 바로 온 상세: 그 기록을 목록으로 바꿈 → 뒤로 = 온 곳 */
  if(tab==="meetings"&&mMode!=="view"){mMode="view";renderMMain()} if(tab==="orgs"&&oMode!=="view"){oMode="view";renderOMain()} if(tab==="people"&&pMode!=="view"){pMode="view";renderPMain()}
  confirmDel=false;requestAnimationFrame(()=>scrollTo({top:listY[tab]||0}));fabSync()}
document.addEventListener("click",e=>{if(e.target.closest("[data-back]"))closeDetail()});

function toast(m){const t=$("#toast");t.textContent=m;t.hidden=false;clearTimeout(toast._t);toast._t=setTimeout(()=>t.hidden=true,2400)}
function md(d){const [y,m,dd]=(d||"").split("-");return {y,m:+m,d:+dd}}
function wk(d){try{return "일월화수목금토"[new Date(d+"T00:00:00").getDay()]}catch(e){return ""}}
function nowIso(){return new Date().toISOString()}
function today(){return new Date(Date.now()+9*3600e3).toISOString().slice(0,10)}
function opt(sel,vals){const el=$(sel);vals.forEach(v=>el.insertAdjacentHTML("beforeend",`<option>${esc(v)}</option>`))}
opt("#mType",TYPES);opt("#oType",TYPES);opt("#dType",TYPES);opt("#mAsset",STRATS);opt("#dStrat",STRATS);
$("#legend").innerHTML=STATES.map(s=>`<span class="sg s-${s}" title="${esc(STATE_DESC[s])}">${s}</span>`).join("")+`<span class="sg s-관심 old" title="신호 날짜가 6개월 넘음 — 최근 미팅으로 확인 필요">흐린 것은 6개월 넘은 신호</span>`;

// ── 기관 매칭 ──
function orgOf(name){if(!name)return null;return O.find(o=>o.name===name||(o.aliases||[]).includes(name))||null}
function meetingsOf(o){const names=new Set([o.name,...(o.aliases||[])]);return M.filter(m=>names.has(m.org))}
function peopleOf(o){const names=new Set([o.name,...(o.aliases||[])]);return P.filter(p=>names.has(p.org))}
function orgMeets(r){const o=orgOf(r.org);return o?meetingsOf(o):M.filter(m=>m.org===r.org)}   /* 이 미팅과 같은 기관(이름·약칭)의 미팅 */
// 참석자 ↔ 인물(2026-12-21 1단계): 같은 기관(이름·약칭) 인물 중 참석자 이름 칸에 이름이 낱말로 든 사람('홍길동 팀장'·'홍길동TJ' — '홍길'은 '홍길동'에 안 맞음)
const ANB="[\\s,·/()]",ATT_TAIL="(?:팀장|부장|차장|과장|대리|주임|사원|이사|상무|전무|실장|본부장|매니저|수석|책임|선임|대표|TJ|BJ|CJ|GJ)";
const attRe=(names,g)=>new RegExp(`(^|${ANB})(${names.map(n=>n.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")).sort((a,b)=>b.length-a.length).join("|")})(?=$|${ANB}|${ATT_TAIL})`,g||"");
function orgPeopleOf(name){const o=orgOf(name);return o?peopleOf(o):P.filter(p=>p.org===name)}
// 재직 상태(사용자 요청 2026-12-21 '데이터가 덜 새게' 20번: 메모에 퇴사·휴직이 적힌 사람이 조직도에 현직처럼 남던 것) — people[].status·statusAt(알게 된 날)
// ''(재직) · '휴직'(자리는 그대로 두고 이름 옆 표시) · '퇴사'·'이동'(이 기관의 그 자리를 떠남 — 조직도 상자에서 빼고 맨 아래 '떠난 사람'), 그 밖의 말도 떠난 것으로
const pGone=p=>!!(p&&p.status&&p.status!=="휴직");
const pStTag=p=>p&&p.status?`<span class="pst${pGone(p)?" gone":""}" title="${esc(p.status+(p.statusAt?` · ${p.statusAt} 확인`:""))}">${esc(p.status)}</span>`:"";
function attPeople(who,ps){return ps.filter(p=>p.name&&p.name.length>1&&attRe([p.name]).test(who))}
let PMI={k:"",m:new Map()};
function pMeets(p){const k=M.length+"/"+P.length+"/"+O.length;   /* 인물이 참석한 미팅(최근 것 먼저) — 인물 상세 '참석한 미팅'·참석자 '미팅 n회'·기관 인물 카드가 같은 목록 */
  if(PMI.k!==k){const m=new Map(),by=new Map();M.forEach(r=>{if(!by.has(r.org))by.set(r.org,orgPeopleOf(r.org));const ps=by.get(r.org),seen=new Set();if(!ps.length)return;
      parseAtt(r.attendees).forEach(a=>attPeople(a.who,ps).forEach(x=>{if(seen.has(x.id))return;seen.add(x.id);if(!m.has(x.id))m.set(x.id,[]);m.get(x.id).push(r)}))});
    m.forEach(L=>L.sort((a,b)=>(b.date||"").localeCompare(a.date||"")));PMI={k,m}}
  return PMI.m.get(p.id)||[]}
// 다음 액션 상태(2026-12-21 1단계): 같은 기관의 더 늦은 미팅이 있으면 '후속 미팅'(흐리게), 없으면 열림 — 액션 글의 날짜(M/D)가 모두 지났으면 '날짜 지남'
function actFollow(r){if(!r.nextAction)return null;let f=null;orgMeets(r).forEach(m=>{if(m!==r&&(m.date||"")>(r.date||"")&&(!f||m.date<f.date))f=m});return f}
function actDue(r){const y0=+String(r.date||"").slice(0,4);let last="";if(!y0)return "";
  for(const x of String(r.nextAction||"").matchAll(/(?<![\d./])(\d{1,2})\/(\d{1,2})(?![\d/])/g)){const mo=+x[1],d=+x[2];if(mo<1||mo>12||d<1||d>31)continue;
    let ds=`${y0}-${String(mo).padStart(2,"0")}-${String(d).padStart(2,"0")}`;if((Date.parse(r.date)-Date.parse(ds))/864e5>60)ds=(y0+1)+ds.slice(4);   /* 12월 미팅의 '1/15' = 다음 해 */
    if(ds>last)last=ds}
  return last}
const actLate=r=>{const d=actDue(r);return d&&d<today()?d:""};

// ── 메모 파서 ──
function parseBody(text){const secs=[],take=[];let cur=null;
  (text||"").split(/\r?\n/).forEach(raw=>{const l=raw.trim();if(!l)return;
    if(l.startsWith("-->")){take.push(l.replace(/^-->\s*/,""));return}
    if(l.startsWith("*")){cur={h:l.replace(/^\*\s*/,""),b:[]};secs.push(cur);return}
    if(!cur){cur={h:"",b:[]};secs.push(cur)} cur.b.push(l.replace(/^[-•·]\s*/,""))});
  return {secs,take}}
function parseAtt(text){return (text||"").split(/\r?\n/).map(l=>l.trim()).filter(Boolean).map(l=>{const [who,...rest]=l.split(/\s+[-–:]\s+/);return {who:who.trim(),note:rest.join(" - ").trim()}})}
function memoText(r){const {m,d}=md(r.date),att=parseAtt(r.attendees);
  let s=`# ${m}/${d} ${r.category==="GP"?"GP":"LP"} 미팅 : ${r.org}${r.dept?" "+r.dept:""} ${att.map(a=>a.who).join(", ")}\n`;
  att.forEach(a=>{if(a.note)s+=`- ${a.who}: ${a.note}\n`});return s+"\n"+(r.body||"").trim()+"\n"+(r.truncated?"※ 원문 잘림 — 카톡 '전체보기'로 보완 필요\n":"")}

// ── 탭 ──
const tabY={};
/* 3단계 17번(사용자 요청 2026-12-21: 탭을 다시 누르면 처음부터 다시 그림 — 휴대폰 대시보드 1초쯤): 메뉴로 돌아온 탭(keep)은 그린 그대로 둔다 — painted[탭] === uiVer 일 때만.
   다른 곳에서 그 탭 상태를 바꾸고 여는 길(goto*·X.open·통합 검색·주소의 항목)은 늘 다시 그림. uiVer 올림 = 데이터 열기·글자 크기·휴대폰↔PC·화면 폭,
   tabStale(탭) = 숨어 있어 못 그린 것(늦게 온 데이터 — 각 탭 paint 가 부름)·관심 기관 표시(미팅 목록 맨 위 카드) */
let uiVer=1;const painted={};
function tabStale(t){painted[t]=0}
{let w0=innerWidth;addEventListener("resize",()=>{if(Math.abs(innerWidth-w0)>1){w0=innerWidth;uiVer++}})}
const PGT={meetings:"미팅노트",orgs:"기관",people:"인물·조직도",demand:"전략 수요판"};   /* 쪽 머리(#pgHd)를 함께 쓰는 탭 — 나머지는 화면마다 제 머리를 그린다 */
/* 휴대폰 아래 메뉴 '전체': 나머지 탭을 위로 펼침 */
function bnOpen(v){$("#bnMore").hidden=$("#bnBg").hidden=!v;$("#bnAll").setAttribute("aria-expanded",String(v))}
$("#bnAll").onclick=()=>bnOpen($("#bnMore").hidden);$("#bnBg").onclick=()=>bnOpen(false);
addEventListener("keydown",e=>{if(e.key==="Escape"&&!$("#bnMore").hidden)bnOpen(false)});
function setTab(t,push=true,keep=false){if(t!==tab)tabY[tab]=scrollY;tab=t;document.querySelectorAll(".tab,.bnav button").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===t?"true":"false"));
  ["meetings","orgs","demand","tap","people","dash","research","reports","lineup","reloc","gpcal"].forEach(k=>$("#p-"+k).hidden=k!==t);document.body.classList.toggle("dashmode",t==="dash");document.body.classList.toggle("rpmode",t==="reports");
  const T=PGT[t],HD=$("#pgHd"),SD=document.querySelector(`#p-${t}.split>.side`);HD.classList.toggle("db",!!T);if(T)$("#pgT").textContent=T;(SD||document.querySelector(".page")).prepend(HD);   /* 목록이 있는 탭은 쪽 제목도 목록 면 안에 */
  bnOpen(false);$("#bnAll").setAttribute("aria-selected",String(!!$(`#bnMore [data-tab="${t}"]`)));
  if(!(keep&&painted[t]===uiVer))renderTab();asofBar();window.scrollTo({top:tabY[t]||0});fabSync();if(push)syncUrl(true)}   /* 다른 탭에 다녀와도 보던 자리 그대로 */
document.querySelectorAll(".tab,.bnav [data-tab]").forEach(b=>b.onclick=()=>{bnOpen(false);if(b.dataset.tab===tab){const sec=$("#p-"+tab);   /* 현재 탭을 다시 누르면: 상세 닫기 → 맨 위로 */
  if(isMob()&&sec&&sec.classList.contains("detail"))closeDetail();else{scrollTo({top:0,behavior:smooth()});const L=sec&&sec.querySelector(".list");if(L)L.scrollTo({top:0,behavior:smooth()})}return}setTab(b.dataset.tab,true,true)});
mq.addEventListener?.("change",()=>{uiVer++;if(!isMob())document.querySelectorAll(".split.detail").forEach(s=>s.classList.remove("detail"));if(tab==="demand")renderDemand();fabSync()});
// 탭별 데이터 기준일(사용자 요청 2026-12-18): 탭 맨 위 한 줄 — 무엇의 언제 기준인지 + 보통 갱신 주기보다 오래되면 '오래됨'.
// 미팅노트 DB 탭(미팅·기관·인물·수요판)은 늘, 자기 머리에 날짜가 있는 탭은 오래됐을 때만 보인다
const ASOF_RULE={db:[14,"미팅노트 DB","새 미팅·메일 서명이 들어올 때"],dash:[4,"대시보드","평일 매일"],tap:[45,"태핑 플랜","미팅이 쌓이면"],research:[120,"리서치","분기 리포트마다"],reports:[120,"운용보고서","분기마다"],lineup:[10,"라인업","매주 금요일"],gpcal:[3,"GP 캘린더","매일"],gpkorea:[10,"GP 한국 오피스","매주 월요일"]};
let DBGEN="";const IN_OLD=21;
// 입력 경로별 최근 날짜(2026-12-21 1단계): 미팅 source 의 '카톡 … YYYY-MM-DD 게시'·'직접 입력 · YYYY-MM-DD'(날짜가 없으면 createdAt), 인물 source 의 '메일 서명 YYYY-MM-DD'
function inputDates(){const k=[],d=[],g=[];M.forEach(m=>{const x=String(m.source||"");let y=/카톡.*?(\d{4}-\d{2}-\d{2})/.exec(x);if(y)k.push(y[1]);
    else if((y=/직접 입력\D{0,4}(\d{4}-\d{2}-\d{2})/.exec(x)))d.push(y[1]);else if(/직접 입력/.test(x)&&m.createdAt)d.push(String(m.createdAt).slice(0,10))});
  P.forEach(p=>{for(const y of String(p.source||"").matchAll(/메일 서명 (\d{4}-\d{2}-\d{2})/g))g.push(y[1])});
  const mx=a=>a.sort().pop()||"";return {kakao:mx(k),direct:mx(d),sig:mx(g)}}
function asofHtml(k,when,extra){const r=ASOF_RULE[k],d=(String(when||"").match(/\d{4}-\d{2}-\d{2}/)||[""])[0];if(!r||!d)return "";
  const n=Math.round((Date.parse(today())-Date.parse(d))/864e5),old=n>r[0];
  return `<span class="al-k">${esc(r[1])}</span> <span>기준 <b>${esc(String(when).slice(0,16))}</b>${n>0?` <span class="al-ago">${esc(ago(d)||n+"일 전")}</span>`:""}</span>${extra?` · ${extra}`:""}${old&&!String(extra||"").includes("al-old")?` · <span class="al-old" title="${esc(`보통 ${r[2]} 갱신 — ${r[0]}일 넘게 그대로입니다`)}">오래됨(보통 ${esc(r[2])})</span>`:""}`}
function asofBar(){const el=$("#asofLn");if(!el)return;const t=tab;
  const set=(k,w,x)=>{if(t!==tab)return;const h=asofHtml(k,w,x),old=h.includes("al-old");el.innerHTML=h;el.hidden=!h||(!["db","gpkorea"].includes(k)&&!old);el.classList.toggle("old",old)};   /* 머리에 날짜가 이미 있는 탭(대시보드·태핑·리서치·운용보고서·라인업)은 오래됐을 때만 */
  if(t==="people"&&pView==="gp"){el.hidden=true;return GpKorea.data().then(D=>{if(D&&pView==="gp")set("gpkorea",D.asof)})}
  if(["meetings","orgs","people","demand"].includes(t)){const I=inputDates();
    if(t==="people")return set("db",DBGEN,I.sig?`메일 서명 반영 ${esc(sdate(I.sig))}`:"");
    if(t!=="meetings"||!M[0])return set("db",DBGEN,"");
    const last=[I.kakao,I.direct].sort().pop(),n=last?Math.round((Date.parse(today())-Date.parse(last))/864e5):0;   /* 새 미팅 입력이 IN_OLD일 넘게 없으면 '오래됨'(DB 시각은 기사·서명 반영으로도 바뀌어 미팅 입력이 멈춘 걸 못 보여 줌) */
    return set("db",DBGEN,`최근 미팅 ${esc(sdate(M[0].date))}${I.kakao||I.direct?` · 입력 ${[I.kakao&&`카톡 ${esc(sdate(I.kakao))}`,I.direct&&`직접 ${esc(sdate(I.direct))}`].filter(Boolean).join(" · ")}`:""}${n>IN_OLD?` · <span class="al-old" title="카톡 원문(txt)이나 미팅 텍스트를 Claude 에 주면 반영합니다">오래됨(새 미팅 입력 ${n}일 없음)</span>`:""}`)}
  if(t==="tap"){const T=Tap.data();return set("tap",T&&T.asof,T&&T.asof?`작성 뒤 미팅 ${M.filter(m=>m.date>T.asof&&m.category!=="시장정보").length}건`:"")}
  el.hidden=true;const mod={dash:Dash,research:Research,reports:Reports,lineup:Lineup,gpcal:GpCal}[t];
  if(mod)mod.data().then(D=>{if(D)set(t,t==="lineup"?(D.asof||D.generatedAt):D.generatedAt,t==="dash"&&D.asof?`기준일 ${esc(D.asof)}`:"")})}
function renderTab(){({meetings:()=>{renderMList();renderMMain()},orgs:()=>{renderOList();renderOMain()},demand:renderDemand,tap:()=>Tap.render(),people:renderPeople,dash:()=>Dash.render(),research:()=>Research.render(),reports:()=>Reports.render(),lineup:()=>Lineup.render(),reloc:()=>Reloc.render(),gpcal:()=>GpCal.render()})[tab]();painted[tab]=uiVer;syncSoon()}
function gotoOrg(name){const o=orgOf(name);if(!o){toast("기관 프로필이 아직 없습니다. 기관 탭에서 추가하세요.");return}oSel=o.id;oMode="view";setTab("orgs");openDetail()}
function goOrg(id){oSel=id;oMode="view";setTab("orgs");openDetail()}   /* 다른 탭(태핑 플랜 등)에서 기관 상세로 */
function gotoMeeting(id){mSel=id;mMode="view";setTab("meetings");if(isMob()){openDetail();return}setTimeout(()=>{const el=document.querySelector(`#mList [data-id="${CSS.escape(id)}"]`);if(el)el.scrollIntoView({block:"nearest"})},30)}
function gotoPerson(id){const p=P.find(x=>x.id===id);if(!p)return;pView="org";pSel=id;pMode="view";const f=$("#pOrg");if(f.value&&f.value!==p.org){f.value=p.org;pOrg=p.org}setTab("people");openDetail()}   /* 다른 기관으로 거른 상태면 그 사람 기관으로(조직도도 그 기관) */

function nOrg(){return O.filter(o=>o.type!=="개인").length}

// ═════ 검색 ═════
// 여러 단어는 모두 들어 있어야 맞음. 각 단어는 기관 약칭(DB의 aliases: 교공→한국교직원공제회)과
// 아래 한·영 표기 묶음(블루아울↔Blue Owl)으로 넓혀서 찾는다. 공개 코드이므로 일반 GP명·업계 용어만 둔다.
const SYN=[["blue owl","블루아울","블루 아울"],["apollo","아폴로"],["blackrock","블랙록"],["blackstone","블랙스톤"],["carlyle","칼라일"],["kkr","케이케이알"],
  ["ares","아레스"],["brookfield","브룩필드"],["hamilton lane","해밀턴레인","해밀턴 레인"],["stepstone","스텝스톤"],["neuberger","누버거","뉴버거"],["golub","골럽","골룹"],
  ["oaktree","오크트리"],["bain","베인"],["partners group","파트너스그룹","파트너스 그룹"],["ardian","아디안","아르디안"],["macquarie","맥쿼리"],["goldman","골드만"],
  ["morgan stanley","모건스탠리","모건 스탠리"],["pimco","핌코"],["sixth street","식스스트리트"],["tpg","티피지"],["permira","퍼미라"],["warburg","워버그"],
  ["silver point","실버포인트"],["centerbridge","센터브릿지"],["crescent","크레센트"],["sculptor","스컬프터","스컵터"],["eurazeo","유라제오"],["digital bridge","디지털브릿지","digitalbridge"],
  ["farallon","패럴론","파랄론"],["benefit street","bsp"],["lexington","렉싱턴"],["wellington","웰링턴"],["jefferies","제프리스"],["oak hill","오크힐","oha"],
  ["private debt","pd","사모대출","사모 대출"],["private credit","프라이빗 크레딧","사모신용"],["direct lending","dl","직접대출"],["secondary","세컨더리","세컨"],
  ["buyout","바이아웃"],["co-invest","코인베","공동투자","co-investment"],["infra","인프라","infrastructure"],["real estate","부동산"],["re-up","리업"],
  ["blind","블라인드","블펀"],["capital call","캐피탈콜","캐피털콜","캐콜"],["hedge fund","헤지펀드","헤지 펀드"],["aircraft","항공기"],["gp financing","gp 파이낸싱","gp파이낸싱"],
  ["evergreen","에버그린"],["open-end","오픈엔드","오픈 엔드"],["bdc","비디씨"],["clo","씨엘오"],["sma","에스엠에이"],
  // 카톡 직급 약어(원문엔 TJ·GJ로 적혀 있음). DL=대리는 Direct Lending 과 겹쳐서 넣지 않음
  ["팀장","tj"],["부장","bj"],["차장","cj"],["과장","gj"]];
let ORGKEY=new Map(),HAY=new Map(),hlCache={q:null,re:null};
function indexSearch(){ORGKEY=new Map();O.forEach(o=>[o.name,...(o.aliases||[])].forEach(k=>{if(k)ORGKEY.set(k.toLowerCase(),o)}));HAY=new Map();hlCache={q:null,re:null}}
function expand(t){const alts=new Set([t]);SYN.forEach(g=>{if(g.includes(t))g.forEach(x=>alts.add(x))});
  const o=ORGKEY.get(t);if(o)[o.name,...(o.aliases||[])].forEach(x=>alts.add(x.toLowerCase()));return [...alts]}
function terms(q){let s=(q||"").trim().toLowerCase();if(!s)return [];const T=[];
  SYN.flat().filter(x=>x.includes(" ")).sort((a,b)=>b.length-a.length).forEach(ph=>{if(s.includes(ph)){T.push(expand(ph));s=s.split(ph).join(" ")}});  // 띄어쓴 이름은 한 단어로
  s.split(/\s+/).filter(Boolean).forEach(t=>T.push(expand(t)));return T}
const hits=(hay,T)=>T.every(alts=>alts.some(a=>hay.includes(a)));
const hayO=o=>[o.name,...(o.aliases||[]),o.type,o.summary,o.prefs,o.hr,Object.keys(o.signals||{}).join(" "),o.own?[o.own.group,...(o.own.holders||[]).map(h=>h.n),...(o.own.pending||[]).map(p=>p.n)].join(" "):""].join(" ").toLowerCase();
function hayP(p){const o=orgOf(p.org);return [p.name,p.org,...(o?[o.name,...(o.aliases||[])]:[]),p.dept,p.team,p.title,p.note].join(" ").toLowerCase()}
function hayM(r){let h=HAY.get(r.id);if(h)return h;const o=orgOf(r.org);
  h=[r.org,...(o?[o.name,...(o.aliases||[])]:[]),r.dept,r.attendees,r.body,r.raw?rawText(r):"",r.nextAction,r.kbAttendees,(r.tags||[]).join(" "),(r.assets||[]).join(" "),mFunds(r).map(x=>x.fund).join(" "),r.category,r.orgType].join(" ").toLowerCase();HAY.set(r.id,h);return h}
/* 미팅 '논의한 펀드'(그 밖에 ② 2026-12-21, docs/CONVERT.md funds): [{fund: 그때 라인업 펀드 이름, r: 반응, q?: 펀드 이름이 원문에 없어 고른 근거}].
   누르면 지금 라인업의 그 펀드 연동 서랍(이름이 바뀌었으면 lineup.js fundBy 가 같은 연결 규칙으로 찾음) */
const mFunds=m=>(Array.isArray(m.funds)?m.funds:[]).filter(x=>x&&x.fund);
const frTag=x=>typeof Lineup!=="undefined"&&Lineup.frTag?Lineup.frTag(x):esc(x.r||"언급");
function luOpenByName(n){if(typeof Lineup==="undefined")return;Lineup.data().then(d=>{const f=d&&Lineup.fundBy(n);if(f)Lineup.openLink(f.no);else toast(d?"지금 라인업에 없는 펀드입니다(빠졌거나 이름이 크게 바뀜).":"라인업을 열지 못했습니다.")})}
const fdLine=m=>{const L=mFunds(m);return L.length?`<span class="s fd"><b>논의 펀드</b> ${L.map(x=>`${esc(x.fund)} · ${esc(x.r||"언급")}${x.q?" (추정)":""}`).join(" / ")}</span>`:""};

// ═════ 미팅노트 ═════
function authorsRefresh(){const el=$("#mAuthor"),cur=el.value;const set=[...new Set(M.map(m=>(m.kbAttendees||"").split(/[,·\/]/)[0].trim()).filter(Boolean))].sort();
  el.innerHTML=`<option value="">작성자 전체</option>`+set.map(a=>`<option${a===cur?" selected":""}>${esc(a)}</option>`).join("")}
function mFiltered(){const T=terms($("#mq").value),c=$("#mCat").value,t=$("#mType").value,a=$("#mAsset").value,au=$("#mAuthor").value,f=$("#mFlag").value;
  const L=M.filter(r=>(!c||(r.category||"LP")===c)&&(!t||r.orgType===t)&&(!a||(r.assets||[]).includes(a))&&(!au||(r.kbAttendees||"").includes(au))&&(!cutOnly||r.truncated)&&(!newOnly||NEWS.has(r.id)||UPDS.has(r.id))&&
    (!starOnly||STAR.m.has(r.id))&&(!actOnly||(!!r.nextAction&&(actAll||!actFollow(r))))&&   /* 다음 액션: 기본은 열린 것만, '후속 있음'을 누르면 후속 미팅이 있는 것도 */
    (!f||(f==="원문 잘림"?r.truncated:(r.flags||[]).some(x=>x.startsWith(f))))&&
    (!T.length||hits(hayM(r),T)));
  if(actOnly&&actBy==="org"){const last={};L.forEach(r=>{if(!last[r.org]||r.date>last[r.org])last[r.org]=r.date});   /* 기관별: 최근 액션이 있는 기관부터 */
    return L.slice().sort((x,y)=>(last[y.org]||"").localeCompare(last[x.org]||"")||x.org.localeCompare(y.org,"ko")||(y.date||"").localeCompare(x.date||""))}
  return L}
// ── 읽기 도우미: 검색어 강조·금액 강조·미리보기 ──
const reEsc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function hlRe(q){if(hlCache.q===q)return hlCache.re;const alts=[...new Set(terms(q).flat())].sort((a,b)=>b.length-a.length);
  hlCache={q,re:alts.length?new RegExp(`(<[^>]+>|&(?:amp|lt|gt|quot);)|(${alts.map(a=>reEsc(esc(a))).join("|")})`,"gi"):null};return hlCache.re}
function hl(html,q){const re=q&&hlRe(q);if(!re)return html;  // 이미 이스케이프된 html 의 글자 부분에서만 검색어를 <mark>
  return html.replace(re,(m,keep,hit)=>keep||`<mark>${hit}</mark>`)}
// 본문은 적힌 순서·문장 그대로 보여준다: *소제목 → 소제목, --> 줄 → 제자리에 시사점 표시, 나머지 → 불릿(앞의 -·•만 뗌)
function bodyHtml(r,q){const out=[];let sec=null,ul=null;
  (r.body||"").split(/\r?\n/).forEach(raw=>{const l=raw.trim();if(!l)return;
    if(l.startsWith("*")){sec={h:l.replace(/^\*\s*/,""),parts:[]};out.push(sec);ul=null;return}
    if(!sec){sec={h:"",parts:[]};out.push(sec)}
    if(l.startsWith("-->")){sec.parts.push({take:l.replace(/^-->\s*/,"")});ul=null;return}
    if(!ul){ul={li:[]};sec.parts.push(ul)}ul.li.push(l.replace(/^[-•·]\s*/,""))});
  const cutHere=`<p class="cutline" style="margin-top:6px">여기서 원문이 잘렸습니다</p>`;
  return out.map(s=>`<div class="sec">${s.h?`<h3>${hl(esc(s.h),q)}</h3>`:""}${s.parts.map(p=>p.take!=null?`<div class="take"><p>${hl(esc(p.take),q)}</p></div>`
    :`<ul>${p.li.map(b=>`<li>${hl(esc(b),q)}${r.truncated&&b===r.truncAt?cutHere:""}</li>`).join("")}</ul>`).join("")}</div>`).join("")}
function firstHit(line,q){const l=line.toLowerCase();let best=null;terms(q).flat().forEach(a=>{const i=l.indexOf(a);if(i>=0&&(!best||i<best.i))best={i,n:a.length}});return best}
function snippet(line,q){const h=firstHit(line,q);if(!h)return esc(line);
  const a=Math.max(0,h.i-24),b=Math.min(line.length,h.i+h.n+60);return (a?"…":"")+hl(esc(line.slice(a,b)),q)+(b<line.length?"…":"")}
// 원문(raw) 줄: 카톡 머리(날짜, 이름 : )를 떼고, 첫 메시지의 첫 줄(미팅 머리: 날짜·기관·참석자)은 목록 제목과 겹치므로 뺀다
const KHEAD=/^\d{4}년 \d{1,2}월 \d{1,2}일 (오전|오후) \d{1,2}:\d{2}, (.+?) : /;
// 원문 탭: 카톡 내보내기 머리(날짜·시각·"이름 : ")는 떼고 올린 사람 이름만 보여준다(사용자 요청). 저장된 raw 는 그대로.
// 카톡 표시 이름("[KB] 홍길동 과장님") → DB 표기("홍길동 과장")는 미팅 기록의 source(… 게시 · 게시자)에서 맞춘다(코드에 이름을 두지 않음)
let POSTER=new Map();
function indexPosters(){POSTER=new Map();const cnt={};
  M.forEach(r=>{const h=KHEAD.exec(r.raw||""),s=/게시 · ([^·(]+?)\s*(?:\(|·|$)/.exec(r.source||"");if(h&&s){const k=h[2]+"\u0000"+s[1].trim();cnt[k]=(cnt[k]||0)+1}});
  Object.entries(cnt).sort((a,b)=>b[1]-a[1]).forEach(([k])=>{const [raw,name]=k.split("\u0000");if(!POSTER.has(raw))POSTER.set(raw,name)})}
const posterName=n=>POSTER.get(n)||n.replace(/^\[[^\]]*\]\s*/,"").replace(/님$/,"").trim();
function rawParts(r){const parts=[];let cur=null;   // [{who, text}] — 같은 사람이 이어 올린 메시지는 한 덩어리로
  (r.raw||"").split("\n").forEach(l=>{const h=KHEAD.exec(l);
    if(h){const who=posterName(h[2]),t=l.slice(h[0].length);if(cur&&cur.who===who)cur.lines.push("",t);else{cur={who,lines:[t]};parts.push(cur)}}
    else{if(!cur){cur={who:"",lines:[]};parts.push(cur)}cur.lines.push(l)}});
  return parts.map(p=>({who:p.who,text:p.lines.join("\n").replace(/\n{3,}/g,"\n\n").trim()})).filter(p=>p.text)}
const rawText=r=>rawParts(r).map(p=>(p.who?p.who+"\n":"")+p.text).join("\n\n");
const rawHtml=(r,q)=>rawParts(r).map(p=>`<div class="rawpart">${p.who?`<div class="rawwho">${esc(p.who)}</div>`:""}<div class="rawtext">${hl(esc(p.text),q)}</div></div>`).join("");
function rawLines(r){const L=(r.raw||"").split("\n").map(l=>l.replace(KHEAD,"").trim()).filter(l=>l&&!/^-{3,}/.test(l));return L.length>1?L.slice(1):L}
// 미리보기는 요약정리(body) 기준. 검색어가 원문에만 있으면 원문 줄에서 찾아 보여준다
function preview(r,q){const {secs,take}=parseBody(r.body),lines=[...secs.flatMap(s=>s.b),...(q?rawLines(r).map(l=>l.replace(/^[-•·*]\s*/,"")):[])];
  if(q){const hit=[...take,...lines,r.nextAction||"",...parseAtt(r.attendees).map(a=>a.who+" "+a.note),(r.tags||[]).join(" ")].find(l=>firstHit(l,q));if(hit)return snippet(hit,q)}
  return take[0]?`<span class="arrow">→</span> ${esc(take[0])}`:esc(lines[0]||"")}
let seenAt="",newOnly=false;const NEWS=new Set(),UPDS=new Set();
const CAT_CLS={"GP":"gp","시장정보":"intel","내부":"inner"};
function renderMList(){const f=mFiltered(),L=$("#mList"),q=$("#mq").value.trim().toLowerCase();
  $("#mCnt").textContent=f.length===M.length?`${M.length}건`:`${f.length}건 / 전체 ${M.length}건`;   /* 업데이트 시각은 탭 맨 위 기준일 줄(asofBar) */
  const cat=$("#mCat").value;document.querySelectorAll("#mQuick [data-cat]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.cat===cat?"true":"false"));
  const nb=$("#mNewOnly");nb.hidden=!NEWS.size&&!UPDS.size;nb.querySelector("span").textContent=NEWS.size+UPDS.size;nb.setAttribute("aria-pressed",newOnly?"true":"false");
  const sb=$("#mStarOnly"),nStar=M.filter(r=>STAR.m.has(r.id)).length+O.filter(o=>STAR.o.has(o.id)).length;sb.querySelector("span").textContent=nStar||"";sb.setAttribute("aria-pressed",starOnly?"true":"false");
  const nA=M.filter(r=>r.nextAction),nFol=nA.filter(r=>actFollow(r)).length,ab=$("#mActOnly");ab.querySelector("span").textContent=nA.length-nFol;ab.setAttribute("aria-pressed",actOnly?"true":"false");
  ab.title=`다음 액션 — 열림 ${nA.length-nFol}건 · 후속 미팅 있음 ${nFol}건`;
  const aa=$("#mActAll");aa.hidden=!actOnly||!nFol;aa.querySelector("span").textContent=nFol;aa.setAttribute("aria-pressed",String(actAll));
  const ag=$("#mActBy");ag.hidden=!actOnly;ag.querySelectorAll("[data-by]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.by===actBy)));
  const nf=["mType","mAsset","mAuthor","mFlag"].filter(i=>$("#"+i).value).length;$("#mFt").textContent=nf?`필터 ${nf}`:"필터";$("#mFt").setAttribute("aria-pressed",nf?"true":"false");
  jumpFill(null);
  const top=starOnly?starOrgsHtml():"";
  if(!M.length){L.innerHTML=`<div class="empty">아직 미팅노트가 없습니다.</div>`;return}
  if(!f.length){L.innerHTML=top+`<div class="empty">${starOnly&&!M.some(r=>STAR.m.has(r.id))?"★ 표시한 미팅이 없습니다. 미팅을 열고 ‘☆ 관심’을 누르면 여기에 모입니다(이 기기에만 저장).":actOnly&&!q?(M.some(r=>r.nextAction)&&!actAll?"열린 다음 액션이 없습니다. ‘후속 있음’을 누르면 후속 미팅이 있는 것도 봅니다.":"다음 액션이 적힌 미팅이 없습니다."):"조건에 맞는 미팅이 없습니다. 검색어나 필터를 바꿔 보세요."}</div>`;wireStarOrgs(L);return}
  const byOrg=actOnly&&actBy==="org",gk=r=>byOrg?r.org:(r.date||"").slice(0,7);   /* 다음 액션 · 기관별이면 기관으로 묶는다 */
  const per={};f.forEach(r=>{const k=gk(r);per[k]=(per[k]||0)+1});let last=null;
  L.innerHTML=top+f.map(r=>{const {y,m,d}=md(r.date),k=gk(r),att=parseAtt(r.attendees).map(a=>a.who).join(", "),cat=r.category||"LP";
    const head=k!==last?(byOrg?`<div class="mhead">${hl(esc(k),q)}<span>${per[k]}건</span></div>`:`<div class="mhead" data-ym="${k}">${y}년 ${m}월<span>${per[k]}건</span></div>`):"";last=k;
    const badge=NEWS.has(r.id)?`<span class="badge new">NEW</span>`:UPDS.has(r.id)?`<span class="badge upd">수정</span>`:"";
    const fol=r.nextAction?actFollow(r):null,late=r.nextAction&&!fol?actLate(r):"";
    const pv=actOnly?`<span class="nlab">다음 액션</span>${fol?` <span class="nxs fol">후속 미팅 ${esc(sdate(fol.date))}</span>`:late?` <span class="nxs due">날짜 지남</span>`:""} ${hl(esc(r.nextAction),q)}`:preview(r,q);
    return head+`<button type="button" class="item${r.id===mSel?" on":""}${actOnly&&fol?" fol":""}" data-id="${esc(r.id)}"><div class="date"><b>${d}</b>${byOrg?`${m}월`:wk(r.date)}</div>
      <div style="min-width:0"><div class="ttl">${STAR.m.has(r.id)?`<span class="smark" title="관심">★</span>`:""}${cat!=="LP"?`<span class="cattag ${CAT_CLS[cat]||""}">${esc(cat)}</span>`:""}${hl(esc(r.org),q)}${r.dept?` <span class="mdept">${hl(esc(r.dept),q)}</span>`:""}${badge}</div>
      <div class="sub2">${hl(esc(att||r.kbAttendees||""),q)}</div>
      ${pv?`<div class="pv${actOnly?" act":""}">${pv}</div>`:""}
      <div class="chips">${(r.assets||[]).slice(0,3).map(t=>`<span class="chip asset">${esc(SHORT[t]||t)}</span>`).join("")}${r.truncated?`<span class="chip cut">원문 잘림</span>`:""}${(r.flags||[]).some(x=>x.startsWith("내부용"))?`<span class="chip flag">내부용</span>`:""}${!actOnly&&r.nextAction&&!fol?`<span class="chip nxa${late?" due":""}">다음 액션${late?" · 날짜 지남":""}</span>`:""}</div></div></button>`}).join("");
  wireStarOrgs(L);jumpFill(byOrg?null:per)}
// ★ 모아보기: 관심 기관을 목록 맨 위에 카드로(누르면 기관 상세), 그 아래 관심 미팅
function starOrgsHtml(){const os=O.filter(o=>STAR.o.has(o.id)).map(o=>({o,last:lastMeet(o),n:meetingsOf(o).length})).sort((a,b)=>(b.last||"").localeCompare(a.last||"")||a.o.name.localeCompare(b.o.name,"ko"));
  return `<div class="mhead">관심 기관<span>${os.length}곳</span></div>`+(os.length?`<div class="starorgs">${os.map(({o,last,n})=>`<button type="button" class="so" data-soid="${esc(o.id)}"><b>★ ${esc(o.name)}</b><small>${esc(o.type)} · 미팅 ${n}건${last?` · 최근 ${esc(last.slice(5).replace("-","/"))}`:""}</small></button>`).join("")}</div>`
    :`<div class="empty" style="padding:14px 18px">★ 표시한 기관이 없습니다. 기관 상세에서 ‘☆ 관심’을 누르세요.</div>`)+`<div class="mhead">관심 미팅<span>${M.filter(r=>STAR.m.has(r.id)).length}건</span></div>`}
function wireStarOrgs(L){L.querySelectorAll("[data-soid]").forEach(b=>b.onclick=e=>{e.stopPropagation();oSel=b.dataset.soid;oMode="view";setTab("orgs");openDetail()})}
// 월 이동: 목록이 길어(휴대폰 230건 ≈ 화면 35장) 달을 골라 바로 간다. 두 달 이상일 때만 보인다
function jumpFill(per){const J=$("#mJump");if(!J)return;const ks=per?Object.keys(per).sort().reverse():[];J.hidden=ks.length<2;
  J.innerHTML=`<option value="">월 이동</option>`+ks.map(k=>`<option value="${k}">${+k.slice(0,4)}년 ${+k.slice(5)}월 · ${per[k]}건</option>`).join("")}
const stickTop=()=>{const b=document.querySelector(".band");return b?Math.round(b.offsetHeight+(parseFloat(getComputedStyle(b).top)||0)):0};   /* 고정된 헤더의 아래 끝 */
const smooth=()=>matchMedia("(prefers-reduced-motion:reduce)").matches?"auto":"smooth";
function ago(d){const n=Math.round((Date.parse(today())-Date.parse(d))/864e5);return n<=0?"오늘":n===1?"어제":n<7?`${n}일 전`:n<35?`${Math.round(n/7)}주 전`:n<365?`${Math.round(n/30)}개월 전`:""}
function renderMMain(){const W=$("#mMain");syncSoon();if(mMode!=="view")return renderMForm();
  const r=M.find(x=>x.id===mSel);if(!r){const f=!isMob()&&$("#mList .item");if(f&&f.dataset.id!==mSel){mSel=f.dataset.id;renderMList();return renderMMain()}   /* PC: 빈 칸 대신 맨 위(최근) 미팅 */
    W.innerHTML=`<div class="empty">왼쪽에서 미팅을 선택하세요.</div>`;return}
  const {y,m,d}=md(r.date),att=parseAtt(r.attendees),{secs}=parseBody(r.body),o=orgOf(r.org),q=$("#mq").value.trim().toLowerCase();
  const inner=(r.flags||[]).some(x=>x.startsWith("내부용"));
  const list=mFiltered(),i=list.findIndex(x=>x.id===r.id),newer=i>0?list[i-1]:null,older=i>=0&&i<list.length-1?list[i+1]:null,ops=orgPeopleOf(r.org);
  const cut=r.truncated?`<div class="trunc"><div style="flex:1;min-width:0"><b>원문 잘림, 보완 필요</b><div>카톡 내보내기에서 긴 메시지 뒷부분이 잘렸습니다. 카톡 '전체보기'에서 확인한 내용을 Claude에 주면 보완합니다.</div>${r.truncAt?`<q>${esc(r.truncAt)}</q>`:""}</div></div>`:"";
  const nav=(x,dir)=>x?`<button type="button" class="pn-b ${dir}" data-nav="${esc(x.id)}"><small class="${dir==="newer"?"k-bk":"k-fw"}">${dir==="newer"?"더 최근":"더 이전"}</small><b>${esc(x.org)}</b><span>${esc(x.date)}</span></button>`:`<span></span>`;
  W.innerHTML=`<div class="backbar"><button class="btn sm k-bk" type="button" data-back>목록</button><span class="grow"></span>${starBtn("m",r.id,"btn sm")}<button class="btn sm" id="mCopyM" type="button">메모 복사</button>${LINKB("meetings/"+encodeURIComponent(r.id),"btn sm")}</div>
  <div class="head"><div class="t">
    <h2>${o?`<button class="link" id="mOrg" type="button">${hl(esc(r.org),q)}</button>`:hl(esc(r.org),q)}${r.dept?` <span class="h-dept">${hl(esc(r.dept),q)}</span>`:""}</h2>
    <div class="h-m"><b>${y}.${String(m).padStart(2,"0")}.${String(d).padStart(2,"0")} (${wk(r.date)})</b>${ago(r.date)?` · ${ago(r.date)}`:""} · ${esc(r.category||"LP")}${r.orgType?" · "+esc(r.orgType):""}</div>
    <div class="chips">${inner?`<span class="chip flag">내부용 · 외부 공유 금지</span>`:""}${(r.assets||[]).map(t=>`<span class="chip asset">${esc(t)}</span>`).join("")}</div></div>
    <div class="actions">${starBtn("m",r.id)}<button class="btn" id="mCopy" type="button">메모 복사</button>${LINKB("meetings/"+encodeURIComponent(r.id))}${canWrite?`<button class="btn" id="mEdit" type="button">수정</button>`:""}</div></div>
  <div class="body mbody"><div class="mcol">
    ${r.raw?`<div class="seg" role="group" aria-label="보기"><button type="button" data-view="memo" aria-pressed="true">요약정리</button><button type="button" data-view="raw" aria-pressed="false">원문</button></div>`:""}
    <div class="memo">${bodyHtml(r,q)}</div>
    ${r.raw?`<div class="raw" hidden>${r.rawShared?`<p class="legacy">여러 미팅을 한 메시지로 올린 원문입니다.</p>`:""}${rawHtml(r,q)}</div>`:""}
    ${r.truncated&&!secs.some(s=>s.b.includes(r.truncAt))?`<p class="cutline">원문이 잘린 노트입니다</p>`:""}
    ${cut}
  </div><aside class="mside">
    ${r.nextAction?(()=>{const f=actFollow(r),late=f?"":actLate(r);   /* 후속 미팅이 있으면 흐리게 + 그 미팅으로, 없고 액션 날짜가 지났으면 '날짜 지남' */
      return `<div class="next${f?" fol":""}"><span>다음 액션${late?` <em class="nxs due">날짜 지남 · ${esc(sdate(late))}</em>`:""}</span>${hl(esc(r.nextAction),q)}${f?`<button type="button" class="nx-go" data-nav="${esc(f.id)}">후속 미팅 ${esc(sdate(f.date))}</button>`:""}</div>`})():""}
    ${mFunds(r).length?`<div class="mfd"><span class="lab">논의한 라인업 펀드</span>${mFunds(r).map(x=>`<button type="button" class="mfd-b" data-lufd="${esc(x.fund)}" title="펀드 연동 정보(약정 기관·제안·논의 이력)"><b>${hl(esc(x.fund),q)}</b><span class="mfd-t">${frTag(x)}</span></button>`).join("")}</div>`:""}
    ${att.length?`<div class="attendees"><span class="lab">참석자</span>${att.map(a=>{const ps=attPeople(a.who,ops),one=ps.length===1?ps[0]:null,L=one?pMeets(one):[],prev=one&&L.find(x=>x!==r&&(x.date||"")<(r.date||""));
      const info=one?[one.dept,one.team,one.title].filter(Boolean).join(" · "):"";   /* 소개가 없으면 인물의 부서·팀·직급 */
      return `<div class="att"><b>${attWho(a.who,ps,q)}</b>${one&&one.status?pStTag(one).replace('title="',`title="지금 `):""}<div>${a.note?hl(esc(a.note),q):info?`<span class="ro">${esc(info)}</span>`:"<span class='ro'>소개 없음</span>"}${L.length?`<small class="att-n">미팅 ${L.length}회${prev?` · 이전 ${esc(sdate(prev.date))}`:""}</small>`:""}</div></div>`}).join("")}</div>`:""}
    ${oflowHtml(r,o)}
    <div class="meta"><div><span>작성·당사 참석</span>${esc(r.kbAttendees)||"—"}</div><div><span>최종 수정</span>${r.updatedAt?esc(r.updatedAt.slice(0,10)):"—"}</div>
      ${(r.tags||[]).length?`<div class="tags"><span>태그</span>${(r.tags||[]).map(t=>`<button type="button" class="chip tag" data-tag="${esc(t)}">#${esc(t)}</button>`).join("")}</div>`:""}</div>
    <div class="m-tools">${fxBtn("meeting",r.id,"mFix")}<button class="btn sm" id="mPrint" type="button" title="이 미팅노트 인쇄·PDF(A4)">인쇄·PDF</button></div>
  </aside>
    ${newer||older?`<div class="pn">${nav(newer,"newer")}${nav(older,"older")}</div>`:""}
  </div>`;
  $("#mCopy").onclick=$("#mCopyM").onclick=()=>{const rv=W.querySelector(".raw");copy(rv&&!rv.hidden?rawText(r):memoText(r))};
  W.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{const raw=b.dataset.view==="raw";W.querySelector(".memo").hidden=raw;W.querySelector(".raw").hidden=!raw;
    W.querySelectorAll("[data-view]").forEach(x=>x.setAttribute("aria-pressed",String(x===b)))});const e=$("#mEdit");if(e)e.onclick=()=>{mMode="edit";confirmDel=false;renderMMain()};
  W.querySelectorAll("[data-nav]").forEach(b=>b.onclick=()=>{mSel=b.dataset.nav;renderMList();renderMMain();syncUrl(false);   /* 이전/다음 = 옆으로 — 기록을 쌓지 않음(뒤로 = 들어온 곳) */
    if(isMob())scrollTo({top:0});else{W.scrollIntoView({block:"nearest"});const el=document.querySelector(`#mList [data-id="${CSS.escape(mSel)}"]`);if(el)el.scrollIntoView({block:"nearest"})}});
  W.querySelectorAll("[data-tag]").forEach(b=>b.onclick=()=>{$("#mq").value=b.dataset.tag;renderMList();if(isMob())closeDetail();else renderMMain()});
  W.querySelectorAll("[data-pid]").forEach(b=>b.onclick=()=>gotoPerson(b.dataset.pid));
  W.querySelectorAll("[data-lufd]").forEach(b=>b.onclick=()=>luOpenByName(b.dataset.lufd));
  const mo=$("#mOrg");if(mo)mo.onclick=()=>gotoOrg(r.org);const og=W.querySelector("[data-goorg]");if(og)og.onclick=()=>gotoOrg(r.org);
  $("#mFix").onclick=()=>{mMode="fix";renderMMain();W.scrollIntoView({block:"start"});if(isMob())scrollTo({top:0})};$("#mPrint").onclick=()=>printDoc(printName());}
// 참석자 이름 칸: 맞는 인물 이름은 인물 상세로 가는 단추(같은 기관 인물만)
function attWho(who,ps,q){if(!ps.length)return hl(esc(who),q);const re=attRe(ps.map(p=>p.name),"g");let out="",i=0,m;
  while((m=re.exec(who))){const s=m.index+m[1].length,p=ps.find(x=>x.name===m[2]);out+=hl(esc(who.slice(i,s)),q)+`<button type="button" class="link att-p" data-pid="${esc(p.id)}" title="${esc(p.name)} — 인물 상세">${hl(esc(m[2]),q)}</button>`;i=s+m[2].length}
  return out+hl(esc(who.slice(i)),q)}
// 같은 기관 미팅 흐름(2026-12-21 1단계): 이 기관의 바로 앞·뒤 미팅(날짜 + 한 줄 요지), n건 중 몇 번째, 지금 전략 신호, 기관 상세로
function oflowHtml(r,o){const L=orgMeets(r).slice().sort((a,b)=>(a.date||"").localeCompare(b.date||"")||String(a.id).localeCompare(String(b.id))),i=L.indexOf(r),prev=i>0?L[i-1]:null,next=i>=0&&i<L.length-1?L[i+1]:null;
  const sig=o?Object.entries(o.signals||{}).sort((a,b)=>STATES.indexOf(a[1].s)-STATES.indexOf(b[1].s)||STRATS.indexOf(a[0])-STRATS.indexOf(b[0])):[];
  if(!o&&!prev&&!next)return "";
  const gist=m=>{const {secs,take}=parseBody(m.body);return take[0]||secs.flatMap(s=>s.b)[0]||m.nextAction||""};
  const b=(m,dir)=>m?`<button type="button" class="of-b ${dir}" data-nav="${esc(m.id)}"><small>${dir==="prev"?"이전 미팅":"다음 미팅"} · ${esc(m.date)}${m.dept?` · ${esc(m.dept)}`:""}</small><span>${esc(gist(m))}</span></button>`:"";
  return `<div class="oflow"><span class="lab">이 기관 미팅 · ${L.length>1?`${L.length}건 중 ${i+1}번째`:"이번이 처음"}</span>${b(prev,"prev")}${b(next,"next")}
    ${sig.length?`<div class="of-sig">${sig.map(([k,v])=>`<span class="sg s-${esc(v.s)}${sigOld(v)?" old":""}" title="${esc(sigTip(k,v))}">${esc(SHORT[k]||k)}</span>`).join("")}</div>`:""}
    ${o?`<button type="button" class="link of-go" data-goorg>${esc(o.name)} 상세</button>`:""}</div>`}
function renderMForm(){const fx=mMode==="fix",r0=mMode==="edit"||fx?M.find(x=>x.id===mSel)||{}:{date:today(),category:"LP"},r=fx?fxView("meeting",r0):r0;
  $("#mMain").innerHTML=BACK+`<form id="mFrm" novalidate><h2 class="frm-h">${fx?"미팅노트 정정 요청":mMode==="edit"?"미팅노트 수정":"새 미팅노트"}</h2>${fx?FX_HINT:""}
    <div class="row"><label>미팅일<input id="fDate" type="date" value="${esc(r.date)}"></label>
      <label>기관명<input id="fOrg" list="orgNames" value="${esc(r.org)}" placeholder="예: 군인공제회"></label>
      <label>부서·팀<input id="fDept" value="${esc(r.dept)}" placeholder="예: 기업금융2팀"></label>
      <label>업권<select id="fType"><option value=""></option>${TYPES.map(t=>`<option${t===r.orgType?" selected":""}>${t}</option>`).join("")}</select></label>
      <label>구분<select id="fCat">${["LP","GP","시장정보","내부"].map(t=>`<option${t===(r.category||"LP")?" selected":""}>${t}</option>`).join("")}</select></label></div>
    <datalist id="orgNames">${O.map(o=>`<option value="${esc(o.name)}">`).join("")}</datalist>
    <label>참석자 <span class="hint">한 줄에 한 명 · 이름 직급 - 소개</span><textarea id="fAtt" rows="3">${esc(r.attendees)}</textarea></label>
    ${fx?"":`<label>미팅 내용 <span class="hint">*섹션 / - 불릿 / --> 시사점</span><textarea id="fBody" rows="12" placeholder="*조직/인사 및 운용 규모&#10;- …&#10;*최근 투자현황/계획&#10;- …&#10;--> …">${esc(r.body)}</textarea></label>`}
    <div><div class="hint" style="margin-bottom:5px">관련 전략</div><div class="checks">${STRATS.map((s,i)=>`<label><input type="checkbox" id="fa${i}" value="${esc(s)}"${(r.assets||[]).includes(s)?" checked":""}>${esc(s)}</label>`).join("")}</div></div>
    <div class="row"><label>다음 액션<input id="fNext" value="${esc(r.nextAction)}"></label><label>작성·당사 참석<input id="fKb" value="${esc(r.kbAttendees)}" placeholder="예: 원동민 주임"></label></div>
    <div class="row"><label>태그 <span class="hint">쉼표 구분</span><input id="fTags" value="${esc((r.tags||[]).join(", "))}"></label></div>
    <div class="checks"><label><input type="checkbox" id="fInner"${(r.flags||[]).some(x=>x.startsWith("내부용"))?" checked":""}>내부용(외부 공유 금지)</label><label><input type="checkbox" id="fCut"${r.truncated?" checked":""}>원문 잘림 — 보완을 마쳤으면 체크 해제</label></div>
    ${fx?fxNoteHtml("meeting",r0.id):""}
    <div class="formbar">${fx?"":mMode==="edit"?(confirmDel?`<span class="confirm">이 미팅노트를 삭제할까요? <button class="btn danger" id="dYes" type="button">삭제</button><button class="btn" id="dNo" type="button">취소</button></span>`:`<button class="btn danger" id="dDel" type="button">삭제</button>`):""}
      <span class="grow"></span><button class="btn" id="fCancel" type="button">취소</button><button class="btn primary" type="submit" id="fSave">${fx?"정정 요청에 담기":"저장"}</button></div></form>`;
  $("#fCancel").onclick=()=>{const wasNew=mMode==="new";mMode="view";if(wasNew&&isMob())closeDetail();else renderMMain()};
  const dd=$("#dDel");if(dd)dd.onclick=()=>{confirmDel=true;keepForm(renderMForm,"#mFrm")};
  const dy=$("#dYes");if(dy)dy.onclick=async()=>{try{await C.meetings.doc(mSel).delete();mSel=null;mMode="view";confirmDel=false;toast("삭제했습니다.");closeDetail()}catch(e){toast("삭제하지 못했습니다.")}};
  const dn=$("#dNo");if(dn)dn.onclick=()=>{confirmDel=false;keepForm(renderMForm,"#mFrm")};
  $("#fOrg").addEventListener("change",()=>{const o=orgOf($("#fOrg").value.trim());if(o&&!$("#fType").value)$("#fType").value=o.type});
  $("#mFrm").onsubmit=async e=>{e.preventDefault();const date=$("#fDate").value,org=$("#fOrg").value.trim();
    if(!date||!org){toast("미팅일과 기관명을 입력하세요.");return}
    if(fx){const sp=s=>s.split(",").map(x=>x.trim()).filter(Boolean);
      fxSubmit("meeting",r0,{date,org,dept:$("#fDept").value.trim(),orgType:$("#fType").value,category:$("#fCat").value,attendees:$("#fAtt").value.trim(),assets:STRATS.filter((s,i)=>$("#fa"+i).checked),
        nextAction:$("#fNext").value.trim(),kbAttendees:$("#fKb").value.trim(),tags:sp($("#fTags").value),flags:formFlags(r0),truncated:$("#fCut").checked},()=>{mMode="view";renderMMain()});return}
    const old=mMode==="edit"?M.find(x=>x.id===mSel)||{}:{};const split=s=>s.split(",").map(x=>x.trim()).filter(Boolean);
    const data={...old,date,org,dept:$("#fDept").value.trim(),orgType:$("#fType").value,category:$("#fCat").value,attendees:$("#fAtt").value.trim(),body:$("#fBody").value.trim(),
      assets:STRATS.filter((s,i)=>$("#fa"+i).checked),nextAction:$("#fNext").value.trim(),kbAttendees:$("#fKb").value.trim(),tags:split($("#fTags").value),flags:formFlags(old),truncated:$("#fCut").checked,updatedAt:nowIso()};
    delete data.id;if(!data.createdAt)data.createdAt=data.updatedAt;
    await write(C.meetings,mMode==="edit"?mSel:null,data,id=>{mSel=id;mMode="view"},"#fSave")}}
/* 표시는 내부용·원문 잘림 둘뿐 — 이름·날짜 확인 같은 메모는 앱에 적지 않는다(사용자 요청 2026-12-24) */
function formFlags(r){const f=r.flags||[],on=$("#fInner").checked,was=f.some(x=>x.startsWith("내부용"));return on===was?f:on?[...f,"내부용"]:f.filter(x=>!x.startsWith("내부용"))}
function keepForm(fn,sel){const vals=[...document.querySelectorAll(sel+" input,"+sel+" select,"+sel+" textarea")].map(el=>[el.id,el.type==="checkbox"?el.checked:el.value]);fn();vals.forEach(([id,v])=>{const el=document.getElementById(id);if(!el)return;if(el.type==="checkbox")el.checked=v;else el.value=v})}
$("#mList").addEventListener("click",e=>{const b=e.target.closest(".item");if(!b)return;mSel=b.dataset.id;mMode="view";renderMList();renderMMain();if(isMob())openDetail();else if(innerWidth<=900)$("#mMain").scrollIntoView()});
["mq","mCat","mType","mAsset","mAuthor","mFlag"].forEach(i=>$("#"+i).addEventListener("input",()=>{renderMList();if(!isMob())renderMMain()}));  // PC는 상세의 검색어 강조·이전/다음도 갱신
document.querySelectorAll("#mQuick [data-cat]").forEach(b=>b.onclick=()=>{$("#mCat").value=b.dataset.cat;renderMList();if(!isMob())renderMMain()});
$("#mNewOnly").onclick=()=>{newOnly=!newOnly;renderMList()};
$("#mStarOnly").onclick=()=>{starOnly=!starOnly;renderMList();if(!isMob())renderMMain()};
$("#mActOnly").onclick=()=>{actOnly=!actOnly;renderMList();if(!isMob())renderMMain()};
$("#mActAll").onclick=()=>{actAll=!actAll;renderMList();if(!isMob())renderMMain()};
document.querySelectorAll("#mActBy [data-by]").forEach(b=>b.onclick=()=>{actBy=b.dataset.by;renderMList();if(!isMob())renderMMain()});
$("#mFt").onclick=()=>$("#mFilters").classList.toggle("open");
$("#mNew").onclick=$("#fab").onclick=()=>{if(!canWrite)return toast("이 링크에서는 수정 권한이 없습니다.");mMode="new";confirmDel=false;renderMMain();openDetail()};

// ═════ 기관 ═════
function lastMeet(o){const ms=meetingsOf(o);return ms.length?ms.reduce((a,b)=>a.date>b.date?a:b).date:""}
// 전략 신호 나이(사용자 요청 2026-12-18): 6개월(SIG_OLD일) 넘은 신호는 흐리게. 신호 날짜 뒤 미팅(최근 SIG_OLD일, 시장정보 제외)에 나온 전략 = '신호 확인' 후보
const SIG_OLD=180;function sdate(d){const x=md(d);return d?x.m+"/"+x.d:""}
function sigAgo(d){return ago(d)||"1년 넘음"}
function stratShort(k){return SHORT[k]||k}   /* 수요판 전략 짧은 이름 — lineup.js 처럼 SHORT 이름이 겹치는 파일에서 */
function sigOld(v){return !!(v&&v.date&&(Date.parse(today())-Date.parse(v.date))/864e5>SIG_OLD)}
function sigTip(k,v){return `${k}: ${v.s}${v.note?" — "+v.note:""}${v.date?` (${v.date}${sigOld(v)?" · "+sigAgo(v.date)+" — 오래된 신호":""})`:""}`}
function sigUpd(o){if(o.type==="GP"||o.type==="내부"||o.type==="개인")return [];const out={},t0=Date.parse(today());
  meetingsOf(o).forEach(m=>{if(m.category==="시장정보"||(t0-Date.parse(m.date))/864e5>SIG_OLD)return;(m.assets||[]).forEach(k=>{if(!STRATS.includes(k))return;const v=(o.signals||{})[k];if(v&&v.date&&m.date<=v.date)return;
    if(!out[k]||m.date>out[k].m.date)out[k]={k,v,m}})});
  return Object.values(out).sort((a,b)=>b.m.date.localeCompare(a.m.date)||STRATS.indexOf(a.k)-STRATS.indexOf(b.k))}
function sigUpdHtml(o){const L=sigUpd(o);return L.length?`<div class="sigup"><div class="sigup-h"><b>신호 확인</b><span>신호 날짜 뒤 미팅에 다시 나온 전략 — 미팅을 보고 갱신할지 확인</span></div>${L.map(({k,v,m})=>`<button type="button" class="sigup-r" data-mid="${esc(m.id)}"><b>${esc(SHORT[k]||k)}</b><span>${v?`<span class="sg s-${esc(v.s)}">${esc(v.s)}</span> ${esc(sdate(v.date))} 기준`:`<span class="ro">신호 없음</span>`}</span><span class="d">${esc(sdate(m.date))} 미팅</span></button>`).join("")}</div>`:""}
function oGroups(){const el=$("#oGroup");if(!el)return;const cur=el.value,c={};O.forEach(o=>{const g=o.own&&o.own.group;if(g&&!OWN_PUB.test(g))c[g]=(c[g]||0)+1});
  const gs=Object.entries(c).filter(([,n])=>n>1).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],"ko"));el.hidden=!gs.length;
  el.innerHTML=`<option value="">그룹 전체</option>`+gs.map(([g,n])=>`<option value="${esc(g)}"${g===cur?" selected":""}>${esc(g)} (${n})</option>`).join("")}
/* 6개월 무미팅(사용자 요청 2026-12-21 '2단계' 8번): 진행·관심 신호나 대시보드 약정(기관별 약정·약정내역)이 있는 LP 인데 마지막 미팅이 180일 넘음(또는 없음) */
const QUIET=180,LPX=/^(GP|내부|개인)$/;
function quietOf(o){if(!o||LPX.test(o.type||""))return null;const sig=Object.values(o.signals||{}).some(v=>v&&(v.s==="진행"||v.s==="관심")),z=DZ?dzOf(o):null,com=!!(z&&(z.n||z.rows.length));
  if(!sig&&!com)return null;const last=lastMeet(o),days=last?Math.floor((Date.parse(today())-Date.parse(last))/864e5):Infinity;return days>QUIET?{days,last,sig,com}:null}
let dzWait=null;function needDZ(){if(DZ||dzWait||typeof Dash==="undefined")return;dzWait=Dash.data().then(D=>{if(D&&!DZ)DZ=dzIndex(D);dzWait=null;if(tab==="orgs")renderOList()},()=>{dzWait=null})}
/* 목록의 '최근 미팅' 칸: 올해면 M/D, 지난해면 'YY.M */
const oDay=d=>d?(d.slice(0,4)===today().slice(0,4)?sdate(d):`'${d.slice(2,4)}.${+d.slice(5,7)}`):"없음";
const oUsd=o=>{const z=DZ&&dzOf(o);return z?z.usd:0};
function oFiltered(){const T=terms($("#oq").value),t=$("#oType").value,g=($("#oGroup")||{}).value,srt=($("#oSort")||{}).value||(oQuiet?"quiet":"");   /* 무미팅만 볼 땐 기본이 오래 안 만난 순 */
  const L=O.filter(o=>(t?o.type===t:o.type!=="개인"||T.length)&&(!g||(o.own&&(o.own.group===g||(o.own.pending||[]).some(p=>p.grp===g))))&&(!oStarOnly||STAR.o.has(o.id))&&(!oQuiet||quietOf(o))&&(!T.length||hits(hayO(o),T)))
   .map(o=>({o,last:lastMeet(o),n:meetingsOf(o).length,usd:srt==="usd"?oUsd(o):0}));
  const byName=(a,b)=>a.o.name.localeCompare(b.o.name,"ko"),recent=(a,b)=>(b.last||"").localeCompare(a.last||"")||byName(a,b);
  return L.sort(srt==="quiet"?(a,b)=>(a.last||"").localeCompare(b.last||"")||byName(a,b):srt==="name"?byName:srt==="usd"?(a,b)=>b.usd-a.usd||recent(a,b):recent)}
function renderOList(){needDZ();const srt=($("#oSort")||{}).value||"",f=oFiltered(),L=$("#oList");$("#oCnt").textContent=f.length===nOrg()?`${f.length}곳`:`${f.length}곳 / 전체 ${nOrg()}곳`;
  const sb=$("#oStarOnly"),ns=O.filter(o=>STAR.o.has(o.id)).length;sb.querySelector("span").textContent=ns||"";sb.setAttribute("aria-pressed",oStarOnly?"true":"false");
  const qb=$("#oQuiet"),QL=O.map(quietOf).filter(Boolean);qb.querySelector("span").textContent=QL.length||"";qb.setAttribute("aria-pressed",oQuiet?"true":"false");
  qb.title=`진행·관심 신호나 대시보드 약정이 있는데 ${QUIET}일 넘게 미팅이 없는 LP — 신호 ${QL.filter(q=>q.sig).length}곳 · 약정 ${QL.filter(q=>q.com).length}곳${DZ?"":" (대시보드를 여는 중)"}`;
  if(!f.length){L.innerHTML=`<div class="empty">${oStarOnly&&!ns?"★ 표시한 기관이 없습니다. 기관 상세에서 ‘☆ 관심’을 누르세요(이 기기에만 저장).":oQuiet?"180일 넘게 미팅이 없는 신호·약정 LP 가 없습니다.":"조건에 맞는 기관이 없습니다."}</div>`;return}
  L.innerHTML=`<div class="oi-h"><span>기관</span><span>최근 미팅</span><span>무미팅</span></div>`+f.map(({o,last,n,usd})=>{const sg=Object.entries(o.signals||{}).filter(([k,v])=>v.s==="진행"||v.s==="관심"),q=quietOf(o),days=last?Math.max(0,Math.floor((Date.parse(today())-Date.parse(last))/864e5)):null;
    return `<button type="button" class="item oi${o.id===oSel?" on":""}" data-id="${esc(o.id)}"><div class="oi-n">
      <div class="ttl">${STAR.o.has(o.id)?`<span class="smark" title="관심">★</span>`:""}${esc(o.name)}${rgRecent(o).length?`<span class="rgflag" title="${esc(rgRecent(o)[0].t)}">조직·인사 ${esc(rgDay(rgRecent(o)[0].d).slice(5))}</span>`:""}</div><div class="sub2">${esc(o.type)}${o.own&&o.own.group&&!OWN_PUB.test(o.own.group)?` · ${esc(o.own.group)}${(o.own.pending||[]).some(p=>p.grp)?" → "+esc(o.own.pending.find(p=>p.grp).grp):""}`:""}${srt==="usd"&&usd?` · 약정 USD ${n2(usd/1e6,1)}M`:""}</div>
      <div class="chips">${sg.slice(0,4).map(([k,v])=>`<span class="sg s-${esc(v.s)}${sigOld(v)?" old":""}" title="${esc(sigTip(k,v))}">${esc(SHORT[k]||k)}</span>`).join("")}</div></div>
      <div class="oi-c${q&&!last?" old":""}"${last?` title="최근 미팅 ${esc(last)}"`:""}><b>${esc(oDay(last))}</b>${n?`<small>${n}건</small>`:""}</div>
      <div class="oi-c${q?" qt old":""}"${q?` title="${esc(`${q.sig?"진행·관심 신호":""}${q.sig&&q.com?" · ":""}${q.com?"대시보드 약정":""}이 있는데 ${q.last?q.days+"일째":"기록된"} 미팅 없음`)}"`:""}>${days==null?"–":`${days}일`}</div></button>`}).join("")}
function renderOMain(){const W=$("#oMain");syncSoon();if(oMode!=="view")return renderOForm();
  const o=O.find(x=>x.id===oSel);if(!o){const f=!isMob()&&$("#oList .item");if(f&&f.dataset.id!==oSel){oSel=f.dataset.id;renderOList();return renderOMain()}
    W.innerHTML=`<div class="empty">왼쪽에서 기관을 선택하세요.</div>`;return}
  const ms=meetingsOf(o).sort((a,b)=>b.date.localeCompare(a.date)),ps=peopleOf(o),sig=Object.entries(o.signals||{}).sort((a,b)=>STATES.indexOf(a[1].s)-STATES.indexOf(b[1].s));
  W.innerHTML=BACK+`<div class="head"><div class="t"><h2>${esc(o.name)}</h2>
    <div class="h-m">${esc(o.type)} · 미팅 ${ms.length}건${ms[0]?` · 최근 ${esc(ms[0].date)}`:""} · 인물 ${ps.length}명${(o.aliases||[]).length?` · 약칭 ${(o.aliases||[]).map(esc).join(", ")}`:""}</div>${succLine(o)}</div>
    <div class="actions">${starBtn("o",o.id)}${ps.length?`<button class="btn" id="oChart" type="button">조직도</button>`:""}<button class="btn" id="oBrief" type="button" title="미팅 전 공유용 요약 — 화면에 있는 내용만(스탠스·선호·신호·최근 미팅·논의한 펀드·다음 액션·약정·담당자)">브리핑 복사</button><button class="btn" id="oPaper" type="button" title="브리핑과 같은 내용을 A4 한 쪽으로 — 인쇄·PDF">한 장 요약</button>${LINKB("orgs/"+encodeURIComponent(o.id))}${fxBtn("org",o.id,"oFix","btn")}${canWrite?`<button class="btn" id="oMeet" type="button">+ 미팅 추가</button>`:""}${canWrite?`<button class="btn" id="oEdit" type="button">수정</button>`:""}</div></div>
  <nav class="o-jump" aria-label="이 기관 바로가기" hidden></nav>
  <div class="body obody"><div class="ocol">
    ${(()=>{const L=ms.filter(m=>m.nextAction&&!actFollow(m));   /* 열린 다음 액션 = 이 기관의 가장 최근 미팅 액션(그 뒤 미팅이 없음) */
      return L.length?`<div class="next o-nx"><span>열린 다음 액션</span>${L.map(m=>{const late=actLate(m);return `<button type="button" class="o-nxr" data-mid="${esc(m.id)}"><small>${esc(m.date)} 미팅${late?` · <em class="nxs due">날짜 지남</em>`:""}</small>${esc(m.nextAction)}</button>`}).join("")}</div>`:""})()}
    ${o.summary?`<div class="sec o-st" data-ojs="st"><h3>최신 스탠스</h3><p>${esc(o.summary)}</p></div>`:""}
    ${ms.length?`<div class="sec o-rc" data-ojs="rc"><h3>최근 미팅 <span class="h-sub">${ms.length>3?`전체 ${ms.length}건 중 최근 3건`:`${ms.length}건`}</span></h3><div class="timeline">${ms.slice(0,3).map(m=>{const t1=mTake1(m);
      return `<button type="button" class="tl" data-mid="${esc(m.id)}"><span class="d">${esc(m.date)}</span><span style="min-width:0"><b>${esc(m.dept||m.category||"")}</b> ${esc(parseAtt(m.attendees).map(a=>a.who).join(", "))}${t1?`<span class="s">${esc(t1)}</span>`:""}${fdLine(m)}</span></button>`}).join("")}</div>${ms.length>3?`<button type="button" class="qbtn o-rcall" data-ojgo="tl">미팅 이력 전체 ${ms.length}건</button>`:""}</div>`:""}
    <div class="kv o-kv">${[["선호·제약",o.prefs],["티켓",o.ticket],["심사·의사결정",o.process],["조직·인사",o.hr]].filter(x=>x[1]).map(([k,v])=>`<div><span>${k}</span>${esc(v)}</div>`).join("")}</div>
    ${sig.length||sigUpd(o).length?`<div class="sec o-sig" data-ojs="sig"><h3>전략 시그널</h3>${sig.length?`<div class="sigrows">${sig.map(([k,v])=>`<div class="sigrow${sigOld(v)?" old":""}" title="${esc(sigTip(k,v))}"><b>${esc(k)}</b><span class="sg s-${esc(v.s)}">${esc(v.s)}</span><span>${esc(v.note)}</span><span class="d">${esc(v.date||"")}${sigOld(v)?`<small>${esc(sigAgo(v.date))}</small>`:""}</span></div>`).join("")}</div>`:""}${sigUpdHtml(o)}</div>`:""}
    <div id="oFit" class="sec o-fit" data-ojs="fit" hidden></div>
    ${oTalkHtml(ms)}
    ${o.type==="GP"?`<div id="oLuf" class="sec o-luf" data-ojs="luf" hidden></div>`:""}
    ${tapOrgHtml(o)}
    ${rfList(o).length?`<div class="sec o-rfp" id="oRfp" data-ojs="rfp"></div>`:""}
    <div class="sec o-tl" data-ojs="tl"><h3>미팅 이력</h3>${ms.length?`<div class="timeline">${ms.map(m=>{const {secs,take}=parseBody(m.body);const first=(take.length?take:secs.flatMap(s=>s.b)).slice(0,2).join(" / ");
      return `<button type="button" class="tl" data-mid="${esc(m.id)}"><span class="d">${esc(m.date)}</span><span style="min-width:0"><b>${esc(m.dept||m.category||"")}</b> ${esc(parseAtt(m.attendees).map(a=>a.who).join(", "))}${m.truncated?` <span class="chip cut">원문 잘림</span>`:""}<span class="s">${esc(first)}</span>${fdLine(m)}${m.nextAction?`<span class="s nx"><b>다음 액션</b> ${esc(m.nextAction)}</span>`:""}</span></button>`}).join("")}</div>`:`<p class="ro">기록된 미팅이 없습니다.</p>`}</div>
  </div><aside class="oside">
    ${o.own?`<div class="sec o-own" data-ojs="own">${ownHtml(o)}</div>`:""}
    ${rgList(o).length?`<div class="sec o-rg" data-ojs="rg"><h3>조직·인사 변동</h3>${reorgHtml(o,3)}</div>`:""}
    <div id="oDash" class="sec dzorg" data-ojs="dz" hidden></div>
    <div id="oRp" class="sec o-rp" data-ojs="rp" hidden></div>
    ${ps.length?`<div class="sec o-ppl" data-ojs="ppl"><h3>인물${(n=>n?` <span class="h-sub">연락처 ${n}명</span>`:"")(ps.filter(hasC).length)}</h3><div class="pgrid">${ps.sort((a,b)=>pGone(a)-pGone(b)||(b.lastSeen||"").localeCompare(a.lastSeen||"")).slice(0,18).map(p=>`<button type="button" class="pcard${pGone(p)?" gone":""}" data-pid="${esc(p.id)}"><b>${esc(p.name)}</b> ${esc(p.title||"")}${pStTag(p)}${cDot(p)}<div class="sub2">${esc([p.dept,p.team].filter(Boolean).join(" · ")||pNote(p))}</div>${(L=>L.length?`<div class="pc-n">미팅 ${L.length}회 · 최근 ${esc(sdate(L[0].date))}</div>`:"")(pMeets(p))}</button>`).join("")}</div>${ps.length>18?`<p class="basis">외 ${ps.length-18}명은 인물·조직도 탭에서 볼 수 있습니다.</p>`:""}</div>`:""}
  </aside>
    <p class="basis o-bs">${esc(o.basis||"")}${o.updatedAt?` · 최종 수정 ${esc(o.updatedAt.slice(0,10))}`:""}</p>
  </div>`;
  W.querySelectorAll("[data-mid]").forEach(b=>b.onclick=()=>gotoMeeting(b.dataset.mid));
  W.querySelectorAll("[data-tapc]").forEach(b=>b.onclick=()=>{Tap.open(b.dataset.tapc);setTab("tap")});
  W.querySelectorAll("[data-pid]").forEach(b=>b.onclick=()=>gotoPerson(b.dataset.pid));
  W.querySelectorAll("[data-lufd]").forEach(b=>b.onclick=()=>luOpenByName(b.dataset.lufd));
  drawRfp(o);
  W.querySelectorAll(".own-c[data-oid]").forEach(b=>b.onclick=()=>{oSel=b.dataset.oid;oMode="view";renderOList();renderOMain();if(isMob())scrollTo({top:0});else $("#oMain").scrollIntoView({block:"nearest"})});
  const c=$("#oChart");if(c)c.onclick=()=>{pOrg=o.name;pSel=null;pMode="view";pView="org";$("#pOrg").value=o.name;setTab("people");openDetail()};
  const om=$("#oMeet");if(om)om.onclick=()=>{if(!canWrite)return toast("이 링크에서는 수정 권한이 없습니다.");mMode="new";setTab("meetings");openDetail();setTimeout(()=>{$("#fOrg").value=o.name;$("#fType").value=o.type},0)};
  const e=$("#oEdit");if(e)e.onclick=()=>{oMode="edit";renderOMain()};
  W.querySelectorAll("[data-succ]").forEach(b=>b.onclick=()=>goOrg(b.dataset.succ));
  $("#oBrief").onclick=()=>shareText(`${o.name} 브리핑`,briefText(o),"브리핑을 복사했습니다 — 카톡·메일에 붙여 넣으세요.");
  $("#oPaper").onclick=()=>openPaper(orgPaperHtml(o),`KB_GIS_기관_${o.name}_${today().replace(/-/g,"")}`,`${o.name} 한 장 요약`);
  $("#oFix").onclick=()=>{oMode="fix";renderOMain();W.scrollIntoView({block:"start"});if(isMob())scrollTo({top:0})};
  W.querySelectorAll("[data-ojgo]").forEach(b=>b.onclick=()=>ojGo(b.dataset.ojgo));
  fillODash(o);fillORp(o);fillOFit(o);fillOLuf(o);ojBar()}
/* 논의한 라인업 펀드(그 밖에 ②, 2026-12-21 — 개선 점검 21번): 이 기관 미팅의 funds 를 펀드별로, 최근 논의 먼저(펀드마다 날짜·반응 이력). 누르면 펀드 연동 서랍 */
function oTalks(ms){const G=new Map();ms.forEach(m=>mFunds(m).forEach(x=>{const a=G.get(x.fund)||[];if(!a.some(t=>t.m===m))a.push({m,x});G.set(x.fund,a)}));return [...G]}   /* ms = 최근 먼저 */
function oTalkHtml(ms){const L=oTalks(ms);if(!L.length)return "";
  return `<div class="sec o-tk" data-ojs="tk"><h3>논의한 라인업 펀드 <span class="h-sub">미팅 기록 기준 ${L.length}개 · 최근 논의 먼저</span></h3><div class="fitrows">${L.map(([n,a])=>`<button type="button" class="fitrow tkrow" data-lufd="${esc(n)}"><span class="f"><b>${esc(n)}</b><small>${a.slice(0,4).map(t=>`${esc(t.m.date)} ${esc(t.x.r||"언급")}${t.x.q?" (추정)":""}`).join(" · ")}${a.length>4?` 외 ${a.length-4}건`:""}</small></span><span class="k">${frTag(a[0].x)}</span></button>`).join("")}</div></div>`}
/* 제안할 펀드(사용자 요청 2026-12-21 '2단계' 7번): 라인업 모집 중·상시 모집·모집 예정 펀드 중 이 기관 신호(진행·관심·약정)와 전략이 맞고 아직 약정하지 않은 것 — lineup.js fitFor */
function fillOFit(o){const el=$("#oFit");if(!el||typeof Lineup==="undefined"||!Lineup.fitFor)return;
  Lineup.fitFor(o).then(L=>{if(oSel!==o.id||!el.isConnected)return;if(!L.length){el.hidden=true;ojBar();return}
    const ms=meetingsOf(o),tk=f=>(Lineup.talksOf?Lineup.talksOf(f.no):[]).find(t=>ms.includes(t.m));   /* 이 기관과 이 펀드를 논의한 가장 최근 미팅 */
    const row=x=>{const t=tk(x.f);return `<button type="button" class="fitrow" data-lu="${x.f.no}"><span class="no">${x.f.no}</span><span class="f"><b>${esc(x.f.fund)}</b><small>${esc(x.f.gp)} · ${esc(x.f.status)}${t?` · 논의 ${esc(t.m.date)}`:""}</small></span><span class="k">${t?frTag(t.x):""}${x.hit.map(([k,v])=>Lineup.sgTag(k,v)).join("")}${Lineup.oeTag(x.ov)}</span></button>`};
    const top=L.slice(0,6),rest=L.slice(6);
    el.hidden=false;el.innerHTML=`<h3>제안할 펀드 <span class="h-sub">라인업 모집 중·상시 모집 ${L.length}개 · 이 기관 전략 신호와 맞고 아직 약정 전</span></h3>
      <div class="fitrows">${top.map(row).join("")}</div>${rest.length?`<div class="fitrows" hidden>${rest.map(row).join("")}</div><button type="button" class="btn sm fitmore">${rest.length}개 더 보기</button>`:""}`;
    el.querySelectorAll("[data-lu]").forEach(b=>b.onclick=()=>Lineup.openLink(+b.dataset.lu));
    const mo=el.querySelector(".fitmore");if(mo)mo.onclick=()=>{mo.previousElementSibling.hidden=false;mo.remove()};ojBar()}).catch(()=>{el.hidden=true})}
/* 운용사 기관 상세 '라인업 펀드'(그 밖에 ①, 2026-12-21): 이 운용사 라인업 펀드(이름·모집 상태) — lineup.js byGp(운용사 이름 규칙은 lineup-link.js). 누르면 펀드 연동 서랍 */
function fillOLuf(o){const el=$("#oLuf");if(!el||typeof Lineup==="undefined"||!Lineup.byGp)return;
  Lineup.byGp(o).then(L=>{if(oSel!==o.id||!el.isConnected)return;if(!L.length){el.hidden=true;ojBar();return}
    const row=f=>`<button type="button" class="fitrow" data-lu="${f.no}"><span class="no">${f.no}</span><span class="f"><b>${esc(f.fund)}</b><small>${esc([f.ac,f.type&&f.type!=="-"?f.type:""].filter(Boolean).join(" · "))}</small></span><span class="k">${Lineup.pill(f)}</span></button>`;
    const n=L.filter(f=>/모집 중|상시 모집|모집 예정/.test(f.status||"")).length;
    el.hidden=false;el.innerHTML=`<h3>라인업 펀드 <span class="h-sub">이 운용사 ${L.length}개${n?` · 모집 중·상시·예정 ${n}개`:""}</span></h3><div class="fitrows">${L.map(row).join("")}</div>`;
    el.querySelectorAll("[data-lu]").forEach(b=>b.onclick=()=>Lineup.openLink(+b.dataset.lu));ojBar()}).catch(()=>{el.hidden=true})}
/* 기관 상세 '운용보고서'(그 밖에 ③, 2026-12-21 — 개선 점검 25번): 이 기관이 약정한 피투자펀드의 운용보고서(대시보드 약정내역 — 이 운용사 경유 · 같은 피투자펀드 다른 경로)
   + 이 기관이 국내 운용사·해외 GP 인 보고서. 기준일 · 부실(Non-accrual)·이슈자산 높음/중간 — 누르면 운용보고서 탭의 그 펀드(reports.js heldBy, 맞춤 규칙은 docs/REPORTS.md '보유 기관') */
const RP_ROLE={hold:"약정",path:"같은 피투자펀드 다른 경로",mgr:"이 기관이 국내 운용사",gp:"이 기관이 해외 GP"};
function rpFlags(f){const c={high:0,mid:0,low:0};Reports.issuesOf(f).forEach(i=>{if(c[i.level]!=null)c[i.level]++});return {na:(f.nonaccrual||[]).length,wl:(f.watchlist||[]).length,...c}}
function fillORp(o){const el=$("#oRp");if(!el||typeof Reports==="undefined"||!Reports.heldBy)return;
  Reports.heldBy(o).then(L=>{if(oSel!==o.id||!el.isConnected)return;if(!L.length){el.hidden=true;el.innerHTML="";ojBar();return}
    const row=x=>{const f=x.f,k=rpFlags(f),sub=x.g?Reports.holdTxt(x.g,x.role==="path"):"";
      return `<button type="button" class="fitrow tkrow rprow" data-rpf="${esc(f.id)}"><span class="f"><b>${esc(f.short)}</b><small>${esc([x.role==="hold"?`약정 · ${f.manager||""} 경유`:RP_ROLE[x.role],sub,`${f.period||""} · 기준일 ${f.asOf||""}`].filter(Boolean).join(" · "))}</small></span>
        <span class="k">${k.na?`<span class="rp-lv rp-lv--high">Non-accrual ${k.na}</span>`:""}${k.high?`<span class="rp-lv rp-lv--high">높음 ${k.high}</span>`:""}${k.mid?`<span class="rp-lv rp-lv--mid">중간 ${k.mid}</span>`:""}${!k.na&&!k.high&&!k.mid&&k.low?`<span class="rp-lv rp-lv--low">참고 ${k.low}</span>`:""}${!k.na&&!k.high&&!k.mid&&!k.low?`<span class="rp-tr rp-tr--better">이슈자산 없음</span>`:""}</span></button>`};
    const n=L.filter(x=>x.role==="hold"||x.role==="path").length,top=L.slice(0,5),rest=L.slice(5);
    el.hidden=false;el.innerHTML=`<h3>운용보고서 <span class="h-sub">${n?`약정한 펀드 ${n}개 · `:""}보고서 ${L.length}개 · 대시보드 약정내역 기준</span></h3>
      <div class="fitrows">${top.map(row).join("")}</div>${rest.length?`<div class="fitrows" hidden>${rest.map(row).join("")}</div><button type="button" class="btn sm fitmore">${rest.length}개 더 보기</button>`:""}`;
    el.querySelectorAll("[data-rpf]").forEach(b=>b.onclick=()=>rpGo(b.dataset.rpf));
    const mo=el.querySelector(".fitmore");if(mo)mo.onclick=()=>{mo.previousElementSibling.hidden=false;mo.remove()};ojBar()}).catch(()=>{el.hidden=true})}
function rpGo(id){Reports.open({fund:id});setTab("reports")}
/* 기관 상세 바로가기 줄(그 밖에 ①, 2026-12-21 — 휴대폰에서 미팅 이력이 7화면 중 맨 끝): 운용보고서 펀드 한 장의 rp-jump 와 같은 꼴.
   있는 칸만(3개 미만이면 숨김), 휴대폰 순서대로. 머리줄 아래 붙어 있고, 스크롤하면 지금 보이는 칸 표시(두 칸 화면은 기준선에 가장 가까운 칸) */
const OJ=[["st","스탠스"],["rc","최근 미팅"],["own","지분"],["rg","조직·인사"],["sig","신호"],["fit","제안 펀드"],["tk","논의 펀드"],["luf","라인업 펀드"],["tap","태핑"],["dz","약정"],["rp","운용보고서"],["rfp","위탁 공고"],["ppl","인물"],["tl","미팅 이력"]];
let ojHold=0,ojRaf=0;
const ojSec=k=>document.querySelector(`#oMain [data-ojs="${k}"]`);
function ojBar(){const bar=document.querySelector("#oMain .o-jump");if(!bar)return;
  const L=OJ.filter(([k])=>{const t=ojSec(k);return t&&!t.hidden}),on=bar.querySelector('[aria-current="true"]'),cur=on&&on.dataset.oj;
  bar.hidden=L.length<3;if(bar.hidden){bar.innerHTML="";return}
  bar.innerHTML=L.map(([k,l],i)=>`<button type="button" data-oj="${k}" aria-current="${cur&&L.some(x=>x[0]===cur)?k===cur:i===0}">${l}</button>`).join("");
  bar.querySelectorAll("[data-oj]").forEach(b=>b.onclick=()=>ojGo(b.dataset.oj))}
function ojCur(bar,k){if(!bar)return;bar.querySelectorAll("[data-oj]").forEach(b=>b.setAttribute("aria-current",String(b.dataset.oj===k)));const on=bar.querySelector('[aria-current="true"]');
  if(on&&bar.scrollWidth>bar.clientWidth){const l=on.offsetLeft-24,r=on.offsetLeft+on.offsetWidth-bar.clientWidth+24;if(bar.scrollLeft>l)bar.scrollLeft=l;else if(bar.scrollLeft<r)bar.scrollLeft=r}}
function ojGo(k){const bar=document.querySelector("#oMain .o-jump"),t=ojSec(k);if(!t)return;ojHold=Date.now()+900;ojCur(bar,k);
  scrollTo({top:Math.max(0,t.getBoundingClientRect().top+scrollY-stickTop()-(bar&&!bar.hidden?bar.offsetHeight:0)-14),behavior:smooth()})}
function ojSpy(){const bar=document.querySelector("#oMain .o-jump");if(!bar||bar.hidden||tab!=="orgs"||Date.now()<ojHold||!bar.offsetParent)return;
  const off=stickTop()+bar.offsetHeight+24;let cur="",best=-Infinity,low="",lowY=-Infinity;
  bar.querySelectorAll("[data-oj]").forEach(b=>{const t=ojSec(b.dataset.oj);if(!t)return;const y=t.getBoundingClientRect().top;if(y<=off&&y>best){best=y;cur=b.dataset.oj}if(y>lowY){lowY=y;low=b.dataset.oj}});
  if(innerHeight+scrollY>=document.documentElement.scrollHeight-4)cur=low;   /* 맨 아래 = 가장 아래에서 시작하는 칸 */
  const f=bar.querySelector("[data-oj]");ojCur(bar,cur||(f&&f.dataset.oj))}
addEventListener("scroll",()=>{if(!ojRaf)ojRaf=requestAnimationFrame(()=>{ojRaf=0;ojSpy()})},{passive:true});
/* 미팅 한 줄 = 시사점(-->) 첫 줄, 없으면 요약정리 첫 줄 — 기관 상세 '최근 미팅'·브리핑 */
function mTake1(m){const {secs,take}=parseBody(m.body);return take.length?"→ "+take[0]:(secs.flatMap(x=>x.b)[0]||"")}
const usdM=v=>n2(v/1e6).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"");
/* 기관 '브리핑 복사'(그 밖에 ①, 2026-12-21: 미팅 전 팀장·동행자와 공유할 한 장 요약) — 화면에 있는 데이터만 정해진 순서로(해석을 더하지 않음).
   기관·업권 / 스탠스 / 선호·티켓·심사·조직 / 진행·관심 신호 / 최근 미팅 3건 / 논의한 라인업 펀드 / 열린 다음 액션 / 약정(대시보드) / 보유 펀드 운용보고서(그 밖에 ③) / 최근 만난 담당자(재직 중) */
function briefText(o){const ms=meetingsOf(o).sort((a,b)=>b.date.localeCompare(a.date)),L=[],add=(k,v)=>{if(v)L.push(`■ ${k}: ${String(v).trim()}`)};
  L.push(`[기관 브리핑] ${o.name} (${o.type})${(o.aliases||[]).length?" · 약칭 "+o.aliases.join(", "):""} — ${today()} 앱 기준`);
  add("최신 스탠스",o.summary);add("선호·제약",o.prefs);add("티켓",o.ticket);add("심사·의사결정",o.process);add("조직·인사",o.hr);
  const sg=Object.entries(o.signals||{}).filter(([k,v])=>v&&(v.s==="진행"||v.s==="관심")).sort((a,b)=>STATES.indexOf(a[1].s)-STATES.indexOf(b[1].s)||String(b[1].date||"").localeCompare(String(a[1].date||"")));
  if(sg.length){L.push("■ 진행·관심 신호");sg.forEach(([k,v])=>L.push(`- ${k} ${v.s}${v.date?` (${v.date}${sigOld(v)?" · 6개월 넘음":""})`:""}${v.note?" — "+v.note:""}`))}
  if(ms.length){L.push(`■ 최근 미팅 (전체 ${ms.length}건)`);ms.slice(0,3).forEach(m=>{const t1=mTake1(m).replace(/^→\s*/,""),who=parseAtt(m.attendees).map(a=>a.who).join(", ");L.push(`- ${m.date}${m.dept?" "+m.dept:""}${who?" · "+who:""}${t1?" — "+t1:""}`)})}
  const tl=oTalks(ms);if(tl.length){L.push("■ 논의한 라인업 펀드");tl.forEach(([n,a])=>L.push(`- ${n} — ${a.slice(0,3).map(t=>`${t.m.date} ${t.x.r||"언급"}${t.x.q?"(추정)":""}`).join(", ")}`))}
  const nx=ms.filter(m=>m.nextAction&&!actFollow(m));if(nx.length){L.push("■ 열린 다음 액션");nx.forEach(m=>L.push(`- ${m.nextAction} (${m.date} 미팅${actLate(m)?" · 날짜 지남":""})`))}
  const z=dzOf(o);if(z&&z.n)L.push(`■ 약정 (대시보드 ${DZ.asof||""}): ${z.n}건${z.y0?` · ${z.y0===z.y1?z.y0:z.y0+"~"+z.y1}`:""} · USD ${usdM(z.usd)}M 환산${z.fees[0]?` · 수수료 ${z.fees[0].y} USD ${n2(z.fees[0].v)}`:""}`);
  const rp=typeof Reports!=="undefined"&&Reports.heldNow?(Reports.heldNow(o)||[]).filter(x=>x.role==="hold"||x.role==="path"):[];   /* 기관 상세 '운용보고서'를 이미 모았으면 */
  if(rp.length){L.push("■ 보유 펀드 운용보고서");rp.forEach(x=>{const k=rpFlags(x.f);L.push(`- ${x.f.short} (${x.f.period||""} · 기준일 ${x.f.asOf||""}${x.role==="path"?" · 다른 경로":""}) — ${[k.na&&`Non-accrual ${k.na}`,k.high&&`이슈자산 높음 ${k.high}`,k.mid&&`중간 ${k.mid}`].filter(Boolean).join(", ")||(k.low?`이슈자산 참고 ${k.low}`:"이슈자산 없음")}`)})}
  const pp=peopleOf(o).filter(p=>!p.status).map(p=>({p,L:pMeets(p)})).filter(x=>x.L.length).sort((a,b)=>String(b.L[0].date).localeCompare(String(a.L[0].date))).slice(0,3);
  if(pp.length)add("최근 만난 담당자",pp.map(({p,L})=>`${p.name}${p.title?" "+p.title:""}${p.dept?` (${p.dept})`:""} ${sdate(L[0].date)}`).join(", "));
  return L.join("\n")}
/* 휴대폰(손가락 화면)은 공유 시트(카톡·메일), 그 밖에는 클립보드 */
async function shareText(title,t,msg){if(navigator.share&&matchMedia("(pointer:coarse)").matches){try{await navigator.share({title,text:t});return}catch(e){if(e&&e.name==="AbortError")return}}copy(t,msg)}
function renderOForm(){const fx=oMode==="fix",o0=oMode==="edit"||fx?O.find(x=>x.id===oSel)||{}:{type:"공제회",signals:{}},o=fx?fxView("org",o0):o0;const sg=o.signals||{};
  $("#oMain").innerHTML=BACK+`<form id="oFrm" novalidate><h2 class="frm-h">${fx?"기관 프로필 정정 요청":oMode==="edit"?"기관 프로필 수정":"새 기관"}</h2>${fx?FX_HINT:""}
    <div class="row"><label>기관명${fx?` <span class="hint">이름 바꾸기는 '설명'에(미팅·인물의 기관 이름도 함께 바뀜)</span>`:""}<input id="gName" value="${esc(o.name)}"${fx?" readonly":""}></label><label>업권<select id="gType">${TYPES.map(t=>`<option${t===o.type?" selected":""}>${t}</option>`).join("")}</select></label>
      <label>약칭 <span class="hint">쉼표 구분 · 미팅노트 기관명과 매칭</span><input id="gAli" value="${esc((o.aliases||[]).join(", "))}"></label></div>
    <label>최신 스탠스<textarea id="gSum" rows="4">${esc(o.summary)}</textarea></label>
    <label>선호·제약<textarea id="gPref" rows="2">${esc(o.prefs)}</textarea></label>
    <div class="row"><label>티켓<input id="gTicket" value="${esc(o.ticket)}"></label><label>심사·의사결정<input id="gProc" value="${esc(o.process)}"></label></div>
    <label>조직·인사<textarea id="gHr" rows="2">${esc(o.hr)}</textarea></label>
    <div><div class="hint" style="margin-bottom:6px">전략 시그널 — 상태 / 근거 / 기준일</div><div class="sigedit">${STRATS.map((s,i)=>{const v=sg[s]||{};
      return `<div class="r"><b>${esc(s)}</b><select id="gs${i}"><option value="">—</option>${STATES.map(x=>`<option${x===v.s?" selected":""}>${x}</option>`).join("")}</select><input id="gn${i}" value="${esc(v.note)}" placeholder="근거"><input id="gd${i}" type="date" value="${esc(v.date)}"></div>`}).join("")}</div></div>
    ${fx?fxNoteHtml("org",o0.id):""}
    <div class="formbar">${fx?"":oMode==="edit"?(confirmDel?`<span class="confirm">이 기관 프로필을 삭제할까요? 미팅노트는 남습니다. <button class="btn danger" id="dYes" type="button">삭제</button><button class="btn" id="dNo" type="button">취소</button></span>`:`<button class="btn danger" id="dDel" type="button">삭제</button>`):""}
      <span class="grow"></span><button class="btn" id="gCancel" type="button">취소</button><button class="btn primary" type="submit" id="gSave">${fx?"정정 요청에 담기":"저장"}</button></div></form>`;
  $("#gCancel").onclick=()=>{const wasNew=oMode==="new";oMode="view";confirmDel=false;if(wasNew&&isMob())closeDetail();else renderOMain()};
  const dd=$("#dDel");if(dd)dd.onclick=()=>{confirmDel=true;keepForm(renderOForm,"#oFrm")};
  const dy=$("#dYes");if(dy)dy.onclick=async()=>{try{await C.orgs.doc(oSel).delete();oSel=null;oMode="view";confirmDel=false;toast("삭제했습니다.");closeDetail()}catch(e){toast("삭제하지 못했습니다.")}};
  const dn=$("#dNo");if(dn)dn.onclick=()=>{confirmDel=false;keepForm(renderOForm,"#oFrm")};
  $("#oFrm").onsubmit=async e=>{e.preventDefault();const name=$("#gName").value.trim();if(!name){toast("기관명을 입력하세요.");return}
    const signals={};STRATS.forEach((s,i)=>{const st=$("#gs"+i).value;if(st)signals[s]={s:st,note:$("#gn"+i).value.trim(),date:$("#gd"+i).value}});
    if(fx){fxSubmit("org",o0,{type:$("#gType").value,aliases:$("#gAli").value.split(",").map(x=>x.trim()).filter(Boolean),summary:$("#gSum").value.trim(),prefs:$("#gPref").value.trim(),
      ticket:$("#gTicket").value.trim(),process:$("#gProc").value.trim(),hr:$("#gHr").value.trim(),signals},()=>{oMode="view";renderOMain()});return}
    const old=oMode==="edit"?O.find(x=>x.id===oSel)||{}:{};
    const data={...old,name,type:$("#gType").value,aliases:$("#gAli").value.split(",").map(x=>x.trim()).filter(Boolean),summary:$("#gSum").value.trim(),prefs:$("#gPref").value.trim(),
      ticket:$("#gTicket").value.trim(),process:$("#gProc").value.trim(),hr:$("#gHr").value.trim(),signals,updatedAt:nowIso()};delete data.id;if(!data.createdAt)data.createdAt=data.updatedAt;
    await write(C.orgs,oMode==="edit"?oSel:null,data,id=>{oSel=id;oMode="view"},"#gSave")}}
$("#oList").addEventListener("click",e=>{const b=e.target.closest(".item");if(!b)return;oSel=b.dataset.id;oMode="view";confirmDel=false;renderOList();renderOMain();if(isMob())openDetail();else if(innerWidth<=900)$("#oMain").scrollIntoView()});
["oq","oType","oGroup"].forEach(i=>$("#"+i).addEventListener("input",renderOList));
try{$("#oSort").value=localStorage.getItem("kbnote-osort")||""}catch(e){}
$("#oSort").addEventListener("input",()=>{try{localStorage.setItem("kbnote-osort",$("#oSort").value)}catch(e){}renderOList();if(!isMob())renderOMain()});
$("#oStarOnly").onclick=()=>{oStarOnly=!oStarOnly;renderOList();if(!isMob())renderOMain()};
$("#oQuiet").onclick=()=>{oQuiet=!oQuiet;renderOList();if(!isMob())renderOMain()};
$("#oNew").onclick=()=>{if(!canWrite)return toast("이 링크에서는 수정 권한이 없습니다.");oMode="new";confirmDel=false;renderOMain();openDetail()};

// ═════ 전략 수요판 ═════
// 2026-12-21 1단계: '최근 6개월만'(dRecent — 6개월 넘은 신호는 없는 것처럼), 상태별 건수 옆 '최근 n', 칸을 누르면 그 칸 옆 작은 창(휴대폰은 아래 시트) — 상태·근거·날짜·근거 미팅·기관 보기
const sigOn=v=>!!v&&(!dRecent||!sigOld(v));
function renderDemand(){const s=$("#dStrat").value,t=$("#dType").value,q=$("#dq").value.trim().toLowerCase(),B=$("#dBody");cellClose();
  const rb=$("#dRecent");if(rb)rb.setAttribute("aria-pressed",String(dRecent));
  const rows=O.filter(o=>Object.values(o.signals||{}).some(sigOn)&&(!t||o.type===t)&&(!q||[o.name,...(o.aliases||[])].join(" ").toLowerCase().includes(q)));
  if(!rows.length){B.innerHTML=`<div class="empty">${dRecent?"최근 6개월 안의 신호가 있는 기관이 없습니다. ‘최근 6개월만’을 끄면 오래된 신호도 보입니다.":"조건에 맞는 기관이 없습니다. 기관 탭에서 전략 시그널을 입력하면 여기에 나타납니다."}</div>`;return}
  const cnt=(L,k)=>{const n={},r={};L.forEach(o=>{const v=(o.signals||{})[k];if(!sigOn(v))return;n[v.s]=(n[v.s]||0)+1;if(!sigOld(v))r[v.s]=(r[v.s]||0)+1});return {n,r}};
  const recent=(n,r)=>!dRecent&&(r||0)<n?` <small class="rc">· 최근 ${r||0}</small>`:"";   /* 전체 중 6개월 안의 신호 수(모두 최근이면 생략) */
  if(!s&&isMob()&&!showMatrix){
    B.innerHTML=`<div class="picker">${STRATS.map(k=>{const {n,r}=cnt(rows,k);
      return `<button type="button" class="pk" data-pick="${esc(k)}"><b>${esc(k)}</b><div class="chips">${["진행","관심","약정"].filter(x=>n[x]).map(x=>`<span class="sg s-${x}">${x} ${n[x]}${recent(n[x],r[x])}</span>`).join("")||`<span class="ro">시그널 없음</span>`}</div></button>`}).join("")}</div>
      <p style="margin-top:12px"><button class="btn sm" type="button" id="dMx">전체 표로 보기</button></p>`;
    B.querySelectorAll("[data-pick]").forEach(b=>b.onclick=()=>{$("#dStrat").value=b.dataset.pick;renderDemand();scrollTo({top:0})});
    $("#dMx").onclick=()=>{showMatrix=true;renderDemand()};return}
  if(s){const lanes=STATES.map(st=>({st,items:rows.filter(o=>sigOn(o.signals[s])&&o.signals[s].s===st).sort((a,b)=>((b.signals[s].date||"").localeCompare(a.signals[s].date||"")))}));
    B.innerHTML=`<div class="lanes">${lanes.map(l=>{const nr=l.items.filter(o=>!sigOld(o.signals[s])).length;return `<div class="lane"><h3><span class="sg s-${l.st}">${l.st}</span><span class="ro">${l.items.length}곳${recent(l.items.length,nr)} · ${esc(STATE_DESC[l.st])}</span></h3>${l.items.length?l.items.map(o=>{const v=o.signals[s];
      return `<button type="button" class="card${sigOld(v)?" old":""}" data-org="${esc(o.id)}" title="${esc(sigTip(s,v))}"><b>${esc(o.name)}</b> <span class="ro">${esc(o.type)}</span><div class="n">${esc(v.note||"")}</div><div class="d">${esc(v.date||"")}${sigOld(v)?` (${esc(sigAgo(v.date))})`:""}${lastMeet(o)?` · 최근 미팅 ${esc(lastMeet(o))}`:""}</div></button>`}).join(""):`<div class="empty" style="padding:14px">없음</div>`}</div>`}).join("")}</div>`;
    if(isMob())B.insertAdjacentHTML("afterbegin",`<p style="margin:0 0 10px"><button class="btn sm k-bk" type="button" id="dAll">전략 목록</button></p>`);
    const da=$("#dAll");if(da)da.onclick=()=>{$("#dStrat").value="";showMatrix=false;renderDemand()};
    B.querySelectorAll("[data-org]").forEach(b=>b.onclick=()=>{oSel=b.dataset.org;oMode="view";setTab("orgs");openDetail()});return}
  const ord=rows.sort((a,b)=>TYPES.indexOf(a.type)-TYPES.indexOf(b.type)||a.name.localeCompare(b.name));
  B.innerHTML=`<div class="mx-wrap"><table class="mx"><thead><tr><th class="org">기관</th>${STRATS.map(k=>{const {n,r}=cnt(ord,k),ACT=["진행","관심","약정"],tot=ACT.reduce((a,x)=>a+(n[x]||0),0),rr=ACT.reduce((a,x)=>a+(r[x]||0),0);   /* 머리 숫자 = 진행·관심·약정 기관 수(· 뒤 = 그중 6개월 안) */
      return `<th><button type="button" data-strat="${esc(k)}" title="${esc(k)}만 보기 — 진행·관심·약정 ${tot}곳${dRecent?"":` · 그중 최근 6개월 ${rr}곳`}">${esc(SHORT[k]||k)}${tot?`<small class="mx-n">${tot}${!dRecent&&rr<tot?`<i>·${rr}</i>`:""}</small>`:""}</button></th>`}).join("")}</tr></thead>
    <tbody>${ord.map(o=>`<tr><td class="org"><button class="link" type="button" data-org="${esc(o.id)}">${esc(o.name)}</button><small>${esc(o.type)}</small></td>${STRATS.map(k=>{const v=(o.signals||{})[k];
      return sigOn(v)?`<td class="s-${esc(v.s)}${sigOld(v)?" old":""}"><button type="button" data-cell="${esc(o.id)}|${esc(k)}" title="${esc(sigTip(k,v))}" aria-haspopup="dialog">${esc(v.s)}</button></td>`:`<td></td>`}).join("")}</tr>`).join("")}</tbody></table></div>`;
  B.querySelectorAll("[data-strat]").forEach(b=>b.onclick=()=>{$("#dStrat").value=b.dataset.strat;renderDemand()});
  B.querySelectorAll("[data-org]").forEach(b=>b.onclick=()=>{oSel=b.dataset.org;oMode="view";setTab("orgs");openDetail()});
  if(isMob()){B.insertAdjacentHTML("afterbegin",`<p style="margin:0 0 10px"><button class="btn sm k-bk" type="button" id="dAll">전략 목록</button></p>`);$("#dAll").onclick=()=>{showMatrix=false;renderDemand()}}
  B.querySelectorAll("[data-cell]").forEach(b=>b.onclick=e=>{e.stopPropagation();const [id,k]=b.dataset.cell.split("|");if(cellSel===b.dataset.cell&&!$("#cellPop").hidden){cellClose();return}cellOpen(b,O.find(x=>x.id===id),k)});
  const w=B.querySelector(".mx-wrap");if(w)w.addEventListener("scroll",()=>{const pop=$("#cellPop"),b=cellSel&&B.querySelector(`[data-cell="${CSS.escape(cellSel)}"]`);if(pop&&!pop.hidden&&b&&!isMob())cellPlace(b,pop,w)},{passive:true})}   /* 표 틀을 넘기면 창이 칸을 따라가고, 칸이 틀 밖으로 나가면 닫힘 */
// 칸 근거 창: PC = 누른 칸 바로 아래(표 틀 밖에 떠서 가려지지 않음), 휴대폰 = 아래 메뉴 위 시트. Esc·바깥·× 로 닫힘
function cellOpen(btn,o,k){const B=$("#dBody"),v=o&&o.signals[k];if(!v)return;let pop=$("#cellPop");
  if(!pop||pop.parentNode!==B){pop=document.createElement("div");pop.id="cellPop";pop.className="cellpop";pop.setAttribute("role","dialog");pop.hidden=true;B.appendChild(pop)}
  cellSel=btn.dataset.cell;B.querySelectorAll(".mx td.on").forEach(x=>x.classList.remove("on"));btn.parentNode.classList.add("on");
  const ev=meetingsOf(o).filter(m=>m.date===v.date).sort((a,b)=>((b.assets||[]).includes(k)?1:0)-((a.assets||[]).includes(k)?1:0))[0];   /* 근거 미팅 = 신호 날짜의 이 기관 미팅(그 전략이 든 것 먼저) */
  pop.setAttribute("aria-label",`${o.name} ${k} 신호`);
  pop.innerHTML=`<div class="cp-h"><b>${esc(o.name)}</b><span class="ro">${esc(o.type)}</span><button type="button" class="cp-x" aria-label="닫기">×</button></div>
    <div class="cp-k"><span>${esc(k)}</span><span class="sg s-${esc(v.s)}">${esc(v.s)}</span><span class="ro">${esc(STATE_DESC[v.s]||"")}</span></div>
    ${v.note?`<p class="cp-n">${esc(v.note)}</p>`:""}
    <div class="cp-d${sigOld(v)?" old":""}">${v.date?`${esc(v.date)} · ${esc(sigAgo(v.date))}${sigOld(v)?" — 6개월 넘은 신호, 최근 미팅으로 확인 필요":""}`:"신호 날짜 없음"}</div>
    <div class="cp-a">${ev?`<button type="button" class="btn sm" data-cpm="${esc(ev.id)}">근거 미팅 ${esc(sdate(ev.date))}</button>`:`<span class="ro">신호 날짜에 기록된 미팅 없음</span>`}<button type="button" class="btn sm" data-cpo>기관 보기</button></div>`;
  pop.hidden=false;pop.classList.toggle("sheet",isMob());
  if(isMob())pop.style.left=pop.style.top="";else cellPlace(btn,pop,B.querySelector(".mx-wrap"));
  pop.querySelector(".cp-x").onclick=()=>{cellClose();btn.focus()};
  const pm=pop.querySelector("[data-cpm]");if(pm)pm.onclick=()=>{cellClose();gotoMeeting(pm.dataset.cpm)};
  pop.querySelector("[data-cpo]").onclick=()=>{cellClose();oSel=o.id;oMode="view";setTab("orgs");openDetail()}}
function cellPlace(btn,pop,w){const B=$("#dBody"),z=B.getBoundingClientRect().width/(B.offsetWidth||1)||1,r=(btn.closest("td")||btn).getBoundingClientRect(),   /* 칸(td) 바로 아래 */br=B.getBoundingClientRect(),wr=w&&w.getBoundingClientRect();   /* 글자 크게(zoom)면 화면 px → 안쪽 px */
  const oc=w&&w.querySelector("thead .org"),hd=w&&w.querySelector("thead"),ol=oc?oc.getBoundingClientRect().right:wr&&wr.left,ht=hd?hd.getBoundingClientRect().bottom:wr&&wr.top;   /* 붙어 있는 기관 열·전략 머리 밑으로 들어가면 = 틀 밖 */
  if(wr&&(r.right<ol+24||r.left>wr.right-24||r.bottom<ht+8||r.top>wr.bottom-8)){cellClose();return}
  pop.style.left=Math.max(0,Math.min((r.left-br.left)/z,B.clientWidth-pop.offsetWidth))+"px";pop.style.top=((r.bottom-br.top)/z+4)+"px"}
function cellClose(){const pop=$("#cellPop");if(pop)pop.hidden=true;cellSel=null;document.querySelectorAll("#dBody .mx td.on").forEach(x=>x.classList.remove("on"))}
document.addEventListener("click",e=>{const pop=$("#cellPop");if(pop&&!pop.hidden&&!e.target.closest("#cellPop")&&!e.target.closest("[data-cell]"))cellClose()});
document.addEventListener("keydown",e=>{const pop=$("#cellPop");if(e.key==="Escape"&&pop&&!pop.hidden){const c=cellSel;cellClose();const b=c&&document.querySelector(`#dBody [data-cell="${CSS.escape(c)}"]`);if(b)b.focus()}});
$("#dRecent").onclick=()=>{dRecent=!dRecent;renderDemand()};
["dStrat","dType","dq"].forEach(i=>$("#"+i).addEventListener("input",renderDemand));

// ═════ 인물·조직도 ═════
// 두 갈래(사용자 요청 2026-12-23): 기관 조직도(DB 인물) · GP 한국 오피스(gpkorea.js — 해외 운용사 한국 오피스 위계도). 주소 #people · #people/gp-korea
function renderPeople(){const gp=pView==="gp";$("#p-people").classList.toggle("gpv",gp);$("#gkMain").hidden=!gp;document.querySelectorAll("[data-pv]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.pv===pView)));
  if(gp){$("#p-people").classList.remove("detail");GpKorea.render()}else{renderPList();renderPMain()}}
document.querySelectorAll("[data-pv]").forEach(b=>b.onclick=()=>{if(b.dataset.pv===pView)return;pView=b.dataset.pv;renderPeople();asofBar();syncSoon()});
function orgSelRefresh(){const el=$("#pOrg"),cur=el.value||pOrg;const cnt={};P.forEach(p=>cnt[p.org]=(cnt[p.org]||0)+1);
  el.innerHTML=`<option value="">기관 전체</option>`+Object.keys(cnt).sort().map(n=>`<option value="${esc(n)}"${n===cur?" selected":""}>${esc(n)} (${cnt[n]})</option>`).join("")}
function pFiltered(){const T=terms($("#pq").value),org=$("#pOrg").value;
  return P.filter(p=>{const o=orgOf(p.org);return (!org||p.org===org)&&(!pHasC||hasC(p))&&(!T.length||hits([p.name,p.org,...(o?[o.name,...(o.aliases||[])]:[]),p.dept,p.team,p.title,p.note].join(" ").toLowerCase(),T))})
    .sort((a,b)=>a.org.localeCompare(b.org,"ko")||pGone(a)-pGone(b)||(a.dept||"").localeCompare(b.dept||"")||(a.team||"").localeCompare(b.team||"")||a.name.localeCompare(b.name))}
function renderPList(){pOrg=$("#pOrg").value;const f=pFiltered(),L=$("#pList");$("#pCnt").textContent=f.length===P.length?`${f.length}명`:`${f.length}명 / 전체 ${P.length}명`;
  if(!f.length){L.innerHTML=`<div class="empty">조건에 맞는 인물이 없습니다.</div>`;return}
  const q=$("#pq").value,per={};f.forEach(p=>per[p.org]=(per[p.org]||0)+1);let last="";
  L.innerHTML=f.slice(0,400).map(p=>{const head=p.org!==last?`<div class="mhead">${hl(esc(p.org),q)}<span>${per[p.org]}명</span></div>`:"";last=p.org;
    return head+`<button type="button" class="item noDate${p.id===pSel?" on":""}${pGone(p)?" gone":""}" data-id="${esc(p.id)}"><div style="min-width:0"><div class="ttl">${hl(esc(p.name),q)} <span class="sub2" style="display:inline">${esc(p.title||"")}</span>${pStTag(p)}${cDot(p)}</div>
    <div class="sub2">${hl(esc([p.dept,p.team].filter(Boolean).join(" · ")||pNote(p)),q)}</div></div></button>`}).join("")+(f.length>400?`<div class="empty">상위 400명만 표시 — 검색으로 좁혀 보세요.</div>`:"")}
// 조직도(사용자 요청 2026-11-23: 앱과 어울리게) — 맨 위 기관, 그 아래 부서 카드(부서장·팀 수·인원), 카드 안 팀별 인물(팀장 먼저·내선 순).
// 동그라미 = 이름 첫 글자(노랑 = 팀장·부서장), 작은 점 = 연락처(휴대폰·이메일) 있음. 휴대폰은 왼쪽 세로줄로 이어진 목록.
// 직급 위계(사용자 요청 2026-12-18: 'CEO·CIO 는 조직도 맨 위, 실장·선임매니저·매니저 등 위계대로') — 숫자가 작을수록 위.
// 괄호 밖 직급을 먼저('CIO(실장)' = CIO), 맞는 것이 없으면 괄호 안. 직급이 없거나 모르는 말이면 맨 아래(12). 역할 팀장·부서장은 그 자리까지 올림
const RANKS=[[/^(회장|이사장|CEO|대표이사|사장|대표|한국대표|President|Chairman|Managing Partner)$/i,0],[/^(부회장|부이사장|부사장)$|^C[A-Z]O$|^Chief\b/i,1],[/^(전무|Managing Director|MD)$/i,2],
  [/^(상무|본부장|부문장|임원|담당 임원|EVP|SVP|Executive Director|(Senior|Executive) Vice President)$/i,3],[/^이사$/,3.5],[/^(실장|단장|센터장|원장|Co-head|Head|Director)$|대표$|Head$/i,4],[/^(팀장|그룹장)$/,5],[/^파트장$/,5.5],
  [/^(부장|수석|수석매니저|수석운용역|사무관)$/,6],[/^(차장|책임|선임매니저|VP|Vice President)$/i,7],[/^(과장|선임|매니저|프로|Associate)$/i,8],[/^(대리|주무관)$/,9],[/^주임$/,10],[/^(사원|Analyst)$/i,11]];
// 여러 낱말 직급('대표이사 사장'·'부사장 CIO'·'선임 매니저')은 통째 → 붙여 쓴 꼴 → 낱말마다(가장 높은 것). 'Vice President' 처럼 꾸밈말(Vice·Assistant…) 뒤 낱말은 따로 보지 않음
const RMOD=/^(Vice|Assistant|Associate|Deputy|Senior|Executive|Junior)$/i,rank1=x=>{const m=x&&RANKS.find(([re])=>re.test(x));return m?m[1]:null};
function rankOf(p){const t=String(p.title||"").trim();let r=12;
  for(const x of [t.replace(/\s*\(.*?\)\s*/g,"").trim(),...(t.match(/\((.*?)\)/g)||[]).map(y=>y.slice(1,-1).trim())]){if(!x)continue;let v=rank1(x);if(v==null)v=rank1(x.replace(/\s+/g,""));
    if(v==null){const w=x.split(/[\s/·,]+/).filter(Boolean);w.forEach((y,i)=>{if(i&&RMOD.test(w[i-1]))return;const z=rank1(y);if(z!=null&&(v==null||z<v))v=z})}
    if(v!=null){r=v;break}}
  return Math.min(r,p.role==="부서장"?4.5:p.role==="팀장"?5:12)}
function chartHtml(org){const all=P.filter(p=>p.org===org),ps=all.filter(p=>!pGone(p)),gone=all.filter(pGone),og=orgOf(org),rg=rgRecent(og,120),rgW={},rgU={};rg.forEach(e=>{if(e.who&&!rgW[e.who])rgW[e.who]=e;if(e.unit&&RG_K[e.k]==="org"&&!rgU[e.unit])rgU[e.unit]=e});   /* 부서 표시는 조직 변동만(사람 인사는 이름 옆) */
  const rgTag=e=>e?`<span class="oc-rg k-${RG_K[e.k]||"org"}" title="${esc(e.t)}">${esc(rgDay(e.d).slice(5))} ${esc(e.k)}</span>`:"";
  if(!all.length)return"";const depts={},rk=new Map(ps.map(p=>[p,rankOf(p)])),byRk=(a,b)=>rk.get(a)-rk.get(b)||(a.ext||"").localeCompare(b.ext||"")||a.name.localeCompare(b.name,"ko");
  // 맨 위 = 경영진(CEO·사장·부사장·CIO 등 C-레벨·전무)과 부서 없는 임원·실장급 — 예전엔 부서 없는 CIO 가 '부서 미상' 상자에 맨 아래로 갔음
  const X=ps.filter(p=>rk.get(p)<=2||(!p.dept&&rk.get(p)<=4)).sort(byRk),rest=ps.filter(p=>!X.includes(p));
  rest.forEach(p=>{const d=p.dept||"부서 미상",t=p.team||"";(depts[d]=depts[d]||{head:[],teams:{}});if(p.role==="부서장"&&!t)depts[d].head.push(p);else (depts[d].teams[t||"—"]=depts[d].teams[t||"—"]||[]).push(p)});
  // 부서장이 따로 없으면 팀 없이 부서에 있는 실장·본부장급(4.5 이하) 중 가장 높은 사람
  Object.values(depts).forEach(v=>{const nt=v.teams["—"];if(v.head.length||!nt)return;const top=Math.min(...nt.map(p=>rk.get(p)));if(top>4.5)return;v.head=nt.filter(p=>rk.get(p)===top);v.teams["—"]=nt.filter(p=>!v.head.includes(p));if(!v.teams["—"].length)delete v.teams["—"]});
  const ttl=p=>p.title||(p.role==="팀장"?"팀장":"");   /* 예전엔 직급 칸이 '팀장'이면 안 보였음 */
  const isLead=p=>p.role==="팀장"||rk.get(p)<=5;
  const av=(p,lead)=>`<span class="oc-av${lead?" lead":""}" aria-hidden="true">${esc(String(p.name||"?").slice(0,1))}</span>`;
  const mem=p=>`<button type="button" class="oc-m${isLead(p)?" lead":""}" data-pid="${esc(p.id)}">${av(p,isLead(p))}<span class="oc-nm"><b>${esc(p.name)}</b>${ttl(p)?` <small>${esc(ttl(p))}</small>`:""}${pStTag(p)}${rgTag(rgW[p.name])}</span>${p.mobile||p.email?`<i class="oc-has" title="연락처 있음"></i>`:""}${p.ext?`<span class="oc-ext">${esc(p.ext)}</span>`:""}</button>`;
  // 부서 순서 = 그 부서 가장 높은 직급 → 조직 단위(부문·본부·실·부·팀) → 이름. 팀·사람도 직급 순
  const unit=d=>/부문$/.test(d)?0:/본부$/.test(d)?1:/(실|단|센터)$/.test(d)?2:/부$/.test(d)?3:/팀$/.test(d)?4:5,top=ms=>Math.min(...ms.map(p=>rk.get(p)));
  const D=Object.entries(depts).map(([d,v])=>[d,v,top([...v.head,...Object.values(v.teams).flat()])]).sort((a,b)=>(a[0]==="부서 미상")-(b[0]==="부서 미상")||a[2]-b[2]||unit(a[0])-unit(b[0])||a[0].localeCompare(b[0],"ko"));
  const nT=D.reduce((a,[,v])=>a+Object.keys(v.teams).filter(t=>t!=="—").length,0);
  const xh=X.length?`<div class="oc-exec${D.length?" more":""}">${X.map(p=>`<button type="button" class="oc-x" data-pid="${esc(p.id)}">${av(p,1)}<span><small>${esc(p.title||p.role||"")}${p.dept?` · ${esc(p.dept)}`:""}</small><b>${esc(p.name)}</b>${pStTag(p)}${rgTag(rgW[p.name])}</span>${p.ext?`<span class="oc-ext">${esc(p.ext)}</span>`:""}</button>`).join("")}</div>`:"";
  // 떠난 사람(퇴사·이동) — 상자에서 빼고 맨 아래 접힌 목록(최근 확인 먼저). 예전 부서·팀·직급은 그대로 보임
  const gh=gone.length?`<details class="oc-gone"><summary>떠난 사람 <span>${gone.length}명 · 퇴사·자리 이동</span></summary><div class="oc-gl">${gone.sort((a,b)=>(b.statusAt||"").localeCompare(a.statusAt||"")||a.name.localeCompare(b.name,"ko")).map(p=>`<button type="button" class="oc-m" data-pid="${esc(p.id)}">${av(p,0)}<span class="oc-nm"><b>${esc(p.name)}</b> <small>${esc([p.title,p.dept,p.team].filter(Boolean).join(" · "))}</small>${pStTag(p)}${p.statusAt?` <small>${esc(p.statusAt)}</small>`:""}</span></button>`).join("")}</div></details>`:"";
  return `<div class="oc"><div class="oc-root"><span class="oc-mark" aria-hidden="true">${esc(String(org).slice(0,1))}</span><div><b>${esc(org)}</b><span>부서 ${D.length} · 팀 ${nT} · ${ps.length}명</span></div></div>${xh}
    ${D.length?`<div class="oc-depts">${D.map(([d,v])=>{const T=Object.entries(v.teams).sort((a,b)=>top(a[1])-top(b[1])||(a[0]==="—")-(b[0]==="—")||a[0].localeCompare(b[0],"ko")),n=v.head.length+T.reduce((a,[,m])=>a+m.length,0);
      return `<section class="oc-d${d==="부서 미상"?" un":""}"><header class="oc-dh"><div class="oc-dt"><b>${esc(d)}</b>${rgTag(rgU[d])}<span>${T.filter(([t])=>t!=="—").length?`팀 ${T.filter(([t])=>t!=="—").length} · `:""}${n}명</span></div>
        ${v.head.sort(byRk).map(h=>`<button type="button" class="oc-head" data-pid="${esc(h.id)}">${av(h,1)}<span><small>${esc(h.title&&rankOf({title:h.title})<5?h.title:"부서장")}</small> <b>${esc(h.name)}</b>${pStTag(h)}${rgTag(rgW[h.name])}${h.ext?` <span class="oc-ext">☎ ${esc(h.ext)}</span>`:""}</span></button>`).join("")}</header>
        <div class="oc-teams">${T.map(([t,ms])=>`<div class="oc-t">${t==="—"&&T.length===1?"":`<h4>${esc(t==="—"?"부서 직속·팀 미상":t)}<span>${ms.length}</span></h4>`}${ms.sort((a,b)=>byRk(a,b)||(a.role==="팀장"?-1:0)-(b.role==="팀장"?-1:0)).map(mem).join("")}</div>`).join("")}</div></section>`}).join("")}</div>`:""}${gh}</div>`}
// 메모 중 화면에 이미 보이는 것(부서·팀·직급만 되풀이한 조각, 메일 서명 변경 기록)은 뺀다 — 사용자 요청 2026-12-18 '중복되는 것들은 다 없애줘'. upsert.mjs cleanNote 와 같은 규칙
function pNote(p){const sq=s=>String(s||"").replace(/\s+/g,"").toLowerCase(),cut=x=>x.replace(/(팀|부|실)$/,""),d=sq(p.dept),t=sq(p.team),ti=sq(p.title),same=new Set([d,t,ti,d+ti,t+ti,d+t,cut(d)+ti,cut(t)+ti].filter(Boolean));
  return String(p.note||"").split(/\s+\/\s+/).filter(s=>s.trim()&&!/^\d{4}-\d{2}-\d{2} 메일 서명:/.test(s.trim())&&!same.has(sq(s).replace(/담당$/,""))).join(" / ")}
function renderPMain(){const W=$("#pMain");syncSoon();if(pMode!=="view")return renderPForm();const p=P.find(x=>x.id===pSel),org=$("#pOrg").value;let h="";
  if(p){const ms=pMeets(p);   /* 참석자 이름 칸에 이름이 낱말로 든 같은 기관 미팅(미팅 상세 참석자 '미팅 n회'와 같은 목록) */
    h+=BACK+`<div class="head"><div class="t"><h2>${esc(p.name)} ${esc(p.title||"")}${pStTag(p)}</h2><div class="h-m">${esc(p.org)}${p.dept?" · "+esc(p.dept):""}${p.team?" · "+esc(p.team):""}</div></div>
      <div class="actions">${LINKB("people/"+encodeURIComponent(p.id))}${fxBtn("person",p.id,"pFix","btn")}<button class="btn" id="pPrint" type="button" title="이 인물과 조직도 인쇄·PDF">인쇄·PDF</button>${canWrite?`<button class="btn" id="pEdit" type="button">수정</button>`:""}</div></div>
      <div class="body"><div class="kv">${[["재직",p.status?p.status+(p.statusAt?` (${p.statusAt} 확인)`:"")+(pGone(p)?" — 조직도에서는 맨 아래 '떠난 사람'":""):"",""],["전화",p.phone||p.ext,p.phone?"tel:":""],["휴대폰",p.mobile,"tel:"],["이메일",p.email,"mailto:"],["최근 언급",p.lastSeen]].filter(x=>x[1]).map(([k,v,ln])=>`<div><span>${k}</span>${ln?`<a class="contact" href="${ln}${esc(ln==="tel:"?v.replace(/[^\d+]/g,""):v.trim())}">${esc(v)}</a>`:esc(v)}</div>`).join("")}</div>
      ${pNote(p)?`<div class="sec"><h3>메모</h3><p>${esc(pNote(p))}</p></div>`:""}
      ${ms.length?`<div class="sec"><h3>참석한 미팅</h3><div class="timeline">${ms.map(m=>`<button type="button" class="tl" data-mid="${esc(m.id)}"><span class="d">${esc(m.date)}</span><span>${esc(m.org)} ${esc(m.dept||"")}</span></button>`).join("")}</div></div>`:""}</div>`}
  const chartOrg=org||(p&&p.org);
  if(chartOrg){const c=chartHtml(chartOrg),rgo=orgOf(chartOrg),rgh=rgList(rgo).length?`<div class="sec oc-rgsec"><h3>${esc(chartOrg)} 조직·인사 변동 <small class="ro">기사로 확인 · 최근 것 먼저</small></h3>${reorgHtml(rgo)}</div>`:"";if(c||rgh)h+=(p?"":BACK)+`<div class="body" >${rgh}${c?`<div class="sec"><h3>${esc(chartOrg)} 조직도</h3>${c}</div>`:""}<p class="basis">노란 네모 = 팀장·부서장 · 작은 점 = 연락처(휴대폰·이메일) 있음 · 숫자 = 내선. </p></div>`}
  if(!h&&!isMob()){const f=$("#pList .item");if(f&&f.dataset.id!==pSel){pSel=f.dataset.id;renderPList();return renderPMain()}}
  W.innerHTML=h||`<div class="empty">기관을 고르면 조직도가, 인물을 고르면 상세가 보입니다.</div>`;
  W.querySelectorAll("[data-pid]").forEach(b=>b.onclick=()=>{pSel=b.dataset.pid;pMode="view";renderPList();renderPMain()});
  W.querySelectorAll("[data-mid]").forEach(b=>b.onclick=()=>gotoMeeting(b.dataset.mid));
  W.querySelectorAll("[data-tapc]").forEach(b=>b.onclick=()=>{Tap.open(b.dataset.tapc);setTab("tap")});
  const e=$("#pEdit");if(e)e.onclick=()=>{pMode="edit";confirmDel=false;renderPMain()};
  const fb=$("#pFix");if(fb)fb.onclick=()=>{pMode="fix";renderPMain();W.scrollIntoView({block:"start"});if(isMob())scrollTo({top:0})};const pb=$("#pPrint");if(pb)pb.onclick=()=>printDoc(printName())}
function renderPForm(){const fx=pMode==="fix",p0=pMode==="edit"||fx?P.find(x=>x.id===pSel)||{}:{org:$("#pOrg").value||""},p=fx?fxView("person",p0):p0;
  const F=(id,l,v,ph="")=>`<label>${l}<input id="${id}" value="${esc(v)}" placeholder="${esc(ph)}"></label>`;
  $("#pMain").innerHTML=BACK+`<form id="pFrm" novalidate><h2 class="frm-h">${fx?"인물 정정 요청":pMode==="edit"?"인물 수정":"새 인물"}</h2>${fx?FX_HINT:""}
    <div class="row">${F("hName","이름",p.name)}${F("hTitle","직급",p.title)}<label>기관<input id="hOrg" list="orgNames2" value="${esc(p.org)}"></label></div>
    <datalist id="orgNames2">${[...new Set([...O.map(o=>o.name),...P.map(x=>x.org)])].map(n=>`<option value="${esc(n)}">`).join("")}</datalist>
    <div class="row">${F("hDept","부서",p.dept)}${F("hTeam","팀",p.team)}<label>역할<select id="hRole">${[...new Set(["","부서장","팀장","팀원",p.role||""])].map(r=>`<option${r===(p.role||"")?" selected":""}>${r}</option>`).join("")}</select></label><label>재직<select id="hSt">${["","휴직","퇴사","이동"].map(r=>`<option value="${r}"${r===(p.status||"")?" selected":""}>${r||"재직"}</option>`).join("")}</select></label></div>
    <div class="row">${F("hPhone","전화",p.phone)}${F("hExt","내선",p.ext)}${F("hMob","휴대폰",p.mobile)}${F("hMail","이메일",p.email)}</div>
    <label>메모 <span class="hint">이력·담당·인사 이동</span><textarea id="hNote" rows="3">${esc(p.note)}</textarea></label>
    ${fx?fxNoteHtml("person",p0.id):""}
    <div class="formbar">${fx?"":pMode==="edit"?(confirmDel?`<span class="confirm">이 인물을 삭제할까요? <button class="btn danger" id="dYes" type="button">삭제</button><button class="btn" id="dNo" type="button">취소</button></span>`:`<button class="btn danger" id="dDel" type="button">삭제</button>`):""}
      <span class="grow"></span><button class="btn" id="hCancel" type="button">취소</button><button class="btn primary" type="submit" id="hSave">${fx?"정정 요청에 담기":"저장"}</button></div></form>`;
  $("#hCancel").onclick=()=>{const wasNew=pMode==="new";pMode="view";confirmDel=false;if(wasNew&&isMob())closeDetail();else renderPMain()};
  const dd=$("#dDel");if(dd)dd.onclick=()=>{confirmDel=true;keepForm(renderPForm,"#pFrm")};
  const dy=$("#dYes");if(dy)dy.onclick=async()=>{try{await C.people.doc(pSel).delete();pSel=null;pMode="view";confirmDel=false;toast("삭제했습니다.");closeDetail()}catch(e){toast("삭제하지 못했습니다.")}};
  const dn=$("#dNo");if(dn)dn.onclick=()=>{confirmDel=false;keepForm(renderPForm,"#pFrm")};
  $("#pFrm").onsubmit=async e=>{e.preventDefault();const name=$("#hName").value.trim(),org=$("#hOrg").value.trim();if(!name||!org){toast("이름과 기관을 입력하세요.");return}
    if(fx){fxSubmit("person",p0,{name,title:$("#hTitle").value.trim(),org,dept:$("#hDept").value.trim(),team:$("#hTeam").value.trim(),role:$("#hRole").value,status:$("#hSt").value,
      phone:$("#hPhone").value.trim(),ext:$("#hExt").value.trim(),mobile:$("#hMob").value.trim(),email:$("#hMail").value.trim(),note:$("#hNote").value.trim()},()=>{pMode="view";renderPMain()});return}
    const old=pMode==="edit"?P.find(x=>x.id===pSel)||{}:{};
    const data={...old,name,org,title:$("#hTitle").value.trim(),dept:$("#hDept").value.trim(),team:$("#hTeam").value.trim(),role:$("#hRole").value,phone:$("#hPhone").value.trim(),ext:$("#hExt").value.trim(),mobile:$("#hMob").value.trim(),email:$("#hMail").value.trim(),note:$("#hNote").value.trim(),status:$("#hSt").value,updatedAt:nowIso()};
    if(data.status!==(old.status||""))data.statusAt=data.status?today():"";
    delete data.id;if(!data.source)data.source="직접 입력";
    await write(C.people,pMode==="edit"?pSel:null,data,id=>{pSel=id;pMode="view"},"#hSave")}}
$("#pList").addEventListener("click",e=>{const b=e.target.closest(".item");if(!b)return;pSel=b.dataset.id;pMode="view";confirmDel=false;renderPList();renderPMain();if(isMob())openDetail();else if(innerWidth<=900)$("#pMain").scrollIntoView()});
$("#pq").addEventListener("input",renderPList);
$("#pHasC").onclick=()=>{pHasC=!pHasC;$("#pHasC").setAttribute("aria-pressed",String(pHasC));renderPList()};$("#pOrg").addEventListener("input",()=>{pSel=null;pMode="view";renderPList();renderPMain();if($("#pOrg").value&&isMob())openDetail()});
$("#pNew").onclick=()=>{if(!canWrite)return toast("이 링크에서는 수정 권한이 없습니다.");pMode="new";confirmDel=false;renderPMain();openDetail()};


// ═════ 관심(★) — 미팅·기관에 표시해 모아 본다. 이 기기에만 저장(localStorage kbnote-star, 데이터 파일은 그대로) ═════
const STAR={m:new Set(),o:new Set()};
try{const v=JSON.parse(localStorage.getItem("kbnote-star")||"{}");(v.m||[]).forEach(x=>STAR.m.add(x));(v.o||[]).forEach(x=>STAR.o.add(x))}catch(e){}
function starSave(){try{localStorage.setItem("kbnote-star",JSON.stringify({m:[...STAR.m],o:[...STAR.o]}))}catch(e){}}
const starBtn=(k,id,cls="btn")=>{const on=STAR[k].has(id);return `<button type="button" class="${cls} starbtn" data-sk="${k}" data-sid="${esc(id)}" aria-pressed="${on}" title="관심 표시 — 이 기기에만 저장"><span aria-hidden="true">${on?"★":"☆"}</span> 관심</button>`};
document.addEventListener("click",e=>{const b=e.target.closest("[data-sk]");if(!b)return;const k=b.dataset.sk,id=b.dataset.sid,S=STAR[k],on=!S.has(id);
  on?S.add(id):S.delete(id);starSave();toast(on?"★ 관심에 넣었습니다":"관심에서 뺐습니다");
  document.querySelectorAll(`[data-sk="${k}"][data-sid="${CSS.escape(id)}"]`).forEach(x=>{x.setAttribute("aria-pressed",String(on));x.querySelector("span").textContent=on?"★":"☆"});
  const L=k==="m"?$("#mList"):$("#oList"),y=L.scrollTop;if(k==="m")renderMList();else renderOList();L.scrollTop=y;if(k==="o"){if(tab==="meetings")renderMList();else tabStale("meetings")}});

// ═════ 기관 ↔ 대시보드 약정·수수료 ═════
// 대시보드 '기관별 약정(2010~현재)'(표 id og: 기관마다 묶음)과 '약정내역(2022~현재)'(표 id cm: 연도별 수수료)를 기관 상세에 붙인다.
// 대시보드 표기(KTCU, KPOST(보험과) …)는 DB 기관의 이름·약칭과 맞춘다(괄호 밖·안도 각각). 운용사(GP) 기관은 펀드의 운용사로 맞춘다.
// 표기가 달라 안 붙는 기관은 DB 기관의 약칭(aliases)에 대시보드 표기를 더한다 — 공개 코드에 기관명을 두지 않는다.
const nk=s=>String(s??"").toLowerCase().replace(/\s+/g,"");
function nameKeys(s){s=String(s??"").trim();const k=[nk(s)],m=/^(.+?)\s*\(([^)]+)\)$/.exec(s);if(m)k.push(nk(m[1]),nk(m[2]));return k.filter(Boolean)}
// 약정내역의 기관 표기는 부서·계정 꼬리도 뗀다('KB증권 PI' → KB증권, '삼성증권PI' → 삼성증권, 3글자 이상) — scripts/dash_curate.py _keys_lp 와 같은 규칙
function lpKeys(s){const k=nameKeys(s),t=String(s??"").trim();[t.split(/\s+/)[0]||"",t.replace(/[A-Z]{2,}$/,"")].forEach(y=>{const v=nk(y);if(v.length>=3&&!k.includes(v))k.push(v)});return k}
function orgKeys(o){const k=new Set();[o.name,...(o.aliases||[])].forEach(n=>nameKeys(n).forEach(x=>k.add(x)));return k}
// 합병·사명 변경(사용자 요청 2026-12-22): 그때 기록(약정·미팅)은 예전 이름 그대로 두고, 순위·합계는 지금 회사로 함께 센다.
// 목록은 암호화된 DB ref.succ = [{from:[예전 이름…], to:지금 이름(대시보드 표기), d:'YYYY-MM', how:'합병'|'사명 변경'}] — 공개 코드에 기관명을 두지 않는다.
let SUCC=[];
function succOf(l){if(!SUCC.length||!l)return null;const k=lpKeys(l);if(k.includes(nk(String(l))))for(const s of SUCC)if(nk(s.to)===nk(l))return null;
  return SUCC.find(s=>s.from.some(f=>nameKeys(f).some(x=>k.includes(x))))||null}
function succInto(o){const K=orgKeys(o);return SUCC.filter(s=>nameKeys(s.to).some(x=>K.has(x)))}   // 이 기관(지금 회사)으로 합쳐진 예전 이름들
function succLine(o){const out=[],me=succOf(o.name);
  if(me&&nk(me.to)!==nk(o.name)){const t=succOrg(me);out.push(`${esc(me.d||"")} ${esc(me.to)}${me.how==="합병"?"(으)로 합병":"(으)로 이름 변경"} — 그때 기록은 이 이름, 순위·합계는 ${t?`<button type="button" class="link" data-succ="${esc(t.id)}">${esc(me.to)}</button>`:esc(me.to)}에 같이`)}
  const into=succInto(o);if(into.length)out.push(`예전 이름 ${into.map(z=>`${z.from.map(esc).join("·")}(${esc(z.d||"")} ${esc(z.how||"")})`).join(", ")} — 순위·합계에 같이 셈`);
  return out.length?`<div class="sub2 succ">${out.join("<br>")}</div>`:""}
function succOrg(s){return O.find(o=>!/^(내부|개인|GP)$/.test(o.type||"")&&orgKeys(o).has(nk(s.to)))||null}
const n2=(v,d=2)=>Number(v||0).toLocaleString("en-US",{minimumFractionDigits:d,maximumFractionDigits:d});
let DZ=null;
function dzTable(D,id){let f=null;D.sheets.forEach(s=>Dash.walk(s.view||[],b=>{if(!f&&b.t==="table"&&b.id===id)f={s,b}}));return f}
function dzIndex(D){const og=dzTable(D,"og"),cm=dzTable(D,"cm"),com=[],fee=[],fy=[];
  if(og)(og.b.secs||[]).forEach(sec=>{const lbl=String(sec.h||"").replace(/^\d+\.\s*/,"");sec.rows.forEach(r=>com.push({lbl,k:nameKeys(lbl),c:r.c}))});
  if(cm){cm.b.cols.forEach(c=>{const m=/^f(\d{4})$/.exec(c.k);if(m)fy.push(m[1])});(cm.b.secs?cm.b.secs.flatMap(x=>x.rows):cm.b.rows||[]).forEach(r=>fee.push({lbl:String(r.c.lp??""),k:lpKeys(r.c.lp),c:r.c}))}
  return {asof:D.asof,usd:(D.fx||{}).usd||0,com,fee,fy:fy.sort().reverse(),og:og&&og.s.name,cm:cm&&cm.s.name}}
function dzOf(o){if(!DZ)return null;const K=orgKeys(o),gp=o.type==="GP";if(!gp)succInto(o).forEach(z=>z.from.forEach(f=>nameKeys(f).forEach(x=>K.add(x))));   /* 합병·사명 변경 전 이름의 약정도 같이(succ) */
  const mine=x=>gp?K.has(nk(x.c.gp)):x.k.some(k=>K.has(k));
  const com=DZ.com.filter(mine),fee=DZ.fee.filter(mine);if(!com.length&&!fee.length)return null;
  const used=new Set(),same=(x,y)=>nk(x.c.ab)===nk(y.c.ab)&&nk(x.c.gp)===nk(y.c.gp);
  const rows=com.map(x=>{let f=fee.find(y=>!used.has(y)&&same(x,y)&&y.k.some(k=>x.k.includes(k)));if(!f&&!gp)f=fee.find(y=>!used.has(y)&&same(x,y));if(f)used.add(f);return {x,f}});
  fee.filter(y=>!used.has(y)).forEach(y=>rows.push({x:null,f:y}));   // 약정 목록에는 아직 없는 건(진행·청구예정 등)
  const yr=r=>String((r.x&&r.x.c.yr)||(r.f&&String(r.f.c.ym||"").slice(0,4))||""),us=r=>(r.x?r.x.c.us:r.f&&(DZ.fy.map(y=>r.f.c["u"+y]).find(v=>v)))||0;
  rows.sort((a,b)=>yr(b).localeCompare(yr(a))||us(b)-us(a));
  const yrs=com.map(x=>String(x.c.yr||"")).filter(Boolean).sort(),fees=DZ.fy.map(y=>({y,v:fee.reduce((a,r)=>a+(+r.c["f"+y]||0),0)})).filter(z=>z.v);
  const lbls={};[...com,...fee].forEach(x=>{const l=gp?x.c.gp:x.lbl;if(l)lbls[l]=(lbls[l]||0)+1});
  return {gp,rows,yr,us,n:com.length,usd:com.reduce((a,x)=>a+(+x.c.us||0),0),y0:yrs[0],y1:yrs[yrs.length-1],fees,lbls:Object.keys(lbls).sort((a,b)=>lbls[b]-lbls[a])}}
const eok=v=>DZ&&DZ.usd&&v?`≈ ${n2(v*DZ.usd/1e8)}억`:"";
const amtTxt=(cy,am)=>am==null||am===""?"":cy==="KRW"?`${n2(am/1e8)}억원`:`${esc(cy||"")} ${n2(am/1e6).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"")}M`;   // 약정금액은 소수점 뒤 0 빼기(사용자 요청 2026-12-16)
// 지분·그룹 관계(사용자 요청 2026-11-23: 기관마다 최신 지분관계를 시각화) — 데이터는 암호화된 DB 의 orgs[].own
// {kind, group, basis, regulator, holders[{n,p,note}], pending[{n,p,date,st,note,grp}], events[{d,t}], asof, src[{t,url,date}], notes}
// 위: 주주(또는 주무부처) 카드 → 가운데: 이 기관 → 아래: 앱에 있는 같은 그룹 기관(누르면 그 기관). 인수 예정은 점선·노랑.
const OWN_PUB=/^(독립|공공|정부|공공·정부|-)$/;
function ownSibs(o,grp){return grp&&!OWN_PUB.test(grp)?O.filter(x=>x!==o&&x.own&&(x.own.group===grp||(x.own.pending||[]).some(p=>p.grp===grp))):[]}
/* 기관 상세의 '2027 태핑 플랜'(태핑 플랜 탭과 같은 데이터, 2026-11-27) — 자산군마다 구분·전략·다음 액션, 누르면 그 자산군 탭 */
const TAP_TIER={1:"우선 태핑",2:"2027 계획 확인",3:"재개 대기·조건부",4:"제외"};
function tapOrgHtml(o){const L=typeof Tap!=="undefined"?Tap.of(o.id):[];if(!L.length)return"";const T=Tap.data();
  return `<div class="sec o-tap" data-ojs="tap"><h3>${esc(T.year)} 태핑 플랜</h3><div class="taprows">${L.map(({c,i})=>`<button type="button" class="taprow" data-tapc="${esc(c.key)}"><b>${esc(c.name)}</b><span class="tpt t${i.tier}">${esc(TAP_TIER[i.tier]||"")}</span><span class="st">${esc(i.strat)}</span>${i.act?`<span class="ac">${esc(i.act)}</span>`:""}</button>`).join("")}</div></div>`}
/* 조직·인사 변동(2026-12-02, 사용자 요청: LP 조직개편·인사 기사를 조직도에 반영해 시각화) — 데이터는 암호화된 DB orgs[].reorg
   [{d, k(조직개편·신설·통합·폐지·명칭 변경·선임·승진·이동·퇴임·내정·거론), t, who?, from?, to?, unit?, note?, st?('보도'), src[{t,url,date}]}] */
const RG_K={"조직개편":"org","신설":"org","통합":"org","폐지":"org","명칭 변경":"org","선임":"up","승진":"up","이동":"mv","퇴임":"mv","내정":"rep","거론":"rep"};
const rgList=o=>(o&&Array.isArray(o.reorg)?o.reorg:[]).slice().sort((a,b)=>(b.d||"").localeCompare(a.d||""));
const rgRecent=(o,days=60)=>{const t=Date.now()-days*864e5;return rgList(o).filter(e=>new Date(e.d+"T00:00:00+09:00").getTime()>=t)};
const rgDay=d=>String(d||"").replace(/^(\d{4})-(\d{2})-(\d{2})$/,(x,y,m,dd)=>`${y}.${m}.${dd}`);
function reorgHtml(o,lim){const L=rgList(o);if(!L.length)return"";const show=lim?L.slice(0,lim):L;
  return `<ol class="rg">${show.map(e=>`<li class="rg-i k-${RG_K[e.k]||"org"}${e.st==="보도"?" rep":""}"><div class="rg-m"><span class="rg-d">${esc(rgDay(e.d))}</span><span class="rg-k">${esc(e.k)}${e.st==="보도"?" · 보도":""}</span></div>
    <div class="rg-b"><b>${esc(e.t)}</b>${e.from||e.to?`<div class="rg-ft">${e.from?`<span class="f">${esc(e.from)}</span>`:""}${e.from&&e.to?`<span class="ar" aria-label="에서">→</span>`:""}${e.to?`<span class="to">${esc(e.to)}</span>`:""}</div>`:""}${e.note?`<div class="rg-n">${esc(e.note)}</div>`:""}
    <div class="rg-s">${(e.src||[]).map(x=>x.url?`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.t)}${x.date?" "+esc(rgDay(x.date)):""}</a>`:`<span>${esc(x.t)}${x.date?" "+esc(rgDay(x.date)):""}</span>`).join(" · ")}</div></div></li>`).join("")}</ol>${lim&&L.length>lim?`<p class="ro rg-more">외 ${L.length-lim}건은 인물·조직도 탭의 조직도에서</p>`:""}`}
/* 해외대체 위탁 공고 이력(2026-12-18, 사용자 요청: 기관 홈페이지의 RFP·RFI 공고와 선정 결과를 기관 프로필에) — 데이터는 암호화된 DB orgs[].rfp
   [{d(공고일 YYYY[-MM[-DD]]), u?(부문), t(공고 제목 그대로), ac(PE·PD·RE·Infra·HF·VC·위탁관리), st?, sz?, cond?[], sch?, res?[{d,k,gp[],note?}], dom?, kb?, kbOnly?, note?, src[{t,url,date}]}] + orgs[].rfpSrc[{t,url}]·rfpAsof */
const RF_AC={PE:"PE",PD:"Private Debt",RE:"부동산",Infra:"인프라",HF:"헤지·ILS",VC:"VC","위탁관리":"국내 위탁관리"};
const rfList=o=>(o&&Array.isArray(o.rfp)?o.rfp:[]).slice().sort((a,b)=>String(b.d||"").localeCompare(String(a.d||"")));
const rfDay=d=>String(d||"").replace(/-/g,".");
const rfSt={ac:"",all:false};
const rfLink=x=>/^https?:\/\//.test(x.url||"")?`<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.t)}${x.date?" "+esc(rfDay(x.date)):""}</a>`:`<span>${esc(x.t)}${x.date?" "+esc(rfDay(x.date)):""}</span>`;
function rfRes(e){const R=e.res||[],last=R[R.length-1];
  if(!last)return e.kbOnly?"":`<span class="rf-none">선정 결과 공개 자료 없음</span>`;
  return `<span class="rf-k">${esc(last.k)}</span> ${(last.gp||[]).length?last.gp.map(esc).join(" · "):esc(last.note||"")}`}
function rfBody(e){const row=(k,v)=>v?`<dt>${k}</dt><dd>${v}</dd>`:"";
  return `<dl>${row("전략",esc(e.st||""))}${row("규모",esc(e.sz||""))}${(e.cond||[]).length?row("선정 조건",`<ul>${e.cond.map(c=>`<li>${esc(c)}</li>`).join("")}</ul>`):""}${row("일정",esc(e.sch||""))}${(e.res||[]).length?row("결과",`<ol class="rf-st">${e.res.map(r=>`<li><span class="rf-d">${esc(rfDay(r.d))}</span> <b>${esc(r.k)}</b> ${(r.gp||[]).map(esc).join(" · ")}${r.note?`<small>${esc(r.note)}</small>`:""}</li>`).join("")}</ol>`):""}${row("국내 위탁",esc(e.dom||""))}${row("KB 약정",esc(e.kb||""))}${row("비고",esc(e.note||""))}${row("출처",`<span class="rf-s">${(e.src||[]).map(rfLink).join(" · ")}</span>`)}</dl>`}
function rfpHtml(o){const L=rfList(o);if(!L.length)return"";
  const acs=[...new Set(L.map(e=>e.ac))],yrs=L.map(e=>String(e.d).slice(0,4)),F=L.filter(e=>!rfSt.ac||e.ac===rfSt.ac),show=rfSt.all?F:F.slice(0,8);
  let y="";const rows=show.map(e=>{const yy=String(e.d).slice(0,4),hd=yy!==y?`<li class="rf-y">${esc(yy)}</li>`:"";y=yy;
    return hd+`<li class="rf-i${e.kbOnly?" kbonly":""}"><details><summary><span class="rf-m"><span class="rf-d">${esc(rfDay(e.d))}</span><span class="rf-ac">${esc(RF_AC[e.ac]||e.ac)}</span>${e.u?`<span class="rf-u">${esc(e.u)}</span>`:""}</span><span class="rf-c"><b class="rf-t">${esc(e.t)}</b><span class="rf-r">${rfRes(e)}${e.kb?`<span class="rf-kb" title="${esc(e.kb)}">KB 약정</span>`:""}</span></span></summary><div class="rf-body">${rfBody(e)}</div></details></li>`}).join("");
  return `<h3>해외대체 위탁 공고 <span class="h-sub">${L.length}건 · ${esc(yrs[yrs.length-1])}~${esc(yrs[0])}${o.rfpAsof?` · ${esc(rfDay(o.rfpAsof))} 확인`:""}</span></h3>
    <div class="rf-f" role="group" aria-label="자산군"><button type="button" class="qbtn" data-rfac="" aria-pressed="${!rfSt.ac}">전체 <small>${L.length}</small></button>${acs.map(a=>`<button type="button" class="qbtn" data-rfac="${esc(a)}" aria-pressed="${rfSt.ac===a}">${esc(RF_AC[a]||a)} <small>${L.filter(e=>e.ac===a).length}</small></button>`).join("")}</div>
    <ol class="rf">${rows||`<li class="rf-y">해당 공고가 없습니다.</li>`}</ol>
    ${F.length>8?`<button type="button" class="qbtn rf-more">${rfSt.all?"접기":`전체 ${F.length}건 보기`}</button>`:""}
    <p class="rf-foot">공고 제목·날짜는 기관 게시판 글자 그대로, 선정 조건은 공고 본문과 기사(기사 표시) 요지. 결과 = 정량평가·우선협상·최종 후보·선정·약정 중 가장 최근 단계. 'KB 약정' = 대시보드 약정내역에 있는 KB 거래.${(o.rfpSrc||[]).length?` 출처 게시판: ${o.rfpSrc.map(rfLink).join(" · ")}`:""}</p>`}
function drawRfp(o){const W=$("#oRfp");if(!W)return;if(rfSt.oid!==o.id){rfSt.ac="";rfSt.all=false;rfSt.oid=o.id}W.innerHTML=rfpHtml(o);
  W.querySelectorAll("[data-rfac]").forEach(b=>b.onclick=()=>{rfSt.ac=b.dataset.rfac;rfSt.all=false;drawRfp(o)});
  const m=W.querySelector(".rf-more");if(m)m.onclick=()=>{rfSt.all=!rfSt.all;drawRfp(o)}}
function ownHtml(o){const w=o.own;if(!w)return"";
  const pend=(w.pending||[]).filter(p=>p&&p.n),hold=(w.holders||[]).filter(h=>h&&h.n);
  const node=(n,cls,tag)=>`<div class="own-n${cls}">${tag?`<span class="own-tag">${esc(tag)}</span>`:""}<b>${esc(n.n)}</b>${n.p?`<span class="own-p">${esc(n.p)}</span>`:""}${n.note?`<small>${esc(n.note)}</small>`:""}</div>`;
  const top=[...(w.regulator?[node({n:w.regulator,note:w.basis||""}," reg","감독")]:[]),...hold.map((h,i)=>node(h,i?"":" main",pend.length?"현재":"")),...pend.map(p=>node({n:p.n,p:p.p,note:[p.date,p.st].filter(Boolean).join(" · ")}," pend","인수 예정"))];
  const chip=x=>`<button type="button" class="chip own-c" data-oid="${esc(x.id)}">${esc(x.name)}</button>`;
  const sib=ownSibs(o,w.group),pg=pend.map(p=>p.grp).find(Boolean),psib=pg&&pg!==w.group?ownSibs(o,pg):[];
  const ev=(w.events||[]).filter(e=>e&&e.t);
  const src=(w.src||[]).filter(x=>x&&x.t).map(x=>/^https?:\/\//.test(x.url||"")?`<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.t)}</a>${x.date?` (${esc(x.date)})`:""}`:esc(x.t));
  return `<h3>지분·그룹 관계 <span class="h-sub">${esc(w.asof?w.asof+" 기준":"")}</span></h3>
    <div class="own">${top.length?`<div class="own-top">${top.join("")}</div><div class="own-ln${pend.length?" pend":""}" aria-hidden="true"></div>`:""}
      <div class="own-me"><b>${esc(o.name)}</b><small>${esc([w.kind,w.group&&!OWN_PUB.test(w.group)?w.group:"",!w.regulator&&w.basis?w.basis:""].filter(Boolean).join(" · "))}</small></div>
      ${sib.length?`<div class="own-sib"><span>같은 그룹 · ${esc(w.group)}</span>${sib.map(chip).join("")}</div>`:""}
      ${psib.length?`<div class="own-sib pend"><span>인수 뒤 같은 그룹 · ${esc(pg)}</span>${psib.map(chip).join("")}</div>`:""}</div>
    ${pend.some(p=>p.note)?`<p class="own-note">${pend.filter(p=>p.note).map(p=>esc(p.note)).join(" / ")}</p>`:""}
    ${ev.length?`<ul class="own-ev">${ev.map(e=>`<li><span>${esc(e.d||"")}</span>${esc(e.t)}</li>`).join("")}</ul>`:""}
    ${w.notes?`<p class="own-note">${esc(w.notes)}</p>`:""}
    ${src.length?`<p class="basis">출처: ${src.join(" · ")}</p>`:""}`}
function fillODash(o){const el=$("#oDash");if(!el)return;
  if(!DZ){el.hidden=true;Dash.data().then(D=>{if(!D)return;if(!DZ)DZ=dzIndex(D);const cur=O.find(x=>x.id===oSel);if(cur&&cur.id===o.id&&tab==="orgs"&&oMode==="view")fillODash(cur)});return}
  const z=dzOf(o);if(!z){el.hidden=true;el.innerHTML="";ojBar();return}
  const SHOW=isMob()?3:6,row=(r,i)=>{const c=r.x?r.x.c:r.f.c,f=r.f?r.f.c:null;   /* 휴대폰은 3건(그 밖에 ①) */
    const fs=f?DZ.fy.filter(y=>+f["f"+y]).map(y=>`${y} USD ${n2(f["f"+y])}${f["r"+y]?` (${n2(f["r"+y]*100)}%)`:""}`):[];
    const who=z.gp?(r.x?r.x.lbl:r.f.lbl):c.gp,amt=amtTxt(c.cy,c.am),u=r.x?c.us:z.us(r);
    return `<div class="dzr" data-ri="${i}"><span class="d">${esc(z.yr(r)||"—")}</span><span class="m"><b>${esc([who,c.ab].filter(Boolean).join(" · "))}</b>
      <small>${esc([c.ac,c.is,c.st].filter(Boolean).join(" · "))}${!r.x?" · 약정 목록 밖(수수료 표)":""}${!z.gp&&r.x&&z.lbls.length>1?` · 표기 ${esc(r.x.lbl)}`:""}</small>${fs.length?`<small class="fee">수수료 ${esc(fs.join(" · "))}</small>`:""}
      ${(()=>{const st=r.x?r.x.c.fs:f&&f.st,rc=(r.x&&r.x.c.rc)||(f&&f.rc);return st||rc?`<small class="rcv">${st?`수수료 상태 ${esc(st)}`:""}${st&&rc?" · ":""}${rc?`입금결의일 ${esc(rc)}`:""}</small>`:""})()}<span class="dzgo"></span></span>
      <span class="a">${amt}${u?`<small>${eok(u)}</small>`:""}</span></div>`};
  const last=z.fees[0];
  el.innerHTML=`<h3>${z.gp?"당사 경유 약정 (이 운용사 펀드)":"약정·수수료"} <span class="h-sub">대시보드 · 기준일 ${esc(DZ.asof||"")}</span></h3>
    <div class="dzk"><div><span>누적 약정</span><b>${z.n}건</b><small>${z.y0?esc(z.y0===z.y1?z.y0:z.y0+"~"+z.y1):"—"}</small></div>
      <div><span>약정 합계 (USD 환산)</span><b>USD ${n2(z.usd/1e6).replace(/(\.\d*?)0+$/,"$1").replace(/\.$/,"")}M</b><small>${eok(z.usd)}</small></div>
      ${last?`<div><span>수수료 ${esc(last.y)} (발생)</span><b>USD ${n2(last.v)}</b><small>${eok(last.v)}</small></div>`:""}</div>
    ${z.fees.length>1?`<div class="dzfy"><span>연도별 수수료</span>${z.fees.map(x=>`<span class="yy"><b>${esc(x.y)}</b> USD ${n2(x.v)} <small>${eok(x.v)}</small></span>`).join("")}</div>`:""}
    <div class="dzrows">${z.rows.slice(0,SHOW).map((r,i)=>row(r,i)).join("")}</div>
    ${z.rows.length>SHOW?`<details class="dzmore"><summary>나머지 ${z.rows.length-SHOW}건 더 보기</summary><div class="dzrows">${z.rows.slice(SHOW).map((r,i)=>row(r,i+SHOW)).join("")}</div></details>`:""}
    <div class="dzfoot"><p class="basis">대시보드 ‘기관별 약정’·‘약정내역(2022~)’ 기준 · ${z.gp?"운용사":"대시보드"} 표기 ${z.lbls.map(esc).join(", ")} · 억원은 기준일 USDKRW ${n2(DZ.usd)} 환산</p>
      ${DZ.og?`<button type="button" class="btn sm" id="oDzGo">대시보드에서 보기</button>`:""}</div>`;
  el.hidden=false;ojBar();dzGo(o,z,el);
  const g=$("#oDzGo");if(g)g.onclick=()=>{Dash.open(DZ.og,z.lbls[0]);setTab("dash")}}
/* 약정 행 → 서랍(그 밖에 ①, 2026-12-21): 약정내역(cm) 행이 '계약 → 입금 흐름'(flow.js)에 이어져 있으면 '흐름 ›', 라인업 펀드와 맞으면 '라인업 ›'
   (lineup.js rowFunds — 펀드 연동 서랍과 같은 맞춤 규칙). 이 화면에서 서랍만 열고 탭은 그대로 */
function dzFlowIx(){if(DZ.flx)return DZ.flx;const R=new Map();
  if(typeof Flow!=="undefined"&&Flow.items)Flow.items().forEach(it=>{if(it.s)it.s.cm.concat(it.s.hi).forEach(r=>{if(!R.has(r.c))R.set(r.c,it.id)})});
  if(R.size)DZ.flx=R;return R}
let dzTok=0;
function dzGo(o,z,el){const put=(e,html)=>{const g=e.querySelector(".dzgo");if(g)g.insertAdjacentHTML("beforeend",html)},fl=dzFlowIx(),tok=String(++dzTok);el.dataset.tok=tok;   /* 같은 칸을 두 번 그리면 늦게 온 앞 것은 버림 */
  el.querySelectorAll(".dzr[data-ri]").forEach(e=>{const r=z.rows[+e.dataset.ri],id=r&&r.f&&fl.get(r.f.c);if(id)put(e,`<button type="button" class="dzb" data-fl="${esc(id)}" title="계약 → 약정 → 청구 → 입금 서랍">흐름</button>`)});
  el.onclick=ev=>{const b=ev.target.closest(".dzb");if(!b)return;if(b.dataset.fl)Flow.open(b.dataset.fl);else if(b.dataset.lu)Lineup.openLink(+b.dataset.lu);else if(b.dataset.rpf)rpGo(b.dataset.rpf)};
  /* 운용보고서가 있는 피투자펀드 행 → '운용보고서 ›'(그 밖에 ③ — 이 운용사 경유를 먼저, 2개까지) */
  if(typeof Reports!=="undefined"&&Reports.rowFunds)Reports.rowFunds().then(R=>{if(!R||oSel!==o.id||!el.isConnected||el.dataset.tok!==tok)return;
    el.querySelectorAll(".dzr[data-ri]").forEach(e=>{const r=z.rows[+e.dataset.ri];if(!r)return;const a=[].concat(r.x&&R.get(r.x.c)||[],r.f&&R.get(r.f.c)||[]).sort((p,q)=>q.same-p.same);
      const ids=[...new Set(a.map(x=>x.id))].slice(0,2);ids.forEach(id=>{const f=Reports.fund(id);if(f)put(e,`<button type="button" class="dzb" data-rpf="${esc(id)}" title="${esc(f.short)} 운용보고서 — 이슈자산·부실">운용보고서${ids.length>1?" "+esc(f.short):""}</button>`)})})}).catch(()=>{});
  if(typeof Lineup==="undefined"||!Lineup.rowFunds)return;
  Promise.all([Lineup.data(),Lineup.rowFunds()]).then(([L,R])=>{if(!L||!R||oSel!==o.id||!el.isConnected||el.dataset.tok!==tok)return;
    el.querySelectorAll(".dzr[data-ri]").forEach(e=>{const r=z.rows[+e.dataset.ri];if(!r)return;const nos=[...new Set([].concat(r.x&&R.get(r.x.c)||[],r.f&&R.get(r.f.c)||[]))];
      nos.forEach(no=>{const f=L.funds.find(x=>x.no===no);if(f)put(e,`<button type="button" class="dzb" data-lu="${no}" title="${esc(f.fund)} — 라인업 펀드 연동 정보">라인업${nos.length>1?" "+no:""}</button>`)})})}).catch(()=>{})}

// ═════ 통합 검색(머리줄 돋보기 · Ctrl+K) — 미팅·기관·인물·대시보드·리서치·운용보고서를 한 번에 ═════
// 검색어 넓히기(기관 약칭·한영 표기)는 각 탭 검색과 같다(terms). 결과를 누르면 그 탭의 해당 항목으로 간다.
const GS={after:null,dz:null,rs:null,rp:null,lu:null,dzSt:"",rsSt:"",rpSt:"",luSt:"",t:0};
function gsOpen(){const el=$("#gs"),i=$("#gsq");if(!el.hidden){if(document.activeElement!==i)i.focus();return}
  el.hidden=false;document.body.classList.add("gs-on");try{history.pushState({gs:1},"",location.hash)}catch(e){}
  gsPlace();if(document.activeElement!==i){i.focus();i.select()}gsRun();
  if(!GS.dz){GS.dzSt="loading";Dash.data().then(D=>{GS.dz=D;GS.dzSt=D?"ready":"none";if(D&&!DZ)DZ=dzIndex(D);if(!el.hidden)gsRun()})}
  if(!GS.rs){GS.rsSt="loading";Research.data().then(R=>{GS.rs=R;GS.rsSt=R?"ready":"none";if(!el.hidden)gsRun()})}
  if(!GS.rp){GS.rpSt="loading";Reports.data().then(R=>{GS.rp=R;GS.rpSt=R?"ready":"none";if(!el.hidden)gsRun()})}
  if(!GS.lu){GS.luSt="loading";Lineup.data().then(R=>{GS.lu=R;GS.luSt=R?"ready":"none";if(!el.hidden)gsRun()})}
  if(!GS.gc){GS.gcSt="loading";GpCal.data().then(R=>{GS.gc=R;GS.gcSt=R?"ready":"none";if(!el.hidden)gsRun()})}
  if(!Reloc.list().length)Reloc.data().then(R=>{if(R&&!el.hidden)gsRun()});
  if(!GpKorea.list().length)GpKorea.data().then(R=>{if(R&&!el.hidden)gsRun()})}
function gsHide(){$("#gs").hidden=true;document.body.classList.remove("gs-on");$("#gsq").blur()}
// 머리줄의 긴 검색창(사용자 요청 2026-11-23: 맨 위에 길게) — 결과 창은 PC 에선 검색창 바로 아래 같은 폭, 휴대폰에선 머리줄 아래 전체
function gsPlace(){const c=$("#gs .gs-card"),r=$("#hsearch").getBoundingClientRect();
  if(isMob()){c.style.width=c.style.marginLeft="";return}
  const z=parseFloat(getComputedStyle(c).zoom)||1,w=Math.min(innerWidth-16,Math.max(r.width,640)),l=Math.max(8,Math.min(r.left,innerWidth-w-8));c.style.width=w/z+"px";c.style.marginLeft=l/z+"px"}   /* 글자 크게(zoom)면 나눠 준다 */
addEventListener("resize",()=>{if(!$("#gs").hidden)gsPlace()});
const gsPh=()=>{$("#gsq").placeholder=isMob()?"전체 검색 — 미팅·기관·인물·대시보드…":"전체 검색 — 미팅·기관·인물·대시보드·리서치·운용보고서·라인업"};gsPh();mq.addEventListener?.("change",gsPh);
function gsClose(fromPop){if($("#gs").hidden)return;gsHide();if(!fromPop&&history.state&&history.state.gs){try{history.back()}catch(e){}}}
// 결과를 누르면: 검색 창의 기록을 먼저 되돌린 뒤 이동(휴대폰 뒤로가기가 꼬이지 않게)
function gsGo(fn){gsHide();const go=()=>{fn();syncUrl(true)};if(history.state&&history.state.gs){GS.after=go;try{history.back();setTimeout(()=>{if(GS.after){const f=GS.after;GS.after=null;f()}},500);return}catch(e){GS.after=null}}go()}
const dzHay=new WeakMap();
function dzRowText(r,sh){let v=dzHay.get(r);if(v==null){v=Object.values(r.c).map(x=>typeof x==="object"?"":String(x)).join(" ")+" "+sh;dzHay.set(r,v)}return v}
function gsDash(T){const out=[];if(!GS.dz)return out;
  GS.dz.sheets.forEach(s=>{if(!Array.isArray(s.view)||!s.view.length||s.name==="대시보드(Demo)")return;const hs=[];
    Dash.walk(s.view,b=>{if(b.t!=="table")return;const cd=b.card||{},tk=(cd.title&&cd.title[0]!=="@"?cd.title:null)||b.cols[0].k,subs=(cd.sub||[]).filter(k=>k[0]!=="@");
      (b.secs||[{rows:b.rows||[]}]).forEach(sec=>{const sh=String(sec.h||"");sec.rows.forEach(r=>{const ho=dzRowText(r,sh),hy=ho.toLowerCase();if(hits(hy,T))hs.push({t:r.c[tk],s:[sh.replace(/^\d+\.\s*/,""),...subs.map(k=>r.c[k])].filter(v=>v!=null&&v!=="").join(" · "),hy,ho})})})});
    if(hs.length){const q=T.map(alts=>{for(const a of alts){const x=hs.find(y=>y.hy.includes(a));if(x){const i=x.hy.indexOf(a);return x.ho.substr(i,a.length)}}return alts[0]}).join(" ");out.push({s,hs,q})}});   /* 시트 찾기 칸에는 실제로 맞은 표기를 그대로 넣는다(교공 → KTCU) */
  return out.sort((a,b)=>b.hs.length-a.hs.length)}   /* 많이 맞은 시트부터 */
function gsResearch(T,q){const out=[];if(!GS.rs)return out;
  GS.rs.reports.forEach(r=>{const lines=[r.headline,...(r.kpis||[]).map(k=>[k.l,k.v,k.s].filter(Boolean).join(" ")),...(r.sections||[]).flatMap(x=>[x.h,...(x.items||[])]),...(r.outlook||[]),...(r.insights||[])].filter(Boolean).map(String);
    if(!hits([r.name,r.short,r.en,...lines].join(" ").toLowerCase(),T))return;const hit=lines.find(l=>firstHit(l,q));out.push({r,snip:hit?snippet(hit,q):esc(r.headline||"")})});
  return out}
// 운용보고서: 펀드(이름·운용사·투자대상)와 이슈자산(자산명·요약·수치·GP 대응). 이슈자산은 펀드를 가로질러 같은 자산끼리 한 줄
function gsReports(T,q){const out=[];if(!GS.rp)return out;
  GS.rp.funds.forEach(f=>{const A=f.A||{},lines=[f.fundName,f.manager,f.underlying,A.off,A.gp,A.strategy,...(f.qa?f.qa.items.map(x=>`${f.qa.title} — ${x.q} ${x.s}`):[])].filter(Boolean).map(String);
    if(!hits([f.short,...lines].join(" ").toLowerCase(),T))return;const hit=lines.find(l=>hits(l.toLowerCase(),T))||lines.find(l=>firstHit(l,q));out.push({k:"f",id:f.id,t:f.short,s:hit?snippet(hit,q):esc([f.manager,f.underlying].filter(Boolean).join(" → "))})});
  /* 이슈자산(운용사 분류) 먼저, 그 외 모니터링(운용사가 분류하지 않은 항목)은 '모니터링' 표시로 뒤에 */
  [...Reports.groups(),...Reports.refGroups().map(g=>({...g,ref:1}))].forEach(g=>{const lines=g.entries.flatMap(x=>[x.summary,...(x.metrics||[]),...(x.type||[]),x.loc&&`소재지 ${x.loc.a} ${Reports.locTxt(x.loc)}`,x.news&&`보도 ${x.news.t}`,x.gp,x.question]).filter(Boolean).map(String);
    if(!hits([g.name,...g.funds,...lines].join(" ").toLowerCase(),T))return;const hit=lines.find(l=>firstHit(l,q));out.push({k:"i",ref:g.ref,key:g.key,t:g.name,f:g.funds,lv:g.level,s:hit?snippet(hit,q):esc(g.entries[0].summary||"")})});
  return out}
// 라인업: 펀드명·운용사·전략·지역·일정·비고 등 셀 글자 전체. 누르면 라인업 탭에서 그 펀드를 펼친다
function gsLineup(T,q){const out=[];if(!GS.lu)return out;
  GS.lu.funds.forEach(f=>{const lines=[f.fund,f.note,f.gp,f.strategy,f.target,f.geo,f.size,f.ret,f.timeline,f.overview,f.details,f.track].filter(x=>x&&x!=="-").map(String);
    if(!hits([...lines,f.ac,f.type,f.structure,f.status].join(" ").toLowerCase(),T))return;const hit=lines.slice(2).find(l=>firstHit(l,q));
    out.push({no:f.no,t:f.fund,st:f.status,s:hit?snippet(hit,q):esc([f.gp,f.ac,f.strategy].filter(x=>x&&x!=="-").join(" · "))})});
  return out.sort((a,b)=>(hits(b.t.toLowerCase(),T)?1:0)-(hits(a.t.toLowerCase(),T)?1:0))}   /* 펀드명에 맞은 것 먼저 */
// GP 캘린더: 행사 이름·주최·장소·종류. 다가오는 것 먼저
function gsCal(T,q){if(!GS.gc)return [];const t=today();
  return GS.gc.items.filter(x=>hits([x.name,x.host,x.org,x.ty,x.city,x.place,x.note,"캘린더 행사"].filter(Boolean).join(" ").toLowerCase(),T)).sort((a,b)=>(GpCal.endOf(a)<t?1:0)-(GpCal.endOf(b)<t?1:0)||GpCal.ord(a).localeCompare(GpCal.ord(b)))}
// 지방이전 명단: 기관(정식 이름·줄임말·DB 약칭)·지역·분야. 주요 기관 먼저. 누르면 지도에서 그 지역을 펼친다
function gsRelo(T){return Reloc.list().filter(x=>{const o=orgOf(x.n)||orgOf(x.s);
  return hits([x.n,x.s,...(x.al||[]),...(o?[o.name,...(o.aliases||[])]:[]),x.c,x.rn,x.city,x.stay?"":"이전","지방이전 공공기관"].filter(Boolean).join(" ").toLowerCase(),T)}).sort((a,b)=>(b.inv?1:0)-(a.inv?1:0))}
// GP 한국 오피스(gpkorea.js): 이름·운용사·직함·부문·경력. 누르면 위계도에서 그 운용사
function gsGpk(T){return GpKorea.list().filter(({f,p})=>{const o=orgOf(f.n)||orgOf(f.en);
  return hits([p.n,p.t,p.u,p.note,p.x,p.c&&p.c.t,f.n,f.en,...(f.al||[]),...(o?[o.name,...(o.aliases||[])]:[]),"한국 오피스"].filter(Boolean).join(" ").toLowerCase(),T)})}
// 태핑 플랜(DB tap): 기관·자산군·관심 전략·발언·조건·시점·다음 액션. 누르면 그 자산군 표의 그 기관 줄(Tap.open)
function gsTap(T,q){const out=[];const D=typeof Tap!=="undefined"&&Tap.data();if(!D)return out;
  D.classes.forEach(c=>(c.items||[]).forEach(i=>{const o=O.find(x=>x.id===i.orgId)||{},lines=[i.strat,i.said,i.cond,i.when,i.act].filter(Boolean).map(String);
    if(!hits([i.org,...(o.aliases||[]),c.name,...lines].join(" ").toLowerCase(),T))return;const hit=lines.find(l=>firstHit(l,q));out.push({c,i,s:hit?snippet(hit,q):esc(i.strat||"")})}));
  return out.sort((a,b)=>a.i.tier-b.i.tier)}
// 해외대체 위탁 공고(orgs[].rfp): 기관·제목·자산군·조건·결과(GP)·국내 위탁·KB 약정. 누르면 기관 상세의 그 공고를 펼쳐서
function gsRfp(T,q){const out=[];
  O.forEach(o=>rfList(o).forEach((e,idx)=>{const R=e.res||[],lines=[e.t,e.st,e.sz,...(e.cond||[]),e.sch,...R.flatMap(r=>[r.k,...(r.gp||[]),r.note]),e.dom,e.kb,e.note].filter(Boolean).map(String);
    if(!hits([o.name,...(o.aliases||[]),e.u,e.ac,RF_AC[e.ac],...lines].join(" ").toLowerCase(),T))return;const hit=lines.slice(1).find(l=>firstHit(l,q)),last=R[R.length-1];
    out.push({o,e,idx,s:hit?snippet(hit,q):esc(last?`${last.k} ${(last.gp||[]).join(" · ")}`:"")})}));
  return out.sort((a,b)=>String(b.e.d||"").localeCompare(String(a.e.d||"")))}
// 조직·인사 변동(orgs[].reorg): 기관·종류·내용·사람·전후 조직. 누르면 인물·조직도 탭의 그 기관 조직도(변동 전체)
function gsReorg(T,q){const out=[];
  O.forEach(o=>rgList(o).forEach((e,idx)=>{const lines=[e.t,e.who,e.from,e.to,e.unit,e.note].filter(Boolean).map(String);
    if(!hits([o.name,...(o.aliases||[]),e.k,...lines].join(" ").toLowerCase(),T))return;const hit=lines.slice(1).find(l=>firstHit(l,q));
    out.push({o,e,idx,s:hit?snippet(hit,q):esc([e.from,e.to].filter(Boolean).join(" → "))})}));
  return out.sort((a,b)=>String(b.e.d||"").localeCompare(String(a.e.d||"")))}
/* 결과(사용자 요청 2026-12-21 '3단계' 15번: '인프라' 가 휴대폰 10쪽, 운용보고서·라인업은 8건에서 끊기고 더 보기 없음, 위탁 공고·조직 변동·태핑 플랜은 안 찾음):
   묶음마다 휴대폰 3건·PC 5건(대시보드는 시트 3·5개 × 2·3줄) + 'n건 모두 보기'(미팅·기관·인물 = 그 탭 목록에서, 나머지 = 이 자리에서 펼침 GS.more — 검색어가 바뀌면 접음),
   맨 위 묶음 줄(.gs-jump, 붙어 있음 — 누르면 그 묶음으로) */
function gsRun(){const raw=$("#gsq").value,q=raw.trim().toLowerCase(),B=$("#gsBody");
  if(q!==GS.q){GS.q=q;GS.more=new Set()}
  if(!q){B.innerHTML=`<div class="gs-hint"><b>미팅노트·기관·인물·태핑 플랜·위탁 공고·조직 변동·대시보드·리서치·운용보고서·라인업·지방이전·GP 캘린더를 한 번에 찾습니다.</b><span>기관 약칭(예: 교공)이나 GP 이름을 한글·영문 어느 쪽으로 써도 찾습니다. 여러 단어는 모두 들어 있는 것만.</span></div>`;return}
  const T=terms(q),LIM=isMob()?3:5,SUB=isMob()?2:3,more=k=>GS.more.has(k),cut=(k,L)=>more(k)?L:L.slice(0,LIM);
  // 순서: 기관명·약칭이 검색어와 같거나 맞는 것 먼저(교공 → 교직원공제회 미팅·기관), 그다음 최근 순
  const orgHit=r=>{const o=orgOf(r.org);return hits([r.org,...(o?[o.name,...(o.aliases||[])]:[])].join(" ").toLowerCase(),T)?1:0};
  const oScore=o=>{const ns=[o.name,...(o.aliases||[])].map(x=>x.toLowerCase());return ns.includes(q)?2:hits(ns.join(" "),T)?1:0};
  const ms=M.filter(r=>hits(hayM(r),T)).sort((a,b)=>orgHit(b)-orgHit(a)||(b.date||"").localeCompare(a.date||""));
  const os=O.filter(o=>hits(hayO(o),T)).sort((a,b)=>oScore(b)-oScore(a)||(lastMeet(b)||"").localeCompare(lastMeet(a)||""));
  const ps=P.filter(p=>hits(hayP(p),T)).sort((a,b)=>(hits(a.name.toLowerCase(),T)?0:1)-(hits(b.name.toLowerCase(),T)?0:1)),dz=gsDash(T),rs=gsResearch(T,q),rp=gsReports(T,q),lu=gsLineup(T,q),gc=gsCal(T,q),rl=gsRelo(T),gk=gsGpk(T);
  const tp=gsTap(T,q),rf=gsRfp(T,q),rg=gsReorg(T,q),G=[];
  const grp=(k,name,n,cnt,body,all)=>G.push({k,name,cnt,h:`<section class="gs-g" data-gk="${k}"><div class="gs-gh"><b>${name}</b><span>${n}</span>${all||""}</div>${body}</section>`});
  const moreB=(k,n,unit)=>n>LIM?`<button type="button" class="link gs-more" data-gmore="${k}" aria-expanded="${more(k)}">${more(k)?"접기":`${n}${unit} 모두 보기`}</button>`:"";
  const day=d=>String(d||"").slice(0,10).replace(/-/g,".");
  if(ms.length)grp("m","미팅노트",`${ms.length}건`,ms.length,ms.slice(0,LIM).map(r=>`<button type="button" class="gs-it" data-gm="${esc(r.id)}"><span class="gs-d">${esc(r.date.slice(5).replace("-","/"))}</span><span class="gs-m"><b>${hl(esc(r.org),q)}${r.dept?` <small>${hl(esc(r.dept),q)}</small>`:""}</b><small>${preview(r,q)}</small></span></button>`).join(""),
    ms.length>LIM?`<button type="button" class="link" data-gall="m">${ms.length}건 모두 보기</button>`:"");
  if(os.length)grp("o","기관",`${os.length}곳`,os.length,os.slice(0,LIM).map(o=>{const n=meetingsOf(o).length,l=lastMeet(o);return `<button type="button" class="gs-it" data-go="${esc(o.id)}"><span class="gs-m"><b>${STAR.o.has(o.id)?"★ ":""}${hl(esc(o.name),q)}</b><small>${esc(o.type)} · 미팅 ${n}건${l?` · 최근 ${esc(l)}`:""}</small></span></button>`}).join(""),
    os.length>LIM?`<button type="button" class="link" data-gall="o">${os.length}곳 모두 보기</button>`:"");
  if(ps.length)grp("p","인물",`${ps.length}명`,ps.length,ps.slice(0,LIM).map(p=>`<button type="button" class="gs-it" data-gp="${esc(p.id)}"><span class="gs-m"><b>${hl(esc(p.name),q)} <small>${esc(p.title||"")}</small>${pStTag(p)}</b><small>${hl(esc([p.org,p.dept,p.team].filter(Boolean).join(" · ")),q)}</small></span></button>`).join(""),
    ps.length>LIM?`<button type="button" class="link" data-gall="p">${ps.length}명 모두 보기</button>`:"");
  if(tp.length)grp("tp","태핑 플랜",`${tp.length}건`,tp.length,cut("tp",tp).map(x=>`<button type="button" class="gs-it" data-gtp="${esc(x.c.key)}" data-oid="${esc(x.i.orgId)}"><span class="gs-m"><b>${hl(esc(x.i.org),q)} <small>${esc(x.c.name)} · ${esc(TAP_TIER[x.i.tier]||"")}</small></b><small>${x.s}</small></span></button>`).join(""),moreB("tp",tp.length,"건"));
  if(rf.length)grp("rf","위탁 공고",`${rf.length}건`,rf.length,cut("rf",rf).map(x=>`<button type="button" class="gs-it" data-grf="${esc(x.o.id)}" data-i="${x.idx}"><span class="gs-d" title="${esc(day(x.e.d))}">${esc(day(x.e.d).slice(2,7))}</span><span class="gs-m"><b>${hl(esc(x.o.name),q)} <small>${esc(RF_AC[x.e.ac]||x.e.ac||"")}${x.e.u?" · "+esc(x.e.u):""}</small></b><small>${hl(esc(x.e.t),q)}${x.s?" — "+x.s:""}</small></span></button>`).join(""),moreB("rf",rf.length,"건"));
  if(rg.length)grp("rg","조직·인사 변동",`${rg.length}건`,rg.length,cut("rg",rg).map(x=>`<button type="button" class="gs-it" data-grg="${esc(x.o.id)}" data-i="${x.idx}"><span class="gs-d" title="${esc(day(x.e.d))}">${esc(day(x.e.d).slice(2,7))}</span><span class="gs-m"><b>${hl(esc(x.o.name),q)} <small>${esc(x.e.k||"")}${x.e.st==="보도"?" · 보도":""}</small></b><small>${hl(esc(x.e.t),q)}${x.s?" — "+x.s:""}</small></span></button>`).join(""),moreB("rg",rg.length,"건"));
  if(dz.length)grp("d","대시보드",`${dz.reduce((a,x)=>a+x.hs.length,0)}건 · 시트 ${dz.length}개`,dz.reduce((a,x)=>a+x.hs.length,0),cut("d",dz).map((x,i)=>`<div class="gs-sh"><button type="button" class="gs-shh" data-gd="${i}"><b>${esc(x.s.short||x.s.name)}</b><span>${x.hs.length}건 · 시트에서 보기</span></button>${x.hs.slice(0,SUB).map(y=>`<button type="button" class="gs-it sub" data-gd="${i}"><span class="gs-m"><b>${hl(esc(y.t??"-"),q)}</b>${y.s?`<small>${hl(esc(y.s),q)}</small>`:""}</span></button>`).join("")}</div>`).join(""),moreB("d",dz.length,"개 시트"));
  else if(GS.dzSt==="loading")grp("d","대시보드","",0,`<p class="gs-wait">대시보드 여는 중…</p>`);
  if(rs.length)grp("r","리서치",`${rs.length}건`,rs.length,cut("r",rs).map(x=>`<button type="button" class="gs-it" data-gr="${esc(x.r.id)}"><span class="gs-m"><b>${esc(x.r.name)}${x.r.en?` <small>${esc(x.r.en)}</small>`:""}</b><small>${x.snip}</small></span></button>`).join(""),moreB("r",rs.length,"건"));
  else if(GS.rsSt==="loading")grp("r","리서치","",0,`<p class="gs-wait">리서치 여는 중…</p>`);
  if(rp.length)grp("rp","운용보고서",`${rp.length}건`,rp.length,cut("rp",rp).map((x,i)=>`<button type="button" class="gs-it" data-grp="${i}"><span class="gs-m"><b>${x.k==="i"&&x.ref?`<span class="rp-tag">모니터링</span> `:x.k==="i"?`<span class="rp-lv rp-lv--${esc(x.lv)}">${({high:"높음",mid:"중간",low:"참고"})[x.lv]||""}</span> `:""}${hl(esc(x.t),q)}${x.k==="i"?` <small>${esc(x.f.join(", "))}</small>`:" <small>펀드</small>"}</b><small>${x.s}</small></span></button>`).join(""),moreB("rp",rp.length,"건"));
  else if(GS.rpSt==="loading")grp("rp","운용보고서","",0,`<p class="gs-wait">운용보고서 여는 중…</p>`);
  if(lu.length)grp("lu","라인업",`${lu.length}개 펀드`,lu.length,cut("lu",lu).map(x=>`<button type="button" class="gs-it" data-glu="${x.no}"><span class="gs-m"><b>${hl(esc(x.t),q)}${x.st&&x.st!=="-"?` <small>${esc(x.st)}</small>`:""}</b><small>${x.s}</small></span></button>`).join(""),moreB("lu",lu.length,"개 펀드"));
  else if(GS.luSt==="loading")grp("lu","라인업","",0,`<p class="gs-wait">라인업 여는 중…</p>`);
  if(gk.length)grp("gk","GP 한국 오피스",`${gk.length}명`,gk.length,cut("gk",gk).map(x=>`<button type="button" class="gs-it" data-ggk="${esc(x.f.n)}"><span class="gs-m"><b>${hl(esc(x.p.n),q)} <small>${esc(x.p.gone?`전 ${x.p.t}`:x.p.t)}</small></b><small>${hl(esc([x.f.n,x.p.u,x.p.gone?x.p.k:x.p.note].filter(Boolean).join(" · ")),q)}</small></span></button>`).join(""),moreB("gk",gk.length,"명"));
  if(rl.length)grp("rl","지방이전",`${rl.length}곳`,rl.length,cut("rl",rl).map(x=>`<button type="button" class="gs-it" data-grl="${x.id}"><span class="gs-m"><b>${hl(esc(x.n),q)}</b><small>${esc(x.stay?"서울 잔류":`${x.rn}${x.at?` ${x.at}`:""} 이전 · ${x.c}`)}</small></span></button>`).join(""),moreB("rl",rl.length,"곳"));
  if(gc.length)grp("gc","GP 캘린더",`${gc.length}건`,gc.length,cut("gc",gc).map(x=>`<button type="button" class="gs-it" data-ggc="${esc(x.id)}"><span class="gs-d">${esc(GpCal.when(x))}</span><span class="gs-m"><b>${hl(esc(x.name),q)} <small>${esc(x.st)}</small></b><small>${hl(esc([(x.s||x.m).slice(0,4)+"년",x.host,x.ty,GpCal.place(x)].filter(Boolean).join(" · ")),q)}</small></span></button>`).join(""),moreB("gc",gc.length,"건"));
  const J=G.filter(g=>g.cnt);
  B.innerHTML=G.length?(J.length>2?`<nav class="gs-jump" aria-label="찾은 묶음으로">${J.map(g=>`<button type="button" data-gj="${g.k}">${g.name} <b>${g.cnt}</b></button>`).join("")}</nav>`:"")+G.map(g=>g.h).join(""):`<div class="empty">‘${esc(raw.trim())}’ — 찾은 항목이 없습니다.</div>`;
  B.querySelectorAll("[data-gj]").forEach(b=>b.onclick=()=>{const g=B.querySelector(`[data-gk="${b.dataset.gj}"]`);if(g)g.scrollIntoView({block:"start",behavior:smooth()})});
  B.querySelectorAll("[data-gmore]").forEach(b=>b.onclick=()=>{const k=b.dataset.gmore,open=!GS.more.has(k);open?GS.more.add(k):GS.more.delete(k);gsRun();
    if(!open){const g=B.querySelector(`[data-gk="${k}"]`);if(g)g.scrollIntoView({block:"nearest"})}});
  B.querySelectorAll("[data-gm]").forEach(b=>b.onclick=()=>gsGo(()=>{mResetFilters();$("#mq").value=raw.trim();renderMList();gotoMeeting(b.dataset.gm)}));
  B.querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>gsGo(()=>{oSel=b.dataset.go;oMode="view";setTab("orgs");openDetail()}));
  B.querySelectorAll("[data-gp]").forEach(b=>b.onclick=()=>gsGo(()=>gotoPerson(b.dataset.gp)));
  B.querySelectorAll("[data-gtp]").forEach(b=>b.onclick=()=>gsGo(()=>{Tap.open(b.dataset.gtp,b.dataset.oid);setTab("tap")}));
  B.querySelectorAll("[data-grf]").forEach(b=>b.onclick=()=>gsGo(()=>{const o=O.find(x=>x.id===b.dataset.grf);if(!o)return;Object.assign(rfSt,{oid:o.id,ac:"",all:true});goOrg(o.id);
    requestAnimationFrame(()=>{const li=document.querySelectorAll("#oRfp li.rf-i")[+b.dataset.i];if(!li)return;const d=li.querySelector("details");if(d)d.open=true;li.classList.add("gs-hit");li.scrollIntoView({block:"center"});setTimeout(()=>li.classList.remove("gs-hit"),2200)})}));
  B.querySelectorAll("[data-grg]").forEach(b=>b.onclick=()=>gsGo(()=>{const o=O.find(x=>x.id===b.dataset.grg);if(!o)return;pOrg=o.name;pSel=null;pMode="view";pView="org";$("#pOrg").value=o.name;setTab("people");openDetail();
    requestAnimationFrame(()=>{const li=document.querySelectorAll("#pMain .oc-rgsec .rg-i")[+b.dataset.i];if(!li)return;li.classList.add("gs-hit");li.scrollIntoView({block:"center"});setTimeout(()=>li.classList.remove("gs-hit"),2200)})}));
  B.querySelectorAll("[data-gd]").forEach(b=>b.onclick=()=>{const x=dz[+b.dataset.gd];gsGo(()=>{Dash.open(x.s.name,x.q);setTab("dash")})});
  B.querySelectorAll("[data-gr]").forEach(b=>b.onclick=()=>gsGo(()=>{Research.open(b.dataset.gr);setTab("research")}));
  B.querySelectorAll("[data-grp]").forEach(b=>b.onclick=()=>{const x=rp[+b.dataset.grp];gsGo(()=>{Reports.open(x.k==="f"?{fund:x.id}:{issue:x.key});setTab("reports")})});
  B.querySelectorAll("[data-glu]").forEach(b=>b.onclick=()=>gsGo(()=>{Lineup.open(b.dataset.glu);setTab("lineup")}));
  B.querySelectorAll("[data-grl]").forEach(b=>b.onclick=()=>{const x=Reloc.list()[+b.dataset.grl];gsGo(()=>{Reloc.open({name:x.n});setTab("reloc")})});
  B.querySelectorAll("[data-ggk]").forEach(b=>b.onclick=()=>gsGo(()=>{GpKorea.open({firm:b.dataset.ggk});pView="gp";setTab("people")}));
  B.querySelectorAll("[data-ggc]").forEach(b=>b.onclick=()=>gsGo(()=>{GpCal.open(b.dataset.ggc);setTab("gpcal")}));
  B.querySelectorAll("[data-gall]").forEach(b=>b.onclick=()=>gsGo(()=>{const k=b.dataset.gall,v=raw.trim(),sec=$("#p-"+({m:"meetings",o:"orgs",p:"people"})[k]);if(isMob()&&sec)sec.classList.remove("detail");   /* 휴대폰: 열려 있던 상세 대신 걸러진 목록 */
    if(k==="m"){mResetFilters();$("#mq").value=v;mSel=ms[0].id;setTab("meetings")}
    else if(k==="o"){oStarOnly=false;$("#oType").value="";$("#oq").value=v;oSel=null;setTab("orgs")}
    else{pView="org";$("#pOrg").value="";pOrg="";$("#pq").value=v;pSel=null;setTab("people")}}))}
function mResetFilters(){["mCat","mType","mAsset","mAuthor","mFlag"].forEach(i=>$("#"+i).value="");starOnly=actOnly=actAll=newOnly=cutOnly=false}
$("#gsq").addEventListener("focus",gsOpen);$("#gsq").addEventListener("click",gsOpen);$("#gsClose").onclick=()=>gsClose();
document.querySelector(".band").addEventListener("click",e=>{if(!$("#gs").hidden&&!e.target.closest("#hsearch"))gsClose()});   /* 머리줄의 다른 곳(탭 등)을 누르면 결과 창 닫기 */
$("#gs").addEventListener("click",e=>{if(e.target.id==="gs")gsClose()});   /* PC: 바깥(어두운 곳)을 누르면 닫기 */
$("#gsq").addEventListener("input",()=>{clearTimeout(GS.t);GS.t=setTimeout(gsRun,150)});
$("#gsq").addEventListener("keydown",e=>{if(e.key==="Enter"){const f=$("#gsBody .gs-it");if(f){e.preventDefault();f.click()}}else if(e.key==="Escape"){e.preventDefault();e.stopPropagation();gsClose()}});

// ═════ 그 밖에 ⑤(사용자 요청 2026-12-21 '그 밖에' — 개선 점검 53·42·45번): 인쇄·PDF·공유 · 정정 요청 · 연락처 ═════
/* 연락처(45번): 전화·휴대폰·메일·내선 중 하나라도 — 인물 목록 '연락처 있음' 거르기, 기관 상세 인물 카드·인물 목록의 점(조직도와 같은 점) */
let pHasC=false;
const hasC=p=>!!(p&&(p.mobile||p.email||p.phone||p.ext));
const cDot=p=>{const k=[["휴대폰",p.mobile],["이메일",p.email],["전화",p.phone],["내선",p.ext]].filter(x=>x[1]).map(x=>x[0]);return k.length?`<i class="oc-has" title="연락처 있음 — ${k.join("·")}"></i>`:""};

/* 인쇄·PDF(53번): 화면 인쇄 = app.css @media print(머리줄·메뉴·목록·단추를 숨기고 보고 있는 상세만 A4 — 다크 모드여도 흰 종이).
   안드로이드 앱(WebView)은 window.print 가 안 돼서 KBApp.printPage(이름) — 인쇄 화면에서 'PDF로 저장'(docs/ANDROID.md, 앱 version 3). 브라우저는 문서 제목 = PDF 파일 이름 */
function printDoc(name){name=String(name||"").replace(/[\\/:*?"<>|\u0000-\u001f]+/g,"_").replace(/\s+/g," ").trim().slice(0,80)||"KB_GIS";
  if(window.KBApp&&typeof KBApp.printPage==="function"){try{KBApp.printPage(name)}catch(e){toast("인쇄 화면을 열지 못했습니다.")}return}
  if(/; wv\)/.test(navigator.userAgent)){toast("이 앱 버전은 인쇄를 지원하지 않습니다 — 앱을 새로 설치하거나 크롬에서 열어 인쇄해 주세요.");return}
  const t0=document.title;let back=()=>{back=()=>{};document.title=t0};document.title=name;addEventListener("afterprint",()=>back(),{once:true});setTimeout(()=>back(),60000);
  try{window.print()}catch(e){back()}}
const TABL={meetings:"미팅노트",orgs:"기관",people:"인물",demand:"전략수요판",tap:"태핑플랜",dash:"대시보드",research:"리서치",reports:"운용보고서",lineup:"라인업",reloc:"지방이전",gpcal:"GP캘린더"};
function printName(){const d=today().replace(/-/g,""),r=tab==="meetings"&&M.find(x=>x.id===mSel),o=tab==="orgs"&&O.find(x=>x.id===oSel),p=tab==="people"&&pView==="org"&&P.find(x=>x.id===pSel);
  if(tab==="people"&&pView==="gp")return `KB_GIS_GP_한국오피스_${d}`;
  if(r)return `KB_GIS_미팅_${String(r.date||"").replace(/-/g,"")}_${r.org}`;if(o)return `KB_GIS_기관_${o.name}_${d}`;if(p)return `KB_GIS_인물_${p.org}_${p.name}_${d}`;
  const po=tab==="people"&&$("#pOrg").value;return po?`KB_GIS_조직도_${po}_${d}`:`KB_GIS_${TABL[tab]||tab}_${d}`}
$("#printBtn").onclick=()=>{if(!(tab==="lineup"&&Lineup.openPrint()))printDoc(printName())};   /* 라인업은 화면 대신 A4 세로 라인업 표(사용자 요청 2026-12-24) */

/* 한 장 요약(53번 ②): 기관 '브리핑 복사'와 같은 내용(화면 데이터만, 해석을 더하지 않음)을 A4 한 쪽 — 미팅 전 출력·PDF.
   인쇄용 보기 = 라인업 'A4 인쇄'(#luPrint)와 같은 꼴(.lu-ptools). 뒤로가기·Esc = 닫기 */
function openPaper(html,name,label){let el=$("#paper");
  if(!el){el=document.createElement("div");el.id="paper";el.className="paper-wrap";el.setAttribute("role","dialog");el.setAttribute("aria-modal","true");document.body.appendChild(el)}
  el.setAttribute("aria-label",label||"인쇄용 보기");
  el.innerHTML=`<div class="lu-ptools"><b>${esc(label||"인쇄용 보기")}</b><small>A4 세로 · 인쇄 화면에서 'PDF로 저장'을 고르면 PDF</small><span class="sp"></span><button type="button" class="btn sm primary" id="ppGo">인쇄·PDF 저장</button><button type="button" class="btn sm" id="ppX">닫기</button></div>${html}`;
  el.hidden=false;document.body.classList.add("pp-printing");el.scrollTop=0;
  if(!(history.state&&history.state.pp)){try{history.pushState({pp:1},"",location.hash)}catch(e){}}
  $("#ppX").onclick=()=>closePaper();$("#ppGo").onclick=()=>printDoc(name);$("#ppGo").focus()}
function closePaper(fromPop){const el=$("#paper");if(!el||el.hidden)return false;el.hidden=true;el.innerHTML="";document.body.classList.remove("pp-printing");
  if(!fromPop&&history.state&&history.state.pp){try{history.back()}catch(e){}}return true}
addEventListener("popstate",()=>{const el=$("#paper");if(el&&!el.hidden)closePaper(true)});
addEventListener("keydown",e=>{if(e.key!=="Escape")return;const el=$("#paper");if(el&&!el.hidden)closePaper()});
function orgPaperHtml(o){const ms=meetingsOf(o).sort((a,b)=>b.date.localeCompare(a.date)),d=today();
  const kv=[["선호·제약",o.prefs],["티켓",o.ticket],["심사·의사결정",o.process],["조직·인사",o.hr]].filter(x=>x[1]);
  const sg=Object.entries(o.signals||{}).filter(([,v])=>v&&v.s).sort((a,b)=>STATES.indexOf(a[1].s)-STATES.indexOf(b[1].s)||String(b[1].date||"").localeCompare(String(a[1].date||"")));
  const nx=ms.filter(m=>m.nextAction&&!actFollow(m)),tl=oTalks(ms),z=dzOf(o);
  const rp=typeof Reports!=="undefined"&&Reports.heldNow?(Reports.heldNow(o)||[]).filter(x=>x.role==="hold"||x.role==="path"):[];
  const all=peopleOf(o).filter(p=>!pGone(p)),ps=all.slice().sort((a,b)=>rankOf(a)-rankOf(b)||String(b.lastSeen||"").localeCompare(String(a.lastSeen||""))||a.name.localeCompare(b.name,"ko")).slice(0,12);
  const meet=m=>{const {secs,take}=parseBody(m.body),cut=x=>x.length>110?x.slice(0,108)+"…":x,pts=(take.length?take.map(t=>"→ "+t):secs.flatMap(s=>s.b)).slice(0,2).map(cut),who=parseAtt(m.attendees).map(a=>a.who).join(", "),inner=(m.flags||[]).some(x=>x.startsWith("내부용"));
    return `<div class="pp-m"><div class="pp-mh"><b>${esc(m.date)}</b>${m.dept?` ${esc(m.dept)}`:""}${who?` · ${esc(who)}`:""}${inner?`<em class="pp-in">내부용</em>`:""}</div>${pts.length?`<ul>${pts.map(x=>`<li>${esc(x)}</li>`).join("")}</ul>`:""}</div>`};
  return `<article class="paper pp-org">
  <header class="pp-h"><div><div class="pp-k">기관 브리핑</div><h1>${esc(o.name)}</h1><div class="pp-s">${esc(o.type||"")}${(o.aliases||[]).length?" · 약칭 "+o.aliases.map(esc).join(", "):""} · 미팅 ${ms.length}건${ms[0]?` · 최근 ${esc(ms[0].date)}`:""} · 인물 ${all.length}명</div></div><div class="pp-d">KB증권 글로벌상품영업부<br>${esc(d)} 앱 기준</div></header>
  ${o.summary?`<section><h2>최신 스탠스</h2><p>${esc(o.summary)}</p></section>`:""}
  ${kv.length?`<section><dl class="pp-kv">${kv.map(([k,v])=>`<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></section>`:""}
  ${sg.length?`<section><h2>전략 시그널</h2><table class="pp-t"><thead><tr><th>전략</th><th>상태</th><th>근거</th><th>날짜</th></tr></thead><tbody>${sg.map(([k,v])=>`<tr${sigOld(v)?' class="old"':""}><td>${esc(k)}</td><td>${esc(v.s)}</td><td>${esc(v.note||"")}</td><td>${esc(v.date||"")}${sigOld(v)?" · 6개월 넘음":""}</td></tr>`).join("")}</tbody></table></section>`:""}
  ${nx.length?`<section><h2>열린 다음 액션</h2><ul>${nx.map(m=>`<li>${esc(m.nextAction)} <small>(${esc(m.date)} 미팅${actLate(m)?" · 날짜 지남":""})</small></li>`).join("")}</ul></section>`:""}
  ${ms.length?`<section><h2>최근 미팅<small>${ms.length>3?`전체 ${ms.length}건 중 최근 3건`:`${ms.length}건`}</small></h2>${ms.slice(0,3).map(meet).join("")}</section>`:""}
  ${tl.length?`<section><h2>논의한 라인업 펀드</h2><ul>${tl.map(([n,a])=>`<li><b>${esc(n)}</b> — ${a.slice(0,3).map(t=>`${esc(t.m.date)} ${esc(t.x.r||"언급")}${t.x.q?"(추정)":""}`).join(", ")}</li>`).join("")}</ul></section>`:""}
  ${z&&z.n?`<section><h2>약정<small>대시보드 ${esc(DZ.asof||"")}</small></h2><p>${z.n}건${z.y0?` · ${z.y0===z.y1?z.y0:z.y0+"~"+z.y1}`:""} · USD ${usdM(z.usd)}M 환산${z.fees[0]?` · 수수료 ${esc(z.fees[0].y)} USD ${n2(z.fees[0].v)}`:""}</p></section>`:""}
  ${rp.length?`<section><h2>보유 펀드 운용보고서</h2><ul>${rp.map(x=>{const k=rpFlags(x.f);return `<li>${esc(x.f.short)} <small>(${esc(x.f.period||"")} · 기준일 ${esc(x.f.asOf||"")}${x.role==="path"?" · 다른 경로":""})</small> — ${esc([k.na&&`Non-accrual ${k.na}`,k.high&&`이슈자산 높음 ${k.high}`,k.mid&&`중간 ${k.mid}`].filter(Boolean).join(", ")||(k.low?`이슈자산 참고 ${k.low}`:"이슈자산 없음"))}</li>`}).join("")}</ul></section>`:""}
  ${ps.length?`<section><h2>인물<small>${all.length>ps.length?`재직 ${all.length}명 중 직급 순 ${ps.length}명`:`직급 순 ${ps.length}명`} · 미팅 횟수·최근 미팅일</small></h2><div class="pp-pg">${ps.map(p=>{const L=pMeets(p),u=[p.dept,p.team].filter(Boolean).join(" · ");
    return `<div><span class="nm"><b>${esc(p.name)}</b> ${esc(p.title||"")}${p.status?` <small>(${esc(p.status)})</small>`:""}</span><span class="u" title="${esc(u)}">${esc(u)}</span><small class="n">${L.length?`${L.length}회 · ${esc(L[0].date.slice(2).replace(/-/g,"."))}`:""}</small></div>`}).join("")}</div></section>`:""}
  <footer class="pp-f">KB GIS 앱 데이터(미팅노트·대시보드·운용보고서)로 만든 요약 · ${esc(d)}</footer>
</article>`}

/* ═════ 정정 요청(42번) ═════
   앱은 읽기 전용 — 틀린 곳을 보면 '정정 요청': 남아 있던 수정 화면에서 고치고 '정정 요청에 담기' → 바뀐 칸만 이 기기의 '보낼 정정' 목록에(화면 왼쪽 아래).
   보내기 = 복사(Claude 대화에 붙여 넣기) 또는 메일(제목 '[DB 정정]', 나에게 — 매시 메일 예약 작업이 읽음). 반영은 scripts/upsert.mjs 의 fixes(docs/CONVERT.md '앱 정정 요청').
   요약정리(body)·원문(raw)은 폼에서 고치지 않는다(원문 대조 규칙) — 틀린 곳은 '설명'에.
   목록은 이 기기를 기억할 때만 localStorage, 아니면 sessionStorage(창을 닫으면 사라짐). 잠그면 지운다(vault.js). */
const FIXK="kbnote-fix",FXK={meeting:"미팅",org:"기관",person:"인물"};
const FXF={meeting:{date:"미팅일",org:"기관명",dept:"부서·팀",orgType:"업권",category:"구분",attendees:"참석자",assets:"관련 전략",nextAction:"다음 액션",kbAttendees:"작성·당사 참석",tags:"태그",flags:"표시",truncated:"원문 잘림"},
  org:{type:"업권",aliases:"약칭",summary:"최신 스탠스",prefs:"선호·제약",ticket:"티켓",process:"심사·의사결정",hr:"조직·인사",signals:"전략 시그널"},
  person:{name:"이름",title:"직급",org:"기관",dept:"부서",team:"팀",role:"역할",status:"재직",phone:"전화",ext:"내선",mobile:"휴대폰",email:"이메일",note:"메모"}};
const Fix={L:[],
  load(){let a=null;try{a=JSON.parse(localStorage.getItem(FIXK)||sessionStorage.getItem(FIXK)||"[]")}catch(e){}Fix.L=Array.isArray(a)?a.filter(x=>x&&FXK[x.k]&&x.id&&typeof x.set==="object"&&(Object.keys(x.set).length||x.note)):[];Fix.paint()},
  save(){try{localStorage.removeItem(FIXK);sessionStorage.removeItem(FIXK);if(Fix.L.length)((typeof Vault!=="undefined"&&Vault.kept&&Vault.kept())?localStorage:sessionStorage).setItem(FIXK,JSON.stringify(Fix.L))}catch(e){}Fix.paint()},
  n:()=>Fix.L.length,
  of:(k,id)=>Fix.L.find(x=>x.k===k&&x.id===id),
  tidy(f){if(!Object.keys(f.set).length&&!f.note)Fix.L=Fix.L.filter(x=>x!==f);Fix.save()},
  put(k,id,set,note){let f=Fix.of(k,id);if(!f){f={k,id,set:{}};Fix.L.push(f)}f.set=set||{};if(note)f.note=note;else delete f.note;f.at=nowIso();Fix.tidy(f)},   /* 폼 = 이 항목의 고칠 칸 전부 */
  drop(i){Fix.L.splice(i,1);Fix.save()},clear(){Fix.L=[];Fix.save()},
  paint(){let b=$("#fixQ");if(!Fix.L.length){if(b)b.hidden=true;return}
    if(!b){b=document.createElement("button");b.type="button";b.id="fixQ";b.className="fixq";b.onclick=()=>openFixDd();document.body.appendChild(b)}
    b.hidden=false;b.innerHTML=`<b>보낼 정정</b> ${Fix.L.length}건`;b.title="이 기기에 모인 정정 요청 — 눌러서 복사·메일로 보내기"}};
const FX_HINT=`<p class="fx-hint">고친 칸만 정정 요청으로 모입니다(이 기기의 '보낼 정정' 목록 → 복사해 Claude 대화에 붙여 넣거나 메일로). 요약정리·원문은 여기서 고치지 않습니다 — 틀린 곳은 아래 '설명'에 적어 주세요.</p>`;
const fxBtn=(k,id,elId,cls="btn sm")=>`<button class="${cls} fxb" id="${elId}" type="button" title="틀린 곳을 고쳐 정정 요청 — 바뀐 칸만 모아 복사·메일로 보냄(요약정리·원문은 '설명'에)">${Fix.of(k,id)?"정정 요청 ✓":"정정 요청"}</button>`;
const fxNoteHtml=(k,id)=>`<label>설명 <span class="hint">선택 · 요약정리·원문에서 틀린 곳, 고친 까닭·근거</span><textarea id="fxNote" rows="2">${esc((Fix.of(k,id)||{}).note||"")}</textarea></label>`;
/* 폼에 이 항목의 보낼 정정(아직 안 보낸 것)을 얹어 보여 준다 */
function fxView(k,r){const f=Fix.of(k,r.id);if(!f)return r;const v={...r,...f.set};
  if(k==="org"&&f.set.signals){const sg={...(r.signals||{})};Object.entries(f.set.signals).forEach(([s,x])=>{if(x)sg[s]=x;else delete sg[s]});v.signals=sg}return v}
function fxSubmit(k,r,cur,done){const set={},nv=v=>Array.isArray(v)?JSON.stringify(v.map(x=>String(x).trim()).filter(Boolean).sort()):typeof v==="boolean"?String(v):String(v??"").trim();   /* 목록은 순서 무시 */
  const sd=(x,y)=>String(x||"")===String(y||"")||(!x&&!!y&&!/^\d{4}-\d{2}-\d{2}$/.test(y));   /* 날짜 칸에 못 넣는 예전 날짜(YYYY-MM 등)는 그대로로 봄 */
  Object.entries(cur).forEach(([f,v])=>{
    if(f==="signals"){const a=r.signals||{},d={};new Set([...Object.keys(a),...Object.keys(v)]).forEach(s=>{if(!STRATS.includes(s))return;const x=v[s]||null,y=a[s]||null;   /* 폼에 없는 예전 전략 키는 건드리지 않음 */
      if(x&&y?!(x.s===y.s&&String(x.note||"").trim()===String(y.note||"").trim()&&sd(x.date,y.date)):x||y)d[s]=x});if(Object.keys(d).length)set.signals=d;return}
    const old=r[f]===undefined?(Array.isArray(v)?[]:typeof v==="boolean"?false:""):r[f];if(nv(old)!==nv(v))set[f]=v});
  const note=(($("#fxNote")||{}).value||"").trim(),had=!!Fix.of(k,r.id),n=Object.keys(set).length;Fix.put(k,r.id,set,note);
  toast(n||note?`정정 요청에 담았습니다(${n?Object.keys(set).map(f=>FXF[k][f]||f).join("·"):"설명"}) — 보낼 정정 ${Fix.n()}건`:had?"이 항목의 정정 요청을 뺐습니다(바뀐 칸 없음).":"바뀐 칸이 없습니다.");done()}
const fxRec=x=>x.k==="meeting"?M.find(m=>m.id===x.id):x.k==="org"?O.find(o=>o.id===x.id):P.find(p=>p.id===x.id);
function fxLabel(x){const r=fxRec(x);if(!r)return `${FXK[x.k]} ${x.id} (앱에 없음)`;
  return x.k==="meeting"?`미팅 ${r.date} ${r.org}${r.dept?" "+r.dept:""}`:x.k==="org"?`기관 ${r.name}`:`인물 ${r.org} ${r.name}${r.title?" "+r.title:""}`}
function fxShow(f,v){if(Array.isArray(v))return v.length?v.join(", "):"(빈칸)";if(typeof v==="boolean")return v?"예":"아니오";if(f==="status")return v||"재직";v=String(v??"");return v?v.replace(/\r?\n/g," ⏎ "):"(빈칸)"}
const fxSig=x=>x?`${x.s}${x.note?" — "+x.note:""}${x.date?` (${x.date})`:""}`:"(없음)";
function fxLines(x){const r=fxRec(x)||{},L=[];
  Object.entries(x.set||{}).forEach(([f,v])=>{if(f==="signals"){Object.entries(v).forEach(([s,nw])=>L.push(`전략 시그널 ${s}: ${fxSig((r.signals||{})[s])} → ${nw?fxSig(nw):"(지움)"}`));return}
    L.push(`${FXF[x.k][f]||f}: ${fxShow(f,r[f])} → ${fxShow(f,v)}`)});
  if(x.note)L.push(`설명: ${x.note}`);return L}
function fxText(){const at=new Date(Date.now()+9*3600e3).toISOString().slice(0,16).replace("T"," "),L=[`[DB 정정] ${Fix.n()}건 — KB GIS 앱 · ${at}`,""];
  Fix.L.forEach((x,i)=>{L.push(`${i+1}. ${fxLabel(x)}  [${x.id}]`);fxLines(x).forEach(l=>L.push(`   · ${l}`))});
  const fixes=Fix.L.map(x=>{const o={k:x.k,id:x.id};if(Object.keys(x.set||{}).length)o.set=x.set;if(x.note)o.note=x.note;return o});
  L.push("","--- upsert fixes (docs/CONVERT.md '앱 정정 요청') ---",JSON.stringify({fixes},null,1),"--- 끝 ---");return L.join("\n")}
let fxAfter=null,fxArm=0;
function openFixDd(){let el=$("#fixDd");if(!el){el=document.createElement("div");el.id="fixDd";el.className="dd-wrap";document.body.appendChild(el)}
  el.innerHTML=`<div class="dd-back" data-x="1"></div><aside class="dd fx-dd" role="dialog" aria-modal="true" aria-labelledby="fixDdT">
    <header class="dd-h"><div><h3 id="fixDdT">보낼 정정 ${Fix.n()}건</h3><div class="lu-dgp">이 기기에 모인 정정 요청</div></div><button type="button" class="btn sm" data-x="1">닫기</button></header>
    ${Fix.n()?`<ol class="fx-l">${Fix.L.map((x,i)=>`<li class="fx-it"><div class="fx-h"><b>${esc(fxLabel(x))}</b><button type="button" class="btn sm" data-fxgo="${i}">보기</button><button type="button" class="btn sm" data-fxdel="${i}">빼기</button></div><ul>${fxLines(x).map(l=>`<li>${esc(l)}</li>`).join("")}</ul></li>`).join("")}</ol>`:`<div class="dd-none">보낼 정정 요청이 없습니다.</div>`}
    <p class="dd-how"><b>보내기</b>'복사'해서 Claude 대화에 붙여 넣거나, '메일로 보내기'로 나에게(매시 메일 서명 반영이 읽는 메일함 — 제목 [DB 정정]) 보내면 확인한 뒤 DB 에 반영합니다. 요약정리·원문의 틀린 곳은 원문과 대조해 고칩니다.</p>
    <div class="fx-go"><button type="button" class="btn primary" id="fxCopy">복사</button><button type="button" class="btn" id="fxMail">메일로 보내기</button><span class="grow"></span><button type="button" class="btn" id="fxDone" title="보냈으면 이 기기의 목록을 비웁니다">보냈음 · 비우기</button></div></aside>`;
  el.hidden=false;document.body.classList.add("dd-on-body");
  if(!(history.state&&history.state.fx)){try{history.pushState({fx:1},"",location.hash)}catch(e){}}
  el.querySelectorAll("[data-x]").forEach(b=>b.onclick=()=>closeFixDd());
  el.querySelectorAll("[data-fxdel]").forEach(b=>b.onclick=()=>{Fix.drop(+b.dataset.fxdel);renderTab();if(Fix.n())openFixDd();else closeFixDd()});
  el.querySelectorAll("[data-fxgo]").forEach(b=>b.onclick=()=>{const x=Fix.L[+b.dataset.fxgo],r=x&&fxRec(x);if(!r)return;
    fxAfter=()=>x.k==="meeting"?gotoMeeting(r.id):x.k==="org"?gotoOrg(r.name):gotoPerson(r.id);if(!closeFixDd()){const f=fxAfter;fxAfter=null;f()}});
  $("#fxCopy").onclick=()=>copy(fxText(),"정정 요청을 복사했습니다 — Claude 대화에 붙여 넣으세요.");
  $("#fxMail").onclick=()=>{const t=fxText();copy(t,"정정 요청을 복사했습니다 — 메일 앱에서 받는 사람(나)을 넣어 보내세요.");
    setTimeout(()=>{location.href=`mailto:?subject=${encodeURIComponent(`[DB 정정] ${Fix.n()}건`)}&body=${encodeURIComponent(t.length>1800?"(복사해 둔 정정 요청을 여기에 붙여 넣어 주세요)":t)}`},350)};
  $("#fxDone").onclick=()=>{const b=$("#fxDone");if(Date.now()-fxArm>4000){fxArm=Date.now();b.textContent="한 번 더 누르면 비움";return}   /* WebView 는 confirm 창이 안 뜸 — 두 번 누르기 */
    fxArm=0;Fix.clear();closeFixDd();renderTab();toast("정정 요청 목록을 비웠습니다.")};
  el.querySelector(".dd-h [data-x]").focus()}
function closeFixDd(fromPop){const el=$("#fixDd");if(!el||el.hidden)return false;el.hidden=true;el.innerHTML="";document.body.classList.remove("dd-on-body");
  if(!fromPop&&history.state&&history.state.fx){try{history.back();return true}catch(e){}}return false}
addEventListener("popstate",()=>{const el=$("#fixDd");if(el&&!el.hidden)closeFixDd(true);if(fxAfter){const f=fxAfter;fxAfter=null;setTimeout(f,0)}});
addEventListener("keydown",e=>{if(e.key!=="Escape")return;const el=$("#fixDd");if(el&&!el.hidden)closeFixDd()});

// ── 공통 저장 ──
async function write(col,id,data,after,btn){if(!col){toast("저장소에 연결되지 않아 저장할 수 없습니다.");return}const b=$(btn);if(b)b.disabled=true;
  try{const ref=id?col.doc(id):col.doc();await ref.set(data);after(ref.id);toast("저장했습니다.");renderTab()}
  catch(err){if(err&&err.code==="invalid_argument"){canWrite=false;toast("이 링크에서는 수정 권한이 없습니다.")}else if(err&&err.code==="quota_exceeded")toast("저장 공간이 가득 찼습니다. 오래된 항목을 정리해 주세요.");else toast("저장하지 못했습니다. 잠시 후 다시 시도하세요.");if(b)b.disabled=false}}
async function copy(t,msg="메모 양식으로 복사했습니다."){try{await navigator.clipboard.writeText(t);toast(msg)}
  catch(e){const ta=document.createElement("textarea");ta.value=t;document.body.appendChild(ta);ta.select();try{document.execCommand("copy");toast(msg)}catch(_){toast("복사하지 못했습니다.")}ta.remove()}}
/* 상세의 '링크 복사'(3단계 14번): 이 항목 주소 — 받은 사람도 비밀번호를 넣으면(기억된 기기면 바로) 그 항목이 열린다 */
/* 휴대폰(공유 시트가 있는 손가락 화면)에서는 '공유'(그 밖에 ⑤, 2026-12-21 — 개선 점검 53번): 짧은 요약 + 이 항목 주소를 카톡·메일로. 공유 시트가 없으면 주소 복사 */
const canShare=()=>!!navigator.share&&matchMedia("(pointer:coarse)").matches;
const LINKB=(h,cls="btn")=>canShare()?`<button class="${cls}" type="button" data-link="${esc(h)}" title="요약과 이 항목 주소를 카톡·메일로 — 받은 사람도 비밀번호를 넣으면 이 항목이 열림">공유</button>`
  :`<button class="${cls}" type="button" data-link="${esc(h)}" title="이 항목 주소 복사 — 받은 사람도 비밀번호를 넣으면 이 항목이 열림">링크 복사</button>`;
function linkSum(h){const i=h.indexOf("/"),t=h.slice(0,i),id=decodeURIComponent(h.slice(i+1));
  if(t==="meetings"){const r=M.find(x=>x.id===id);if(r){const t1=mTake1(r).replace(/^→\s*/,"");return {t:`${r.org} 미팅 ${r.date}`,x:`[미팅] ${r.date} ${r.org}${r.dept?" "+r.dept:""}${t1?" — "+t1:""}`}}}
  if(t==="orgs"){const o=O.find(x=>x.id===id);if(o){const ms=meetingsOf(o).sort((a,b)=>b.date.localeCompare(a.date));return {t:o.name,x:`[기관] ${o.name} (${o.type}) · 미팅 ${ms.length}건${ms[0]?" · 최근 "+ms[0].date:""}`}}}
  if(t==="people"){if(id[0]==="@"){const o=O.find(x=>x.id===id.slice(1));if(o)return {t:`${o.name} 조직도`,x:`[조직도] ${o.name}`}}const p=P.find(x=>x.id===id);if(p)return {t:`${p.name} ${p.title||""}`.trim(),x:`[인물] ${p.org}${p.dept?" "+p.dept:""} ${p.name}${p.title?" "+p.title:""}`}}
  return {t:document.title,x:""}}
document.addEventListener("click",async e=>{const b=e.target.closest("[data-link]");if(!b)return;const url=location.origin+location.pathname+"#"+b.dataset.link;
  if(canShare()){const s=linkSum(b.dataset.link);try{await navigator.share({title:s.t,text:s.x,url});return}catch(err){if(err&&err.name==="AbortError")return}}
  copy(url,"링크를 복사했습니다 — 받은 사람도 비밀번호를 넣으면 이 항목이 열립니다.")});

// ── 초기화 ──
const h=(location.hash||"").replace("#","").split("/")[0];if(["meetings","orgs","demand","tap","people"].includes(h))setTab(h,false);else renderTab();
fabSync();
addEventListener("hashchange",()=>route(location.hash));   /* 주소를 손으로 고쳐도 그 탭·항목 */
// 암호화된 DB(data.enc.json)를 풀어서 읽기 전용으로 보여준다. 미팅 추가·수정은 Claude에 미팅노트 텍스트를 주면
// data.enc.json 을 갱신해 다시 배포한다(CLAUDE.md).
["#mNew","#oNew","#pNew"].forEach(s=>$(s).hidden=true);fabSync();
// 화면 모드(라이트·다크) — 처음 값은 index.html 머리말 스크립트가 정한다
function setTheme(t){const r=document.documentElement;r.dataset.theme=t;try{localStorage.setItem("kbnote-theme",t)}catch(e){}
  const lbl=t==="dark"?"라이트 모드로":"다크 모드로",b=$("#themeBtn");b.setAttribute("aria-label",lbl);b.title=lbl;
  const band=getComputedStyle(r).getPropertyValue("--kb-gray").trim();document.querySelectorAll('meta[name="theme-color"]').forEach(m=>m.content=band)}
$("#themeBtn").onclick=()=>setTheme(document.documentElement.dataset.theme==="dark"?"light":"dark");
const FS=[["m","보통"],["l","크게"],["xl","아주 크게"]];
function setFs(v,say){if(document.documentElement.dataset.fs!==v)uiVer++;document.documentElement.dataset.fs=v;try{localStorage.setItem("kbnote-fs",v)}catch(e){}
  const n=FS.find(x=>x[0]===v)||FS[0],b=$("#fsBtn"),lbl=`글자 크기: ${n[1]} (누르면 바꿈)`;b.setAttribute("aria-label",lbl);b.title=lbl;if(say)toast(`글자 크기: ${n[1]}`)}
$("#fsBtn").onclick=()=>{const i=FS.findIndex(x=>x[0]===document.documentElement.dataset.fs);setFs(FS[(i+1)%FS.length][0],true);if(tab==="demand")renderDemand()};
setFs(document.documentElement.dataset.fs||"m");
setTheme(document.documentElement.dataset.theme==="dark"?"dark":"light");
function markNew(){let seen="";try{seen=localStorage.getItem("kbnote-seen")||""}catch(e){}
  const latest=M.reduce((a,r)=>[r.createdAt||"",r.updatedAt||"",a].sort().pop(),"");NEWS.clear();UPDS.clear();
  if(seen)M.forEach(r=>{if((r.createdAt||"")>seen)NEWS.add(r.id);else if((r.updatedAt||"")>seen)UPDS.add(r.id)});
  try{if(latest)localStorage.setItem("kbnote-seen",latest)}catch(e){}  // 다음에 열 때는 이번 것 이후만 새 소식
  if(NEWS.size||UPDS.size)toast(`지난번 이후 새 미팅 ${NEWS.size}건${UPDS.size?` · 수정 ${UPDS.size}건`:""}`)}
function load(j){uiVer++;M=(j.meetings||[]).sort((a,b)=>(b.date||"").localeCompare(a.date||""));O=j.orgs||[];P=j.people||[];SUCC=((j.ref||{}).succ||[]).filter(x=>x&&x.to&&(x.from||[]).length);Tap.set(j.tap);indexPosters();indexSearch();markNew();
  mSel=M.length?M[0].id:null;oSel=null;pSel=null;
  authorsRefresh();orgSelRefresh();oGroups();renderTab();
  DBGEN=j.generatedAt||"";asofBar();renderMList();document.body.classList.add("ready");readyAt=Date.now();
  route(location.hash);syncSoon();Fix.load()}   /* 주소의 탭·항목(새로고침·링크) — 데이터를 연 뒤에 */
// 월 이동 · 맨 위로 · 고정 머리(월·기관 구분줄)가 붙을 자리 = 헤더 바로 아래
$("#mJump").onchange=e=>{const k=e.target.value;e.target.value="";const hd=k&&document.querySelector(`#mList .mhead[data-ym="${k}"]`);if(!hd)return;
  const L=$("#mList");if(L.scrollHeight>L.clientHeight+2)L.scrollTop+=hd.getBoundingClientRect().top-L.getBoundingClientRect().top;   /* PC: 목록 안에서 */
  else scrollTo({top:hd.getBoundingClientRect().top+scrollY-stickTop()+1})};
const setStick=()=>document.documentElement.style.setProperty("--stick",stickTop()+"px");
addEventListener("resize",setStick);setStick();if(document.fonts&&document.fonts.ready)document.fonts.ready.then(setStick);
const topBtn=$("#topBtn");let topTick=false;
addEventListener("scroll",()=>{if(topTick)return;topTick=true;requestAnimationFrame(()=>{topTick=false;topBtn.hidden=scrollY<900})},{passive:true});
topBtn.onclick=()=>scrollTo({top:0,behavior:smooth()});
// 인터넷이 끊기면 알림(서비스워커가 마지막으로 받은 사본을 보여준다)
addEventListener("keydown",e=>{const typing=/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||"");
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&e.key.toLowerCase()==="k"&&$("#gate").hidden&&document.body.classList.contains("ready")){e.preventDefault();gsOpen();return}
  if(!$("#gs").hidden){if(e.key==="Escape"){e.preventDefault();gsClose()}return}   /* 통합 검색 창이 열려 있으면 그 창만 */
  if(e.key==="/"&&!typing&&$("#gate").hidden){/* 비밀번호 화면이 아닐 때만 */const box={meetings:"#mq",orgs:"#oq",demand:"#dq",tap:"#tpq",people:pView==="gp"?"#gkMain .gk-find input":"#pq",reloc:"#rlMain .rl-find input"}[tab];if(tab==="dash"){if(Dash.focusFind())e.preventDefault()}else if(box){e.preventDefault();$(box).focus();$(box).select()}}
  else if(e.key==="Escape"&&typing&&document.activeElement.type==="search"&&document.activeElement.value){document.activeElement.value="";document.activeElement.dispatchEvent(new Event("input"))}});
addEventListener("offline",()=>toast("오프라인 — 마지막으로 받은 사본을 보여줍니다"));addEventListener("online",()=>toast("다시 연결됐습니다"));
/* 머리줄·왼쪽 메뉴의 'KB증권 | GIS' 로고 = 새로고침(사용자 요청 2026-12-14). 보던 탭은 주소 #탭 으로 다시 열고(load 끝), 키는 기억돼 있어 비밀번호 없이 열린다 */
document.querySelectorAll("[data-reload]").forEach(el=>{const go=()=>{syncUrl(false);location.reload()};
  el.onclick=go;el.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();go()}}});
/* 캐시 우선 표시(사용자 요청 2026-12-21 '3단계' 13번): 서비스워커가 저장해 둔 사본으로 바로 열고, 새 사본이 늦게 와서 다르면(vault.js onFresh)
   열고 FRESH_MS 안·아직 손대기 전이거나 앱을 내렸을 때 = 새로 열기(기억된 키라 비밀번호 없이, 주소 #탭 그대로), 그 밖엔 아래 알림 줄 '반영'.
   이 기기에 기억하지 않았으면 알림 줄만(다시 열면 비밀번호) */
const FRESH=new Set(),FRESH_MS=6000,FRESH_N={"data.enc.json":"미팅노트","dash.enc.json":"대시보드","fees.enc.json":"수수료 원장","research.enc.json":"리서치","reports.enc.json":"운용보고서","lineup.enc.json":"라인업","fundnews.enc.json":"펀드 기사","gpcal.enc.json":"GP 캘린더"};
let readyAt=0,touched=false;
["pointerdown","keydown","wheel"].forEach(t=>addEventListener(t,()=>{if(readyAt)touched=true},{capture:true,passive:true}));
function freshGo(){location.reload()}
function freshBar(){const b=$("#fresh"),n=[...new Set([...FRESH].map(f=>FRESH_N[f]||(f.startsWith("dash-hist/")?"대시보드 월말":f)))];
  const go=b.querySelector(".fr-go");b.querySelector(".fr-t").textContent=`새 데이터가 왔습니다 · ${n.join("·")}`;go.textContent=Vault.kept()?"반영":"다시 열기";
  go.title=Vault.kept()?"새로 열어 반영":"새로 열어 반영(비밀번호를 다시 넣음)";b.hidden=false;document.body.classList.add("fresh-on")}
$("#fresh .fr-go").onclick=freshGo;$("#fresh .fr-x").onclick=()=>{$("#fresh").hidden=true;document.body.classList.remove("fresh-on")};
Vault.onFresh(f=>{FRESH.add(f);const kept=Vault.kept();
  if(kept&&(document.visibilityState==="hidden"||(!touched&&readyAt&&Date.now()-readyAt<FRESH_MS)))return freshGo();freshBar()});
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="hidden"&&FRESH.size&&Vault.kept())freshGo()});
/* 이름표 여럿을 가운뎃점으로 이은 자리 = 가는 세로선(kb.css .k-dv, Market 은 ui.tsx <Mt> — hallmark 점검, 2026-12-24).
   화면에 새로 그려진 글자 가운데 옅은 글자(--muted)·짧은 줄만. 글자 ' · ' 는 그대로 두어 복사·찾기는 같다. 본문(요약정리·원문)·엑셀·한눈에(A3)·차트·숫자 움직임 칸은 그대로 */
const DV_NO="script,style,svg,input,textarea,select,.xs,.a3,.raw,.memo,.kc-v,.k-dv,.pp-m,.lu-pgs";
const DV_YES=".tg,.chip,.lab,.kc-s,.rp-loc,.rp-cls,.tp-st,.taprow .st,.own-me small,.rp-tb-d em,.lu-nf,tfoot td,tr.sf td";   /* 색이 있어도 바꾸는 이름표 */
/* 줄이 바뀌면 줄 머리의 선을 감춘다(.k-mt): 글자·이름표만 든 보통 줄(말줄임·한 줄 고정·칸 나눔이 아닌 것) */
const DV_IN=new Set(["B","I","SPAN","A","EM","SMALL","BUTTON","MARK"]);
const dvSeg=e=>{const c=getComputedStyle(e);return c.display==="block"&&c.whiteSpace!=="nowrap"&&[...e.children].every(x=>DV_IN.has(x.tagName))};
function dvRun(root){
  if(root.nodeType===1&&root.closest(DV_NO))return;
  const w=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,n=>n.nodeType===1?(n.matches(DV_NO)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_SKIP):n.data.includes(" · ")?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP),T=[];
  while(w.nextNode())T.push(w.currentNode);
  if(!T.length)return;
  const p=document.createElement("i");p.style.color="var(--muted)";document.body.append(p);const mu=getComputedStyle(p).color;p.remove();
  const ok=T.filter(t=>{const e=t.parentElement;return e&&t.data.split(" · ").every(x=>x.length<=46)&&!/[다음임함됨]\.\s/.test(t.data)&&(e.matches(DV_YES)||getComputedStyle(e).color===mu)});   /* 먼저 다 재고 나서 고친다 */
  ok.forEach(t=>{t.dvp=t.parentElement;const a=t.data.split(" · "),f=document.createDocumentFragment();a.forEach((x,i)=>{if(i){const d=document.createElement("i");d.className="k-dv";d.textContent=" · ";f.append(d)}if(x)f.append(x)});t.replaceWith(f)});
  [...new Set(ok.map(t=>t.dvp))].filter(e=>e&&dvSeg(e)).forEach(e=>{   /* 조각마다 묶어 .k-mt 로 */
    const w=document.createElement("span");let s=document.createElement("span");w.className="k-mt";w.append(s);
    [...e.childNodes].forEach(n=>{if(n.className==="k-dv"){s=document.createElement("span");w.append(s)}s.append(n)});e.append(w)})}
new MutationObserver(R=>{const S=new Set();R.forEach(r=>r.addedNodes.forEach(n=>{if(n.nodeType===1){if(n.className!=="k-dv")S.add(n)}else if(n.nodeType===3&&n.data.includes(" · ")&&n.parentElement&&n.parentElement.className!=="k-dv")S.add(n.parentElement)}));
  S.forEach(n=>{if(n.isConnected)dvRun(n)})}).observe(document.body,{childList:true,subtree:true});
Vault.boot(j=>{load(j);if(!navigator.onLine)setTimeout(()=>toast("오프라인 — 마지막으로 받은 사본입니다"),2600)});
