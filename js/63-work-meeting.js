/* 업무회의(일일정산서 아래 메뉴) — 직원별 작성·저장·목록·인쇄. 서버: /api/work-meetings */
(function () {
  "use strict";
  var API = (window.NAEPO && window.NAEPO.config.apiBase) || "";
  var DRAFT_KEY = "naepo_work_meeting_draft_v1";
  var PRINT_PAGE = "work-meeting-print.html?v=v83";
  var MAX_MEMBERS = 8;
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
  function clone(v) { return JSON.parse(JSON.stringify(v)); }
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
  function emptyMember(m) { return { name: (m && m.name) || "", title: (m && m.title) || "", content: "", note: "" }; }
  function blank() {
    var base = state.defaults && state.defaults.length ? state.defaults : [{}, {}, {}, {}];
    return { id: "", meetingDate: todayKst(), members: base.map(emptyMember), memo: "" };
  }
  function hasText(r) { return !!r && (!!(r.memo || "").trim() || (r.members || []).some(function (m) { return (m.content || "").trim() || (m.note || "").trim(); })); }

  // ------------------------------------------------ 화면 <-> 데이터
  function field(tag, key, value, label, max, placeholder) {
    var el = document.createElement(tag);
    if (tag === "input") el.type = "text"; else el.rows = 4;
    el.className = "wm-" + key; el.setAttribute("data-k", key); el.setAttribute("aria-label", label);
    el.maxLength = max; el.placeholder = placeholder; el.autocomplete = "off"; el.value = value || "";
    return el;
  }
  function renderMembers(members) {
    $("wm-members").replaceChildren.apply($("wm-members"), members.map(function (m, i) {
      var box = document.createElement("div"); box.className = "wm-member";
      var head = document.createElement("div"); head.className = "wm-member-head";
      var who = m.name || (i + 1) + "번째 직원";
      var del = document.createElement("button"); del.type = "button"; del.className = "btn btn-o btn-sm wr-del wm-remove"; del.textContent = "빼기";
      del.setAttribute("aria-label", who + " 빼기"); del.disabled = members.length < 2;
      head.append(field("input", "name", m.name, "이름", 20, "이름"), field("input", "title", m.title, "직함", 20, "직함"), del);
      var body = document.createElement("div"); body.className = "wm-member-body";
      body.append(field("textarea", "content", m.content, who + " 내용", 20000, "내용"), field("textarea", "note", m.note, who + " 비고", 2000, "비고"));
      box.append(head, body);
      return box;
    }));
    $("wm-add").disabled = members.length >= MAX_MEMBERS;
  }
  function fill(r) {
    state.current = r;
    $("wm-date").value = r.meetingDate || "";
    $("wm-memo").value = r.memo || "";
    renderMembers(r.members || []);
    state.dirty = false;
    renderStatus(); renderPreview();
  }
  function read() {
    var r = Object.assign({}, state.current || blank());
    r.meetingDate = $("wm-date").value || todayKst();
    r.memo = $("wm-memo").value;
    r.members = Array.prototype.map.call(document.querySelectorAll("#wm-members .wm-member"), function (box) {
      var get = function (k) { return box.querySelector('[data-k="' + k + '"]').value; };
      return { name: get("name").trim(), title: get("title").trim(), content: get("content"), note: get("note") };
    });
    return r;
  }
  function renderStatus(extra) {
    var el = $("wm-status"); if (!el || !state.current) return;
    var base = state.current.id ? "저장된 회의 · " + (state.current.meetingDate || "") : "새 회의";
    el.textContent = extra || (state.dirty ? base + " · 저장 안 됨" : base);
    el.classList.toggle("wr-dirty", !!state.dirty);
  }
  var previewTimer = null;
  function previewApi() { var f = $("wm-preview"); try { return f && f.contentWindow && f.contentWindow.NaepoWorkMeetingPrint; } catch (_) { return null; } }
  function fitPreview() {
    var vp = $("wm-preview-viewport"), frame = $("wm-preview"); if (!vp || !frame || !vp.clientWidth) return;
    var pageW = 793.7, pageH = 1122.5, scale = Math.min(1, (vp.clientWidth - 2) / pageW);
    frame.style.width = Math.ceil(pageW) + "px"; frame.style.height = Math.ceil(pageH) + "px";
    frame.style.transform = "scale(" + scale + ")"; vp.style.height = Math.ceil(pageH * scale) + "px";
  }
  function renderPreview() {
    if (!state.current) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      var p = previewApi(), vp = $("wm-preview-viewport");
      if (!p || !vp || !vp.clientWidth) return; // 화면이 숨겨져 있으면 높이를 잴 수 없으므로 열릴 때 다시 그린다
      fitPreview();
      $("wm-overflow").hidden = p.render(read()) !== false;
    }, 120);
  }
  function markDirty() {
    state.dirty = true; renderStatus(); renderPreview();
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify(read())); } catch (_) {}
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (_) {} }

  // ------------------------------------------------ 서버
  async function loadList() {
    try {
      var rows = await api("/api/work-meetings");
      state.list = Array.isArray(rows) ? rows : (rows && rows.items) || [];
      renderList();
    } catch (e) { toast("업무회의 목록을 불러오지 못했습니다: " + e.message, false); }
  }
  async function ensureLoaded() {
    if (state.loaded) return;
    state.loaded = true;
    try { var d = await api("/api/work-meetings/defaults"); if (d && Array.isArray(d.members)) state.defaults = d.members; } catch (_) {}
    var draft = null;
    try { draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (_) {}
    if (hasText(draft)) { fill(draft); state.dirty = true; renderStatus("임시저장된 작성 중 내용을 불러왔습니다"); }
    else fill(blank());
    loadList();
  }
  async function save() {
    var r = read();
    if (!hasText(r)) { toast("회의 내용을 입력해 주세요.", false); var first = document.querySelector("#wm-members .wm-content"); if (first) first.focus(); return; }
    var btn = $("wm-save"); btn.disabled = true;
    var sent = JSON.stringify(r);
    try {
      var saved;
      if (r.id) saved = await api("/api/work-meetings/" + encodeURIComponent(r.id), { method: "PUT", body: sent, headers: { "X-Base-Updated-At": r.updatedAt || "" } });
      else saved = await api("/api/work-meetings", { method: "POST", body: sent });
      state.defaults = saved.members.map(function (m) { return { name: m.name, title: m.title }; });
      if (JSON.stringify(read()) === sent) { fill(saved); clearDraft(); }
      else { state.current = saved; markDirty(); } // 저장하는 동안 더 적은 내용은 지우지 않는다
      toast("업무회의를 저장했습니다.");
      loadList();
    } catch (e) {
      if (e.status === 409) {
        var ok = await confirmBox("다른 곳에서 먼저 수정했습니다", "다른 PC에서 이 회의를 먼저 수정했습니다. 최신 내용을 불러올까요? (지금 화면의 수정 내용은 사라집니다)", "최신 내용 불러오기");
        if (ok && e.data && e.data.current) { fill(e.data.current); clearDraft(); loadList(); }
      } else toast("저장하지 못했습니다: " + e.message, false);
    } finally { btn.disabled = false; }
  }
  function printMeeting(data) {
    var frame = $("wm-print-frame"); if (frame) frame.remove();
    frame = document.createElement("iframe");
    frame.id = "wm-print-frame"; frame.title = "업무회의 인쇄"; frame.setAttribute("aria-hidden", "true");
    // 화면 밖에 A4 크기로 띄워야 칸 높이를 정확히 잴 수 있다
    frame.style.cssText = "position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0;";
    frame.src = PRINT_PAGE;
    frame.onload = function () {
      frame.contentWindow.addEventListener("afterprint", function () { setTimeout(function () { frame.remove(); }, 0); });
      try { frame.contentWindow.NaepoWorkMeetingPrint.renderAndPrint(data); }
      catch (e) { window.NaepoWorkMeetingPrintData = data; window.open(PRINT_PAGE, "_blank"); }
    };
    document.body.appendChild(frame);
  }
  async function okToLeave(okLabel) {
    return !state.dirty || confirmBox("작성 중인 내용이 있습니다", "저장하지 않은 내용은 사라집니다. 계속할까요?", okLabel);
  }
  async function startNew() {
    if (!(await okToLeave("새로 작성"))) return;
    clearDraft(); fill(blank());
    var first = document.querySelector("#wm-members .wm-content"); if (first) first.focus();
  }
  function find(id) { return state.list.find(function (x) { return String(x.id) === String(id); }); }
  async function openMeeting(id, copy) {
    var r = find(id);
    if (!r || !(await okToLeave("계속"))) return;
    r = clone(r); clearDraft();
    if (copy) { r.id = ""; r.meetingDate = todayKst(); delete r.updatedAt; delete r.createdAt; }
    fill(r);
    if (copy) { state.dirty = true; renderStatus("복사본 — 저장하면 새 회의로 저장됩니다"); }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function removeMeeting(id) {
    var r = find(id); if (!r) return;
    if (!(await confirmBox("업무회의 삭제", r.meetingDate + " 회의를 삭제할까요? (관리자 복구함에서 되살릴 수 있습니다)", "삭제", true))) return;
    try {
      await api("/api/work-meetings/" + encodeURIComponent(id), { method: "DELETE" });
      if (state.current && state.current.id === id) { clearDraft(); fill(blank()); }
      toast("삭제했습니다."); loadList();
    } catch (e) { toast("삭제하지 못했습니다: " + e.message, false); }
  }
  async function removeMember(index) {
    var r = read(), m = r.members[index];
    if (!m || r.members.length < 2) return;
    if ((m.content.trim() || m.note.trim()) && !(await confirmBox("직원 빼기", (m.name || "이 직원") + " 칸에 적은 내용도 같이 지워집니다. 뺄까요?", "빼기", true))) return;
    r = read(); r.members.splice(index, 1);
    renderMembers(r.members); markDirty();
  }
  function addMember() {
    var r = read(); if (r.members.length >= MAX_MEMBERS) return;
    r.members.push(emptyMember()); renderMembers(r.members); markDirty();
    document.querySelector("#wm-members .wm-member:last-child .wm-name").focus();
  }

  // ------------------------------------------------ 목록
  function summary(r) {
    var parts = (r.members || []).filter(function (m) { return (m.content || "").trim(); }).map(function (m) { return (m.name || "직원") + ": " + m.content.trim().replace(/\s+/g, " "); });
    if ((r.memo || "").trim()) parts.push(r.memo.trim().replace(/\s+/g, " "));
    var s = parts.join(" / ");
    return s.length > 110 ? s.slice(0, 110) + "…" : s;
  }
  function renderList() {
    var body = $("wm-list-body"); if (!body) return;
    var q = ($("wm-search").value || "").trim().toLowerCase();
    var rows = state.list.filter(function (r) {
      return !q || [r.meetingDate, r.memo].concat((r.members || []).map(function (m) { return [m.name, m.title, m.content, m.note].join(" "); })).join(" ").toLowerCase().indexOf(q) >= 0;
    });
    $("wm-count").textContent = String(state.list.length);
    body.replaceChildren();
    if (!rows.length) {
      var tr0 = document.createElement("tr"), td0 = document.createElement("td"); td0.colSpan = 3; td0.className = "wr-empty";
      td0.textContent = state.list.length ? "검색 결과가 없습니다." : "저장된 업무회의가 없습니다."; tr0.appendChild(td0); body.appendChild(tr0); return;
    }
    rows.forEach(function (r) {
      var tr = document.createElement("tr");
      [r.meetingDate || "", summary(r)].forEach(function (v) { var td = document.createElement("td"); td.textContent = v; tr.appendChild(td); });
      var act = document.createElement("td"), btns = document.createElement("div"); btns.className = "wr-row-actions";
      [["open", "열기"], ["copy", "복사"], ["print", "인쇄"], ["del", "삭제"]].forEach(function (b) {
        var btn = document.createElement("button"); btn.type = "button"; btn.className = "btn btn-o btn-sm" + (b[0] === "del" ? " wr-del" : "");
        btn.setAttribute("data-act", b[0]); btn.setAttribute("data-id", r.id); btn.textContent = b[1]; btns.appendChild(btn);
      });
      act.appendChild(btns); tr.appendChild(act); body.appendChild(tr);
    });
  }

  // ------------------------------------------------ 연결
  function bind() {
    var page = $("page-workmeeting"), menuBtn = $("tab-workmeeting");
    if (!page || !menuBtn) return;
    $("wm-form").addEventListener("input", markDirty);
    $("wm-members").addEventListener("click", function (e) {
      var b = e.target.closest(".wm-remove"); if (!b) return;
      removeMember(Array.prototype.indexOf.call($("wm-members").children, b.closest(".wm-member")));
    });
    $("wm-add").addEventListener("click", addMember);
    $("wm-save").addEventListener("click", save);
    $("wm-print").addEventListener("click", function () { printMeeting(read()); });
    $("wm-new").addEventListener("click", startNew);
    $("wm-search").addEventListener("input", renderList);
    $("wm-preview").addEventListener("load", renderPreview);
    window.addEventListener("resize", function () { if (state.current) fitPreview(); });
    $("wm-list-body").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-act]"); if (!b) return;
      var id = b.getAttribute("data-id"), act = b.getAttribute("data-act");
      if (act === "open") openMeeting(id, false);
      else if (act === "copy") openMeeting(id, true);
      else if (act === "del") removeMeeting(id);
      else if (act === "print" && find(id)) printMeeting(find(id));
    });
    menuBtn.addEventListener("click", function () { if (window.NaepoShowTab) window.NaepoShowTab("workmeeting"); });
    if (location.hash === "#workmeeting" && window.NAEPO.getToken()) setTimeout(function () { if (window.NaepoShowTab) window.NaepoShowTab("workmeeting", false); }, 0);
    // 메뉴·뒤로가기 등 어떤 경로로든 화면이 열리면 처음 한 번 불러오고 미리보기를 맞춘다
    var check = function () { if (page.style.display !== "none" && window.NAEPO.getToken()) { ensureLoaded(); renderPreview(); } };
    new MutationObserver(check).observe(page, { attributes: true, attributeFilter: ["style"] });
    check();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", bind); else bind();
})();
