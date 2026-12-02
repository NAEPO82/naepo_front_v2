/* 업무보고서(발주서 화면 하단) — 작성·저장·목록·인쇄. 서버: /api/work-reports */
(function () {
  "use strict";
  var API = (window.NAEPO && window.NAEPO.config.apiBase) || "";
  var DRAFT_KEY = "naepo_work_report_draft_v1";
  var $ = function (id) { return document.getElementById(id); };
  var state = { current: null, list: [], loaded: false, dirty: false, defaults: null };

  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    var token = window.NAEPO.getToken();
    if (token) headers.Authorization = "Bearer " + token;
    var res = await window.NAEPO.http(API + path, Object.assign({}, opts, { headers: headers }));
    var data = await res.json().catch(function () { return null; });
    if (!res.ok) { var err = new Error((data && data.error) || "서버 오류 (" + res.status + ")"); err.status = res.status; err.data = data; throw err; }
    return data;
  }
  function todayKst() { return new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); }
  function toast(text, ok) {
    var box = $("msg"); if (!box) return;
    box.className = "msg show " + (ok === false ? "err" : "ok");
    var icon = document.createElement("i"); icon.className = ok === false ? "fa-solid fa-circle-exclamation" : "fa-solid fa-circle-check";
    box.replaceChildren(icon, document.createTextNode(" " + text));
    clearTimeout(toast.t); toast.t = setTimeout(function () { box.classList.remove("show"); }, 4000);
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var wrap = document.createElement("div");
      wrap.className = "qt-modal"; wrap.setAttribute("role", "dialog"); wrap.setAttribute("aria-modal", "true");
      wrap.innerHTML = '<div class="qt-modal-box"><h4></h4><p></p><div class="qt-modal-btns"><button type="button" class="qt-btn qt-btn-ghost" data-v="0">취소</button><button type="button" class="qt-btn ' + (danger ? "qt-btn-danger" : "qt-btn-primary") + '" data-v="1"></button></div></div>';
      wrap.querySelector("h4").textContent = title; wrap.querySelector("p").textContent = text;
      wrap.querySelector('[data-v="1"]').textContent = okLabel || "확인";
      document.body.appendChild(wrap);
      var done = function (v) { wrap.remove(); document.removeEventListener("keydown", onKey, true); resolve(v); };
      var onKey = function (e) { if (e.key === "Escape") { e.stopPropagation(); done(false); } };
      document.addEventListener("keydown", onKey, true);
      wrap.addEventListener("click", function (e) { var b = e.target.closest("[data-v]"); if (b) done(b.getAttribute("data-v") === "1"); else if (e.target === wrap) done(false); });
      wrap.querySelector('[data-v="1"]').focus();
    });
  }
  var DEFAULT_AP = [{ title: "담 당", name: "" }, { title: "과장", name: "" }, { title: "전무", name: "" }, { title: "대표", name: "" }];
  function blank() {
    return { id: "", reportDate: todayKst(), title: "", author: "", content: "", suggestion: "", approvers: JSON.parse(JSON.stringify(state.defaults || DEFAULT_AP)) };
  }

  // ------------------------------------------------ 화면 <-> 데이터
  function fill(r) {
    state.current = r;
    $("wr-date").value = r.reportDate || "";
    $("wr-author").value = r.author || "";
    $("wr-title").value = r.title || "";
    $("wr-content").value = r.content || "";
    $("wr-suggestion").value = r.suggestion || "";
    document.querySelectorAll("#wr-approvers input[data-ap]").forEach(function (inp) {
      var a = (r.approvers || DEFAULT_AP)[+inp.getAttribute("data-ap")] || {};
      inp.value = a[inp.getAttribute("data-k")] || "";
    });
    state.dirty = false;
    renderStatus(); renderPreview();
  }
  function read() {
    var r = state.current || blank();
    r.reportDate = $("wr-date").value || todayKst();
    r.author = $("wr-author").value.trim();
    r.title = $("wr-title").value.trim();
    r.content = $("wr-content").value;
    r.suggestion = $("wr-suggestion").value;
    var ap = [0, 1, 2, 3].map(function () { return { title: "", name: "" }; });
    document.querySelectorAll("#wr-approvers input[data-ap]").forEach(function (inp) { ap[+inp.getAttribute("data-ap")][inp.getAttribute("data-k")] = inp.value.trim(); });
    r.approvers = ap;
    return r;
  }
  function renderStatus(extra) {
    var el = $("wr-status"); if (!el || !state.current) return;
    var base = state.current.id ? "저장된 보고서 · " + (state.current.reportDate || "") : "새 보고서";
    el.textContent = extra || (state.dirty ? base + " · 저장 안 됨" : base);
    el.classList.toggle("wr-dirty", !!state.dirty);
  }
  var previewTimer = null;
  function previewApi() { var f = $("wr-preview"); try { return f && f.contentWindow && f.contentWindow.NaepoWorkReportPrint; } catch (_) { return null; } }
  function fitPreview() {
    var vp = $("wr-preview-viewport"), frame = $("wr-preview"); if (!vp || !frame) return;
    var pageW = 793.7, pageH = 1122.5, scale = Math.min(1, (vp.clientWidth - 2) / pageW);
    frame.style.width = Math.ceil(pageW) + "px"; frame.style.height = Math.ceil(pageH) + "px";
    frame.style.transform = "scale(" + scale + ")"; vp.style.height = Math.ceil(pageH * scale) + "px";
  }
  function renderPreview() {
    if (!state.current) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () { var p = previewApi(); if (!p) return; p.render(read()); fitPreview(); }, 120);
  }
  function markDirty() {
    state.dirty = true; renderStatus(); renderPreview();
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(read())); } catch (_) {}
  }

  // ------------------------------------------------ 서버
  async function loadList() {
    try {
      var rows = await api("/api/work-reports");
      state.list = Array.isArray(rows) ? rows : (rows && rows.items) || [];
      renderList();
    } catch (e) { toast("업무보고서 목록을 불러오지 못했습니다: " + e.message, false); }
  }
  async function ensureLoaded() {
    if (state.loaded) return;
    state.loaded = true;
    try { var d = await api("/api/work-reports/defaults"); if (d && Array.isArray(d.approvers)) state.defaults = d.approvers; } catch (_) {}
    var draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (_) {}
    fill(draft && (draft.content || draft.title || draft.suggestion) ? draft : blank());
    if (draft && (draft.content || draft.title || draft.suggestion)) { state.dirty = true; renderStatus("임시저장된 작성 중 내용을 불러왔습니다"); }
    loadList();
  }
  async function save() {
    var r = read();
    if (!r.title && !r.content) { toast("업무명이나 보고 내용을 입력해 주세요.", false); $("wr-title").focus(); return; }
    var btn = $("wr-save"); btn.disabled = true;
    try {
      var saved;
      if (r.id) saved = await api("/api/work-reports/" + encodeURIComponent(r.id), { method: "PUT", body: JSON.stringify(r), headers: { "X-Base-Updated-At": r.updatedAt || "" } });
      else saved = await api("/api/work-reports", { method: "POST", body: JSON.stringify(r) });
      state.defaults = saved.approvers;
      fill(saved);
      try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
      toast("업무보고서를 저장했습니다.");
      loadList();
    } catch (e) {
      if (e.status === 409) {
        var ok = await confirmBox("다른 곳에서 먼저 수정했습니다", "다른 PC에서 이 보고서를 먼저 수정했습니다. 최신 내용을 불러올까요? (지금 화면의 수정 내용은 사라집니다)", "최신 내용 불러오기");
        if (ok && e.data && e.data.current) fill(e.data.current);
      } else toast("저장하지 못했습니다: " + e.message, false);
    } finally { btn.disabled = false; }
  }
  function printReport() {
    var data = read();
    var frame = $("wr-print-frame"); if (frame) frame.remove();
    frame = document.createElement("iframe");
    frame.id = "wr-print-frame"; frame.title = "업무보고서 인쇄"; frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    frame.src = "work-report-print.html?v=v81";
    frame.onload = function () {
      try { frame.contentWindow.NaepoWorkReportPrint.renderAndPrint(data); }
      catch (e) { window.NaepoWorkReportPrintData = data; window.open("work-report-print.html?v=v81", "_blank"); }
    };
    document.body.appendChild(frame);
  }
  async function startNew() {
    if (state.dirty && !(await confirmBox("작성 중인 내용이 있습니다", "저장하지 않은 내용은 사라집니다. 새로 작성할까요?", "새로 작성"))) return;
    try { localStorage.removeItem(DRAFT_KEY); } catch (_) {}
    fill(blank()); $("wr-title").focus();
  }
  async function openReport(id, copy) {
    if (state.dirty && !(await confirmBox("작성 중인 내용이 있습니다", "저장하지 않은 내용은 사라집니다. 계속할까요?", "계속"))) return;
    var r = state.list.find(function (x) { return String(x.id) === String(id); });
    if (!r) return;
    r = JSON.parse(JSON.stringify(r));
    if (copy) { r.id = ""; r.reportDate = todayKst(); delete r.updatedAt; delete r.createdAt; }
    fill(r);
    if (copy) { state.dirty = true; renderStatus("복사본 — 저장하면 새 보고서로 저장됩니다"); }
    $("wr-section").scrollIntoView({ behavior: "smooth", block: "start" });
  }
  async function removeReport(id) {
    var r = state.list.find(function (x) { return String(x.id) === String(id); }); if (!r) return;
    if (!(await confirmBox("업무보고서 삭제", "\"" + (r.title || r.reportDate) + "\" 보고서를 삭제할까요? (관리자 복구함에서 되살릴 수 있습니다)", "삭제", true))) return;
    try {
      await api("/api/work-reports/" + encodeURIComponent(id), { method: "DELETE" });
      if (state.current && state.current.id === id) fill(blank());
      toast("삭제했습니다."); loadList();
    } catch (e) { toast("삭제하지 못했습니다: " + e.message, false); }
  }

  // ------------------------------------------------ 목록
  function renderList() {
    var body = $("wr-list-body"); if (!body) return;
    var q = ($("wr-search").value || "").trim().toLowerCase();
    var rows = state.list.filter(function (r) { return !q || [r.reportDate, r.title, r.author, r.content, r.suggestion].join(" ").toLowerCase().indexOf(q) >= 0; });
    $("wr-count").textContent = String(state.list.length);
    body.replaceChildren();
    if (!rows.length) {
      var tr0 = document.createElement("tr"); var td0 = document.createElement("td"); td0.colSpan = 4; td0.className = "wr-empty";
      td0.textContent = state.list.length ? "검색 결과가 없습니다." : "저장된 업무보고서가 없습니다."; tr0.appendChild(td0); body.appendChild(tr0); return;
    }
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      [r.reportDate || "", r.title || "(업무명 없음)", r.author || ""].forEach(function (v) { var td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      var act = document.createElement("td"); act.className = "wr-row-actions";
      [["open", "열기"], ["copy", "복사"], ["print", "인쇄"], ["del", "삭제"]].forEach(function (b) {
        var btn = document.createElement("button"); btn.type = "button"; btn.className = "btn btn-o btn-sm" + (b[0] === "del" ? " wr-del" : "");
        btn.setAttribute("data-act", b[0]); btn.setAttribute("data-id", r.id); btn.textContent = b[1]; act.appendChild(btn);
      });
      tr.appendChild(act); body.appendChild(tr);
    });
  }

  // ------------------------------------------------ 연결
  function bind() {
    if (!$("wr-section")) return;
    ["wr-date", "wr-author", "wr-title", "wr-content", "wr-suggestion"].forEach(function (id) { $(id).addEventListener("input", markDirty); });
    $("wr-approvers").addEventListener("input", markDirty);
    $("wr-save").addEventListener("click", save);
    $("wr-print").addEventListener("click", printReport);
    $("wr-new").addEventListener("click", startNew);
    $("wr-search").addEventListener("input", renderList);
    $("wr-preview").addEventListener("load", renderPreview);
    window.addEventListener("resize", function () { if (state.current) fitPreview(); });
    $("wr-list-body").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-act]"); if (!b) return;
      var id = b.getAttribute("data-id"), act = b.getAttribute("data-act");
      if (act === "open") openReport(id, false);
      else if (act === "copy") openReport(id, true);
      else if (act === "del") removeReport(id);
      else if (act === "print") { var r = state.list.find(function (x) { return String(x.id) === String(id); }); if (r) { var keep = state.current; var keepDirty = state.dirty; fill(JSON.parse(JSON.stringify(r))); printReport(); if (keepDirty) { fill(keep); state.dirty = true; renderStatus(); } } }
    });
    // 왼쪽 메뉴 "업무보고서": 발주서 화면을 열고 맨 아래 업무보고서로 이동
    var menuBtn = $("tab-workreport");
    if (menuBtn) {
      menuBtn.addEventListener("click", function () {
        var orderTab = $("tab-order");
        if (orderTab) orderTab.click();
        setTimeout(function () {
          if (orderTab) orderTab.classList.remove("on");
          menuBtn.classList.add("on");
          ensureLoaded();
          var go = function () { var el = $("wr-section"); var top = el.getBoundingClientRect().top + window.pageYOffset - 76; window.scrollTo(0, Math.max(0, top)); };
          go(); setTimeout(go, 350);
          if (location.hash !== "#workreport") history.replaceState({ tab: "order" }, "", "#workreport");
        }, 60);
      });
      document.querySelectorAll("nav .tab").forEach(function (t) {
        if (t !== menuBtn) t.addEventListener("click", function () { menuBtn.classList.remove("on"); });
      });
      if (location.hash === "#workreport") setTimeout(function () { if (window.NAEPO.getToken()) menuBtn.click(); }, 800);
    }
    // 발주서 화면이 보일 때 처음 한 번 불러오기
    var page = $("page-order");
    var check = function () { if (page && page.style.display !== "none" && window.NAEPO.getToken()) { ensureLoaded(); if (state.current) fitPreview(); } };
    if (page) new MutationObserver(check).observe(page, { attributes: true, attributeFilter: ["style", "class"] });
    check();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind); else bind();
})();
