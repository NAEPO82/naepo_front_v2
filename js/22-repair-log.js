/* ============================================================
 * 접수대장(고장·수리 접수)
 * (원본 app.js 6467~6908행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* 접수대장 페이지 v27 */
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const money = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  let rows = [];
  let editingId = null;
  let contactStatus = "미연락";
  let paidStatus = false;
  let repairDoneStatus = false;

  function token() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; }
  }
  async function api(path, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    const tk = token();
    if (tk) headers.Authorization = "Bearer " + tk;
    const res = await window.NAEPO.http(API_BASE + path, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }
  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function setPillActive(rootId, value) {
    const root = $(rootId);
    if (!root) return;
    root.querySelectorAll(".pill").forEach((btn) => btn.classList.toggle("g", String(btn.dataset.value) === String(value)));
  }
  function resetForm() {
    editingId = null;
    if ($("repair-date")) $("repair-date").value = today();
    ["repair-model", "repair-name", "repair-phone", "repair-detail", "repair-cost"].forEach((id) => { if ($(id)) $(id).value = ""; });
    contactStatus = "미연락";
    paidStatus = false;
    repairDoneStatus = false;
    setPillActive("repair-contact-pills", contactStatus);
    setPillActive("repair-paid-pills", "false");
    setPillActive("repair-done-pills", "false");
    const save = $("repair-save");
    if (save) save.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> 접수 저장';
  }
  function readForm() {
    return {
      date: $("repair-date").value || today(),
      modelName: $("repair-model").value.trim(),
      name: $("repair-name").value.trim(),
      phone: $("repair-phone").value.trim(),
      repairDetail: $("repair-detail").value.trim(),
      repairCost: Number(String($("repair-cost").value || "0").replace(/[,원\s]/g, "")) || 0,
      contactStatus,
      repairDone: Boolean(repairDoneStatus),
      paid: Boolean(paidStatus),
    };
  }
  function validateForm(data) {
    if (!data.date) throw new Error("날짜를 입력해주세요.");
    if (!data.modelName) throw new Error("모델명을 입력해주세요.");
    if (!data.name) throw new Error("성함을 입력해주세요.");
  }
  function getFilteredRows() {
    const q = ($("repair-filter-search")?.value || "").trim().toLowerCase();
    const start = $("repair-filter-start")?.value || "";
    const end = $("repair-filter-end")?.value || "";
    const paid = $("repair-filter-paid")?.value || "";
    return [...rows].filter((r) => {
      if (start && String(r.date || "") < start) return false;
      if (end && String(r.date || "") > end) return false;
      if (paid === "paid" && !r.paid) return false;
      if (paid === "unpaid" && r.paid) return false;
      if (q) {
        const hay = [r.date, r.modelName, r.name, r.phone, r.repairDetail, r.contactStatus, r.repairDone ? "수리완료" : "수리미완료", r.paid ? "결제완료" : "미결제"].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
  }
  function weekKey(dateStr) {
    const d = new Date(`${dateStr || today()}T00:00:00`);
    if (Number.isNaN(d.getTime())) return "날짜미정";
    const day = d.getDay() || 7;
    const monday = new Date(d);
    monday.setDate(d.getDate() - day + 1);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const fmt = (x) => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
    return `${fmt(monday)} ~ ${fmt(sunday)}`;
  }
  function groupKey(row, mode) {
    const date = String(row.date || "");
    if (mode === "month") return date.slice(0, 7) || "날짜미정";
    if (mode === "week") return weekKey(date);
    return date || "날짜미정";
  }
  function groupedRows(list) {
    const mode = $("repair-group-by")?.value || "date";
    const map = new Map();
    list.forEach((row) => {
      const key = groupKey(row, mode);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(row);
    });
    return Array.from(map.entries());
  }
  function render() {
    const list = getFilteredRows();
    const total = list.reduce((s, r) => s + (Number(r.repairCost) || 0), 0);
    const unpaid = list.filter((r) => !r.paid).length;
    const undone = list.filter((r) => !r.repairDone).length;
    if ($("repair-summary")) $("repair-summary").textContent = `접수 ${list.length}건 · 수리미완료 ${undone}건 · 미결제 ${unpaid}건 · 수리비 ${money(total)}원`;
    const root = $("repair-grouped-list");
    if (!root) return;
    const groups = groupedRows(list);
    root.innerHTML = groups.length ? groups.map(([key, items]) => {
      const sum = items.reduce((s, r) => s + (Number(r.repairCost) || 0), 0);
      const unpaidCount = items.filter((r) => !r.paid).length;
      const undoneCount = items.filter((r) => !r.repairDone).length;
      return `<section class="repair-group-section">
        <div class="repair-group-title"><strong>${esc(key)}</strong><span>${items.length}건 · 수리미완료 ${undoneCount}건 · 미결제 ${unpaidCount}건 · ${money(sum)}원</span></div>
        <div class="tbl-wrap repair-table-wrap"><table class="repair-table">
          <thead><tr><th>날짜</th><th>모델명</th><th>성함</th><th>연락처</th><th>수리내역</th><th class="tr">수리비</th><th>연락</th><th>수리</th><th>결제</th><th>관리</th></tr></thead>
          <tbody>${items.map((r) => `<tr data-id="${esc(r.id)}">
            <td>${esc(r.date)}</td><td><strong>${esc(r.modelName)}</strong></td><td>${esc(r.name)}</td><td>${esc(r.phone)}</td>
            <td class="repair-detail-cell">${esc(r.repairDetail)}</td><td class="tr">${money(r.repairCost)}원</td>
            <td><button type="button" class="repair-contact-toggle ${r.contactStatus === "연락완료" ? "ok" : r.contactStatus === "보류" ? "warn" : "muted"}" data-id="${esc(r.id)}">${esc(r.contactStatus || "미연락")}</button></td>
            <td><button type="button" class="repair-done-toggle ${r.repairDone ? "done" : "undone"}" data-id="${esc(r.id)}">${r.repairDone ? "수리완료" : "수리미완료"}</button></td>
            <td><button type="button" class="repair-paid-toggle ${r.paid ? "paid" : "unpaid"}" data-id="${esc(r.id)}">${r.paid ? "결제완료" : "미결제"}</button></td>
            <td><div class="repair-row-actions">
              <button type="button" class="btn btn-o btn-sm repair-to-invoice" data-id="${esc(r.id)}"><i class="fa-solid fa-file-invoice"></i> 명세서</button>
              <button type="button" class="btn btn-o btn-sm repair-receipt-print" data-id="${esc(r.id)}"><i class="fa-solid fa-print"></i> 접수증</button>
              <button type="button" class="btn btn-o btn-sm repair-edit" data-id="${esc(r.id)}"><i class="fa-solid fa-pen"></i> 수정</button>
              <button type="button" class="btn btn-o btn-sm repair-delete" data-id="${esc(r.id)}"><i class="fa-solid fa-trash"></i> 삭제</button>
            </div></td>
          </tr>`).join("")}</tbody>
        </table></div>
      </section>`;
    }).join("") : '<div class="empty-td">접수 기록이 없습니다.</div>';
    bindRowButtons();
  }
  function printRepairReceipt(row) {
    if (!row) return;
    const cost = money(row.repairCost);
    const paidText = row.paid ? "결제완료" : "미결제";
    const doneText = row.repairDone ? "수리완료" : "수리미완료";
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>농기계 수리 접수증</title><style>
      *{box-sizing:border-box}body{font-family:'Malgun Gothic',Arial,sans-serif;margin:0;color:#0f172a;background:#fff}
      .receipt{width:190mm;margin:0 auto;padding:12mm 10mm}
      .head{display:flex;align-items:flex-start;justify-content:space-between;border-bottom:2px solid #0f172a;padding-bottom:8px;margin-bottom:12px}
      h1{font-size:22px;margin:0;letter-spacing:-.04em}.sub{font-size:12px;color:#64748b;margin-top:4px}
      .badge{display:inline-flex;align-items:center;border:1px solid #94a3b8;border-radius:999px;padding:5px 10px;font-size:12px;font-weight:900}
      table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #cbd5e1;padding:9px 10px;vertical-align:top}
      th{width:28mm;background:#f8fafc;text-align:left;color:#334155;font-weight:900}.detail{min-height:44mm;white-space:pre-wrap;line-height:1.55}.money{font-size:16px;font-weight:900;text-align:right}
      .foot{margin-top:14px;font-size:12px;color:#475569;display:flex;justify-content:space-between;gap:12px}.sign{min-width:45mm;border-top:1px solid #94a3b8;text-align:center;padding-top:6px;color:#334155}
      @media print{@page{size:A4 portrait;margin:8mm}body{margin:0}.receipt{width:auto;margin:0;padding:0}}
    </style></head><body><div class="receipt">
      <div class="head"><div><h1>농기계 수리 접수증</h1><div class="sub">내포농기계 접수대장 발행</div></div><div style="display:flex;gap:6px"><div class="badge">${esc(doneText)}</div><div class="badge">${esc(paidText)}</div></div></div>
      <table>
        <tr><th>접수일자</th><td>${esc(row.date || "")}</td><th>모델명</th><td>${esc(row.modelName || "")}</td></tr>
        <tr><th>성함</th><td>${esc(row.name || "")}</td><th>연락처</th><td>${esc(row.phone || "")}</td></tr>
        <tr><th>연락상태</th><td>${esc(row.contactStatus || "미연락")}</td><th>수리상태</th><td>${esc(doneText)}</td></tr>
        <tr><th>결제상태</th><td>${esc(paidText)}</td><th>수리비</th><td class="money">${cost}원</td></tr>
        <tr><th>수리내역</th><td colspan="3" class="detail">${esc(row.repairDetail || "")}</td></tr>
      </table>
      <div class="foot"><span>※ 접수 내용 확인용입니다.</span><span class="sign">확인</span></div>
    </div></body></html>`;
    const frame = document.createElement("iframe");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "0";
    frame.style.height = "0";
    frame.style.border = "0";
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(() => frame.remove(), 1000);
    }, 180);
  }

  function repairToInvoice(row) {
    if (!row) return;
    const tab = document.getElementById("tab-form");
    tab && tab.click();
    setTimeout(() => {
      const setVal = (id, value) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = value == null ? "" : String(value);
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      };
      const clickSel = (selector) => {
        const el = document.querySelector(selector);
        if (el) el.click();
      };

      clickSel('#supplier-pills .pill[data-supplier="naepo"]');
      clickSel('#cat-pills .pill[data-cat="일반"]');
      clickSel('#gen-pills .pill[data-gen="수리"]');

      setVal("f-date", row.date || today());
      setVal("f-company", "");
      setVal("f-name", row.name || "");
      setVal("f-phone", row.phone || "");
      setVal("f-region", "미지정");
      setVal("f-request-note", "");

      const paySelector = row.paid ? '#payment-pills .pill[data-pay="현금"]' : '#payment-pills .pill[data-pay="외상"]';
      clickSel(paySelector);

      let itemRow = document.querySelector("#items-builder-root .item-row-card");
      if (!itemRow) {
        const addBtn = document.getElementById("btn-add-item-row");
        addBtn && addBtn.click();
        itemRow = document.querySelector("#items-builder-root .item-row-card");
      }
      if (itemRow) {
        const itemName = `${row.repairDetail || row.modelName || "수리"}`.trim();
        const amount = Number(row.repairCost) || 0;
        const fields = {
          ".p-item": itemName,
          ".p-spec": row.modelName || "",
          ".p-qty": "1",
          ".p-price": String(amount),
          ".p-amount": String(amount),
          ".p-tax": "0",
          ".p-item-note": "접수대장에서 작성",
        };
        Object.entries(fields).forEach(([selector, value]) => {
          const el = itemRow.querySelector(selector);
          if (!el) return;
          el.value = value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        });
      }

      const preview = document.getElementById("f-preview");
      preview && preview.scrollIntoView({ behavior: "smooth", block: "nearest" });
      alert("접수대장 내용을 명세서 작성란에 불러왔습니다. 확인 후 저장해주세요.");
    }, 120);
  }

  function bindRowButtons() {
    document.querySelectorAll(".repair-contact-toggle").forEach((btn) => {
      btn.onclick = async () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!row) return;
        const order = ["미연락", "연락완료", "보류"];
        const current = row.contactStatus || "미연락";
        const next = order[(order.indexOf(current) + 1) % order.length] || "미연락";
        try {
          const updated = await api(`/api/repair-log/${encodeURIComponent(row.id)}/contact`, { method: "PATCH", body: JSON.stringify({ contactStatus: next }) });
          Object.assign(row, updated);
          render();
        } catch (e) { alert(e.message); }
      };
    });
    document.querySelectorAll(".repair-done-toggle").forEach((btn) => {
      btn.onclick = async () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!row) return;
        try {
          const updated = await api(`/api/repair-log/${encodeURIComponent(row.id)}/done`, { method: "PATCH", body: JSON.stringify({ repairDone: !row.repairDone }) });
          Object.assign(row, updated);
          render();
        } catch (e) { alert(e.message); }
      };
    });
    document.querySelectorAll(".repair-paid-toggle").forEach((btn) => {
      btn.onclick = async () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!row) return;
        try {
          const updated = await api(`/api/repair-log/${encodeURIComponent(row.id)}/paid`, { method: "PATCH", body: JSON.stringify({ paid: !row.paid }) });
          Object.assign(row, updated);
          render();
        } catch (e) { alert(e.message); }
      };
    });
    document.querySelectorAll(".repair-receipt-print").forEach((btn) => {
      btn.onclick = () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (row) printRepairReceipt(row);
      };
    });
    document.querySelectorAll(".repair-to-invoice").forEach((btn) => {
      btn.onclick = () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (row) repairToInvoice(row);
      };
    });
    document.querySelectorAll(".repair-edit").forEach((btn) => {
      btn.onclick = () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!row) return;
        editingId = row.id;
        $("repair-date").value = row.date || today();
        $("repair-model").value = row.modelName || "";
        $("repair-name").value = row.name || "";
        $("repair-phone").value = row.phone || "";
        $("repair-detail").value = row.repairDetail || "";
        $("repair-cost").value = row.repairCost || 0;
        contactStatus = row.contactStatus || "미연락";
        paidStatus = Boolean(row.paid);
        setPillActive("repair-contact-pills", contactStatus);
        setPillActive("repair-paid-pills", String(paidStatus));
        $("repair-save").innerHTML = '<i class="fa-solid fa-floppy-disk"></i> 수정 저장';
        $("page-repair").scrollIntoView({ behavior: "smooth", block: "start" });
      };
    });
    document.querySelectorAll(".repair-delete").forEach((btn) => {
      btn.onclick = async () => {
        const row = rows.find((r) => String(r.id) === String(btn.dataset.id));
        if (!row || !confirm(`${row.date} ${row.name} 접수기록을 삭제할까요?`)) return;
        try {
          await api(`/api/repair-log/${encodeURIComponent(row.id)}`, { method: "DELETE" });
          rows = rows.filter((r) => String(r.id) !== String(row.id));
          render();
        } catch (e) { alert(e.message); }
      };
    });
  }
  async function load() {
    const data = await api("/api/repair-log?limit=1000");
    rows = Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : [];
    render();
  }
  async function save() {
    try {
      const data = readForm();
      validateForm(data);
      const saved = editingId
        ? await api(`/api/repair-log/${encodeURIComponent(editingId)}`, { method: "PUT", body: JSON.stringify(data) })
        : await api("/api/repair-log", { method: "POST", body: JSON.stringify(data) });
      const idx = rows.findIndex((r) => String(r.id) === String(saved.id));
      if (idx >= 0) rows[idx] = saved; else rows.unshift(saved);
      resetForm();
      render();
      alert("접수대장에 저장되었습니다.");
    } catch (e) { alert(e.message); }
  }
  function csvEscape(v) {
    const s = String(v == null ? "" : v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function exportCsv() {
    const header = ["정리구분", "날짜", "모델명", "성함", "연락처", "수리내역", "수리비", "연락", "결제여부", "결제일시"];
    const lines = [header.join(",")];
    groupedRows(getFilteredRows()).forEach(([key, items]) => {
      items.forEach((r) => lines.push([key, r.date, r.modelName, r.name, r.phone, r.repairDetail, r.repairCost, r.contactStatus, r.paid ? "결제완료" : "미결제", r.paidAt || ""].map(csvEscape).join(",")));
    });
    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `접수대장-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  }
  function printGrouped() {
    const list = getFilteredRows();
    const groups = groupedRows(list);
    const total = list.reduce((s, r) => s + (Number(r.repairCost) || 0), 0);
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>접수대장 출력</title><style>
      body{font-family:'Malgun Gothic',Arial,sans-serif;margin:18px;color:#0f172a} h1{font-size:20px;margin:0 0 8px} .summary{font-size:12px;margin-bottom:14px;color:#475569}
      h2{font-size:15px;margin:18px 0 8px;border-left:4px solid #0f766e;padding-left:8px} table{width:100%;border-collapse:collapse;font-size:11px} th,td{border:1px solid #cbd5e1;padding:6px;vertical-align:top} th{background:#f1f5f9}.tr{text-align:right}.badge{font-weight:700}@media print{@page{size:A4 landscape;margin:10mm} body{margin:0}}
    </style></head><body><h1>농기계 고장 접수대장</h1><div class="summary">총 ${list.length}건 · 미결제 ${list.filter(r=>!r.paid).length}건 · 수리비 ${money(total)}원</div>
    ${groups.map(([key, items]) => `<h2>${esc(key)} · ${items.length}건</h2><table><thead><tr><th>날짜</th><th>모델명</th><th>성함</th><th>연락처</th><th>수리내역</th><th>수리비</th><th>연락</th><th>결제</th></tr></thead><tbody>${items.map(r=>`<tr><td>${esc(r.date)}</td><td>${esc(r.modelName)}</td><td>${esc(r.name)}</td><td>${esc(r.phone)}</td><td>${esc(r.repairDetail)}</td><td class="tr">${money(r.repairCost)}원</td><td>${esc(r.contactStatus)}</td><td class="badge">${r.paid ? "결제완료" : "미결제"}</td></tr>`).join("")}</tbody></table>`).join("")}</body></html>`;
    const frame = document.createElement("iframe");
    frame.style.position="fixed"; frame.style.right="0"; frame.style.bottom="0"; frame.style.width="0"; frame.style.height="0"; frame.style.border="0";
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document; doc.open(); doc.write(html); doc.close();
    setTimeout(()=>{ frame.contentWindow.focus(); frame.contentWindow.print(); setTimeout(()=>frame.remove(), 1000); }, 180);
  }
  function showRepairPage() {
    document.querySelectorAll(".tab").forEach((tab) => tab.classList.toggle("on", tab.id === "tab-repair"));
    document.querySelectorAll("main > div[id^='page-']").forEach((page) => { page.style.display = page.id === "page-repair" ? "block" : "none"; });
    history.pushState({ tab: "repair" }, "", "#repair");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    load().catch((e) => alert(e.message));
  }
  function init() {
    if (!$("page-repair") || !$("tab-repair")) return;
    resetForm();
    $("tab-repair").addEventListener("click", showRepairPage);
    $("repair-save").addEventListener("click", save);
    $("repair-reset").addEventListener("click", resetForm);
    $("repair-refresh").addEventListener("click", () => load().catch((e) => alert(e.message)));
    const importRepairRecords = async () => {
      if (!confirm("거래내역 중 분류파트가 수리인 명세서를 접수대장으로 불러올까요?\n이미 불러온 명세서는 중복 등록하지 않습니다.")) return;
      try {
        const result = await api("/api/repair-log/import-record-repairs", { method: "POST", body: JSON.stringify({}) });
        await load();
        alert(`수리 명세서 불러오기 완료\n추가 ${result.created || 0}건 · 갱신 ${result.updated || 0}건`);
      } catch (e) { alert(e.message); }
    };
    $("repair-import-records") && $("repair-import-records").addEventListener("click", importRepairRecords);
    $("repair-import-records-inline") && $("repair-import-records-inline").addEventListener("click", importRepairRecords);
    $("repair-export-csv").addEventListener("click", exportCsv);
    $("repair-print").addEventListener("click", printGrouped);
    ["repair-filter-search", "repair-filter-start", "repair-filter-end", "repair-filter-paid", "repair-group-by"].forEach((id) => {
      const el = $(id); if (!el) return;
      el.addEventListener(id === "repair-filter-search" ? "input" : "change", render);
    });
    $("repair-filter-reset").addEventListener("click", () => {
      ["repair-filter-search", "repair-filter-start", "repair-filter-end", "repair-filter-paid"].forEach((id) => { if ($(id)) $(id).value = ""; });
      if ($("repair-group-by")) $("repair-group-by").value = "date";
      render();
    });
    ["repair-date", "repair-filter-start", "repair-filter-end"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("click", () => {
        try {
          if (typeof el.showPicker === "function") el.showPicker();
          else el.focus();
        } catch (_) {
          el.focus();
        }
      });
    });
    $("repair-contact-pills").querySelectorAll(".pill").forEach((btn) => btn.addEventListener("click", () => { contactStatus = btn.dataset.value; setPillActive("repair-contact-pills", contactStatus); }));
    $("repair-paid-pills").querySelectorAll(".pill").forEach((btn) => btn.addEventListener("click", () => { paidStatus = btn.dataset.value === "true"; setPillActive("repair-paid-pills", String(paidStatus)); }));
    $("repair-done-pills") && $("repair-done-pills").querySelectorAll(".pill").forEach((btn) => btn.addEventListener("click", () => { repairDoneStatus = btn.dataset.value === "true"; setPillActive("repair-done-pills", String(repairDoneStatus)); }));
    if (location.hash === "#repair") setTimeout(showRepairPage, 0);
  }
  document.addEventListener("DOMContentLoaded", init);
})();
