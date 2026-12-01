/* ============================================================
 * 발주서 작성·기록·인쇄·입고처리
 * (원본 app.js 4463~5416행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
// ============================================================
// 발주서 페이지 모듈 — 평문 추가 코드
// ============================================================
(function () {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  let currentOrder = null;
  let orders = [];
  let orderParts = [];
  let orderGroups = [];
  let pickerTargetRow = null;

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function number(value) {
    return Number(value) || 0;
  }

  function money(value) {
    return number(value).toLocaleString("ko-KR");
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function koreanDate(dateText) {
    const d = String(dateText || today()).split("-");
    return `${d[0] || ""}년 ${Number(d[1] || 0) || ""}월 ${Number(d[2] || 0) || ""}일`;
  }


  async function deleteCurrentSubsidyProjectV65() {
    const projectName = activeProjectName();
    const projectYear = activeProjectYear();
    if (projectName === DEFAULT_PROJECT_NAME && rows.map(normalizeRow).filter((r) => rowProjectName(r) === projectName && rowProjectYear(r) === projectYear).length > 0) {
      if (!confirm(`${projectYear}년 ${projectName} 사업에는 명단이 있습니다.\n정말 이 사업 명단 전체를 삭제할까요?`)) return;
    } else if (!confirm(`${projectYear}년 ${projectName} 사업을 삭제할까요?`)) return;

    const password = prompt("삭제하려면 로그인 비밀번호를 입력해주세요.");
    if (!password) return;

    const result = await api("/api/subsidy-projects/delete-project", {
      method: "POST",
      body: JSON.stringify({ projectName, projectYear, password }),
    });

    removeProjectFromList(projectName, projectYear);
    if (projectName === activeProjectName()) {
      try { localStorage.setItem(PROJECT_KEY, DEFAULT_PROJECT_NAME); } catch (_) {}
    }
    alert(`${projectYear}년 ${projectName} 사업 삭제 완료\n삭제된 명단: ${result.deleted || 0}명`);
    await load();
  }

  async function api(path, options = {}) {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const headers = Object.assign(
      { "Content-Type": "application/json" },
      options.headers || {},
    );
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await window.NAEPO.http(
      API_BASE + path,
      Object.assign({}, options, { headers }),
    );
    const data = await response.json().catch(() => null);
    if (!response.ok)
      throw new Error((data && data.error) || `서버 오류 (${response.status})`);
    return data;
  }


  async function loadOrderInventoryRefs() {
    try {
      const [parts, groups] = await Promise.all([api("/api/parts"), api("/api/groups")]);
      orderParts = Array.isArray(parts) ? parts : [];
      orderGroups = Array.isArray(groups) ? groups : [];
    } catch (error) {
      orderParts = [];
      orderGroups = [];
    }
  }

  function findPartByOrderItem(item) {
    if (item.partId) {
      const found = orderParts.find((p) => p.id === item.partId);
      if (found) return found;
    }
    const iname = String(item.item || "").trim();
    const ispec = String(item.spec || "").trim();
    return orderParts.find((p) => String(p.name || "").trim() === iname && String(p.spec || "").trim() === ispec)
      || orderParts.find((p) => String(p.name || "").trim() === iname)
      || null;
  }

  function ensurePartPickerModal() {
    let modal = $("order-part-picker-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "order-part-picker-modal";
    modal.className = "order-modal-overlay";
    modal.innerHTML = `
      <div class="order-modal-box order-part-picker-box">
        <div class="order-modal-head">
          <strong><i class="fa-solid fa-boxes-stacked"></i> 재고 품목 선택</strong>
          <button type="button" class="ibtn" id="order-part-picker-close"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <input type="text" id="order-part-picker-search" class="order-modal-search" placeholder="품목명 / 규격 / 그룹 검색" />
        <div id="order-part-picker-list" class="order-part-picker-list"></div>
      </div>`;
    document.body.appendChild(modal);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closePartPicker();
    });
    modal.querySelector("#order-part-picker-close").addEventListener("click", closePartPicker);
    modal.querySelector("#order-part-picker-search").addEventListener("input", renderPartPicker);
    return modal;
  }

  function closePartPicker() {
    const modal = $("order-part-picker-modal");
    if (modal) modal.classList.remove("show");
    pickerTargetRow = null;
  }

  function renderPartPicker() {
    const modal = ensurePartPickerModal();
    const q = String(modal.querySelector("#order-part-picker-search").value || "").toLowerCase().trim();
    const list = modal.querySelector("#order-part-picker-list");
    const used = new Set();
    const blocks = [];
    function partMatches(part, groupName) {
      if (!q) return true;
      return [part.name, part.spec, groupName].some((v) => String(v || "").toLowerCase().includes(q));
    }
    orderGroups.forEach((group) => {
      const parts = (group.partIds || [])
        .map((id) => orderParts.find((part) => part.id === id))
        .filter(Boolean)
        .filter((part) => partMatches(part, group.name));
      if (!parts.length) return;
      blocks.push(`<div class="order-part-group ${q ? "" : "is-collapsed"}"><button type="button" class="order-part-group-title"><i class="fa-solid fa-layer-group"></i> ${escapeHtml(group.name)} <span>${parts.length}개</span></button><div class="order-part-group-body">${parts.map((part) => {
        used.add(part.id);
        return partPickCard(part);
      }).join("")}</div></div>`);
    });
    const ungrouped = orderParts.filter((part) => !used.has(part.id)).filter((part) => partMatches(part, "미분류"));
    if (ungrouped.length) {
      blocks.push(`<div class="order-part-group ${q ? "" : "is-collapsed"}"><button type="button" class="order-part-group-title"><i class="fa-solid fa-box"></i> 미분류 품목 <span>${ungrouped.length}개</span></button><div class="order-part-group-body">${ungrouped.map(partPickCard).join("")}</div></div>`);
    }
    list.innerHTML = blocks.join("") || '<div class="empty-td">검색 결과가 없습니다.</div>';
    list.querySelectorAll(".order-part-group-title").forEach((button) => {
      button.addEventListener("click", () => {
        const group = button.closest(".order-part-group");
        group && group.classList.toggle("is-collapsed");
      });
    });
    list.querySelectorAll(".order-part-pick").forEach((button) => {
      button.addEventListener("click", () => {
        const part = orderParts.find((p) => p.id === button.dataset.pid);
        if (part && pickerTargetRow) fillOrderRowFromPart(pickerTargetRow, part);
        closePartPicker();
      });
    });
  }

  function partPickCard(part) {
    return `
      <button type="button" class="order-part-pick" data-pid="${escapeHtml(part.id)}">
        <span><strong>${escapeHtml(part.name)}</strong><small>${escapeHtml(part.spec || "규격 없음")}</small></span>
        <em>재고 ${money(part.stock || 0)}</em>
      </button>`;
  }

  async function openPartPicker(row) {
    pickerTargetRow = row;
    await loadOrderInventoryRefs();
    const modal = ensurePartPickerModal();
    modal.classList.add("show");
    modal.querySelector("#order-part-picker-search").value = "";
    renderPartPicker();
  }

  function fillOrderRowFromPart(row, part) {
    row.dataset.partId = part.id || "";
    row.querySelector(".order-item-name").value = part.name || "";
    row.querySelector(".order-item-spec").value = part.spec || "";
    updatePreview();
  }

  function ensureNewPartModal() {
    let modal = $("order-new-part-modal");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "order-new-part-modal";
    modal.className = "order-modal-overlay";
    modal.innerHTML = `
      <div class="order-modal-box order-new-part-box">
        <div class="order-modal-head">
          <strong><i class="fa-solid fa-circle-plus"></i> 새 재고 품목 등록</strong>
          <button type="button" class="ibtn" id="order-new-part-close"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <p class="order-modal-desc">재고현황에 없는 발주 품목입니다. 등록 후 발주 수량을 자동 입고합니다.</p>
        <div class="g2">
          <div class="field"><label>품목명</label><input type="text" id="order-new-part-name"></div>
          <div class="field"><label>규격</label><input type="text" id="order-new-part-spec"></div>
          <div class="field"><label>기본단가</label><input type="number" id="order-new-part-price" min="0" step="1" value="0"></div>
          <div class="field"><label>초기 재고수량</label><input type="number" id="order-new-part-stock" min="0" step="any" value="0"></div>
          <div class="field"><label>최소 재고</label><input type="number" id="order-new-part-min" min="0" step="any" value="0"></div>
          <div class="field"><label>그룹 선택</label><select id="order-new-part-group"></select></div>
        </div>
        <div class="field" style="margin-top:10px"><label>새 그룹 생성</label><input type="text" id="order-new-part-newgroup" placeholder="새 그룹명 입력 시 이 그룹으로 등록"></div>
        <div class="order-modal-actions">
          <button type="button" class="btn btn-o" id="order-new-part-cancel">취소</button>
          <button type="button" class="btn btn-p" id="order-new-part-save"><i class="fa-solid fa-check"></i> 등록 후 입고</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    modal.querySelector("#order-new-part-close").addEventListener("click", () => modal.classList.remove("show"));
    modal.querySelector("#order-new-part-cancel").addEventListener("click", () => modal.classList.remove("show"));
    return modal;
  }

  function promptNewPartFromOrderItem(item) {
    return new Promise(async (resolve, reject) => {
      await loadOrderInventoryRefs();
      const modal = ensureNewPartModal();
      modal.querySelector("#order-new-part-name").value = item.item || "";
      modal.querySelector("#order-new-part-spec").value = item.spec || "";
      modal.querySelector("#order-new-part-price").value = item.unitPrice || 0;
      modal.querySelector("#order-new-part-stock").value = 0;
      modal.querySelector("#order-new-part-min").value = 0;
      const select = modal.querySelector("#order-new-part-group");
      select.innerHTML = '<option value="">그룹 없음</option>' + orderGroups.map((g) => `<option value="${escapeHtml(g.id)}">${escapeHtml(g.name)}</option>`).join("");
      modal.querySelector("#order-new-part-newgroup").value = "";
      const save = modal.querySelector("#order-new-part-save");
      const handler = async () => {
        try {
          const name = modal.querySelector("#order-new-part-name").value.trim();
          const spec = modal.querySelector("#order-new-part-spec").value.trim();
          const unitPrice = number(modal.querySelector("#order-new-part-price").value);
          const stock = number(modal.querySelector("#order-new-part-stock").value);
          const minStock = number(modal.querySelector("#order-new-part-min").value);
          const groupId = select.value;
          const newGroupName = modal.querySelector("#order-new-part-newgroup").value.trim();
          if (!name) throw new Error("품목명을 입력해주세요.");
          const part = await api("/api/parts", { method: "POST", body: JSON.stringify({ name, spec, unitPrice, stock, minStock, note: "발주 택배 도착 등록" }) });
          if (newGroupName) {
            await api("/api/groups", { method: "POST", body: JSON.stringify({ name: newGroupName, partIds: [part.id] }) });
          } else if (groupId) {
            const group = orderGroups.find((g) => g.id === groupId);
            if (group && !(group.partIds || []).includes(part.id)) {
              await api(`/api/groups/${encodeURIComponent(group.id)}`, { method: "PUT", body: JSON.stringify({ name: group.name, partIds: [...(group.partIds || []), part.id] }) });
            }
          }
          save.removeEventListener("click", handler);
          modal.classList.remove("show");
          resolve(part);
        } catch (error) {
          alert(error.message);
        }
      };
      save.replaceWith(save.cloneNode(true));
      modal.querySelector("#order-new-part-save").addEventListener("click", handler);
      modal.classList.add("show");
    });
  }

  async function receiveOrderItem(orderId, itemIndex) {
    const order = findOrder(orderId);
    if (!order || !Array.isArray(order.items) || !order.items[itemIndex]) return;
    const item = order.items[itemIndex];
    if (item.receivedAt || item.inventoryAddedAt) {
      alert("이미 도착 처리된 품목입니다.");
      return;
    }
    if (!confirm(`${order.orderDate} ${order.title}\n${item.item} ${item.qty || 0}개를 재고에 입고할까요?`)) return;
    try {
      await loadOrderInventoryRefs();
      let part = findPartByOrderItem(item);
      if (!part) part = await promptNewPartFromOrderItem(item);
      await api(`/api/parts/${encodeURIComponent(part.id)}/stock-in`, {
        method: "POST",
        body: JSON.stringify({
          qty: number(item.qty) || 1,
          unitPrice: number(item.unitPrice) || number(part.unitPrice) || 0,
          date: today(),
          note: "발주 택배 도착",
        }),
      });
      const updated = JSON.parse(JSON.stringify(order));
      updated.items[itemIndex].partId = part.id;
      updated.items[itemIndex].receivedAt = new Date().toISOString();
      updated.items[itemIndex].inventoryAddedAt = new Date().toISOString();
      await api(`/api/orders/${encodeURIComponent(order.id)}`, { method: "PUT", body: JSON.stringify(updated) });
      alert("재고 입고 처리되었습니다.");
      await loadOrders();
    } catch (error) {
      alert(error.message);
    }
  }


  async function receiveOrderAll(orderId) {
    const order = findOrder(orderId);
    if (!order || !Array.isArray(order.items)) return;
    const pending = order.items
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => !(item.receivedAt || item.inventoryAddedAt));
    if (!pending.length) {
      alert("이미 모든 품목이 도착 처리되었습니다.");
      return;
    }
    if (!confirm(`${order.orderDate} ${order.title}
미도착 품목 ${pending.length}개를 모두 재고에 입고할까요?`)) return;
    try {
      await loadOrderInventoryRefs();
      const updated = JSON.parse(JSON.stringify(order));
      for (const { item, idx } of pending) {
        let part = findPartByOrderItem(item);
        if (!part) part = await promptNewPartFromOrderItem(item);
        await api(`/api/parts/${encodeURIComponent(part.id)}/stock-in`, {
          method: "POST",
          body: JSON.stringify({
            qty: number(item.qty) || 1,
            unitPrice: number(item.unitPrice) || number(part.unitPrice) || 0,
            date: today(),
            note: "발주 택배 도착",
          }),
        });
        updated.items[idx].partId = part.id;
        updated.items[idx].receivedAt = new Date().toISOString();
        updated.items[idx].inventoryAddedAt = new Date().toISOString();
        const cached = orderParts.find((p) => p.id === part.id);
        if (cached) cached.stock = number(cached.stock) + (number(item.qty) || 1);
      }
      await api(`/api/orders/${encodeURIComponent(order.id)}`, { method: "PUT", body: JSON.stringify(updated) });
      alert(`미도착 품목 ${pending.length}개가 재고에 입고 처리되었습니다.`);
      await loadOrders();
      try { await ut(); await gt(); } catch (_) {}
    } catch (error) {
      alert(error.message || "전체 도착 처리 중 오류가 발생했습니다.");
    }
  }

  function blankRow() {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input type="text" class="order-item-name" placeholder="품목" /></td>
      <td><input type="text" class="order-item-spec" placeholder="규격" /></td>
      <td><input type="number" class="order-item-qty" min="0" step="any" value="1" /></td>
      <td><input type="number" class="order-item-unit" min="0" step="1" value="0" /></td>
      <td><input type="number" class="order-item-amount" min="0" step="1" value="0" /></td>
      <td class="order-row-tools"><button type="button" class="ibtn order-row-pick" title="재고에서 선택"><i class="fa-solid fa-boxes-stacked"></i> 재고선택</button><button type="button" class="ibtn d order-row-remove" title="행 삭제"><i class="fa-solid fa-trash"></i> 삭제</button></td>
    `;
    tr.querySelectorAll("input").forEach((input) =>
      input.addEventListener("input", handleItemInput),
    );
    tr.querySelector(".order-row-pick").addEventListener("click", () => openPartPicker(tr));
    tr.querySelector(".order-row-remove").addEventListener("click", () => {
      tr.remove();
      if (!$("order-item-body").children.length) addRow();
      updatePreview();
    });
    return tr;
  }

  function addRow(item) {
    const body = $("order-item-body");
    if (!body) return;
    const tr = blankRow();
    body.appendChild(tr);
    if (item) {
      tr.dataset.partId = item.partId || "";
      tr.querySelector(".order-item-name").value = item.item || "";
      tr.querySelector(".order-item-spec").value = item.spec || "";
      tr.querySelector(".order-item-qty").value = item.qty || 0;
      tr.querySelector(".order-item-unit").value = item.unitPrice || 0;
      tr.querySelector(".order-item-amount").value = item.amount || 0;
    }
    updatePreview();
  }

  function handleItemInput(event) {
    const tr = event.target.closest("tr");
    if (!tr) return;
    if (event.target.classList.contains("order-item-name") || event.target.classList.contains("order-item-spec")) {
      tr.dataset.partId = "";
    }
    if (
      event.target.classList.contains("order-item-qty") ||
      event.target.classList.contains("order-item-unit")
    ) {
      const qty = number(tr.querySelector(".order-item-qty").value);
      const unit = number(tr.querySelector(".order-item-unit").value);
      tr.querySelector(".order-item-amount").value = Math.round(qty * unit);
    }
    updatePreview();
  }

  function readItems() {
    return Array.from(document.querySelectorAll("#order-item-body tr"))
      .map((tr) => ({
        partId: tr.dataset.partId || "",
        item: tr.querySelector(".order-item-name").value.trim(),
        spec: tr.querySelector(".order-item-spec").value.trim(),
        qty: number(tr.querySelector(".order-item-qty").value),
        unitPrice: number(tr.querySelector(".order-item-unit").value),
        amount: number(tr.querySelector(".order-item-amount").value),
      }))
      .filter(
        (item) =>
          item.item || item.spec || item.qty || item.unitPrice || item.amount,
      );
  }

  function readOrder() {
    const items = readItems();
    const total = items.reduce((sum, item) => sum + number(item.amount), 0);
    return {
      title: $("order-title").value.trim(),
      orderDate: $("order-date").value || today(),
      purpose: $("order-purpose").value.trim(),
      author: $("order-author").value.trim(),
      memo: $("order-memo").value.trim(),
      companyLine: "내포농기계 / 동아아세아농기계",
      items,
      total,
      paymentAmount: total,
    };
  }

  function renderSheet(order) {
    const rows = [...(order.items || [])];
    while (rows.length < 9)
      rows.push({ item: "", spec: "", qty: "", unitPrice: "", amount: "" });
    const body = rows
      .map(
        (item) => `
      <tr>
        <td class="order-text-cell">${escapeHtml(item.item)}</td>
        <td class="order-text-cell">${escapeHtml(item.spec)}</td>
        <td class="order-center order-num-cell">${item.qty ? escapeHtml(item.qty) : ""}</td>
        <td class="order-right order-num-cell">${item.unitPrice ? money(item.unitPrice) : ""}</td>
        <td class="order-right order-num-cell">${item.amount ? money(item.amount) : ""}</td>
      </tr>
    `,
      )
      .join("");

    return `
      <div class="order-doc-title">발 주 및 구 매 품 의 서</div>
      <div class="order-approval-wrap">
        <table class="order-approval-table">
          <colgroup><col class="approval-label-col"><col><col><col></colgroup>
          <tr><th rowspan="2" class="approval-label">결<br>재</th><th>담당</th><th>이사</th><th>대표<br>이사</th></tr>
          <tr><td></td><td></td><td></td></tr>
        </table>
      </div>
      <table class="order-info-table">
        <colgroup><col class="order-info-label-col"><col><col class="order-info-label-col"><col class="order-info-value-short"></colgroup>
        <tr><th>제&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;목</th><td class="order-wrap-cell">${escapeHtml(order.title)}</td><th>시행일자</th><td class="order-center">${escapeHtml(order.orderDate)}</td></tr>
        <tr><th>구입목적</th><td class="order-wrap-cell">${escapeHtml(order.purpose)}</td><th>작 성 자</th><td class="order-center order-wrap-cell">${escapeHtml(order.author)}</td></tr>
        <tr><th>결제금액</th><td colspan="3" class="order-right order-total-cell">${money(order.total)} 원</td></tr>
      </table>
      <table class="order-item-preview-table">
        <colgroup><col><col style="width:20%"><col style="width:12%"><col style="width:20%"><col style="width:20%"></colgroup>
        <thead><tr><th>품 목</th><th>규 격</th><th>수 량</th><th>단 가</th><th>금 액<br><span>부가세포함</span></th></tr></thead>
        <tbody>${body}</tbody>
        <tfoot><tr><th colspan="4">합 계</th><td class="order-right">${money(order.total)} 원</td></tr></tfoot>
      </table>
      <div class="order-special"><strong>특이사항:</strong> <span>${escapeHtml(order.memo)}</span></div>
      <p class="order-closing">상기 금액을 지출하고자 하오니 검토 후 재가하여 주시기 바랍니다.</p>
      <div class="order-date-line">${koreanDate(order.orderDate)}</div>
      <div class="order-company-line">내 포 농 기 계<br>동아아세아농기계</div>
    `;
  }

  function updatePreview() {
    const order = readOrder();
    $("order-total").textContent = money(order.total);
    $("order-preview").innerHTML = renderSheet(order);
  }

  function resetForm(order) {
    currentOrder = order || null;
    $("order-title").value = order ? order.title || "" : "";
    $("order-date").value = order ? order.orderDate || today() : today();
    $("order-purpose").value = order ? order.purpose || "" : "";
    $("order-author").value = order ? order.author || "" : "";
    $("order-memo").value = order ? order.memo || "" : "";
    $("order-item-body").innerHTML = "";
    const items =
      order && Array.isArray(order.items) && order.items.length
        ? order.items
        : [{ qty: 1, unitPrice: 0, amount: 0 }];
    items.forEach(addRow);
    updatePreview();
  }

  function validateOrder(order) {
    if (!order.title) throw new Error("제목을 입력해주세요.");
    if (!order.orderDate) throw new Error("시행일자를 입력해주세요.");
    if (!order.items.length) throw new Error("품목을 1개 이상 입력해주세요.");
  }

  function orderPrintCss() {
    return `
      @page { size: A4 portrait; margin: 4mm; }
      * { box-sizing: border-box; }
      html, body { margin: 0; padding: 0; background: #fff; }
      body { font-family: "Malgun Gothic", "Apple SD Gothic Neo", sans-serif; color: #111827; }
      .order-print-page { width: 202mm; min-height: 289mm; overflow: hidden; margin: 0 auto; background:#fff; }
      .order-sheet {
        width: 202mm;
        min-height: auto;
        margin: 0;
        padding: 6mm 7mm 5mm;
        transform-origin: top left;
        background: #fff;
        color: #111827;
        border: 0;
        box-shadow: none;
        font-size: 11pt;
        line-height: 1.3;
      }
      .order-doc-title { text-align: center; font-size: 21pt; font-weight: 900; letter-spacing: 0.38em; margin: 0 0 5mm; padding-left: 0.38em; }
      .order-approval-wrap { display: flex; justify-content: flex-end; margin-bottom: 3mm; }
      .order-approval-table { width: 68mm; border-collapse: collapse; table-layout: fixed; font-size: 10.2pt; }
      .order-approval-table th, .order-approval-table td, .order-info-table th, .order-info-table td, .order-item-preview-table th, .order-item-preview-table td { border: 1.15px solid #111827; padding: 2.2mm 2mm; overflow: visible; text-overflow: clip; white-space: normal; word-break: break-all; }
      .order-approval-table .approval-label-col { width: 12mm; }
      .order-approval-table th { text-align: center; font-weight: 900; line-height: 1.1; }
      .order-approval-table td { height: 17mm; }
      .order-info-table, .order-item-preview-table { width: 100%; border-collapse: collapse; table-layout: fixed; margin-bottom: 3.4mm; }
      .order-info-label-col { width: 22mm; }
      .order-info-value-short { width: 32mm; }
      .order-info-table th { background: #f8fafc; text-align: center; font-weight: 900; letter-spacing: 0.04em; }
      .order-info-table td { min-height: 9mm; }
      .order-wrap-cell { white-space: normal; word-break: break-all; line-height: 1.26; }
      .order-total-cell { font-weight: 900; font-size: 11.5pt; }
      .order-item-preview-table th { background: #f8fafc; text-align: center; font-weight: 900; }
      .order-item-preview-table thead span { font-size: 8.2pt; font-weight: 700; }
      .order-item-preview-table td { height: 8.2mm; }
      .order-center { text-align: center; }
      .order-right { text-align: right; }
      .order-text-cell { word-break: break-all; white-space: normal; }
      .order-num-cell { white-space: nowrap; word-break: keep-all; }
      .order-special { min-height: 12mm; border: 1.15px solid #111827; padding: 2.2mm; margin-bottom: 4mm; word-break: break-all; white-space: normal; }
      .order-closing { text-align: center; margin: 4.5mm 0 4mm; font-weight: 700; }
      .order-date-line { text-align: center; margin-bottom: 4mm; font-weight: 800; }
      .order-company-line { text-align: center; font-size: 14pt; font-weight: 900; letter-spacing: 0.2em; line-height: 1.35; padding-left: 0.2em; }
      @media print { .order-print-page { margin:0 auto; } .order-sheet { margin: 0; } }
    `;
  }

  async function logOrderAction(order, action) {
    if (!order || !order.id) return;
    try {
      await api(`/api/orders/${encodeURIComponent(order.id)}/activity`, {
        method: "POST",
        body: JSON.stringify({ action: action || "인쇄" }),
      });
    } catch (_) {}
  }

  function printOrder(order) {
    logOrderAction(order, "인쇄");
    const title = escapeHtml(order.title || "발주서");
    const docHtml = `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${title}</title><style>${orderPrintCss()}</style></head><body><div class="order-print-page"><div class="order-sheet">${renderSheet(order)}</div></div><script>function fitOrder(){var page=document.querySelector('.order-print-page');var sheet=document.querySelector('.order-sheet');if(!page||!sheet)return;sheet.style.transform='scale(1)';sheet.style.width='202mm';var sx=page.clientWidth/sheet.scrollWidth;var sy=page.clientHeight/sheet.scrollHeight;var sc=Math.min(1,sx,sy)*0.996;sheet.style.transform='scale('+sc+')';sheet.style.width=(202/sc)+'mm';}window.onbeforeprint=fitOrder;<\/script></body></html>`;

    const oldFrame = document.getElementById("order-print-frame");
    if (oldFrame && oldFrame.parentNode) oldFrame.parentNode.removeChild(oldFrame);

    const frame = document.createElement("iframe");
    frame.id = "order-print-frame";
    frame.setAttribute("title", "발주서 인쇄");
    frame.style.position = "fixed";
    frame.style.right = "0";
    frame.style.bottom = "0";
    frame.style.width = "1px";
    frame.style.height = "1px";
    frame.style.opacity = "0";
    frame.style.pointerEvents = "none";
    frame.style.border = "0";
    document.body.appendChild(frame);

    const cleanup = () => {
      setTimeout(() => {
        if (frame.parentNode) frame.parentNode.removeChild(frame);
      }, 1200);
    };

    try {
      const doc = frame.contentWindow.document;
      doc.open();
      doc.write(docHtml);
      doc.close();
      setTimeout(() => {
        try {
          const win = frame.contentWindow;
          if (!win) throw new Error("print frame unavailable");
          if (typeof win.fitOrder === "function") win.fitOrder();
          win.focus();
          win.print();
          cleanup();
        } catch (err) {
          cleanup();
          const popup = window.open("", "_blank", "width=900,height=900");
          if (!popup) {
            alert("인쇄창을 열 수 없습니다. 브라우저 팝업/인쇄 권한을 확인해주세요.");
            return;
          }
          popup.document.open();
          popup.document.write(docHtml.replace("window.onbeforeprint=fitOrder;", "window.onload=function(){setTimeout(function(){fitOrder();window.focus();window.print();},180);};window.onbeforeprint=fitOrder;"));
          popup.document.close();
        }
      }, 180);
    } catch (err) {
      cleanup();
      alert("발주서 인쇄 준비 중 오류가 발생했습니다. 새로고침 후 다시 시도해주세요.");
    }
  }

  function downloadOrder(order) {
    logOrderAction(order, "다운로드");
    if (typeof XLSX === "undefined") {
      alert("엑셀 라이브러리를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.");
      return;
    }
    const filenameDate = (order.orderDate || today()).replace(/-/g, "");
    const safeTitle = (order.title || "발주서").replace(/[\/:*?"<>|]/g, "_");
    const items = Array.isArray(order.items) ? order.items : [];
    const rows = [];
    rows.push(["발 주 및 구 매 품 의 서", "", "", "", "", "", "", ""]);
    rows.push(["", "", "", "", "결재", "담당", "이사", "대표이사"]);
    rows.push(["", "", "", "", "", "", "", ""]);
    rows.push(["제목", order.title || "", "", "", "시행일자", order.orderDate || "", "", ""]);
    rows.push(["구입목적", order.purpose || "", "", "", "작성자", order.author || "", "", ""]);
    rows.push(["결제금액", order.total || 0, "", "", "", "", "", ""]);
    rows.push(["", "", "", "", "", "", "", ""]);
    rows.push(["품목", "", "규격", "", "수량", "단가", "금액(부가세포함)", ""]);
    const itemStart = rows.length;
    const printableItems = items.length ? items : [{ qty: 1, unitPrice: 0, amount: 0 }];
    printableItems.forEach((item) => rows.push([
      item.item || "", "", item.spec || "", "", item.qty || "", item.unitPrice || 0, item.amount || 0, ""
    ]));
    while (rows.length < itemStart + 7) rows.push(["", "", "", "", "", "", "", ""]);
    const totalRow = rows.length;
    rows.push(["합계", "", "", "", "", "", order.total || 0, ""]);
    rows.push(["", "", "", "", "", "", "", ""]);
    const memoRow = rows.length;
    rows.push(["특이사항", order.memo || "", "", "", "", "", "", ""]);
    rows.push(["", "", "", "", "", "", "", ""]);
    const closingRow = rows.length;
    rows.push(["상기 금액을 지출하고자 하오니 검토 후 재가하여 주시기 바랍니다.", "", "", "", "", "", "", ""]);
    const dateRow = rows.length;
    rows.push([koreanDate(order.orderDate), "", "", "", "", "", "", ""]);
    const companyRow = rows.length;
    rows.push(["내 포 농 기 계", "", "", "", "", "", "", ""]);
    rows.push(["동아아세아농기계", "", "", "", "", "", "", ""]);

    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws["!cols"] = [
      { wch: 11 }, { wch: 17 }, { wch: 14 }, { wch: 13 },
      { wch: 9 }, { wch: 13 }, { wch: 15 }, { wch: 13 },
    ];
    ws["!rows"] = rows.map((_, i) => ({ hpt: i === 0 ? 26 : i === memoRow ? 34 : i >= closingRow ? 24 : 21 }));
    const merges = [
      [0,0,0,7], [1,4,2,4],
      [3,1,3,3], [3,5,3,7], [4,1,4,3], [4,5,4,7], [5,1,5,7],
      [7,0,7,1], [7,2,7,3], [7,6,7,7],
      [totalRow,0,totalRow,5], [totalRow,6,totalRow,7],
      [memoRow,1,memoRow,7], [closingRow,0,closingRow,7], [dateRow,0,dateRow,7], [companyRow,0,companyRow,7], [companyRow+1,0,companyRow+1,7]
    ];
    for (let r = itemStart; r < totalRow; r++) {
      merges.push([r,0,r,1], [r,2,r,3], [r,6,r,7]);
    }
    ws["!merges"] = merges.map(([r1,c1,r2,c2]) => ({ s: { r:r1, c:c1 }, e: { r:r2, c:c2 } }));

    const border = {
      top: { style: "thin", color: { rgb: "111827" } },
      bottom: { style: "thin", color: { rgb: "111827" } },
      left: { style: "thin", color: { rgb: "111827" } },
      right: { style: "thin", color: { rgb: "111827" } },
    };
    const center = { vertical: "center", horizontal: "center", wrapText: true };
    const left = { vertical: "center", horizontal: "left", wrapText: true };
    const right = { vertical: "center", horizontal: "right", wrapText: true };
    function setCell(r, c, style = {}) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) ws[ref] = { t: "s", v: "" };
      ws[ref].s = Object.assign({
        font: { name: "맑은 고딕", sz: 10 },
        alignment: center,
      }, style);
    }
    const range = XLSX.utils.decode_range(ws["!ref"]);
    for (let R = range.s.r; R <= range.e.r; R++) {
      for (let C = range.s.c; C <= range.e.c; C++) {
        const ref = XLSX.utils.encode_cell({ r: R, c: C });
        if (!ws[ref]) ws[ref] = { t: "s", v: "" };
        const isTable = (R >= 1 && R <= 5) || (R >= 7 && R <= totalRow) || R === memoRow;
        ws[ref].s = {
          font: { name: "맑은 고딕", sz: R === 0 ? 18 : 10, bold: R === 0 || C === 0 || R === 7 || R === totalRow },
          alignment: C === 1 || C === 2 || C === 3 ? left : (C >= 5 || R === totalRow ? right : center),
          border: isTable ? border : undefined,
          fill: (R === 7 || C === 0 || R === totalRow) && isTable ? { patternType: "solid", fgColor: { rgb: "F8FAFC" } } : undefined,
        };
      }
    }
    setCell(0, 0, { font: { name: "맑은 고딕", sz: 18, bold: true }, alignment: { vertical: "center", horizontal: "center", wrapText: true } });
    for (let r = itemStart; r < totalRow; r++) {
      [5,6].forEach((c) => {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (ws[ref]) ws[ref].z = "#,##0";
      });
    }
    [1,6].forEach((c) => {
      const ref = XLSX.utils.encode_cell({ r: totalRow, c });
      if (ws[ref]) ws[ref].z = "#,##0";
    });
    ws["!printHeaderRows"] = 0;
    ws["!margins"] = { left: 0.25, right: 0.25, top: 0.35, bottom: 0.35, header: 0.1, footer: 0.1 };
    ws["!pageSetup"] = { paperSize: 9, orientation: "portrait", fitToWidth: 1, fitToHeight: 1 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "발주서");
    XLSX.writeFile(wb, `${filenameDate}_${safeTitle}.xlsx`);
  }

  function setOrderPreviewVisible(visible) {
    const card = $("order-preview-card");
    const layout = document.querySelector("#page-order .order-layout");
    const openBtn = $("order-preview-open");
    if (!card || !layout) return;
    card.style.display = visible ? "block" : "none";
    layout.classList.toggle("preview-closed", !visible);
    if (openBtn) openBtn.style.display = visible ? "none" : "inline-flex";
  }

  function getFilteredOrders() {
    const q = String($("order-filter-search") ? $("order-filter-search").value : "").toLowerCase().trim();
    const start = $("order-filter-start") ? $("order-filter-start").value : "";
    const end = $("order-filter-end") ? $("order-filter-end").value : "";
    const arrival = $("order-filter-arrival") ? $("order-filter-arrival").value : "";
    return orders.filter((order) => {
      const date = order.orderDate || "";
      if (start && date < start) return false;
      if (end && date > end) return false;
      const items = Array.isArray(order.items) ? order.items : [];
      if (arrival === "pending" && !items.some((item) => !(item.receivedAt || item.inventoryAddedAt))) return false;
      if (arrival === "done" && items.some((item) => !(item.receivedAt || item.inventoryAddedAt))) return false;
      if (q) {
        const text = [
          order.title,
          order.purpose,
          order.author,
          order.memo,
          ...items.flatMap((item) => [item.item, item.spec]),
        ].join(" ").toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }

  function renderOrderHistory() {
    const body = $("order-history-body");
    if (!body) return;
    const filtered = getFilteredOrders();
    $("order-history-summary").textContent =
      `저장된 발주서 ${orders.length}건 · 표시 ${filtered.length}건`;
    if (!orders.length) {
      body.innerHTML =
        '<tr><td colspan="5" class="empty-td">저장된 발주서 기록이 없습니다.</td></tr>';
      return;
    }
    if (!filtered.length) {
      body.innerHTML =
        '<tr><td colspan="5" class="empty-td">필터 조건에 맞는 발주서가 없습니다.</td></tr>';
      return;
    }
    body.innerHTML = filtered
      .map(
        (order) => `
        <tr>
          <td class="order-history-date">${escapeHtml(order.orderDate)}</td>
          <td><strong class="order-history-title">${escapeHtml(order.title)}</strong><br><small class="order-history-purpose">${escapeHtml(order.purpose || "-")}</small>${Array.isArray(order.activities) && order.activities.length ? `<div class="order-history-activity"><i class="fa-solid fa-clock-rotate-left"></i> 최근 기록: ${escapeHtml(order.activities[order.activities.length - 1].action || "인쇄")} · ${escapeHtml(String(order.activities[order.activities.length - 1].createdAt || "").replace("T", " ").slice(0, 16))}</div>` : ""}<div class="order-history-items compact all-items">${(order.items || []).map((item, idx) => `<span class="order-history-item"><span class="ohi-main"><b>${escapeHtml(item.item || "품목")}</b><small>${escapeHtml(item.spec || "")}</small></span><em>${money(item.qty || 0)}개</em>${item.receivedAt || item.inventoryAddedAt ? '<em class="arrived">도착완료</em>' : `<button type="button" class="order-arrival-btn" data-id="${escapeHtml(order.id)}" data-idx="${idx}">택배 도착</button>`}</span>`).join("")}</div></td>
          <td>${escapeHtml(order.author || "-")}</td>
          <td class="tr">${money(order.total || order.paymentAmount)} 원</td>
          <td>
            <div class="ibtns">
              <button type="button" class="ibtn order-history-view" data-id="${escapeHtml(order.id)}"><i class="fa-solid fa-eye"></i> 보기</button>
              <button type="button" class="ibtn order-history-print" data-id="${escapeHtml(order.id)}" style="color:#0284c7"><i class="fa-solid fa-print"></i> 인쇄</button>
              ${(order.items || []).some((item) => !(item.receivedAt || item.inventoryAddedAt)) ? `<button type="button" class="ibtn order-arrival-all-btn" data-id="${escapeHtml(order.id)}" style="color:#0f766e"><i class="fa-solid fa-boxes-packing"></i> 전체 도착</button>` : ""}
              <button type="button" class="ibtn order-history-download" data-id="${escapeHtml(order.id)}" style="color:#047857"><i class="fa-solid fa-download"></i> 다운로드</button>
              <button type="button" class="ibtn d order-history-delete" data-id="${escapeHtml(order.id)}"><i class="fa-solid fa-trash"></i> 삭제</button>
            </div>
          </td>
        </tr>
      `,
      )
      .join("");
    bindHistoryButtons();
  }

  async function loadOrders() {
    const body = $("order-history-body");
    if (!body) return;
    body.innerHTML =
      '<tr><td colspan="5" class="empty-td">발주서 기록을 불러오는 중입니다.</td></tr>';
    try {
      orders = await api("/api/orders");
      renderOrderHistory();
    } catch (error) {
      body.innerHTML = `<tr><td colspan="5" class="empty-td">${escapeHtml(error.message)}</td></tr>`;
    }
  }

  function findOrder(id) {
    return orders.find((order) => order.id === id);
  }

  function bindHistoryButtons() {
    document.querySelectorAll(".order-history-view").forEach((button) =>
      button.addEventListener("click", () => {
        const order = findOrder(button.dataset.id);
        if (!order) return;
        resetForm(order);
        setOrderPreviewVisible(true);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }),
    );
    document.querySelectorAll(".order-history-print").forEach((button) =>
      button.addEventListener("click", () => {
        const order = findOrder(button.dataset.id);
        if (order) printOrder(order);
      }),
    );
    document.querySelectorAll(".order-history-download").forEach((button) =>
      button.addEventListener("click", () => {
        const order = findOrder(button.dataset.id);
        if (order) downloadOrder(order);
      }),
    );
    document.querySelectorAll(".order-arrival-btn").forEach((button) =>
      button.addEventListener("click", () => receiveOrderItem(button.dataset.id, Number(button.dataset.idx))),
    );
    document.querySelectorAll(".order-arrival-all-btn").forEach((button) =>
      button.addEventListener("click", () => receiveOrderAll(button.dataset.id)),
    );
    document.querySelectorAll(".order-history-delete").forEach((button) =>
      button.addEventListener("click", async () => {
        const order = findOrder(button.dataset.id);
        if (
          !order ||
          !confirm(
            `발주서 기록을 삭제할까요?\n\n${order.orderDate} ${order.title}`,
          )
        )
          return;
        try {
          await api(`/api/orders/${encodeURIComponent(order.id)}`, {
            method: "DELETE",
          });
          await loadOrders();
        } catch (error) {
          alert(error.message);
        }
      }),
    );
  }

  function showOrderPage() {
    document
      .querySelectorAll(".tab")
      .forEach((tab) => tab.classList.remove("on"));
    $("tab-order").classList.add("on");
    document.querySelectorAll("main > div[id^='page-']").forEach((page) => {
      page.style.display = page.id === "page-order" ? "block" : "none";
    });
    history.pushState({ tab: "order" }, "", "#order");
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    loadOrders();
    updatePreview();
  }

  function initOrderPage() {
    if (!$("page-order")) return;
    $("tab-order").addEventListener("click", showOrderPage);
    $("order-add-row").addEventListener("click", () => addRow());
    [
      "order-title",
      "order-date",
      "order-purpose",
      "order-author",
      "order-memo",
    ].forEach((id) => {
      $(id).addEventListener("input", updatePreview);
      $(id).addEventListener("change", updatePreview);
    });
    $("order-reset").addEventListener("click", () => resetForm());
    $("order-print").addEventListener("click", () => printOrder(readOrder()));
    $("order-preview-close").addEventListener("click", () => setOrderPreviewVisible(false));
    $("order-preview-open").addEventListener("click", () => setOrderPreviewVisible(true));
    $("order-refresh").addEventListener("click", loadOrders);
    ["order-filter-search", "order-filter-start", "order-filter-end", "order-filter-arrival"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener(id === "order-filter-search" ? "input" : "change", renderOrderHistory);
      if (id === "order-filter-start" || id === "order-filter-end") {
        el.addEventListener("click", () => { if (el.showPicker) el.showPicker(); else el.focus(); });
        el.addEventListener("focus", () => { if (el.showPicker) { try { el.showPicker(); } catch (_) {} } });
      }
    });
    $("order-filter-reset") && $("order-filter-reset").addEventListener("click", () => {
      ["order-filter-search", "order-filter-start", "order-filter-end", "order-filter-arrival"].forEach((id) => {
        const el = $(id);
        if (el) el.value = "";
      });
      renderOrderHistory();
    });
    $("order-save").addEventListener("click", async () => {
      try {
        const order = readOrder();
        validateOrder(order);
        const saved = await api("/api/orders", {
          method: "POST",
          body: JSON.stringify(order),
        });
        alert(`${saved.orderDate} 발주서 기록이 저장되었습니다.`);
        resetForm();
        await loadOrders();
      } catch (error) {
        alert(error.message);
      }
    });
    resetForm();
    setOrderPreviewVisible(true);
    // 로그인 전에는 불러오지 않음(401 오류 방지). 발주서 화면을 열 때 다시 불러온다.
    try { if (sessionStorage.getItem(TOKEN_KEY)) loadOrderInventoryRefs(); } catch (_) {}
    if (location.hash === "#order") setTimeout(showOrderPage, 0);
  }

  document.addEventListener("DOMContentLoaded", initOrderPage);
})();
