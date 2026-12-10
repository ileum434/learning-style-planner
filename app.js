/* =========================================================
   나의 학습 전략 플래너 – 앱 로직
   (데이터는 js/data.js, 디자인은 css/style.css)
   ========================================================= */
(function () {
  "use strict";

  /* ---------------- 저장소 ---------------- */
  const KEY = "lsplanner.v1";
  const APP_ID = "learning-style-planner";
  let storageOK = true;

  function blankState() {
    return {
      version: 1,
      profile: { name: "", sid: "" },
      habits: { minutes: "", focus: "", methods: [], worry: "" },
      diagnosis: { answers: {}, done: false, date: "" },
      compare: { ids: [], text: "" },
      quiz: { history: [], wrong: {}, topic: {} },
      cases: {},
      plan: {
        goal: "", subject: "", styleNote: "", strategies: [], how: {},
        minutes: 60, when: "", obstacle: "", checks: {},
        ai: { summary: "", accepted: "", rejected: "" }
      },
      planner: { startDate: "", days: [] },
      reflection: { helpful: "", hard: "", learned: "", next: "", understand: 0, fun: 0 },
      visited: {},
      updatedAt: ""
    };
  }

  function merge(base, src) {
    if (!src || typeof src !== "object") return base;
    Object.keys(src).forEach(k => {
      if (base[k] && typeof base[k] === "object" && !Array.isArray(base[k]) && src[k] && typeof src[k] === "object" && !Array.isArray(src[k])) {
        base[k] = merge(base[k], src[k]);
      } else if (src[k] !== undefined) {
        base[k] = src[k];
      }
    });
    return base;
  }

  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      return merge(blankState(), raw ? JSON.parse(raw) : {});
    } catch (e) {
      storageOK = false;
      return blankState();
    }
  }

  let S = load();
  let saveTimer = null;

  function save() {
    S.updatedAt = new Date().toISOString();
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { storageOK = false; }
  }
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(save, 350); }

  /* ---------------- 도우미 ---------------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pad = n => String(n).padStart(2, "0");
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  function addDays(s, n) { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d + n); return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`; }
  function fmtMD(s) { const [y, m, d] = s.split("-").map(Number); const t = new Date(y, m - 1, d); return `${m}/${d} (${"일월화수목금토"[t.getDay()]})`; }
  function fmtDT(iso) { if (!iso) return ""; const d = new Date(iso); return `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
  const shuffle = a => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const sName = id => (STRATEGIES[id] ? STRATEGIES[id].name : id);
  const pName = id => (POLES[id] ? POLES[id].name : id);

  function getPath(obj, path) { return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj); }
  function setPath(obj, path, val) {
    const ks = path.split("."); let o = obj;
    for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {}; o = o[ks[i]]; }
    o[ks[ks.length - 1]] = val;
  }

  function toast(msg) {
    const t = $("#toast"); t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2200);
  }

  function copyText(text, okMsg) {
    const done = () => toast(okMsg || "복사했어요. 붙여넣기(Ctrl+V) 하세요.");
    const fallback = () => {
      const ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("복사에 실패했어요. 직접 선택해 복사하세요."); }
      ta.remove();
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(text).then(done, fallback);
    else fallback();
  }

  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || "application/json;charset=utf-8" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------------- 진단 계산 ---------------- */
  function diagOrder() {
    const order = [];
    for (let r = 0; r < 3; r++) DIMENSIONS.forEach(d => {
      const idx = DIAGNOSIS.map((q, i) => (q.dim === d.id ? i : -1)).filter(i => i >= 0)[r];
      if (idx !== undefined) order.push(idx);
    });
    return order;
  }

  function computeStyle(ans) {
    const res = {};
    DIMENSIONS.forEach(d => {
      const idxs = DIAGNOSIS.map((q, i) => (q.dim === d.id ? i : -1)).filter(i => i >= 0);
      const aCount = idxs.filter(i => ans[i] === "a").length;
      const half = idxs.length / 2;
      res[d.id] = { aCount, total: idxs.length, pole: aCount > half ? d.a : d.b, strong: aCount === 0 || aCount === idxs.length };
    });
    return res;
  }

  function styleOf(state) {
    const st = state || S;
    return st.diagnosis && st.diagnosis.done ? computeStyle(st.diagnosis.answers || {}) : null;
  }

  function recommend(res) {
    if (!res) return { good: [], complement: [], universal: UNIVERSAL_STRATEGIES.slice() };
    const good = {}, comp = {};
    Object.values(res).forEach(r => {
      const w = r.strong ? 2 : 1, p = POLES[r.pole];
      p.good.forEach(id => { good[id] = good[id] || { id, score: 0, from: [] }; good[id].score += w; good[id].from.push(p.name); });
      p.complement.forEach(id => { comp[id] = comp[id] || { id, score: 0, from: [] }; comp[id].score += w; comp[id].from.push(p.name); });
    });
    const sorted = o => Object.values(o).filter(x => !UNIVERSAL_STRATEGIES.includes(x.id)).sort((a, b) => b.score - a.score);
    const g = sorted(good).slice(0, 4);
    const gIds = g.map(x => x.id);
    const c = sorted(comp).filter(x => !gIds.includes(x.id)).slice(0, 3);
    return { good: g, complement: c, universal: UNIVERSAL_STRATEGIES.slice() };
  }

  function styleSummaryText(res) {
    if (!res) return "";
    return DIMENSIONS.map(d => `${pName(res[d.id].pole)}(${res[d.id].strong ? "뚜렷" : "약간"})`).join(", ");
  }

  /* ---------------- 평가(루브릭) 계산 ---------------- */
  function quizBest(state) {
    const h = (state || S).quiz.history;
    if (!h.length) return null;
    return Math.max(...h.map(x => Math.round((x.score / x.total) * 100)));
  }
  function goal1Level(state) {
    const b = quizBest(state);
    if (b == null) return "없음";
    return b >= 80 ? "상" : b >= 50 ? "중" : "하";
  }

  function caseChecks(w) {
    const ev = Object.entries(w.evidence || {});
    const typed = ev.filter(([, p]) => p);
    const dims = new Set(typed.map(([, p]) => DIMENSIONS.find(d => d.a === p || d.b === p).id));
    const strats = (w.strategies || []).filter(s => s.id);
    const reasoned = strats.filter(s => (s.reason || "").trim().length >= 15);
    return [
      { ok: typed.length >= 2, t: "사례에서 학습 스타일의 근거 문장을 2개 이상 찾고 유형을 표시했다.", tip: "이야기 속 문장을 눌러 표시하고, 어떤 유형의 단서인지 골라 보세요." },
      { ok: dims.size >= 2, t: "학습 스타일을 2가지 차원 이상에서 분석했다.", tip: "한 가지 유형만 찾았다면, 다른 차원의 단서는 없는지 다시 읽어 보세요." },
      { ok: (w.summary || "").trim().length >= 20, t: "학생의 학습 스타일을 종합해 문장으로 설명했다.", tip: "'OO이는 ~형이다. 왜냐하면 ~하기 때문이다.' 형식으로 써 보세요." },
      { ok: strats.length >= 2, t: "어울리는 학습 전략을 2가지 이상 제시했다.", tip: "강점을 살리는 전략과 약점을 보완하는 전략을 하나씩 골라 보세요." },
      { ok: strats.length >= 2 && reasoned.length === strats.length, t: "전략마다 학습 스타일과 연결된 이유를 썼다.", tip: "\"왜 이 전략을 선택했나요?\" – 이 학생의 어떤 특징 때문인지 써 보세요." },
      { ok: !!w.practical, t: "사례 속 학생이 실제로 실천할 수 있는 구체적인 방법이다. (직접 확인)", tip: "\"이 학생이 내일 당장 실천할 수 있을까요?\" 언제, 얼마나 할지까지 정해 보세요." }
    ];
  }
  function levelFromChecks(checks) {
    const n = checks.filter(c => c.ok).length;
    return n === checks.length ? "상" : n >= 3 ? "중" : "하";
  }
  function goal2Level(state) {
    const ws = Object.values((state || S).cases || {});
    const touched = ws.filter(w => Object.keys(w.evidence || {}).length || (w.strategies || []).some(s => s.id));
    if (!touched.length) return "없음";
    const order = { 상: 3, 중: 2, 하: 1 };
    return touched.map(w => levelFromChecks(caseChecks(w))).sort((a, b) => order[b] - order[a])[0];
  }

  function plannerStats(state) {
    const st = state || S;
    const days = st.planner.days || [];
    const rec = days.filter(d => d && d.status);
    const practiced = days.filter(d => d && (d.status === "done" || d.status === "partial"));
    const detailed = days.filter(d => d && d.status && (d.note || "").trim().length >= 15);
    const minutes = days.reduce((s, d) => s + (d && Number(d.minutes) ? Number(d.minutes) : 0), 0);
    const foc = days.filter(d => d && d.focus);
    return {
      recorded: rec.length, practiced: practiced.length, detailed: detailed.length, minutes,
      focus: foc.length ? (foc.reduce((s, d) => s + d.focus, 0) / foc.length) : 0
    };
  }
  function goal3Level(state) {
    const st = plannerStats(state);
    if (!st.recorded) return "하";
    return st.recorded === 7 && st.detailed === 7 ? "상" : "중";
  }

  /* ---------------- 라우터 ---------------- */
  const VIEWS = {};
  const LIVE = {};
  let route = "";
  const ui = { diagEdit: false, learnFilter: "all", quizRun: null, caseSel: "c1", caseHint: {}, teacherData: [], teacherOpen: {} };

  function currentRoute() { return (location.hash.replace(/^#\/?/, "").split("?")[0]) || ""; }

  function render() {
    const r = currentRoute();
    const changed = r !== route;
    route = r;
    const view = VIEWS[r] || VIEWS[""];
    $("#app").innerHTML = (!storageOK ? `<div class="note warn"><strong>알림</strong> 이 브라우저에서는 자동 저장을 쓸 수 없어요. 활동을 마치면 홈에서 ‘기록 파일 내보내기’로 꼭 저장하세요.</div>` : "") + view();
    updateChrome();
    if (changed) window.scrollTo(0, 0);
    if (LIVE[r]) LIVE[r]();
  }

  function stepDone() {
    return {
      diagnose: S.diagnosis.done,
      learn: !!S.visited.learn,
      quiz: S.quiz.history.length > 0,
      cases: goal2Level() !== "없음",
      plan: S.plan.strategies.length >= 2 && !!S.plan.goal.trim(),
      planner: plannerStats().recorded === 7
    };
  }

  function updateChrome() {
    const done = stepDone();
    document.querySelectorAll("#tabs a").forEach(a => {
      const r = a.dataset.route;
      a.classList.toggle("active", r === route || (route === "report" && r === "planner"));
      a.classList.toggle("done", !!done[r] && r !== route);
    });
    const p = S.profile;
    $("#who").innerHTML = p.name ? `<b>${esc(p.name)}</b> ${esc(p.sid)}` : `<a href="#/">이름 입력하기</a>`;
  }

  window.addEventListener("hashchange", render);

  /* ---------------- 이벤트 위임 ---------------- */
  const ACT = {};
  document.addEventListener("click", e => {
    const el = e.target.closest("[data-act]");
    if (!el) return;
    const fn = ACT[el.dataset.act];
    if (!fn) return;
    // 체크박스·라디오는 기본 동작(체크 표시)을 막지 않음
    if (el.tagName !== "INPUT") e.preventDefault();
    fn(el, e);
  });
  // 숫자 입력 등 입력을 마쳤을 때 화면 갱신이 필요한 칸
  document.addEventListener("change", e => {
    const el = e.target.closest("[data-rc]");
    if (el) { save(); render(); }
  });

  function onBind(e) {
    const el = e.target.closest("[data-bind]");
    if (!el) return;
    let v = el.type === "checkbox" ? el.checked : el.value;
    if (el.dataset.type === "num") v = v === "" ? "" : Number(v);
    const path = el.dataset.bind;
    setPath(S, path, v);
    if (path.startsWith("planner.days.")) stampDay(Number(path.split(".")[2]));
    if (path.startsWith("profile.")) updateChrome();
    saveSoon();
    if (el.hasAttribute("data-rerender")) { save(); render(); }
    else if (LIVE[route]) LIVE[route]();
  }
  document.addEventListener("input", onBind);

  function stampDay(i) {
    const d = S.planner.days[i];
    if (!d) return;
    const now = new Date().toISOString();
    if (!d.firstAt) d.firstAt = now;
    d.lastAt = now;
  }

  /* ---------------- 공통 조각 ---------------- */
  function head(eyebrow, title, desc) {
    return `<div class="page-head"><div class="eyebrow">${eyebrow}</div><h1>${title}</h1>${desc ? `<p>${desc}</p>` : ""}</div>`;
  }
  const levelBadge = l => `<span class="level ${l}">${l === "없음" ? "–" : l}</span>`;
  function stratChips(ids, cls) { return `<div class="chips">${ids.map(id => `<span class="chip ${cls || ""}">${esc(sName(id))}</span>`).join("")}</div>`; }

  /* =====================================================
     홈
     ===================================================== */
  VIEWS[""] = function () {
    const d = stepDone();
    const ps = plannerStats();
    const best = quizBest();
    const caseCount = Object.values(S.cases).filter(w => Object.keys(w.evidence || {}).length).length;
    const steps = [
      ["diagnose", "1", "학습 스타일 진단", "수업 전", d.diagnose ? `완료 · ${styleSummaryText(styleOf()).split(", ").slice(0, 2).join(", ")} …` : "18문항 · 약 5분"],
      ["learn", "2", "개념 카드", "전개", d.learn ? "열람함 · 전략 비교 " + (S.compare.text ? "작성" : "미작성") : "학습의 3관점 · 스타일 · 전략 14가지"],
      ["quiz", "3", "퀴즈·오답노트", "정리·복습", d.quiz ? `${S.quiz.history.length}회 응시 · 최고 ${best}점` : "반복 풀이 · 오답 자동 저장"],
      ["cases", "4", "모둠 사례 분석", "전개(모둠)", caseCount ? `${caseCount}개 사례 작성 중` : "1~4조 사례 · 패들렛 게시"],
      ["plan", "5", "나의 학습 계획서", "전개(개별)", d.plan ? `전략 ${S.plan.strategies.length}개 선택 완료` : "진단 결과 기반 · AI 피드백"],
      ["planner", "6", "7일 플래너·성찰", "사후 활동", S.planner.startDate ? `${ps.recorded}/7일 기록 · ${ps.minutes}분` : "7일 실천 기록 · 성찰일지"]
    ];
    return `
      <div class="hero">
        <div class="hero-main">
          <h1>나에게 맞는 공부법,<br>직접 찾아서 7일간 실험해 봐요</h1>
          <p>학습의 관점과 학습 스타일·전략을 배우고, 나의 학습 스타일을 진단해 계획을 세운 뒤 일주일 동안 실천하고 기록합니다.</p>
          <div class="goal"><b>목표 1</b>학습의 3가지 관점을 설명하고, 학습 전략 3개 이상을 비교한다.</div>
          <div class="goal"><b>목표 2</b>사례 속 학습 스타일을 분석해 어울리는 전략을 2가지 이상 근거와 함께 제시한다.</div>
          <div class="goal"><b>목표 3</b>나의 학습 스타일에 맞는 학습 계획서를 쓰고 7일간 실천한다.</div>
        </div>
        <div class="card" style="margin:0">
          <h3>내 정보</h3>
          <label class="field"><span>이름</span><input type="text" data-bind="profile.name" value="${esc(S.profile.name)}" placeholder="예: 김하늘" autocomplete="off"></label>
          <label class="field"><span>학번 <em>예: 10312 (1학년 3반 12번)</em></span><input type="text" data-bind="profile.sid" value="${esc(S.profile.sid)}" placeholder="10312" autocomplete="off"></label>
          <p class="muted" style="font-size:.84rem;margin:0">입력한 정보는 서버로 전송되지 않고 이 기기에만 저장돼요.</p>
        </div>
      </div>

      <div class="section-title"><h2>활동 순서</h2><span class="muted">순서대로 진행하면 기록이 다음 활동에 자동으로 이어져요.</span></div>
      <div class="steps">
        ${steps.map(s => `<a class="step ${d[s[0]] ? "done" : ""}" href="#/${s[0]}">
          <span class="when">${s[3]}</span>
          <span class="top"><span class="stepnum">${d[s[0]] ? "✓" : s[1]}</span>${s[2]}</span>
          <span class="status">${esc(s[4])}</span></a>`).join("")}
      </div>

      <div class="section-title"><h2>기록 관리</h2></div>
      <div class="grid g2">
        <div class="card">
          <h3>제출 · 백업</h3>
          <p class="muted">‘기록 파일’은 선생님 대시보드에 올리거나 다른 기기에서 이어 할 때 사용해요. ‘보고서’는 PDF로 저장해 구글 클래스룸에 제출할 수 있어요.</p>
          <div class="row">
            <button class="btn primary" data-act="export">기록 파일 내보내기</button>
            <a class="btn" href="#/report">제출용 보고서 보기</a>
          </div>
        </div>
        <div class="card">
          <h3>불러오기 · 초기화</h3>
          <p class="muted">공용 기기를 사용했다면 활동 후 꼭 내보내기를 한 다음 ‘기록 지우기’를 눌러 주세요.</p>
          <div class="row">
            <label class="btn">기록 파일 불러오기<input type="file" accept=".json,application/json" id="importFile" hidden></label>
            <button class="btn danger" data-act="reset">이 기기의 기록 지우기</button>
          </div>
        </div>
      </div>`;
  };
  LIVE[""] = function () {
    const f = $("#importFile");
    if (f && !f._bound) {
      f._bound = true;
      f.addEventListener("change", () => {
        const file = f.files[0]; if (!file) return;
        const rd = new FileReader();
        rd.onload = () => {
          try {
            const obj = JSON.parse(rd.result);
            if (obj.app !== APP_ID || !obj.data) throw new Error("bad");
            if (!confirm(`'${obj.data.profile && obj.data.profile.name || "이름 없음"}'의 기록을 불러올까요? 지금 기기의 기록은 덮어써집니다.`)) return;
            S = merge(blankState(), obj.data); save(); render(); toast("기록을 불러왔어요.");
          } catch (e) { toast("이 앱에서 내보낸 기록 파일이 아니에요."); }
        };
        rd.readAsText(file);
      });
    }
  };

  ACT.export = () => {
    save();
    const name = (S.profile.sid ? S.profile.sid + "_" : "") + (S.profile.name || "학생");
    download(`학습플래너_${name}_${todayStr()}.json`, JSON.stringify({ app: APP_ID, version: 1, exportedAt: new Date().toISOString(), data: S }, null, 2));
    toast("기록 파일을 저장했어요.");
  };
  ACT.reset = () => {
    if (!confirm("이 기기에 저장된 모든 기록을 지울까요? (먼저 ‘기록 파일 내보내기’를 했는지 확인하세요)")) return;
    try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ }
    S = blankState(); ui.quizRun = null; render(); toast("기록을 지웠어요.");
  };

  /* =====================================================
     1. 학습 스타일 진단
     ===================================================== */
  VIEWS.diagnose = function () {
    const dg = S.diagnosis;
    if (dg.done && !ui.diagEdit) return diagResult();
    const order = diagOrder();
    const answered = Object.keys(dg.answers).filter(k => dg.answers[k]).length;
    const h = S.habits;
    return `
      ${head("수업 전 사전 활동", "학습 스타일 진단", "정답은 없어요. 평소 공부할 때의 나와 더 가까운 쪽을 고르세요. 결과는 학습 계획서에 자동으로 연결됩니다.")}
      <div class="card">
        <h3>Part 1. 지금 나의 공부 습관</h3>
        <div class="grid g2">
          <label class="field"><span>평일 하루 평균 스스로 공부하는 시간</span>
            <select data-bind="habits.minutes">
              ${["", "30분 미만", "30분~1시간", "1~2시간", "2~3시간", "3시간 이상"].map(o => `<option ${h.minutes === o ? "selected" : ""} value="${o}">${o || "선택하세요"}</option>`).join("")}
            </select></label>
          <label class="field"><span>한 번 앉으면 집중이 유지되는 시간</span>
            <select data-bind="habits.focus">
              ${["", "10분 미만", "10~20분", "20~40분", "40분~1시간", "1시간 이상"].map(o => `<option ${h.focus === o ? "selected" : ""} value="${o}">${o || "선택하세요"}</option>`).join("")}
            </select></label>
        </div>
        <label class="field"><span>지금 주로 쓰는 공부 방법 <em>여러 개 선택</em></span></label>
        <div class="pick-list" style="margin-bottom:14px">
          ${HABIT_METHODS.map(m => `<label class="${h.methods.includes(m) ? "on" : ""}"><input type="checkbox" data-act="habit" data-v="${esc(m)}" ${h.methods.includes(m) ? "checked" : ""}> ${esc(m)}</label>`).join("")}
        </div>
        <label class="field"><span>공부할 때 가장 큰 고민</span><textarea data-bind="habits.worry" placeholder="예: 오래 앉아 있어도 머리에 남는 게 없다">${esc(h.worry)}</textarea></label>
      </div>

      <div class="card">
        <h3>Part 2. 학습 스타일 (18문항)</h3>
        ${order.map((i, n) => {
          const q = DIAGNOSIS[i], v = dg.answers[i];
          return `<div class="q-item" id="q${i}">
            <div class="qt"><span>${n + 1}.</span>${esc(q.q)}</div>
            <div class="ab">
              <label class="${v === "a" ? "on" : ""}"><input type="radio" name="q${i}" data-act="answer" data-i="${i}" data-v="a" ${v === "a" ? "checked" : ""}> ${esc(q.a)}</label>
              <label class="${v === "b" ? "on" : ""}"><input type="radio" name="q${i}" data-act="answer" data-i="${i}" data-v="b" ${v === "b" ? "checked" : ""}> ${esc(q.b)}</label>
            </div></div>`;
        }).join("")}
        <div class="sticky-bar">
          <div style="flex:1"><div class="muted" style="font-size:.84rem;margin-bottom:4px"><span id="dgCount">${answered}</span> / ${DIAGNOSIS.length} 응답</div>
          <div class="progress"><i id="dgBar" style="width:${(answered / DIAGNOSIS.length) * 100}%"></i></div></div>
          <button class="btn primary" data-act="diagSubmit" id="dgSubmit" ${answered < DIAGNOSIS.length ? "disabled" : ""}>결과 보기</button>
        </div>
      </div>`;
  };

  ACT.answer = el => {
    const i = el.dataset.i;
    S.diagnosis.answers[i] = el.dataset.v;
    el.checked = true;
    const box = $("#q" + i);
    box.querySelectorAll("label").forEach(l => l.classList.toggle("on", l.contains(el)));
    const n = Object.keys(S.diagnosis.answers).filter(k => S.diagnosis.answers[k]).length;
    $("#dgCount").textContent = n;
    $("#dgBar").style.width = (n / DIAGNOSIS.length) * 100 + "%";
    $("#dgSubmit").disabled = n < DIAGNOSIS.length;
    save();
  };
  ACT.habit = el => {
    const m = el.dataset.v, arr = S.habits.methods;
    const k = arr.indexOf(m);
    if (k >= 0) arr.splice(k, 1); else arr.push(m);
    el.checked = k < 0;
    el.parentElement.classList.toggle("on", k < 0);
    save();
  };
  ACT.diagSubmit = () => {
    S.diagnosis.done = true; S.diagnosis.date = new Date().toISOString(); ui.diagEdit = false;
    save(); render(); toast("진단 결과가 저장됐어요.");
  };
  ACT.diagRedo = () => { ui.diagEdit = true; render(); };

  function habitFeedback() {
    const m = S.habits.methods, out = [];
    if (m.includes("시험 직전 몰아서 외우기")) out.push("‘시험 직전 몰아서 외우기’를 쓰고 있다면 <b>분산 학습</b>을 꼭 시도해 보세요. 같은 시간이라도 나누어 공부할 때 더 오래 기억돼요.");
    if ((m.includes("교과서 반복해서 읽기") || m.includes("중요한 곳에 밑줄·형광펜")) && !m.includes("백지에 써 보기"))
      out.push("다시 읽기와 밑줄은 ‘아는 느낌’은 주지만 실제 기억에는 효과가 작아요. 책을 덮고 떠올려 보는 <b>인출 연습</b>을 더해 보세요.");
    if (m.includes("문제집 많이 풀기") && !m.includes("오답 노트")) out.push("문제를 많이 푸는 만큼 <b>오답 노트</b>로 틀린 원인을 분석하면 같은 실수를 줄일 수 있어요.");
    if (["10분 미만", "10~20분"].includes(S.habits.focus)) out.push("집중 시간이 짧은 편이라면 25분 집중 + 5분 휴식의 <b>뽀모도로</b>로 시작해 보세요.");
    return out;
  }

  function diagResult() {
    const res = styleOf(), rec = recommend(res);
    const pos = { 3: 8, 2: 33, 1: 67, 0: 92 };
    const fb = habitFeedback();
    return `
      ${head("수업 전 사전 활동", "나의 학습 스타일 진단 결과", `진단일 ${fmtDT(S.diagnosis.date)} · 점이 한쪽 끝에 가까울수록 그 경향이 뚜렷해요.`)}
      <div class="card">
        ${DIMENSIONS.map(d => {
          const r = res[d.id];
          const p = Math.round(pos[r.aCount] !== undefined ? pos[r.aCount] : 50);
          return `<div class="scale">
            <div class="labels"><span>${pName(d.a)}</span><span class="dim">${d.title}</span><span>${pName(d.b)}</span></div>
            <div class="track"><span class="dot" style="left:${p}%"></span></div>
            <div class="verdict"><b>${pName(r.pole)}</b> 경향이 ${r.strong ? "뚜렷해요" : "약간 있어요"}</div></div>`;
        }).join("")}
      </div>

      <div class="section-title"><h2>나의 유형 살펴보기</h2></div>
      <div class="grid g3">
        ${DIMENSIONS.map(d => {
          const r = res[d.id], p = POLES[r.pole];
          return `<div class="pole-card"><span class="chip ${r.strong ? "accent" : "gray"}">${r.strong ? "뚜렷" : "약간"}</span>
            <h4 style="margin-top:6px">${p.name} <small class="muted">${p.short}</small></h4>
            <div style="font-size:.88rem">${p.desc}</div>
            <dl><dt>강점</dt><dd>${p.strength}</dd><dt>주의할 점</dt><dd>${p.caution}</dd></dl></div>`;
        }).join("")}
      </div>

      <div class="section-title"><h2>나에게 추천하는 학습 전략</h2></div>
      <div class="grid g3">
        <div class="rec"><h4>강점을 살리는 전략</h4>${rec.good.map(g => `<div style="margin-bottom:6px"><span class="chip">${sName(g.id)}</span> <small class="muted">${g.from.join("·")}</small></div>`).join("")}</div>
        <div class="rec"><h4>약점을 보완하는 전략</h4>${rec.complement.map(g => `<div style="margin-bottom:6px"><span class="chip accent">${sName(g.id)}</span> <small class="muted">${g.from.join("·")}</small></div>`).join("")}</div>
        <div class="rec"><h4>누구에게나 효과적인 전략</h4>${rec.universal.map(id => `<div style="margin-bottom:6px"><span class="chip green">${sName(id)}</span></div>`).join("")}</div>
      </div>
      ${fb.length ? `<div class="card" style="margin-top:16px"><h3>지금의 공부 습관에 대한 피드백</h3>${fb.map(t => `<div class="note">${t}</div>`).join("")}</div>` : ""}
      <div class="note warn" style="margin-top:16px"><strong>꼭 기억하기</strong> 학습 스타일은 정해진 능력이 아니라 ‘선호하는 경향’이에요. 내 스타일에 맞는 전략만 고집하기보다, 약점을 보완하는 전략과 누구에게나 효과적인 전략을 함께 실험해 보는 것이 중요해요.</div>
      <div class="row">
        <button class="btn" data-act="diagRedo">응답 수정하기</button>
        <span class="spacer"></span>
        <a class="btn primary" href="#/learn">다음: 개념 카드 →</a>
      </div>`;
  }

  /* =====================================================
     2. 개념 카드
     ===================================================== */
  VIEWS.learn = function () {
    if (!S.visited.learn) { S.visited.learn = true; save(); }
    const res = styleOf(), rec = recommend(res);
    const recSet = new Set([...rec.good.map(x => x.id), ...rec.complement.map(x => x.id), ...(res ? rec.universal : [])]);
    const cats = ["all", "기억(암기)", "이해·정리", "메타인지", "자원 관리"].concat(res ? ["mine"] : []);
    const ids = Object.keys(STRATEGIES).filter(id => ui.learnFilter === "all" || (ui.learnFilter === "mine" ? recSet.has(id) : STRATEGIES[id].cat === ui.learnFilter));
    const sel = S.compare.ids;
    const fits = id => Object.keys(POLES).filter(p => POLES[p].good.includes(id)).map(pName);
    const helps = id => Object.keys(POLES).filter(p => POLES[p].complement.includes(id)).map(pName);
    return `
      ${head("전개 · 개념 학습", "개념 카드", "수업에서 배운 내용을 다시 확인하고, 학습 전략을 서로 비교해 보세요.")}

      <div class="section-title"><span class="stepnum">1</span><h2>학습을 바라보는 세 가지 관점</h2></div>
      <div class="grid g3">
        ${PERSPECTIVES.map(p => `<div class="card persp" style="--c:${p.color};margin:0">
          <span class="tag">${p.tag}</span><h3>${p.name}</h3>
          <div class="q">“${p.question}”</div>
          <p style="font-size:.92rem">${p.core}</p>
          <ul>${p.keys.map(k => `<li><b>${k[0]}</b>${k[1]}</li>`).join("")}</ul>
          <div class="kv"><b>교실에서는</b> ${p.classroom}</div>
          <div class="kv"><b>한계</b> ${p.limit}</div></div>`).join("")}
      </div>
      <div class="card" style="margin-top:16px">
        <h3>한눈에 비교하기</h3>
        <div class="table-wrap"><table class="cmp">
          <thead><tr><th></th>${PERSPECTIVES.map(p => `<th style="color:${p.color}">${p.name}</th>`).join("")}</tr></thead>
          <tbody>
            <tr><th>학습이란?</th>${PERSPECTIVES.map(p => `<td>${p.tag.replace("학습 = ", "")}</td>`).join("")}</tr>
            <tr><th>대표 개념</th>${PERSPECTIVES.map(p => `<td>${p.keys.map(k => k[0]).join(", ")}</td>`).join("")}</tr>
            <tr><th>교실 예시</th>${PERSPECTIVES.map(p => `<td>${p.classroom}</td>`).join("")}</tr>
            <tr><th>한계</th>${PERSPECTIVES.map(p => `<td>${p.limit}</td>`).join("")}</tr>
          </tbody></table></div>
      </div>

      <div class="section-title"><span class="stepnum">2</span><h2>학습 스타일 6쌍</h2>${res ? `<span class="muted">진하게 표시된 쪽이 나의 진단 결과예요.</span>` : ""}</div>
      <div class="grid g3">
        ${DIMENSIONS.map(d => {
          const mine = res ? res[d.id].pole : null;
          const half = id => `<div style="padding:8px 10px;border-radius:10px;${mine === id ? "background:var(--navy-soft);" : ""}">
            <b>${pName(id)}</b>${mine === id ? ` <span class="chip">나</span>` : ""}<div style="font-size:.86rem;color:var(--ink-2)">${POLES[id].desc}</div></div>`;
          return `<div class="card tight" style="margin:0"><div class="muted" style="font-size:.8rem;font-weight:700;margin-bottom:4px">${d.title}</div>${half(d.a)}<div style="text-align:center;color:var(--ink-3);font-size:.8rem">vs</div>${half(d.b)}</div>`;
        }).join("")}
      </div>

      <div class="section-title"><span class="stepnum">3</span><h2>학습 전략 도서관</h2><span class="muted">카드의 ‘비교’를 체크해 2~3개를 나란히 비교해 보세요.</span></div>
      <div class="filter">
        ${cats.map(c => `<button data-act="learnFilter" data-v="${c}" class="${ui.learnFilter === c ? "on" : ""}">${c === "all" ? "전체" : c === "mine" ? "★ 나에게 추천" : c}</button>`).join("")}
      </div>
      <div class="grid g3">
        ${ids.map(id => { const s = STRATEGIES[id]; const on = sel.includes(id);
          return `<div class="card tight strat ${on ? "picked" : ""}" style="margin:0">
            <label class="pick"><input type="checkbox" data-act="cmpPick" data-id="${id}" ${on ? "checked" : ""}> 비교</label>
            <div class="cat">${s.cat}${recSet.has(id) && res ? " · ★ 추천" : ""}</div>
            <h4>${s.name}</h4>
            <div style="font-size:.9rem">${s.what}</div>
            <ol>${s.steps.map(t => `<li>${t}</li>`).join("")}</ol>
            <div class="ex"><b>예시</b> ${s.example}</div>
            <div class="kv" style="font-size:.84rem"><b>주의</b> ${s.caution}</div></div>`; }).join("")}
      </div>

      ${sel.length >= 2 ? `<div class="card" style="margin-top:18px" id="cmpCard">
        <div class="row"><h3 style="margin:0">전략 비교표</h3><span class="spacer"></span><button class="btn small ghost" data-act="cmpClear">선택 해제</button></div>
        <div class="table-wrap" style="margin-top:10px"><table class="cmp">
          <thead><tr><th></th>${sel.map(id => `<th>${sName(id)}</th>`).join("")}</tr></thead>
          <tbody>
            <tr><th>분류</th>${sel.map(id => `<td>${STRATEGIES[id].cat}</td>`).join("")}</tr>
            <tr><th>무엇인가?</th>${sel.map(id => `<td>${STRATEGIES[id].what}</td>`).join("")}</tr>
            <tr><th>예시</th>${sel.map(id => `<td>${STRATEGIES[id].example}</td>`).join("")}</tr>
            <tr><th>잘 맞는 스타일</th>${sel.map(id => `<td>${fits(id).join(", ") || "누구나"}</td>`).join("")}</tr>
            <tr><th>보완해 주는 스타일</th>${sel.map(id => `<td>${helps(id).join(", ") || "–"}</td>`).join("")}</tr>
            <tr><th>주의할 점</th>${sel.map(id => `<td>${STRATEGIES[id].caution}</td>`).join("")}</tr>
          </tbody></table></div>
        <label class="field" style="margin-top:14px"><span>비교해 보니 어떤 차이가 있나요? <em>목적·방법·어울리는 학습자를 기준으로 2~3문장</em></span>
          <textarea data-bind="compare.text" placeholder="예: 두문자법과 장소법은 모두 암기 전략이지만, 두문자법은 글자를, 장소법은 이미지를 이용한다. 그래서 언어형은 두문자법이, 시각형은 장소법이 더 잘 맞을 것 같다.">${esc(S.compare.text)}</textarea></label>
      </div>` : `<div class="note" style="margin-top:18px">전략 카드에서 ‘비교’를 2개 이상 체크하면 비교표가 나타나요. (최대 3개)</div>`}
      <div class="row" style="margin-top:18px"><span class="spacer"></span><a class="btn primary" href="#/quiz">다음: 퀴즈로 확인하기 →</a></div>`;
  };
  ACT.learnFilter = el => { ui.learnFilter = el.dataset.v; render(); };
  ACT.cmpPick = el => {
    const id = el.dataset.id, a = S.compare.ids, k = a.indexOf(id);
    if (k >= 0) a.splice(k, 1);
    else { if (a.length >= 3) { el.checked = false; toast("비교는 최대 3개까지 할 수 있어요."); return; } a.push(id); }
    save(); render();
    if (a.length >= 2 && k < 0) toast("아래에 비교표가 업데이트됐어요.");
  };
  ACT.cmpClear = () => { S.compare.ids = []; save(); render(); };

  /* =====================================================
     3. 퀴즈 · 오답노트
     ===================================================== */
  VIEWS.quiz = function () {
    const run = ui.quizRun;
    if (run && run.idx < run.ids.length) return quizQuestion(run);
    if (run && run.idx >= run.ids.length) return quizEnd(run);
    const q = S.quiz, hist = q.history.slice(-12);
    const wrongIds = Object.keys(q.wrong).filter(id => q.wrong[id] > 0 && QUIZ.find(x => x.id === id));
    const best = quizBest();
    return `
      ${head("정리 · 복습", "퀴즈 · 오답노트", "수업 마무리 카훗 이후에도 몇 번이든 다시 풀 수 있어요. 틀린 문제는 오답노트에 자동으로 모이고, 맞히면 빠집니다.")}
      <div class="grid g3">
        <div class="card stat"><div class="num">${q.history.length}</div><div class="lb">응시 횟수</div></div>
        <div class="card stat"><div class="num">${best == null ? "–" : best}</div><div class="lb">최고 점수 (100점 환산)</div></div>
        <div class="card stat"><div class="num">${wrongIds.length}</div><div class="lb">오답노트 문항</div></div>
      </div>
      <div class="card">
        <h3>문제 풀기</h3>
        <div class="row">
          <button class="btn primary" data-act="quizStart" data-mode="mix">전체 무작위 10문항</button>
          ${Object.keys(TOPICS).map(t => `<button class="btn" data-act="quizStart" data-mode="${t}">${TOPICS[t]} (${QUIZ.filter(x => x.topic === t).length})</button>`).join("")}
          <button class="btn accent" data-act="quizStart" data-mode="wrong" ${wrongIds.length ? "" : "disabled"}>오답만 다시 (${wrongIds.length})</button>
        </div>
      </div>
      <div class="grid g2">
        <div class="card">
          <h3>주제별 정답률 <small class="muted">누적</small></h3>
          ${Object.keys(TOPICS).some(t => q.topic[t]) ? `<div class="bars">${Object.keys(TOPICS).map(t => {
            const s = q.topic[t] || { c: 0, n: 0 }; const r = s.n ? Math.round((s.c / s.n) * 100) : 0;
            return `<div class="bar-row"><span>${TOPICS[t]}</span><span class="b"><i style="width:${r}%;background:${r < 60 && s.n ? "var(--accent)" : "var(--navy)"}"></i></span><span class="v">${s.n ? r + "%" : "–"}</span></div>`;
          }).join("")}</div>
          ${weakTopic(q.topic) ? `<div class="note warn" style="margin:12px 0 0">‘${TOPICS[weakTopic(q.topic)]}’ 정답률이 가장 낮아요. <a href="#/learn">개념 카드</a>에서 다시 확인해 보세요.</div>` : ""}`
          : `<p class="muted">아직 푼 문제가 없어요.</p>`}
        </div>
        <div class="card">
          <h3>점수 변화 <small class="muted">최근 ${hist.length}회</small></h3>
          ${hist.length ? `<div class="history">${hist.map(x => { const r = Math.round((x.score / x.total) * 100); return `<div class="h" style="height:${Math.max(r, 3)}%" title="${fmtDT(x.date)}"><span>${r}</span></div>`; }).join("")}</div>
          <p class="muted" style="font-size:.82rem;margin-top:8px">반복해서 풀수록 기억이 강해져요. (인출 연습 효과)</p>` : `<p class="muted">첫 퀴즈를 풀면 점수 변화가 기록돼요.</p>`}
        </div>
      </div>
      <div class="card">
        <h3>오답노트</h3>
        ${wrongIds.length ? wrongIds.map(id => { const it = QUIZ.find(x => x.id === id);
          return `<div class="wrong-item"><span class="chip gray">${TOPICS[it.topic]}</span> <b>${esc(it.q)}</b><br><span class="muted">정답: ${esc(it.o[it.a])} · ${q.wrong[id]}번 틀림</span><br>${esc(it.e)}</div>`; }).join("")
          : `<p class="muted">오답노트가 비어 있어요. 틀린 문제가 생기면 여기에 모여요.</p>`}
      </div>`;
  };

  function weakTopic(tp) {
    let w = null, wr = 101;
    Object.keys(tp).forEach(t => { const s = tp[t]; if (s.n >= 2) { const r = (s.c / s.n) * 100; if (r < 70 && r < wr) { wr = r; w = t; } } });
    return w;
  }

  ACT.quizStart = el => {
    const mode = el.dataset.mode;
    let pool;
    if (mode === "mix") pool = shuffle(QUIZ).slice(0, 10);
    else if (mode === "wrong") pool = shuffle(QUIZ.filter(x => S.quiz.wrong[x.id] > 0));
    else pool = shuffle(QUIZ.filter(x => x.topic === mode));
    if (!pool.length) return;
    ui.quizRun = { mode, ids: pool.map(x => x.id), order: pool.map(x => shuffle(x.o.map((_, i) => i))), picks: [], idx: 0 };
    render();
  };

  function quizQuestion(run) {
    const it = QUIZ.find(x => x.id === run.ids[run.idx]);
    const pick = run.picks[run.idx];
    const answered = pick !== undefined;
    return `
      ${head("퀴즈 · " + (run.mode === "wrong" ? "오답 다시 풀기" : run.mode === "mix" ? "전체 무작위" : TOPICS[run.mode]), `${run.idx + 1} / ${run.ids.length}`, "")}
      <div class="progress" style="margin-bottom:16px"><i style="width:${(run.idx / run.ids.length) * 100}%"></i></div>
      <div class="card">
        <span class="chip gray">${TOPICS[it.topic]}</span>
        <div class="quiz-q">${esc(it.q)}</div>
        <div class="opts">
          ${run.order[run.idx].map((oi, n) => {
            let cls = "";
            if (answered) { if (oi === it.a) cls = "correct"; else if (oi === pick) cls = "wrong"; }
            return `<button class="opt ${cls}" data-act="quizPick" data-o="${oi}" ${answered ? "disabled" : ""}><span class="n">${n + 1}</span><span>${esc(it.o[oi])}</span></button>`;
          }).join("")}
        </div>
        ${answered ? `<div class="note ${pick === it.a ? "good" : "bad"}" style="margin-top:16px"><strong>${pick === it.a ? "정답이에요!" : "아쉬워요. 오답노트에 담았어요."}</strong><br>${esc(it.e)}</div>
          <div class="row"><span class="spacer"></span><button class="btn primary" data-act="quizNext">${run.idx + 1 < run.ids.length ? "다음 문제 →" : "결과 보기"}</button></div>` : ""}
      </div>
      <div class="row"><button class="btn ghost" data-act="quizQuit">그만 풀기</button></div>`;
  }

  ACT.quizPick = el => {
    const run = ui.quizRun; if (!run || run.picks[run.idx] !== undefined) return;
    const it = QUIZ.find(x => x.id === run.ids[run.idx]);
    const o = Number(el.dataset.o), ok = o === it.a;
    run.picks[run.idx] = o;
    const tp = S.quiz.topic[it.topic] = S.quiz.topic[it.topic] || { c: 0, n: 0 };
    tp.n++; if (ok) tp.c++;
    if (ok) { if (S.quiz.wrong[it.id]) { S.quiz.wrong[it.id]--; if (S.quiz.wrong[it.id] <= 0) delete S.quiz.wrong[it.id]; } }
    else S.quiz.wrong[it.id] = (S.quiz.wrong[it.id] || 0) + 1;
    save(); render();
  };
  ACT.quizNext = () => {
    const run = ui.quizRun; run.idx++;
    if (run.idx >= run.ids.length) {
      const score = run.ids.filter((id, i) => QUIZ.find(x => x.id === id).a === run.picks[i]).length;
      S.quiz.history.push({ date: new Date().toISOString(), score, total: run.ids.length, mode: run.mode });
      save();
    }
    render();
  };
  ACT.quizQuit = () => { ui.quizRun = null; render(); };

  function quizEnd(run) {
    const items = run.ids.map(id => QUIZ.find(x => x.id === id));
    const score = items.filter((it, i) => it.a === run.picks[i]).length;
    const pct = Math.round((score / items.length) * 100);
    const byTopic = {};
    items.forEach((it, i) => { const b = byTopic[it.topic] = byTopic[it.topic] || { c: 0, n: 0 }; b.n++; if (it.a === run.picks[i]) b.c++; });
    const wrong = items.filter((it, i) => it.a !== run.picks[i]);
    return `
      ${head("퀴즈 결과", `${items.length}문항 중 ${score}문항 정답 (${pct}점)`, pct >= 80 ? "아주 잘했어요! 개념을 정확히 이해하고 있어요." : pct >= 50 ? "좋아요. 틀린 문제를 오답노트로 한 번 더 확인해 봐요." : "괜찮아요. 개념 카드를 다시 보고 오답만 다시 풀어 봐요.")}
      <div class="grid g2">
        <div class="card"><h3>이번 회차 주제별 결과</h3><div class="bars">
          ${Object.keys(byTopic).map(t => { const b = byTopic[t], r = Math.round((b.c / b.n) * 100); return `<div class="bar-row"><span>${TOPICS[t]}</span><span class="b"><i style="width:${r}%"></i></span><span class="v">${b.c}/${b.n}</span></div>`; }).join("")}
        </div></div>
        <div class="card"><h3>틀린 문제</h3>
          ${wrong.length ? wrong.map(it => `<div class="wrong-item"><b>${esc(it.q)}</b><br><span class="muted">정답: ${esc(it.o[it.a])}</span></div>`).join("") : `<p>모두 맞혔어요! 🎉</p>`}
        </div>
      </div>
      <div class="row">
        <button class="btn" data-act="quizQuit">퀴즈 홈으로</button>
        ${wrong.length ? `<button class="btn accent" data-act="quizStart" data-mode="wrong">오답만 다시 풀기</button>` : ""}
        <span class="spacer"></span>
        <a class="btn primary" href="#/cases" data-act="quizLeave">다음: 모둠 사례 분석 →</a>
      </div>`;
  }
  ACT.quizLeave = () => { ui.quizRun = null; location.hash = "#/cases"; };

  /* =====================================================
     4. 모둠 사례 분석
     ===================================================== */
  function caseWork(id) {
    if (!S.cases[id]) S.cases[id] = { members: "", evidence: {}, summary: "", strategies: [{ id: "", reason: "" }, { id: "", reason: "" }], practical: false, revealed: false };
    return S.cases[id];
  }
  const poleOptions = sel => `<option value="">유형 선택</option>` + DIMENSIONS.map(d => `<optgroup label="${d.title}">${[d.a, d.b].map(p => `<option value="${p}" ${sel === p ? "selected" : ""}>${pName(p)}</option>`).join("")}</optgroup>`).join("");
  const stratOptions = sel => `<option value="">전략 선택</option>` + Object.keys(STRATEGIES).map(id => `<option value="${id}" ${sel === id ? "selected" : ""}>${sName(id)}</option>`).join("");

  VIEWS.cases = function () {
    const c = CASES.find(x => x.id === ui.caseSel) || CASES[0];
    const w = caseWork(c.id);
    const evIdx = Object.keys(w.evidence).map(Number).sort((a, b) => a - b);
    const poles = [...new Set(evIdx.map(i => w.evidence[i]).filter(Boolean))];
    return `
      ${head("전개 · 모둠 활동", "모둠 사례 분석", "사례 속 학생의 학습 스타일을 분석하고, 그 학생에게 맞는 학습 전략을 근거와 함께 짜 주세요. 완성되면 패들렛에 올리고 발표합니다.")}
      <div class="case-tabs">
        ${CASES.map(x => { const ww = S.cases[x.id]; const lv = ww ? levelFromChecks(caseChecks(ww)) : null;
          return `<button data-act="caseSel" data-id="${x.id}" class="${x.id === c.id ? "on" : ""}"><b>${x.group} · ${x.student}</b><small class="muted">${ww && Object.keys(ww.evidence).length ? "작성 중 · 자기점검 " + lv : "시작 전"}</small></button>`; }).join("")}
      </div>

      <div class="card">
        <div class="row" style="margin-bottom:6px"><h3 style="margin:0">${c.group} 사례: ${c.student}의 이야기</h3><span class="spacer"></span>
          <button class="btn small" data-act="caseHint">${ui.caseHint[c.id] ? "힌트 숨기기" : "💡 힌트 보기"}</button></div>
        <label class="field"><span>모둠원</span><input type="text" data-bind="cases.${c.id}.members" value="${esc(w.members)}" placeholder="예: 김하늘, 이도윤, 박서연, 최지우"></label>
        ${ui.caseHint[c.id] ? `<div class="note">${c.hint}</div>` : ""}
        <p class="muted" style="font-size:.88rem">👉 학습 스타일의 <b>단서</b>가 된다고 생각하는 문장을 눌러 표시하세요. 다시 누르면 해제돼요.</p>
        <div class="story">${c.sentences.map((s, i) => `<span class="sent ${w.evidence[i] !== undefined ? "marked" : ""}" data-act="toggleSent" data-i="${i}">${esc(s.s)}${w.evidence[i] !== undefined ? `<span class="mk">${w.evidence[i] ? pName(w.evidence[i]) : "?"}</span>` : ""}</span> `).join("")}</div>
      </div>

      <div class="section-title"><span class="stepnum">1</span><h2>근거 찾기 · 학습 스타일 분석</h2></div>
      <div class="card">
        ${evIdx.length ? evIdx.map(i => `<div class="ev-row"><span>“${esc(c.sentences[i].s)}”</span>
          <select data-act-change="evPole" data-i="${i}">${poleOptions(w.evidence[i])}</select>
          <button class="btn small ghost" data-act="toggleSent" data-i="${i}" title="삭제">✕</button></div>`).join("")
          : `<p class="muted">위 이야기에서 문장을 눌러 근거를 추가하세요.</p>`}
        <div style="margin:14px 0 8px"><b style="font-size:.92rem">분석한 학습 스타일</b> ${poles.length ? `<span class="chips" style="display:inline-flex">${poles.map(p => `<span class="chip">${pName(p)}</span>`).join("")}</span>` : `<span class="muted">아직 없음</span>`}</div>
        <label class="field"><span>종합 분석</span><textarea data-bind="cases.${c.id}.summary" placeholder="${c.student}는 ○○형이다. 왜냐하면 … 때문이다. 또한 …">${esc(w.summary)}</textarea></label>
      </div>

      <div class="section-title"><span class="stepnum">2</span><h2>${c.student}를 위한 학습 전략</h2></div>
      <div class="card">
        ${w.strategies.map((s, k) => `<div class="strat-row">
          <div class="row" style="margin-bottom:8px"><b>전략 ${k + 1}</b><select style="max-width:260px" data-act-change="caseStrat" data-k="${k}">${stratOptions(s.id)}</select>
            <span class="spacer"></span>${w.strategies.length > 2 ? `<button class="btn small ghost" data-act="caseStratDel" data-k="${k}">삭제</button>` : ""}</div>
          ${s.id ? `<div class="muted" style="font-size:.84rem;margin-bottom:6px">${STRATEGIES[s.id].what}</div>` : ""}
          <textarea data-bind="cases.${c.id}.strategies.${k}.reason" placeholder="이 전략을 고른 이유 – ${c.student}의 어떤 특징과 연결되나요? 언제, 어떻게 쓰면 좋을까요?">${esc(s.reason)}</textarea></div>`).join("")}
        ${w.strategies.length < 4 ? `<button class="btn small" data-act="caseStratAdd">+ 전략 추가</button>` : ""}
      </div>

      <div class="section-title"><span class="stepnum">3</span><h2>발표 전 자기점검</h2></div>
      <div class="card">
        <div id="caseChecks"></div>
        <label class="check" style="cursor:pointer"><input type="checkbox" data-bind="cases.${c.id}.practical" ${w.practical ? "checked" : ""} style="margin-top:4px"> <span>우리 모둠의 전략은 ${c.student}가 <b>내일 당장 실천할 수 있을 만큼</b> 구체적이에요. (언제·얼마나·어떻게가 들어 있음)</span></label>
      </div>

      <div class="row">
        <button class="btn accent" data-act="casePadlet">📋 패들렛 게시용 텍스트 복사</button>
        <span class="spacer"></span>
        <button class="btn" data-act="caseReveal">${w.revealed ? "해설 닫기" : "발표 후 해설 보기"}</button>
      </div>
      ${w.revealed ? caseReveal(c, w) : ""}`;
  };

  LIVE.cases = function () {
    const box = $("#caseChecks"); if (!box) return;
    const w = caseWork(ui.caseSel);
    const ch = caseChecks(w), lv = levelFromChecks(ch);
    box.innerHTML = `<div class="row" style="margin-bottom:6px"><b>예상 수준</b> ${levelBadge(lv)} <span class="muted" style="font-size:.84rem">${lv === "상" ? "발표 준비 완료! 근거와 전략의 연결을 자신 있게 설명해 보세요." : "아래 빠진 항목의 질문에 답해 보면 수준을 높일 수 있어요."}</span></div>` +
      ch.slice(0, 5).map(x => `<div class="check ${x.ok ? "ok" : ""}"><span class="ic">${x.ok ? "✓" : "!"}</span><span>${x.t}${x.ok ? "" : `<span class="tip">${x.tip}</span>`}</span></div>`).join("");
  };

  document.addEventListener("change", e => {
    const el = e.target.closest("[data-act-change]");
    if (!el) return;
    const w = caseWork(ui.caseSel);
    if (el.dataset.actChange === "evPole") w.evidence[el.dataset.i] = el.value;
    if (el.dataset.actChange === "caseStrat") w.strategies[el.dataset.k].id = el.value;
    save(); render();
  });

  function caseReveal(c, w) {
    const rows = c.sentences.map((s, i) => {
      const mine = w.evidence[i];
      if (s.p == null && mine === undefined) return "";
      let tag, cls;
      if (s.p && mine === s.p) { tag = "정확"; cls = "hit"; }
      else if (s.p && mine !== undefined) { tag = "유형 다시 보기"; cls = "miss"; }
      else if (s.p) { tag = "놓친 단서"; cls = "miss"; }
      else { tag = "단서 아님"; cls = "extra"; }
      return `<div class="reveal-sent"><span class="r ${cls}">${tag}</span><span>${esc(s.s)}${s.p ? ` → <b>${pName(s.p)}</b>` : ""}</span></div>`;
    }).join("");
    return `<div class="card" style="margin-top:16px;border-color:#b9dcc8">
      <h3>해설: ${c.student}는 ${c.answer.map(pName).join(" + ")}</h3>
      ${rows}
      <div class="note good" style="margin-top:12px"><strong>전략 예시</strong> ${c.model}</div>
      <p class="muted" style="font-size:.86rem;margin:0">해설은 하나의 예시예요. 학생의 특징과 논리적으로 연결된다면 다른 전략도 좋은 답입니다.</p></div>`;
  }

  ACT.caseSel = el => { ui.caseSel = el.dataset.id; render(); };
  ACT.caseHint = () => { ui.caseHint[ui.caseSel] = !ui.caseHint[ui.caseSel]; render(); };
  ACT.toggleSent = el => {
    const w = caseWork(ui.caseSel), i = el.dataset.i;
    if (w.evidence[i] !== undefined) delete w.evidence[i]; else w.evidence[i] = "";
    save(); render();
  };
  ACT.caseStratAdd = () => { caseWork(ui.caseSel).strategies.push({ id: "", reason: "" }); save(); render(); };
  ACT.caseStratDel = el => { caseWork(ui.caseSel).strategies.splice(Number(el.dataset.k), 1); save(); render(); };
  ACT.caseReveal = () => {
    const w = caseWork(ui.caseSel);
    if (!w.revealed && !confirm("해설은 모둠 발표를 마친 뒤에 확인하세요. 지금 볼까요?")) return;
    w.revealed = !w.revealed; save(); render();
  };
  ACT.casePadlet = () => {
    const c = CASES.find(x => x.id === ui.caseSel), w = caseWork(c.id);
    const ev = Object.keys(w.evidence).map(Number).sort((a, b) => a - b);
    const poles = [...new Set(ev.map(i => w.evidence[i]).filter(Boolean))];
    const txt = [
      `[${c.group} 사례 분석 – ${c.student}]`,
      w.members ? `모둠원: ${w.members}` : "",
      "",
      `■ 학습 스타일: ${poles.map(pName).join(", ") || "(미작성)"}`,
      ...ev.map(i => `  - “${c.sentences[i].s}” → ${w.evidence[i] ? pName(w.evidence[i]) : "?"}`),
      "",
      `■ 종합 분석`, w.summary || "(미작성)",
      "",
      `■ ${c.student}를 위한 학습 전략`,
      ...w.strategies.filter(s => s.id).map((s, k) => `${k + 1}) ${sName(s.id)}: ${s.reason || ""}`)
    ].filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n");
    copyText(txt, "복사했어요. 패들렛 게시물에 붙여넣기 하세요.");
  };

  /* =====================================================
     5. 나의 학습 계획서
     ===================================================== */
  function planChecks() {
    const p = S.plan;
    return [
      { ok: !!styleOf(), t: "학습 스타일 진단을 마쳤다." },
      { ok: p.goal.trim().length >= 10, t: "이번 주 목표가 구체적이다. (무엇을, 얼마나)" },
      { ok: p.strategies.length >= 2, t: "학습 전략을 2개 이상 골랐다." },
      { ok: p.strategies.length >= 2 && p.strategies.every(id => (p.how[id] || "").trim().length >= 10), t: "전략마다 언제·어떻게 쓸지 적었다." },
      { ok: p.styleNote.trim().length >= 20, t: "내 학습 스타일과 전략을 고른 이유를 연결해 설명했다." },
      { ok: p.obstacle.trim().length >= 10, t: "예상되는 어려움과 대처 방법을 적었다." }
    ];
  }

  function aiPrompt() {
    const p = S.plan;
    return [
      "너는 고등학생의 공부 습관을 도와주는 학습 코치야. 아래는 내가 '교육의 이해' 수업에서 세운 7일 학습 계획이야.",
      "",
      `[나의 학습 스타일] ${styleSummaryText(styleOf()) || "(진단 전)"}`,
      `[스타일 분석과 전략 선택 이유] ${p.styleNote || "(미작성)"}`,
      `[이번 주 목표] ${p.goal || "(미작성)"}`,
      `[공부할 과목·범위] ${p.subject || "(미작성)"}`,
      `[사용할 학습 전략]`,
      ...p.strategies.map(id => `- ${sName(id)}: ${p.how[id] || "(적용 방법 미작성)"}`),
      `[하루 목표 시간 / 시간대] ${p.minutes || "?"}분 / ${p.when || "(미정)"}`,
      `[예상되는 어려움과 대처] ${p.obstacle || "(미작성)"}`,
      "",
      "다음 규칙을 지켜서 피드백해 줘.",
      "1. 계획을 대신 다시 써 주지 말고, 좋은 점 2가지와 보완할 점 2가지를 알려 줘.",
      "2. 내 학습 스타일과 고른 전략이 잘 연결되는지 평가해 줘.",
      "3. 7일 동안 실제로 실천할 수 있는 양과 시간인지 점검해 줘.",
      "4. 내가 스스로 더 생각해 볼 수 있도록 질문 2개를 해 줘.",
      "5. 고등학생이 이해하기 쉬운 말로, 10문장 이내로 답해 줘."
    ].join("\n");
  }

  VIEWS.plan = function () {
    const res = styleOf(), rec = recommend(res), p = S.plan;
    const recIds = new Set([...rec.good.map(x => x.id), ...rec.complement.map(x => x.id), ...(res ? rec.universal : [])]);
    return `
      ${head("전개 · 개별 활동", "나의 학습 계획서", "진단 결과와 모둠 활동 경험을 바탕으로, 앞으로 7일 동안 실천할 나만의 학습 계획을 세워 보세요.")}
      ${!res ? `<div class="note warn"><strong>먼저 진단을 해 주세요.</strong> <a href="#/diagnose">학습 스타일 진단</a>을 마치면 추천 전략이 표시돼요.</div>` : `
      <div class="card">
        <h3>나의 진단 결과</h3>
        <div class="chips" style="margin-bottom:12px">${DIMENSIONS.map(d => `<span class="chip ${res[d.id].strong ? "accent" : "gray"}">${pName(res[d.id].pole)}</span>`).join("")}</div>
        <div class="grid g3">
          <div class="rec"><h4>강점을 살리는</h4>${stratChips(rec.good.map(x => x.id))}</div>
          <div class="rec"><h4>약점을 보완하는</h4>${stratChips(rec.complement.map(x => x.id), "accent")}</div>
          <div class="rec"><h4>누구에게나 효과적인</h4>${stratChips(rec.universal, "green")}</div>
        </div>
      </div>`}

      <div class="card">
        <h3>계획서 작성</h3>
        <div class="grid g2">
          <label class="field"><span>이번 주(7일) 학습 목표</span><input type="text" data-bind="plan.goal" value="${esc(p.goal)}" placeholder="예: 통합사회 1단원 핵심 개념을 백지에 설명할 수 있게 하기"></label>
          <label class="field"><span>공부할 과목 · 범위</span><input type="text" data-bind="plan.subject" value="${esc(p.subject)}" placeholder="예: 통합사회 1단원(12~40쪽), 영어 3과 단어"></label>
        </div>
        <label class="field"><span>나의 학습 스타일 분석과 전략을 고른 이유</span>
          <textarea data-bind="plan.styleNote" id="styleNote" placeholder="예: 나는 시각형이고 충동형 경향이 뚜렷하다. 그래서 강점을 살려 마인드맵으로 정리하고, 실수가 잦은 약점은 오답 노트로 보완하려고 한다.">${esc(p.styleNote)}</textarea></label>
        ${res ? `<button class="btn small" data-act="styleDraft" style="margin:-6px 0 16px">진단 결과로 초안 넣기</button>` : ""}

        <label class="field"><span>사용할 학습 전략 <em>2~3개 선택 · ★ 표시는 나에게 추천</em></span></label>
        <div class="pick-list" style="margin-bottom:16px">
          ${Object.keys(STRATEGIES).map(id => { const on = p.strategies.includes(id);
            return `<label class="${on ? "on" : ""}"><input type="checkbox" data-act="planPick" data-id="${id}" ${on ? "checked" : ""}> ${sName(id)}${recIds.has(id) ? `<span class="star">★</span>` : ""}</label>`; }).join("")}
        </div>
        ${p.strategies.map(id => `<label class="field"><span>‘${sName(id)}’을(를) 언제, 어떻게 쓸까요?</span>
          <textarea data-bind="plan.how.${id}" placeholder="예시) ${esc(STRATEGIES[id].example)}">${esc(p.how[id] || "")}</textarea></label>`).join("")}

        <div class="grid g2">
          <label class="field"><span>하루 목표 공부 시간 (분)</span><input type="number" min="10" max="600" step="10" data-type="num" data-bind="plan.minutes" value="${esc(p.minutes)}"></label>
          <label class="field"><span>실천 시간대</span><input type="text" data-bind="plan.when" value="${esc(p.when)}" placeholder="예: 평일 저녁 8~9시, 주말 오전 10시"></label>
        </div>
        <label class="field"><span>예상되는 어려움과 대처 방법</span><textarea data-bind="plan.obstacle" placeholder="예: 휴대폰을 자주 본다 → 공부할 때는 거실에 두고 뽀모도로 타이머만 사용한다.">${esc(p.obstacle)}</textarea></label>
      </div>

      <div class="card">
        <h3>계획서 자기점검</h3>
        <div id="planChecks"></div>
      </div>

      <div class="ai-box">
        <h3 style="margin-top:0">🤖 AI 학습 코치에게 피드백 받기</h3>
        <p style="font-size:.92rem;margin-bottom:6px">아래 질문(프롬프트)을 복사해 선생님이 안내한 생성형 AI에 붙여넣고, 받은 피드백을 <b>비판적으로</b> 검토해 계획을 다듬어 보세요.</p>
        <ul style="font-size:.86rem;color:var(--ink-2);margin:0 0 6px;padding-left:18px">
          <li>이름, 학교, 연락처 같은 개인정보는 넣지 마세요. (프롬프트에는 포함되지 않아요)</li>
          <li>AI의 답이 항상 맞는 것은 아니에요. 받아들일지 말지는 내가 정해요.</li>
        </ul>
        <pre id="aiPrompt">${esc(aiPrompt())}</pre>
        <button class="btn primary" data-act="copyPrompt">프롬프트 복사</button>
        <div class="grid g3" style="margin-top:16px">
          <label class="field"><span>AI 피드백 요약</span><textarea data-bind="plan.ai.summary" placeholder="AI가 말한 좋은 점·보완할 점·질문">${esc(p.ai.summary)}</textarea></label>
          <label class="field"><span>받아들인 제안과 이유</span><textarea data-bind="plan.ai.accepted" placeholder="예: 하루 120분은 많다는 의견을 받아들여 60분으로 줄였다. 실제로 학원 끝나고 시간이 부족하기 때문이다.">${esc(p.ai.accepted)}</textarea></label>
          <label class="field"><span>받아들이지 않은 제안과 이유</span><textarea data-bind="plan.ai.rejected" placeholder="예: 스터디 그룹을 추천했지만, 나는 장 독립형이라 혼자 하는 백지 복습을 유지하기로 했다.">${esc(p.ai.rejected)}</textarea></label>
        </div>
      </div>

      <div class="row" style="margin-top:18px">
        <button class="btn accent" data-act="planPadlet">📋 패들렛 게시용 계획서 복사</button>
        <span class="spacer"></span>
        <a class="btn primary" href="#/planner">7일 플래너 시작하기 →</a>
      </div>`;
  };

  LIVE.plan = function () {
    const box = $("#planChecks");
    if (box) box.innerHTML = planChecks().map(x => `<div class="check ${x.ok ? "ok" : ""}"><span class="ic">${x.ok ? "✓" : "–"}</span><span>${x.t}</span></div>`).join("");
    const pr = $("#aiPrompt"); if (pr) pr.textContent = aiPrompt();
  };

  ACT.planPick = el => {
    const id = el.dataset.id, a = S.plan.strategies, k = a.indexOf(id);
    if (k >= 0) a.splice(k, 1);
    else { if (a.length >= 3) { el.checked = false; toast("전략은 3개까지 고를 수 있어요. 적게 골라 꾸준히 실천하는 것이 더 효과적이에요."); return; } a.push(id); }
    save(); render();
  };
  ACT.styleDraft = () => {
    const res = styleOf(); if (!res) return;
    const strong = DIMENSIONS.filter(d => res[d.id].strong).map(d => pName(res[d.id].pole));
    const mild = DIMENSIONS.filter(d => !res[d.id].strong).map(d => pName(res[d.id].pole));
    const parts = [];
    if (strong.length) parts.push(`${strong.join(", ")} 경향이 뚜렷하`);
    if (mild.length) parts.push(`${mild.join(", ")} 경향이 약간 있`);
    const draft = `진단 결과 나는 ${parts.join("고, ")}다. ` +
      `평소 나는 (내 경험을 써 보세요). 그래서 강점을 살리기 위해 (전략)을, 약점인 (약점)을 보완하기 위해 (전략)을 사용하려고 한다.`;
    S.plan.styleNote = S.plan.styleNote.trim() ? S.plan.styleNote + "\n" + draft : draft;
    save(); render(); toast("초안을 넣었어요. 괄호 부분을 내 이야기로 바꿔 쓰세요.");
  };
  ACT.copyPrompt = () => copyText(aiPrompt(), "프롬프트를 복사했어요. AI 채팅창에 붙여넣으세요.");
  ACT.planPadlet = () => {
    const p = S.plan;
    const txt = [
      `[나의 학습 계획서] ${S.profile.name || ""}`,
      `■ 학습 스타일: ${styleSummaryText(styleOf()) || "(진단 전)"}`,
      `■ 분석과 전략 선택 이유: ${p.styleNote}`,
      `■ 이번 주 목표: ${p.goal}`,
      `■ 과목·범위: ${p.subject}`,
      `■ 학습 전략`, ...p.strategies.map(id => `  - ${sName(id)}: ${p.how[id] || ""}`),
      `■ 하루 ${p.minutes}분 · ${p.when}`,
      `■ 예상 어려움과 대처: ${p.obstacle}`
    ].join("\n");
    copyText(txt, "계획서를 복사했어요. 패들렛에 붙여넣기 하세요.");
  };

  /* =====================================================
     6. 7일 플래너 · 성찰일지
     ===================================================== */
  function ensureDays() {
    const d = S.planner.days;
    for (let i = 0; i < 7; i++) if (!d[i]) d[i] = { status: "", strategies: [], minutes: "", focus: 0, note: "", firstAt: "", lastAt: "" };
  }

  VIEWS.planner = function () {
    const p = S.plan, pl = S.planner;
    if (!p.strategies.length) return `${head("사후 활동", "7일 플래너 · 성찰일지", "")}<div class="note warn"><strong>먼저 학습 계획서를 작성해 주세요.</strong> 계획서에서 고른 전략이 플래너에 연결돼요. <a href="#/plan">학습 계획서로 이동</a></div>`;
    if (!pl.startDate) return `
      ${head("사후 활동", "7일 플래너 시작하기", "계획서에 적은 전략을 7일 동안 실천하고 매일 기록해요. 기록 시각이 자동으로 남아요.")}
      <div class="card" style="max-width:520px">
        <label class="field"><span>실천 시작일</span><input type="date" id="startDate" value="${todayStr()}"></label>
        <p class="muted" style="font-size:.88rem">목표: ${esc(p.goal || "(계획서에 목표를 적어 주세요)")}<br>전략: ${p.strategies.map(sName).join(", ")} · 하루 ${esc(p.minutes)}분</p>
        <button class="btn primary" data-act="startPlanner">7일 실천 시작</button>
      </div>`;
    ensureDays();
    const st = plannerStats(), today = todayStr();
    const goal = Number(p.minutes) || 0;
    const maxM = Math.max(goal, ...pl.days.map(d => Number(d.minutes) || 0), 30);
    const use = {}; pl.days.forEach(d => (d.strategies || []).forEach(id => { use[id] = (use[id] || 0) + 1; }));
    const endDate = addDays(pl.startDate, 6);
    const r = S.reflection;
    const starRow = (key, val) => `<span class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-act="reflStar" data-k="${key}" data-v="${n}" class="${val >= n ? "on" : ""}" aria-label="${n}점">★</button>`).join("")}</span>`;
    return `
      ${head("사후 활동", "7일 플래너 · 성찰일지", `${fmtMD(pl.startDate)} ~ ${fmtMD(endDate)} · 목표: ${esc(p.goal || "-")}`)}
      <div class="grid g4">
        <div class="card stat"><div class="num">${st.recorded}<small style="font-size:1rem">/7</small></div><div class="lb">기록한 날</div></div>
        <div class="card stat"><div class="num">${st.practiced}</div><div class="lb">실천한 날 (완료·일부)</div></div>
        <div class="card stat"><div class="num">${st.minutes}</div><div class="lb">총 공부 시간(분)</div></div>
        <div class="card stat"><div class="num">${st.focus ? st.focus.toFixed(1) : "–"}</div><div class="lb">평균 집중도 (5점)</div></div>
      </div>

      <div class="grid g2">
        <div class="card">
          <h3>하루 공부 시간</h3>
          <div class="daybars">
            ${goal ? `<div class="goal-line" style="bottom:${(goal / maxM) * 100}%"><span>목표 ${goal}분</span></div>` : ""}
            ${pl.days.map(d => { const m = Number(d.minutes) || 0; return `<div class="col"><i class="${d.status}" style="height:${(m / maxM) * 100}%"></i>${m ? `<span style="bottom:calc(${(m / maxM) * 100}% + 2px)">${m}</span>` : ""}</div>`; }).join("")}
          </div>
          <div class="daylabels">${pl.days.map((d, i) => `<span>${fmtMD(addDays(pl.startDate, i)).split(" ")[0]}</span>`).join("")}</div>
        </div>
        <div class="card">
          <h3>전략 사용 횟수</h3>
          <div class="bars">${p.strategies.map(id => `<div class="bar-row"><span>${sName(id)}</span><span class="b"><i style="width:${((use[id] || 0) / 7) * 100}%"></i></span><span class="v">${use[id] || 0}일</span></div>`).join("")}</div>
          <p class="muted" style="font-size:.84rem;margin-top:10px">한 번도 쓰지 않은 전략이 있다면, 왜 그런지 성찰일지에 적어 보세요.</p>
        </div>
      </div>

      <div class="section-title"><h2>하루 기록</h2><span class="muted">매일 공부를 마친 뒤 기록하세요.</span></div>
      <div class="days">
        ${pl.days.map((d, i) => { const ds = addDays(pl.startDate, i);
          const cls = ds === today ? "today" : ds > today ? "future" : "";
          if (ds > today) return `<div class="day future">
            <div class="dh"><b>Day ${i + 1} <small class="muted">${fmtMD(ds)}</small></b><span class="chip gray">🔒 예정</span></div>
            <p class="muted" style="font-size:.88rem;margin:0">그날이 되면 기록할 수 있어요. 매일 그날의 실천을 솔직하게 기록해 주세요.</p></div>`;
          return `<div class="day ${cls}">
            <div class="dh"><b>Day ${i + 1} <small class="muted">${fmtMD(ds)}</small></b>${ds === today ? `<span class="chip accent">오늘</span>` : d.lastAt ? `<small class="muted">기록 ${fmtDT(d.lastAt)}</small>` : ""}</div>
            <div class="seg">${[["done", "완료"], ["partial", "일부"], ["none", "못함"]].map(([v, t]) => `<button data-act="dayStatus" data-i="${i}" data-v="${v}" class="${d.status === v ? "on" : ""}">${t}</button>`).join("")}</div>
            <div class="mini-chips">${p.strategies.map(id => `<button data-act="dayStrat" data-i="${i}" data-id="${id}" class="${(d.strategies || []).includes(id) ? "on" : ""}">${sName(id)}</button>`).join("")}</div>
            <div class="row" style="margin-bottom:8px;font-size:.88rem">
              <span>공부</span><input type="number" min="0" max="600" step="5" style="width:84px" data-type="num" data-rc data-bind="planner.days.${i}.minutes" value="${esc(d.minutes)}"><span>분</span>
              <span class="spacer"></span><span>집중</span><span class="stars">${[1, 2, 3, 4, 5].map(n => `<button data-act="dayFocus" data-i="${i}" data-v="${n}" class="${d.focus >= n ? "on" : ""}" aria-label="집중도 ${n}">★</button>`).join("")}</span>
            </div>
            <textarea data-bind="planner.days.${i}.note" placeholder="무엇을 공부했나요? 전략이 도움이 됐나요? 못 했다면 이유는?">${esc(d.note)}</textarea>
          </div>`; }).join("")}
      </div>

      <div class="section-title"><h2>성찰일지</h2><span class="muted">${st.recorded < 7 ? "7일 기록을 마친 뒤 작성하세요." : "7일 기록 완료! 일주일을 돌아보세요."}</span></div>
      <div class="card">
        <div class="grid g2">
          <label class="field"><span>가장 도움이 된 전략과 그 이유</span><textarea data-bind="reflection.helpful">${esc(r.helpful)}</textarea></label>
          <label class="field"><span>실천하면서 어려웠던 점</span><textarea data-bind="reflection.hard">${esc(r.hard)}</textarea></label>
          <label class="field"><span>나의 학습 스타일에 대해 새로 알게 된 점</span><textarea data-bind="reflection.learned">${esc(r.learned)}</textarea></label>
          <label class="field"><span>다음 주에 바꾸거나 계속할 점</span><textarea data-bind="reflection.next">${esc(r.next)}</textarea></label>
        </div>
        <div class="row" style="gap:24px">
          <div><b style="font-size:.9rem">수업 내용 이해도</b> ${starRow("understand", r.understand)}</div>
          <div><b style="font-size:.9rem">활동 흥미도</b> ${starRow("fun", r.fun)}</div>
        </div>
      </div>

      <div class="row">
        <button class="btn danger small" data-act="resetPlanner">시작일 다시 정하기</button>
        <span class="spacer"></span>
        <button class="btn" data-act="export">기록 파일 내보내기</button>
        <a class="btn primary" href="#/report">제출용 보고서 보기 →</a>
      </div>`;
  };

  ACT.startPlanner = () => {
    const v = $("#startDate").value || todayStr();
    S.planner.startDate = v; ensureDays(); save(); render(); toast("7일 실천을 시작했어요. 화이팅!");
  };
  ACT.resetPlanner = () => {
    if (!confirm("시작일을 다시 정할까요? 지금까지의 하루 기록은 유지돼요.")) return;
    S.planner.startDate = ""; save(); render();
  };
  ACT.dayStatus = el => { const i = Number(el.dataset.i), d = S.planner.days[i]; d.status = d.status === el.dataset.v ? "" : el.dataset.v; stampDay(i); save(); render(); };
  ACT.dayStrat = el => { const i = Number(el.dataset.i), d = S.planner.days[i], a = d.strategies = d.strategies || [], k = a.indexOf(el.dataset.id); if (k >= 0) a.splice(k, 1); else a.push(el.dataset.id); stampDay(i); save(); render(); };
  ACT.dayFocus = el => { const i = Number(el.dataset.i), d = S.planner.days[i], v = Number(el.dataset.v); d.focus = d.focus === v ? 0 : v; stampDay(i); save(); render(); };
  ACT.reflStar = el => { const k = el.dataset.k, v = Number(el.dataset.v); S.reflection[k] = S.reflection[k] === v ? 0 : v; save(); render(); };

  /* =====================================================
     제출용 보고서
     ===================================================== */
  VIEWS.report = function () {
    const res = styleOf(), p = S.plan, pl = S.planner, r = S.reflection, st = plannerStats();
    const best = quizBest(), tp = S.quiz.topic;
    const rows = (pairs) => `<table>${pairs.map(([k, v]) => `<tr><th>${k}</th><td class="pre">${v}</td></tr>`).join("")}</table>`;
    const caseList = CASES.filter(c => S.cases[c.id] && (Object.keys(S.cases[c.id].evidence).length || S.cases[c.id].strategies.some(s => s.id)));
    const l1 = goal1Level(), l2 = goal2Level(), l3 = goal3Level();
    return `
      <div class="row no-print" style="margin-bottom:16px">
        <a class="btn" href="#/planner">← 플래너로</a><span class="spacer"></span>
        <button class="btn" data-act="export">기록 파일 내보내기</button>
        <button class="btn primary" data-act="print">인쇄 / PDF로 저장</button>
      </div>
      <div class="card report">
        <h1 style="font-size:1.4rem">학습 전략 실천 보고서</h1>
        <p class="muted">교육의 이해 · 2-1 학습의 다양한 관점과 전략 &nbsp;|&nbsp; ${esc(S.profile.sid)} ${esc(S.profile.name) || "(이름 미입력)"} &nbsp;|&nbsp; 작성일 ${todayStr()}</p>

        <h2>목표별 자기점검</h2>
        <table>
          <tr><th>목표 1 · 개념 이해</th><td>${levelBadge(l1)} 퀴즈 최고 ${best == null ? "–" : best + "점"} (${S.quiz.history.length}회 응시) · 전략 비교 메모 ${S.compare.text.trim() ? "작성" : "미작성"} <span class="muted">※ 카훗·서술형 평가와 함께 판단하는 참고 자료</span></td></tr>
          <tr><th>목표 2 · 사례 분석</th><td>${levelBadge(l2)} 사례 분석 자기점검 결과</td></tr>
          <tr><th>목표 3 · 계획 실천</th><td>${levelBadge(l3)} 7일 중 ${st.recorded}일 기록, 구체적 기록 ${st.detailed}일 <span class="muted">(상: 7일 모두 구체적으로 기록 / 중: 일부 기록 / 하: 미기록)</span></td></tr>
        </table>

        <h2>1. 학습 스타일 진단</h2>
        ${res ? rows([
          ["진단 결과", DIMENSIONS.map(d => `${d.title}: ${pName(res[d.id].pole)} (${res[d.id].strong ? "뚜렷" : "약간"})`).join("\n")],
          ["평소 공부 습관", `하루 ${esc(S.habits.minutes || "-")} · 집중 ${esc(S.habits.focus || "-")}\n주로 쓰는 방법: ${esc(S.habits.methods.join(", ") || "-")}\n고민: ${esc(S.habits.worry || "-")}`]
        ]) : `<p class="muted">진단 전</p>`}

        <h2>2. 개념 학습</h2>
        ${rows([
          ["퀴즈 주제별 정답률", Object.keys(TOPICS).map(t => `${TOPICS[t]}: ${tp[t] && tp[t].n ? Math.round((tp[t].c / tp[t].n) * 100) + "%" : "-"}`).join(" · ")],
          ["비교한 전략", S.compare.ids.map(sName).join(", ") || "-"],
          ["전략 비교 메모", esc(S.compare.text || "-")]
        ])}

        <h2>3. 모둠 사례 분석</h2>
        ${caseList.length ? caseList.map(c => { const w = S.cases[c.id]; const poles = [...new Set(Object.values(w.evidence).filter(Boolean))];
          return rows([
            [`${c.group} · ${c.student}`, `모둠원: ${esc(w.members || "-")} / 자기점검: ${levelFromChecks(caseChecks(w))}`],
            ["분석한 스타일", poles.map(pName).join(", ") || "-"],
            ["종합 분석", esc(w.summary || "-")],
            ["제시한 전략", w.strategies.filter(s => s.id).map(s => `${sName(s.id)}: ${esc(s.reason)}`).join("\n") || "-"]
          ]); }).join("") : `<p class="muted">작성한 사례 없음</p>`}

        <h2>4. 나의 학습 계획서</h2>
        ${rows([
          ["이번 주 목표", esc(p.goal || "-")],
          ["과목·범위", esc(p.subject || "-")],
          ["스타일 분석·선택 이유", esc(p.styleNote || "-")],
          ["학습 전략", p.strategies.map(id => `${sName(id)}: ${esc(p.how[id] || "")}`).join("\n") || "-"],
          ["시간 계획", `하루 ${esc(p.minutes)}분 · ${esc(p.when || "-")}`],
          ["어려움과 대처", esc(p.obstacle || "-")],
          ["AI 피드백 요약", esc(p.ai.summary || "-")],
          ["받아들인 제안", esc(p.ai.accepted || "-")],
          ["받아들이지 않은 제안", esc(p.ai.rejected || "-")]
        ])}

        <h2>5. 7일 실천 기록</h2>
        ${pl.startDate ? `<table>
          <tr><th style="width:auto">날짜</th><th style="width:auto">실천</th><th style="width:auto">전략</th><th style="width:auto">시간</th><th style="width:auto">집중</th><th style="width:auto">기록</th><th style="width:auto">기록 시각</th></tr>
          ${(pl.days || []).map((d, i) => `<tr><td>${fmtMD(addDays(pl.startDate, i))}</td><td>${{ done: "완료", partial: "일부", none: "못함" }[d.status] || "-"}</td><td>${(d.strategies || []).map(sName).join(", ")}</td><td>${d.minutes ? d.minutes + "분" : "-"}</td><td>${d.focus ? "★".repeat(d.focus) : "-"}</td><td class="pre">${esc(d.note)}</td><td>${fmtDT(d.firstAt)}</td></tr>`).join("")}
        </table><p class="muted">총 ${st.minutes}분 · 실천한 날 ${st.practiced}일 · 평균 집중도 ${st.focus ? st.focus.toFixed(1) : "-"}</p>` : `<p class="muted">플래너 시작 전</p>`}

        <h2>6. 성찰일지</h2>
        ${rows([
          ["가장 도움이 된 전략", esc(r.helpful || "-")],
          ["어려웠던 점", esc(r.hard || "-")],
          ["새로 알게 된 점", esc(r.learned || "-")],
          ["다음 주 계획", esc(r.next || "-")],
          ["수업 이해도 / 흥미도", `${r.understand || "-"} / 5 · ${r.fun || "-"} / 5`]
        ])}
      </div>`;
  };
  ACT.print = () => window.print();

  /* =====================================================
     교사용 대시보드
     ===================================================== */
  function summarize(st) {
    const res = styleOf(st);
    const ps = plannerStats(st);
    return {
      name: st.profile.name || "(이름 없음)", sid: st.profile.sid || "",
      res, best: quizBest(st), tries: st.quiz.history.length,
      l1: goal1Level(st), l2: goal2Level(st), l3: goal3Level(st),
      strategies: st.plan.strategies, ps, refl: st.reflection, plan: st.plan, topic: st.quiz.topic, st
    };
  }

  VIEWS.teacher = function () {
    const data = ui.teacherData.map(summarize);
    const n = data.length;
    return `
      ${head("교사용", "학급 대시보드", "학생들이 구글 클래스룸에 제출한 ‘기록 파일(.json)’을 한꺼번에 올리면 학급 전체의 진단 결과, 개념 이해도, 계획 실천 현황을 볼 수 있어요. 파일은 이 화면에서만 읽고 어디에도 전송·저장되지 않아요.")}
      <div class="grid g2">
        <label class="drop" id="drop"><input type="file" id="tFiles" multiple accept=".json,application/json" hidden>
          <b>학생 기록 파일을 여기로 끌어 놓거나 눌러서 선택</b><br><span class="muted">여러 개 동시 선택 가능</span></label>
        <div class="card" style="margin:0">
          <h3>수업 도구</h3>
          <div class="row">
            <button class="btn" data-act="demoData">예시 데이터로 미리보기</button>
            <button class="btn" data-act="kahootCsv">카훗용 문제 CSV 받기</button>
            ${n ? `<button class="btn" data-act="rosterCsv">명단 CSV 받기</button><button class="btn danger small" data-act="tClear">비우기</button>` : ""}
          </div>
          <p class="muted" style="font-size:.82rem;margin:10px 0 0">카훗 CSV는 카훗 ‘스프레드시트 가져오기’ 템플릿의 열 순서(문제, 보기1~4, 제한 시간, 정답 번호)에 맞춰져 있어요. 템플릿에 붙여넣어 사용하세요.</p>
        </div>
      </div>
      ${n ? teacherBody(data) : `<div class="note" style="margin-top:18px">아직 불러온 파일이 없어요. ‘예시 데이터로 미리보기’를 누르면 대시보드 모양을 확인할 수 있어요.</div>`}`;
  };

  function teacherBody(data) {
    const n = data.length;
    const diagN = data.filter(d => d.res).length;
    const bests = data.filter(d => d.best != null).map(d => d.best);
    const avgBest = bests.length ? Math.round(bests.reduce((a, b) => a + b, 0) / bests.length) : null;
    const avgDays = (data.reduce((s, d) => s + d.ps.recorded, 0) / n).toFixed(1);
    const topic = {}; data.forEach(d => Object.keys(d.topic || {}).forEach(t => { topic[t] = topic[t] || { c: 0, n: 0 }; topic[t].c += d.topic[t].c; topic[t].n += d.topic[t].n; }));
    const sCount = {}; data.forEach(d => d.strategies.forEach(id => { sCount[id] = (sCount[id] || 0) + 1; }));
    const sTop = Object.entries(sCount).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const lvCount = k => ["상", "중", "하"].map(l => data.filter(d => d[k] === l).length);
    const weak = weakTopic(topic);
    return `
      <div class="grid g4" style="margin-top:18px">
        <div class="card stat"><div class="num">${n}</div><div class="lb">불러온 학생</div></div>
        <div class="card stat"><div class="num">${diagN}</div><div class="lb">진단 완료</div></div>
        <div class="card stat"><div class="num">${avgBest == null ? "–" : avgBest}</div><div class="lb">퀴즈 최고점 평균</div></div>
        <div class="card stat"><div class="num">${avgDays}</div><div class="lb">플래너 평균 기록일 / 7</div></div>
      </div>
      <div class="grid g3">
        <div class="card"><h3>학습 스타일 분포</h3>
          ${DIMENSIONS.map(dm => { const a = data.filter(d => d.res && d.res[dm.id].pole === dm.a).length, b = data.filter(d => d.res && d.res[dm.id].pole === dm.b).length, t = a + b || 1;
            return `<div class="split-row"><span class="l">${pName(dm.a)}</span><div class="split-bar"><div style="width:${(a / t) * 100}%;background:var(--accent)">${a || ""}</div><div style="width:${(b / t) * 100}%;background:var(--navy)">${b || ""}</div></div><span>${pName(dm.b)}</span></div>`; }).join("")}
          <p class="muted" style="font-size:.82rem;margin:6px 0 0">모둠 구성이나 사례 배정에 참고하세요.</p>
        </div>
        <div class="card"><h3>주제별 정답률 (학급)</h3>
          <div class="bars">${Object.keys(TOPICS).map(t => { const s = topic[t]; const r = s && s.n ? Math.round((s.c / s.n) * 100) : 0;
            return `<div class="bar-row"><span>${TOPICS[t]}</span><span class="b"><i style="width:${r}%;background:${t === weak ? "var(--accent)" : "var(--navy)"}"></i></span><span class="v">${s && s.n ? r + "%" : "–"}</span></div>`; }).join("")}</div>
          ${weak ? `<div class="note warn" style="margin:12px 0 0">‘${TOPICS[weak]}’ 보충 설명이 필요해 보여요.</div>` : ""}
        </div>
        <div class="card"><h3>목표별 성취 수준</h3>
          ${[["목표 1 (퀴즈)", "l1"], ["목표 2 (사례)", "l2"], ["목표 3 (실천)", "l3"]].map(([t, k]) => { const c = lvCount(k), tt = c[0] + c[1] + c[2] || 1;
            return `<div style="margin-bottom:10px;font-size:.86rem"><b>${t}</b><div class="split-bar" style="margin-top:4px"><div style="width:${(c[0] / tt) * 100}%;background:var(--green)">${c[0] ? "상 " + c[0] : ""}</div><div style="width:${(c[1] / tt) * 100}%;background:var(--amber)">${c[1] ? "중 " + c[1] : ""}</div><div style="width:${(c[2] / tt) * 100}%;background:var(--red)">${c[2] ? "하 " + c[2] : ""}</div></div></div>`; }).join("")}
          <h3 style="margin-top:14px">많이 고른 전략</h3>
          <div class="bars">${sTop.map(([id, c]) => `<div class="bar-row"><span>${sName(id)}</span><span class="b"><i style="width:${(c / n) * 100}%"></i></span><span class="v">${c}명</span></div>`).join("") || `<span class="muted">-</span>`}</div>
        </div>
      </div>
      <div class="card"><h3>학생별 현황 <small class="muted">이름을 누르면 계획·성찰 내용이 펼쳐져요</small></h3>
        <div class="table-wrap"><table class="roster">
          <thead><tr><th>학번</th><th>이름</th><th>뚜렷한 스타일</th><th>퀴즈(최고/횟수)</th><th>목표1</th><th>목표2</th><th>선택 전략</th><th>기록일</th><th>총 시간</th><th>목표3</th><th>이해/흥미</th></tr></thead>
          <tbody>${data.map((d, i) => `
            <tr><td>${esc(d.sid)}</td><td><a href="#" data-act="tOpen" data-i="${i}">${esc(d.name)}</a></td>
              <td>${d.res ? DIMENSIONS.filter(dm => d.res[dm.id].strong).map(dm => pName(d.res[dm.id].pole)).join(", ") || "뚜렷한 경향 없음" : "<span class='muted'>미진단</span>"}</td>
              <td>${d.best == null ? "–" : d.best + "점"} / ${d.tries}회</td><td>${levelBadge(d.l1)}</td><td>${levelBadge(d.l2)}</td>
              <td>${d.strategies.map(sName).join(", ") || "–"}</td><td>${d.ps.recorded}/7</td><td>${d.ps.minutes}분</td><td>${levelBadge(d.l3)}</td>
              <td>${d.refl.understand || "–"} / ${d.refl.fun || "–"}</td></tr>
            ${ui.teacherOpen[i] ? `<tr><td colspan="11" style="background:#faf9f6">
              <div class="grid g2" style="font-size:.86rem">
                <div><b>목표</b> ${esc(d.plan.goal || "-")}<br><b>스타일 분석</b> ${esc(d.plan.styleNote || "-")}<br><b>AI 제안 수용/거부</b> ${esc(d.plan.ai.accepted || "-")} / ${esc(d.plan.ai.rejected || "-")}</div>
                <div><b>도움 된 전략</b> ${esc(d.refl.helpful || "-")}<br><b>어려웠던 점</b> ${esc(d.refl.hard || "-")}<br><b>다음 주</b> ${esc(d.refl.next || "-")}</div>
              </div>
              <div style="margin-top:8px;font-size:.84rem"><b>하루 기록</b> ${(d.st.planner.days || []).map((x, k) => `D${k + 1}:${{ done: "✓", partial: "△", none: "✕" }[x && x.status] || "·"}`).join(" ")}</div>
              <div style="margin-top:8px"><b style="font-size:.86rem">개별 피드백 제안</b> ${feedbackFor(d)}</div>
            </td></tr>` : ""}`).join("")}
          </tbody></table></div>
      </div>`;
  }

  function feedbackFor(d) {
    const out = [];
    if (d.l1 === "하") out.push("개념 카드 복습 후 오답 다시 풀기 안내");
    if (d.l1 === "상" && d.l3 !== "하") out.push("교과서 밖 학습 전략 탐색 심화 과제 제공");
    if (d.strategies.length && d.ps.recorded < 4) out.push("실천 점검 – 계획 양이 많은지 함께 조정");
    if (d.ps.recorded >= 4 && d.ps.detailed < d.ps.recorded) out.push("기록을 더 구체적으로(무엇을·어떻게) 쓰도록 안내");
    if (d.plan.strategies.length && !d.plan.ai.accepted && !d.plan.ai.rejected) out.push("AI 피드백 검토 내용 미작성");
    return out.length ? out.map(t => `<span class="chip gray" style="margin:2px">${t}</span>`).join("") : `<span class="muted">특이사항 없음</span>`;
  }

  LIVE.teacher = function () {
    const inp = $("#tFiles"), drop = $("#drop");
    if (!inp || inp._bound) return;
    inp._bound = true;
    const readFiles = files => {
      const list = Array.from(files); let ok = 0, bad = 0, left = list.length;
      if (!left) return;
      list.forEach(f => {
        const rd = new FileReader();
        rd.onload = () => {
          try { const o = JSON.parse(rd.result); if (o.app !== APP_ID || !o.data) throw 0; ui.teacherData.push(merge(blankState(), o.data)); ok++; }
          catch (e) { bad++; }
          if (--left === 0) { render(); toast(`${ok}명 불러옴${bad ? ` · ${bad}개 파일은 형식이 달라 제외` : ""}`); }
        };
        rd.readAsText(f);
      });
    };
    inp.addEventListener("change", () => readFiles(inp.files));
    ["dragover", "dragenter"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.add("over"); }));
    ["dragleave", "drop"].forEach(t => drop.addEventListener(t, e => { e.preventDefault(); drop.classList.remove("over"); }));
    drop.addEventListener("drop", e => readFiles(e.dataTransfer.files));
  };

  ACT.tOpen = el => { const i = el.dataset.i; ui.teacherOpen[i] = !ui.teacherOpen[i]; render(); };
  ACT.tClear = () => { ui.teacherData = []; ui.teacherOpen = {}; render(); };

  ACT.demoData = () => {
    const names = ["김하늘", "이도윤", "박서연", "최지우", "정민준", "강예린", "윤시우", "한지아", "오태윤", "서유나"];
    const ids = Object.keys(STRATEGIES);
    const start = addDays(todayStr(), -7);
    ui.teacherData = names.map((nm, k) => {
      const st = blankState();
      st.profile = { name: nm + " (예시)", sid: "103" + pad(k + 1) };
      DIAGNOSIS.forEach((q, i) => { st.diagnosis.answers[i] = Math.random() < 0.5 ? "a" : "b"; });
      st.diagnosis.done = k !== 9; st.diagnosis.date = new Date().toISOString();
      const tries = 1 + Math.floor(Math.random() * 3);
      for (let t = 0; t < tries; t++) { const sc = 4 + Math.floor(Math.random() * 7); st.quiz.history.push({ date: new Date().toISOString(), score: sc, total: 10, mode: "mix" }); }
      Object.keys(TOPICS).forEach(t => { const nn = 4 + Math.floor(Math.random() * 6); st.quiz.topic[t] = { n: nn, c: Math.round(nn * (t === "cog" ? 0.45 + Math.random() * 0.25 : 0.6 + Math.random() * 0.4)) }; });
      const c = CASES[k % 4];
      st.cases[c.id] = { members: "", evidence: { 1: c.sentences[1].p, 3: c.sentences[3].p || "" }, summary: k % 3 ? "사례 속 학생은 단서 문장으로 볼 때 두 가지 유형의 특징이 뚜렷하다." : "", strategies: [{ id: ids[k % ids.length], reason: "학생의 약점을 보완하고 강점을 살릴 수 있기 때문이다." }, { id: ids[(k + 3) % ids.length], reason: k % 2 ? "매일 실천하기 쉽다." : "" }], practical: k % 2 === 0, revealed: true };
      st.plan.goal = "통합사회 1단원 개념을 백지에 설명할 수 있게 하기";
      st.plan.strategies = [ids[k % ids.length], ids[(k + 5) % ids.length], "retrieval"].filter((v, i, a) => a.indexOf(v) === i).slice(0, 2 + (k % 2));
      st.plan.styleNote = "진단 결과와 평소 경험을 바탕으로 전략을 골랐다.";
      st.plan.ai.accepted = k % 3 ? "하루 공부 시간을 현실적으로 줄였다." : "";
      st.planner.startDate = start;
      const done = [7, 7, 5, 3, 7, 6, 2, 7, 4, 0][k];
      for (let i = 0; i < 7; i++) st.planner.days[i] = i < done ? { status: Math.random() < 0.8 ? "done" : "partial", strategies: st.plan.strategies.slice(0, 1 + (i % 2)), minutes: 30 + Math.floor(Math.random() * 7) * 10, focus: 2 + Math.floor(Math.random() * 4), note: k % 4 === 3 ? "함" : "교과서 정리 후 백지 복습을 했는데 생각보다 기억이 잘 났다.", firstAt: new Date().toISOString(), lastAt: new Date().toISOString() } : { status: "", strategies: [], minutes: "", focus: 0, note: "", firstAt: "", lastAt: "" };
      if (done === 7) st.reflection = { helpful: "백지 복습이 가장 도움이 됐다.", hard: "주말에 계획을 지키기 어려웠다.", learned: "나는 혼자보다 친구와 할 때 집중이 잘 된다.", next: "주말 계획을 줄이겠다.", understand: 3 + (k % 3), fun: 3 + ((k + 1) % 3) };
      return st;
    });
    ui.teacherOpen = {}; render(); toast("예시 데이터 10명을 불러왔어요.");
  };

  function csvCell(v) { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }

  ACT.rosterCsv = () => {
    const head = ["학번", "이름", "진단결과", "퀴즈최고", "응시횟수", "목표1", "목표2", "선택전략", "기록일", "총시간(분)", "목표3", "이해도", "흥미도", "주간목표", "도움된전략", "어려웠던점"];
    const lines = ui.teacherData.map(summarize).map(d => [d.sid, d.name, styleSummaryText(d.res), d.best == null ? "" : d.best, d.tries, d.l1, d.l2, d.strategies.map(sName).join("/"), d.ps.recorded, d.ps.minutes, d.l3, d.refl.understand || "", d.refl.fun || "", d.plan.goal, d.refl.helpful, d.refl.hard].map(csvCell).join(","));
    download(`학급현황_${todayStr()}.csv`, "﻿" + [head.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
  };

  ACT.kahootCsv = () => {
    const head = ["Question - max 120 characters", "Answer 1 - max 75 characters", "Answer 2 - max 75 characters", "Answer 3 - max 75 characters", "Answer 4 - max 75 characters", "Time limit (sec)", "Correct answer(s)"];
    const lines = QUIZ.map(q => {
      const order = shuffle([0, 1, 2, 3]);
      return [q.q, ...order.map(i => q.o[i]), 20, order.indexOf(q.a) + 1].map(csvCell).join(",");
    });
    download(`카훗문제_학습의관점과전략.csv`, "﻿" + [head.join(","), ...lines].join("\r\n"), "text/csv;charset=utf-8");
    toast("카훗용 CSV를 받았어요.");
  };

  /* ---------------- 시작 ---------------- */
  render();
})();
