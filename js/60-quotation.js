/* ============================================================
 * 견적서 작성 (v80 신규)
 * - 작성 / 목록 / 수정 / 복사 / 삭제 / 미리보기 / 인쇄·PDF
 * - 상호: 내포농기계 ↔ 동아아세아홍성대리점 전환, 공급자 정보 편집·기본값 저장
 * - 기본 18행(양식 그대로) + 행 추가, 금액 자동(수량×단가)/수동 입력
 * - 임시저장(이 PC 브라우저) + 이탈 경고 + 다른 화면 수정 충돌(409) 처리
 * - 재고 품목은 입력 보조(자동완성)로만 사용: 저장해도 재고·매출에 반영 안 됨
 * ============================================================ */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var API = window.NAEPO.config.apiBase;
  var esc = window.NAEPO.escapeHtml;
  var Sheet = window.NaepoQuoteSheet;
  var DRAFT_KEY = "naepo_quote_draft_v1";
  var DEFAULT_ROWS = 18;
  var FIELDS_S = ["regNo", "company", "ceo", "address", "email", "telFax"];

  var state = {
    suppliers: [],
    quotes: [],
    parts: [],
    current: null, // 편집 중인 견적(서버 저장본 기준 id/updatedAt 포함)
    dirty: false,
    saving: false,
    loaded: false,
    view: "edit",
  };

  // ---------------------------------------------------------- API
  async function api(path, opts) {
    opts = opts || {};
    var headers = Object.assign({ "Content-Type": "application/json" }, opts.headers || {});
    var token = window.NAEPO.getToken();
    if (token) headers.Authorization = "Bearer " + token;
    var res = await window.NAEPO.http(API + path, Object.assign({}, opts, { headers: headers }));
    var data = await res.json().catch(function () { return null; });
    if (!res.ok) {
      var err = new Error((data && data.error) || "서버 오류 (" + res.status + ")");
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  }

  // ---------------------------------------------------------- 공통
  function todayKst() {
    var d = new Date(Date.now() + 9 * 3600e3);
    return d.toISOString().slice(0, 10);
  }
  function money(v) { return (Number(v) || 0).toLocaleString("ko-KR"); }
  function parseNum(v) {
    if (v === null || v === undefined) return "";
    var t = String(v).replace(/[,원\s]/g, "");
    if (t === "" || t === "-") return "";
    var n = Number(t);
    return Number.isFinite(n) ? n : NaN;
  }
  function toast(text, ok) {
    var box = $("msg");
    if (!box) return;
    box.className = "msg show " + (ok === false ? "err" : "ok");
    var icon = document.createElement("i");
    icon.className = ok === false ? "fa-solid fa-circle-exclamation" : "fa-solid fa-circle-check";
    box.replaceChildren(icon, document.createTextNode(" " + text));
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { box.classList.remove("show"); }, 4000);
  }
  function confirmBox(title, text, okLabel, danger) {
    return new Promise(function (resolve) {
      var wrap = document.createElement("div");
      wrap.className = "qt-modal";
      wrap.setAttribute("role", "dialog");
      wrap.setAttribute("aria-modal", "true");
      wrap.innerHTML = '<div class="qt-modal-box"><h4></h4><p></p><div class="qt-modal-btns"><button type="button" class="qt-btn qt-btn-ghost" data-v="0">취소</button><button type="button" class="qt-btn ' + (danger ? "qt-btn-danger" : "qt-btn-primary") + '" data-v="1"></button></div></div>';
      wrap.querySelector("h4").textContent = title;
      wrap.querySelector("p").textContent = text;
      wrap.querySelector('[data-v="1"]').textContent = okLabel || "확인";
      document.body.appendChild(wrap);
      var done = function (v) { wrap.remove(); document.removeEventListener("keydown", onKey, true); resolve(v); };
      var onKey = function (e) { if (e.key === "Escape") { e.stopPropagation(); done(false); } };
      document.addEventListener("keydown", onKey, true);
      wrap.addEventListener("click", function (e) {
        var b = e.target.closest("button[data-v]");
        if (b) done(b.getAttribute("data-v") === "1");
        else if (e.target === wrap) done(false);
      });
      setTimeout(function () { wrap.querySelector('[data-v="1"]').focus(); }, 30);
    });
  }

  // ---------------------------------------------------------- 상태 ↔ 화면
  function blankItem() { return { model: "", typeName: "", spec: "", qty: "", unitPrice: "", amount: "", amountManual: false, note: "" }; }

  function supplierPreset(key) {
    return state.suppliers.find(function (s) { return s.id === key; }) || state.suppliers[0] || { id: key };
  }

  function newQuote() {
    var key = "naepo";
    var preset = supplierPreset(key);
    var items = [];
    for (var i = 0; i < DEFAULT_ROWS; i++) items.push(blankItem());
    return { id: null, updatedAt: null, quoteNo: "", issueDate: todayKst(), supplierKey: key, supplier: pickSupplierFields(preset), customerName: "", items: items, memo: "" };
  }

  function pickSupplierFields(s) {
    var out = {};
    FIELDS_S.forEach(function (f) { out[f] = (s && s[f]) || ""; });
    return out;
  }

  function fromServer(q) {
    var items = (q.items || []).map(function (it) {
      return { model: it.model || "", typeName: it.typeName || "", spec: it.spec || "", qty: it.qty == null ? "" : it.qty, unitPrice: it.unitPrice == null ? "" : it.unitPrice, amount: it.amount == null ? "" : it.amount, amountManual: Boolean(it.amountManual), note: it.note || "" };
    });
    while (items.length < DEFAULT_ROWS) items.push(blankItem());
    return { id: q.id, updatedAt: q.updatedAt, quoteNo: q.quoteNo || "", issueDate: q.issueDate || todayKst(), supplierKey: q.supplierKey || "naepo", supplier: pickSupplierFields(q.supplier || {}), customerName: q.customerName || "", items: items, memo: q.memo || "" };
  }

  function toPayload(q) {
    return {
      quoteNo: q.quoteNo,
      issueDate: q.issueDate || null,
      supplierKey: q.supplierKey,
      supplier: Object.assign({ id: q.supplierKey }, q.supplier),
      customerName: q.customerName,
      items: q.items.map(function (it) {
        return { model: it.model, typeName: it.typeName, spec: it.spec, qty: it.qty === "" ? null : it.qty, unitPrice: it.unitPrice === "" ? null : it.unitPrice, amount: it.amount === "" ? null : it.amount, amountManual: Boolean(it.amountManual), note: it.note };
      }),
      memo: q.memo,
    };
  }

  function renderSupplier() {
    var q = state.current;
    document.querySelectorAll("#page-quote .qt-chip[data-supplier]").forEach(function (b) {
      var on = b.getAttribute("data-supplier") === q.supplierKey;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", on ? "true" : "false");
    });
    FIELDS_S.forEach(function (f) { var el = $("qt-s-" + f); if (el && el.value !== q.supplier[f]) el.value = q.supplier[f] || ""; });
    var s = q.supplier;
    $("qt-supplier-summary").innerHTML =
      "<dl><div><dt>등록번호</dt><dd>" + esc(s.regNo || "-") + "</dd></div><div><dt>상호</dt><dd>" + esc(s.company || "-") + "</dd></div>" +
      "<div><dt>성명</dt><dd>" + esc(s.ceo || "-") + "</dd></div><div><dt>전화/팩스</dt><dd>" + esc(s.telFax || "-") + "</dd></div>" +
      '<div class="qt-span2"><dt>주소</dt><dd>' + esc(s.address || "-") + "</dd></div></dl>";
  }

  function renderHeader() {
    var q = state.current;
    if ($("qt-issueDate").value !== (q.issueDate || "")) $("qt-issueDate").value = q.issueDate || "";
    if ($("qt-quoteNo").value !== q.quoteNo) $("qt-quoteNo").value = q.quoteNo;
    if ($("qt-customerName").value !== q.customerName) $("qt-customerName").value = q.customerName;
    if ($("qt-memo").value !== q.memo) $("qt-memo").value = q.memo;
  }

  function rowHtml(it, i) {
    var amt = Sheet.itemAmount(it);
    var amtText = it.amountManual ? (it.amount === "" ? "" : money(it.amount)) : (amt === null || !Number.isFinite(amt) ? "" : money(amt));
    var qtyBad = it.qty !== "" && (!Number.isFinite(Number(it.qty)));
    return '<tr data-i="' + i + '"' + (i >= 18 ? ' class="qt-extra"' : "") + ">" +
      '<td class="qt-c-no">' + (i + 1) + "</td>" +
      '<td><input data-f="model" value="' + esc(it.model) + '" maxlength="60" aria-label="' + (i + 1) + '번 기종" /></td>' +
      '<td><input data-f="typeName" value="' + esc(it.typeName) + '" maxlength="60" list="qt-part-list" aria-label="' + (i + 1) + '번 형식명" /></td>' +
      '<td><input data-f="spec" value="' + esc(it.spec) + '" maxlength="60" aria-label="' + (i + 1) + '번 규격" /></td>' +
      '<td class="qt-c-num"><input data-f="qty" inputmode="decimal" value="' + esc(it.qty === "" ? "" : money(it.qty)) + '" class="qt-num' + (qtyBad ? " qt-bad" : "") + '" aria-label="' + (i + 1) + '번 수량" /></td>' +
      '<td class="qt-c-money"><input data-f="unitPrice" inputmode="numeric" value="' + esc(it.unitPrice === "" ? "" : money(it.unitPrice)) + '" class="qt-num" aria-label="' + (i + 1) + '번 단가" /></td>' +
      '<td class="qt-c-money"><span class="qt-amount-cell"><input data-f="amount" inputmode="numeric" value="' + esc(amtText) + '" class="qt-num' + (it.amountManual ? " qt-manual" : " qt-auto") + '" aria-label="' + (i + 1) + '번 금액" />' +
        (it.amountManual ? '<button type="button" class="qt-auto-reset" data-act="auto" title="자동 계산(수량×단가)으로 되돌리기">수동</button>' : "") + "</span></td>" +
      '<td><input data-f="note" value="' + esc(it.note) + '" maxlength="80" aria-label="' + (i + 1) + '번 비고" /></td>' +
      '<td class="qt-c-act"><button type="button" class="qt-row-del" data-act="del" title="이 행 비우기/삭제" aria-label="' + (i + 1) + '번 행 삭제"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></td>' +
      "</tr>";
  }

  function renderItems() {
    $("qt-items-body").innerHTML = state.current.items.map(rowHtml).join("");
  }

  function refreshRowCalc(i) {
    var it = state.current.items[i];
    var tr = document.querySelector('#qt-items-body tr[data-i="' + i + '"]');
    if (!tr || !it) return;
    if (!it.amountManual) {
      var a = Sheet.itemAmount(it);
      var input = tr.querySelector('input[data-f="amount"]');
      if (input && document.activeElement !== input) input.value = a === null || !Number.isFinite(a) ? "" : money(a);
    }
  }

  function renderTotals() {
    var items = state.current.items;
    var total = Sheet.totalOf(items);
    var any = items.some(function (it) { return !Sheet.isBlank(it); });
    $("qt-total-num").textContent = money(total) + "원";
    $("qt-total-krw").textContent = any ? "금 " + Sheet.koreanAmount(total) + " 원정" : "금 정";
  }

  // 미리보기는 인쇄용 페이지(quote-print.html)를 그대로 아이프레임에 띄워 화면 CSS 영향 없이 "인쇄와 똑같이" 보여준다.
  var previewTimer = null;
  var previewPages = 1;
  function previewApi() {
    var f = $("qt-preview");
    try { return f && f.contentWindow && f.contentWindow.NaepoQuotePrint; } catch (_) { return null; }
  }
  function renderPreview() {
    if (!state.current) return; // 견적서 화면을 아직 열지 않음(미리보기 페이지만 먼저 로드된 경우)
    clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      var vp = $("qt-preview-viewport");
      if (!vp || vp.hidden) return;
      var p = previewApi();
      if (!p) return; // 아이프레임 로드 후 다시 호출됨
      previewPages = p.render(toPreviewData()) || 1;
      fitPreviewScale();
    }, 120);
  }

  function toPreviewData() {
    var q = state.current;
    return Object.assign({}, toPayload(q), { quoteNo: q.quoteNo || "(저장 시 자동)" });
  }

  function fitPreviewScale() {
    var vp = $("qt-preview-viewport");
    var frame = $("qt-preview");
    if (!vp || !frame) return;
    var pageW = 793.7, pageH = 1122.5, gap = 12; // A4 @96dpi
    var fullH = Math.ceil(pageH * previewPages + gap * (previewPages - 1));
    var scale = Math.min(1, (vp.clientWidth - 2) / pageW);
    frame.style.width = Math.ceil(pageW) + "px";
    frame.style.height = fullH + "px";
    frame.style.transform = "scale(" + scale + ")";
    vp.style.height = Math.ceil(fullH * scale) + "px";
  }

  function renderAll() {
    renderSupplier();
    renderHeader();
    renderItems();
    renderTotals();
    renderPreview();
    renderStatus();
  }

  function renderStatus(extra) {
    var q = state.current;
    if (!q) return;
    var el = $("qt-status");
    if (!el) return;
    var txt;
    if (state.saving) txt = "저장 중…";
    else if (extra) txt = extra;
    else if (!q.id) txt = state.dirty ? "새 견적 · 저장 안 됨" : "새 견적";
    else txt = (state.dirty ? "변경사항 있음 · " : "저장됨 · ") + (q.quoteNo || "");
    el.textContent = txt;
    el.classList.toggle("qt-status-dirty", state.dirty);
    $("qt-delete").disabled = !q.id;
    $("qt-copy").disabled = false;
  }

  function markDirty() {
    state.dirty = true;
    renderTotals();
    renderPreview();
    renderStatus();
    saveDraftSoon();
  }

  // ---------------------------------------------------------- 임시저장(이 브라우저)
  var draftTimer = null;
  function saveDraftSoon() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      try {
        localStorage.setItem(DRAFT_KEY, JSON.stringify({ savedAt: new Date().toISOString(), quote: state.current }));
      } catch (_) {}
    }, 600);
  }
  function clearDraft() { try { localStorage.removeItem(DRAFT_KEY); } catch (_) {} }
  function readDraft() { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null"); } catch (_) { return null; } }

  function offerDraft() {
    var d = readDraft();
    var banner = $("qt-draft-banner");
    if (!d || !d.quote) { banner.hidden = true; return; }
    var when = new Date(d.savedAt);
    var label = isNaN(when) ? "" : when.toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
    var who = d.quote.customerName ? " (" + d.quote.customerName + " 님)" : "";
    $("qt-draft-text").textContent = "저장하지 않은 견적 작성 내용이 있습니다" + who + " · " + label;
    banner.hidden = false;
  }

  // ---------------------------------------------------------- 데이터 로드
  async function loadSuppliers() {
    try { state.suppliers = await api("/api/quote-suppliers"); } catch (e) { state.suppliers = state.suppliers.length ? state.suppliers : []; }
  }
  async function loadQuotes() {
    try {
      var data = await api("/api/quotations");
      state.quotes = Array.isArray(data) ? data : (data && data.items) || [];
    } catch (e) {
      toast("견적 목록을 불러오지 못했습니다: " + e.message, false);
    }
    $("qt-count").textContent = state.quotes.length;
    renderList();
  }
  async function loadHelpers() {
    try {
      var parts = await api("/api/parts");
      state.parts = Array.isArray(parts) ? parts : (parts && parts.items) || [];
      $("qt-part-list").innerHTML = state.parts.slice(0, 800).map(function (p) {
        return '<option value="' + esc(p.name) + '">' + esc([p.spec, p.unitPrice ? money(p.unitPrice) + "원" : ""].filter(Boolean).join(" · ")) + "</option>";
      }).join("");
    } catch (_) {}
    try {
      var cs = await api("/api/customers");
      var list = Array.isArray(cs) ? cs : (cs && cs.items) || [];
      var names = [];
      list.forEach(function (c) { [c.name, c.company].forEach(function (n) { if (n && n !== "-" && names.indexOf(n) < 0) names.push(n); }); });
      $("qt-customer-list").innerHTML = names.slice(0, 500).map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join("");
    } catch (_) {}
  }

  async function ensureLoaded() {
    if (!state.loaded) {
      await loadSuppliers();
      if (!state.current) state.current = newQuote();
      state.loaded = true;
      renderAll();
      offerDraft();
      loadHelpers();
    }
    loadQuotes();
  }

  // ---------------------------------------------------------- 저장/삭제/복사
  function validate() {
    var q = state.current;
    var bad = [];
    q.items.forEach(function (it, i) {
      ["qty", "unitPrice", "amount"].forEach(function (f) { if (it[f] !== "" && !Number.isFinite(Number(it[f]))) bad.push(i + 1 + "번 " + ({ qty: "수량", unitPrice: "단가", amount: "금액" })[f]); });
    });
    if (bad.length) { toast("숫자를 확인해주세요: " + bad.slice(0, 4).join(", "), false); return false; }
    if (!q.issueDate) { toast("발행일자를 입력해주세요.", false); $("qt-issueDate").focus(); return false; }
    return true;
  }

  async function save(opts) {
    opts = opts || {};
    if (state.saving) return;
    if (!validate()) return;
    var q = state.current;
    state.saving = true;
    renderStatus();
    $("qt-save").disabled = true;
    try {
      var payload = toPayload(q);
      var saved;
      if (q.id && !opts.asNew) {
        saved = await api("/api/quotations/" + encodeURIComponent(q.id), { method: "PUT", body: JSON.stringify(payload), headers: q.updatedAt ? { "X-Base-Updated-At": q.updatedAt } : {} });
      } else {
        saved = await api("/api/quotations", { method: "POST", body: JSON.stringify(payload) });
      }
      state.current = fromServer(saved);
      state.dirty = false;
      clearDraft();
      $("qt-draft-banner").hidden = true;
      renderAll();
      toast("견적서가 저장되었습니다. (" + saved.quoteNo + ")");
      loadQuotes();
    } catch (e) {
      if (e.status === 409 && e.data && e.data.conflict) {
        var reload = await confirmBox("다른 화면에서 먼저 수정됨", "같은 견적서를 다른 PC에서 먼저 수정했습니다. 최신 내용을 불러오면 지금 입력한 내용은 사라집니다. '새 견적으로 저장'을 원하면 취소 후 [복사해서 새로 작성]을 누른 뒤 저장하세요.", "최신 내용 불러오기");
        if (reload) { state.current = fromServer(e.data.current); state.dirty = false; renderAll(); }
      } else {
        toast("저장 실패: " + e.message + " (입력 내용은 이 화면과 임시저장에 남아 있습니다)", false);
      }
    } finally {
      state.saving = false;
      $("qt-save").disabled = false;
      renderStatus();
    }
  }

  async function guardDirty() {
    if (!state.dirty) return true;
    return confirmBox("저장하지 않은 내용", "작성 중인 견적서에 저장하지 않은 변경사항이 있습니다. 계속하면 화면의 변경 내용이 사라집니다(임시저장본은 남습니다).", "계속");
  }

  async function startNew() {
    if (!(await guardDirty())) return;
    state.current = newQuote();
    state.dirty = false;
    renderAll();
    showView("edit");
    $("qt-customerName").focus();
  }

  function copyToNew() {
    var q = state.current;
    var copy = JSON.parse(JSON.stringify(q));
    copy.id = null;
    copy.updatedAt = null;
    copy.quoteNo = "";
    copy.issueDate = todayKst();
    state.current = copy;
    state.dirty = true;
    renderAll();
    showView("edit");
    toast("복사본을 만들었습니다. 저장하면 새 번호가 부여됩니다.");
  }

  async function removeCurrent(target) {
    var q = target || state.current;
    if (!q || !q.id) return;
    var ok = await confirmBox("견적서 삭제", "[" + (q.quoteNo || "") + "] " + (q.customerName ? q.customerName + " 님 " : "") + "견적서를 삭제합니다. 삭제한 견적서는 관리자 페이지 복구함에서 되살릴 수 있습니다.", "삭제", true);
    if (!ok) return;
    try {
      await api("/api/quotations/" + encodeURIComponent(q.id), { method: "DELETE" });
      toast("견적서를 삭제했습니다.");
      if (state.current && state.current.id === q.id) { state.current = newQuote(); state.dirty = false; renderAll(); }
      loadQuotes();
    } catch (e) {
      toast("삭제 실패: " + e.message, false);
    }
  }

  async function openQuote(id) {
    if (!(await guardDirty())) return;
    try {
      var q = await api("/api/quotations/" + encodeURIComponent(id));
      state.current = fromServer(q);
      state.dirty = false;
      renderAll();
      showView("edit");
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (e) {
      toast("견적서를 열 수 없습니다: " + e.message, false);
    }
  }

  // ---------------------------------------------------------- 인쇄
  function printQuote() {
    if (!validate()) return;
    var data = toPreviewData();
    if (!state.current.id) data.quoteNo = state.current.quoteNo || "";
    var frame = document.getElementById("qt-print-frame");
    if (frame) frame.remove();
    frame = document.createElement("iframe");
    frame.id = "qt-print-frame";
    frame.title = "견적서 인쇄";
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;";
    frame.src = "quote-print.html?v=v80";
    frame.onload = function () {
      try {
        frame.contentWindow.NaepoQuotePrint.renderAndPrint(data);
      } catch (e) {
        // 아이프레임 인쇄가 막힌 환경: 새 창으로
        window.NaepoQuotePrintData = data;
        window.open("quote-print.html?v=v80", "_blank");
      }
    };
    document.body.appendChild(frame);
    if (state.current.id) {
      api("/api/action-log", { method: "POST", body: JSON.stringify({ action: "견적서 인쇄", detail: (state.current.quoteNo || "") + " " + (state.current.customerName || "") }) }).catch(function () {});
    }
  }

  // ---------------------------------------------------------- 목록
  function renderList() {
    var body = $("qt-list-body");
    if (!body) return;
    var q = ($("qt-search").value || "").trim().toLowerCase();
    var from = $("qt-from").value, to = $("qt-to").value;
    var rows = state.quotes.filter(function (x) {
      if (from && String(x.issueDate || "") < from) return false;
      if (to && String(x.issueDate || "") > to) return false;
      if (!q) return true;
      var hay = [x.quoteNo, x.customerName, x.issueDate, x.memo, x.supplier && x.supplier.company].concat((x.items || []).map(function (it) { return [it.model, it.typeName, it.spec, it.note].join(" "); })).join(" ").toLowerCase();
      return hay.indexOf(q) >= 0;
    });
    if (!rows.length) { body.innerHTML = '<tr><td colspan="8" class="qt-empty">' + (state.quotes.length ? "조건에 맞는 견적서가 없습니다." : "아직 저장된 견적서가 없습니다.") + "</td></tr>"; return; }
    body.innerHTML = rows.map(function (x) {
      var updated = x.updatedAt ? new Date(x.updatedAt).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
      return '<tr data-id="' + esc(x.id) + '">' +
        "<td>" + esc(x.issueDate || "") + "</td>" +
        '<td class="qt-mono">' + esc(x.quoteNo || "") + "</td>" +
        "<td><b>" + esc(x.customerName || "-") + "</b></td>" +
        "<td>" + esc((x.supplier && x.supplier.company) || "") + "</td>" +
        '<td class="qt-c-num">' + (x.items || []).length + "</td>" +
        '<td class="qt-c-money">' + money(x.total) + "원</td>" +
        '<td class="qt-muted">' + esc(updated) + "</td>" +
        '<td class="qt-c-act"><span class="qt-row-actions">' +
          '<button type="button" class="qt-btn qt-btn-sm" data-act="open">열기</button>' +
          '<button type="button" class="qt-btn qt-btn-sm qt-btn-ghost" data-act="copy">복사</button>' +
          '<button type="button" class="qt-btn qt-btn-sm qt-btn-ghost qt-danger" data-act="del">삭제</button>' +
        "</span></td></tr>";
    }).join("");
  }

  function showView(v) {
    state.view = v;
    $("qt-editor").hidden = v !== "edit";
    $("qt-list").hidden = v !== "list";
    $("qt-view-edit").classList.toggle("on", v === "edit");
    $("qt-view-list").classList.toggle("on", v === "list");
    $("qt-view-edit").setAttribute("aria-selected", v === "edit");
    $("qt-view-list").setAttribute("aria-selected", v === "list");
    if (v === "edit") setTimeout(fitPreviewScale, 30);
    if (v === "list") { renderList(); }
  }

  // ---------------------------------------------------------- 이벤트
  function onItemInput(e) {
    var input = e.target.closest("input[data-f]");
    if (!input) return;
    var tr = input.closest("tr");
    var i = Number(tr.getAttribute("data-i"));
    var f = input.getAttribute("data-f");
    var it = state.current.items[i];
    if (f === "qty" || f === "unitPrice" || f === "amount") {
      var n = parseNum(input.value);
      it[f] = Number.isNaN(n) ? input.value : n;
      input.classList.toggle("qt-bad", Number.isNaN(n));
      if (f === "amount") {
        var wasManual = it.amountManual;
        it.amountManual = input.value.trim() !== "";
        if (it.amountManual !== wasManual) {
          var cell = input.closest(".qt-amount-cell");
          input.classList.toggle("qt-manual", it.amountManual);
          input.classList.toggle("qt-auto", !it.amountManual);
          var btn = cell.querySelector(".qt-auto-reset");
          if (it.amountManual && !btn) cell.insertAdjacentHTML("beforeend", '<button type="button" class="qt-auto-reset" data-act="auto" title="자동 계산(수량×단가)으로 되돌리기">수동</button>');
          if (!it.amountManual && btn) btn.remove();
        }
      } else {
        refreshRowCalc(i);
      }
    } else {
      it[f] = input.value;
      if (f === "typeName" || f === "model") fillFromPart(i, input.value, tr);
    }
    markDirty();
  }

  function fillFromPart(i, value, tr) {
    var p = state.parts.find(function (x) { return x.name === value; });
    if (!p) return;
    var it = state.current.items[i];
    if (!it.spec && p.spec) { it.spec = p.spec; tr.querySelector('input[data-f="spec"]').value = p.spec; }
    if ((it.unitPrice === "" || it.unitPrice === null) && p.unitPrice) { it.unitPrice = Number(p.unitPrice) || ""; tr.querySelector('input[data-f="unitPrice"]').value = money(p.unitPrice); }
    if (it.qty === "" || it.qty === null) { it.qty = 1; tr.querySelector('input[data-f="qty"]').value = "1"; }
    refreshRowCalc(i);
  }

  function onItemBlur(e) {
    var input = e.target.closest("input.qt-num");
    if (!input) return;
    var n = parseNum(input.value);
    if (n !== "" && !Number.isNaN(n)) input.value = money(n);
    var tr = input.closest("tr");
    refreshRowCalc(Number(tr.getAttribute("data-i")));
  }

  function onItemClick(e) {
    var btn = e.target.closest("button[data-act]");
    if (!btn) return;
    var tr = btn.closest("tr");
    var i = Number(tr.getAttribute("data-i"));
    var items = state.current.items;
    if (btn.getAttribute("data-act") === "auto") {
      items[i].amountManual = false;
      items[i].amount = "";
      renderItems();
      markDirty();
    } else if (btn.getAttribute("data-act") === "del") {
      if (items.length > DEFAULT_ROWS) items.splice(i, 1);
      else { items.splice(i, 1); items.push(blankItem()); }
      renderItems();
      markDirty();
    }
  }

  function onItemKey(e) {
    var input = e.target.closest("input[data-f]");
    if (!input) return;
    var tr = input.closest("tr");
    var i = Number(tr.getAttribute("data-i"));
    var f = input.getAttribute("data-f");
    var target = null;
    if (e.key === "Enter" || e.key === "ArrowDown") target = i + 1;
    if (e.key === "ArrowUp") target = i - 1;
    if (target === null) return;
    if (target >= state.current.items.length && e.key === "Enter") {
      state.current.items.push(blankItem());
      renderItems();
    }
    var next = document.querySelector('#qt-items-body tr[data-i="' + target + '"] input[data-f="' + f + '"]');
    if (next) { e.preventDefault(); next.focus(); next.select && next.select(); }
  }

  function bind() {
    $("tab-quote").addEventListener("click", function () {
      if (window.NaepoShowTab) window.NaepoShowTab("quote");
      ensureLoaded();
    });
    window.addEventListener("popstate", function (e) { if (e.state && e.state.tab === "quote") ensureLoaded(); });

    $("qt-view-edit").addEventListener("click", function () { showView("edit"); });
    $("qt-view-list").addEventListener("click", function () { showView("list"); loadQuotes(); });
    $("qt-new").addEventListener("click", startNew);
    $("qt-copy").addEventListener("click", copyToNew);
    $("qt-delete").addEventListener("click", function () { removeCurrent(); });
    $("qt-save").addEventListener("click", function () { save(); });
    $("qt-print").addEventListener("click", printQuote);
    $("qt-add-row").addEventListener("click", function () {
      state.current.items.push(blankItem());
      renderItems();
      markDirty();
      var last = document.querySelector("#qt-items-body tr:last-child input[data-f='model']");
      if (last) last.focus();
    });

    document.querySelectorAll("#page-quote .qt-chip[data-supplier]").forEach(function (b) {
      b.addEventListener("click", function () {
        var key = b.getAttribute("data-supplier");
        if (key === state.current.supplierKey) return;
        state.current.supplierKey = key;
        state.current.supplier = pickSupplierFields(supplierPreset(key));
        renderSupplier();
        markDirty();
      });
    });
    $("qt-supplier-toggle").addEventListener("click", function () {
      var box = $("qt-supplier-fields");
      box.hidden = !box.hidden;
      this.setAttribute("aria-expanded", String(!box.hidden));
      this.textContent = box.hidden ? "공급자 정보 수정" : "수정 닫기";
    });
    FIELDS_S.forEach(function (f) {
      $("qt-s-" + f).addEventListener("input", function () {
        state.current.supplier[f] = this.value;
        renderSupplier();
        markDirty();
      });
    });
    $("qt-supplier-default").addEventListener("click", async function () {
      var key = state.current.supplierKey;
      var ok = await confirmBox("기본값으로 저장", "앞으로 '" + (key === "donga" ? "동아아세아홍성대리점" : "내포농기계") + "'을(를) 선택하면 지금 입력한 공급자 정보가 기본으로 채워집니다.", "저장");
      if (!ok) return;
      try {
        var r = await api("/api/quote-suppliers/" + key, { method: "PUT", body: JSON.stringify(Object.assign({ label: key === "donga" ? "동아아세아홍성대리점" : "내포농기계" }, state.current.supplier)) });
        state.suppliers = r.suppliers;
        toast("공급자 기본값을 저장했습니다.");
      } catch (e) { toast("저장 실패: " + e.message, false); }
    });

    $("qt-issueDate").addEventListener("input", function () { state.current.issueDate = this.value; markDirty(); });
    $("qt-quoteNo").addEventListener("input", function () { state.current.quoteNo = this.value; markDirty(); });
    $("qt-quoteNo-auto").addEventListener("click", async function () {
      try {
        var r = await api("/api/quotations/next-no?date=" + encodeURIComponent(state.current.issueDate || todayKst()));
        state.current.quoteNo = r.quoteNo;
        renderHeader();
        markDirty();
      } catch (e) { toast(e.message, false); }
    });
    $("qt-customerName").addEventListener("input", function () { state.current.customerName = this.value.replace(/\s*님\s*귀하\s*$/, ""); markDirty(); });
    $("qt-memo").addEventListener("input", function () { state.current.memo = this.value; markDirty(); });

    var body = $("qt-items-body");
    body.addEventListener("input", onItemInput);
    body.addEventListener("focusout", onItemBlur);
    body.addEventListener("click", onItemClick);
    body.addEventListener("keydown", onItemKey);

    $("qt-preview").addEventListener("load", function () { renderPreview(); });
    $("qt-preview-toggle").addEventListener("click", function () {
      var vp = $("qt-preview-viewport");
      vp.hidden = !vp.hidden;
      this.textContent = vp.hidden ? "펼치기" : "접기";
      this.setAttribute("aria-expanded", String(!vp.hidden));
      if (!vp.hidden) renderPreview();
    });
    window.addEventListener("resize", function () { if (state.view === "edit") fitPreviewScale(); });

    $("qt-draft-restore").addEventListener("click", function () {
      var d = readDraft();
      if (!d || !d.quote) return;
      var draft = d.quote;
      var server = draft.id ? state.quotes.find(function (x) { return x.id === draft.id; }) : null;
      var apply = function () { state.current = draft; state.dirty = true; renderAll(); $("qt-draft-banner").hidden = true; showView("edit"); };
      if (server && draft.updatedAt && server.updatedAt && server.updatedAt !== draft.updatedAt) {
        confirmBox("임시저장본이 오래되었습니다", "이 견적서는 임시저장 이후 다른 화면에서 다시 저장되었습니다. 임시저장본을 불러오면 저장 시 충돌 확인이 표시됩니다.", "그래도 불러오기").then(function (ok) { if (ok) apply(); });
      } else apply();
    });
    $("qt-draft-discard").addEventListener("click", function () { clearDraft(); $("qt-draft-banner").hidden = true; });

    ["qt-search", "qt-from", "qt-to"].forEach(function (id) { $(id).addEventListener("input", renderList); });
    $("qt-list-body").addEventListener("click", function (e) {
      var b = e.target.closest("button[data-act]");
      var tr = e.target.closest("tr[data-id]");
      if (!tr) return;
      var id = tr.getAttribute("data-id");
      var q = state.quotes.find(function (x) { return x.id === id; });
      if (!b) return;
      var act = b.getAttribute("data-act");
      if (act === "open") openQuote(id);
      if (act === "copy" && q) { guardDirty().then(function (ok) { if (!ok) return; state.current = fromServer(q); state.dirty = false; copyToNew(); }); }
      if (act === "del" && q) removeCurrent(q);
    });
    $("qt-list-body").addEventListener("dblclick", function (e) {
      var tr = e.target.closest("tr[data-id]");
      if (tr && !e.target.closest("button")) openQuote(tr.getAttribute("data-id"));
    });

    document.addEventListener("keydown", function (e) {
      var page = $("page-quote");
      if (!page || page.style.display === "none") return;
      if ((e.ctrlKey || e.metaKey) && (e.key === "s" || e.key === "S")) { e.preventDefault(); save(); }
      if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P") && state.view === "edit") { e.preventDefault(); printQuote(); }
    });
    window.addEventListener("beforeunload", function (e) {
      if (state.dirty) { e.preventDefault(); e.returnValue = ""; }
    });
  }

  function init() {
    if (!$("page-quote") || !$("tab-quote")) return;
    bind();
    if (location.hash === "#quote" && window.NAEPO.getToken()) {
      setTimeout(function () { if (window.NaepoShowTab) window.NaepoShowTab("quote", false); ensureLoaded(); }, 0);
    }
  }

  window.NaepoQuote = { open: ensureLoaded, state: state };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
