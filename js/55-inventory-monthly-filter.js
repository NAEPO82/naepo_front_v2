/* ============================================================
 * 월말정산·재고 보고 물품구분 필터 (v77.6)
 * (원본 app.js 10725~11234행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v77.6-inventory-monthly-category-filter-fix-20260727 =====
   월말정산/재고 보고의 물품구분 필터 보완
   - 재고 품목의 구형 값(계통/자체)도 계통물품/자체물품으로 정규화
   - 거래내역의 분류(cat)가 계통/자체이면 출고 분류에 우선 반영
   - 예전 거래처럼 재고 출고 로그가 없더라도 거래내역 품목을 보완행으로 집계
   - 실제 재고 원본과 거래내역 원본은 수정하지 않고 보고서 표시만 보완
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const token = () => {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; }
    catch (_) { return ""; }
  };
  const safe = (v) => String(v == null ? "" : v)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
  const money = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  const asArray = (payload) => Array.isArray(payload)
    ? payload
    : payload && Array.isArray(payload.items)
      ? payload.items
      : [];

  async function api(path) {
    const headers = {};
    const t = token();
    if (t) headers.Authorization = "Bearer " + t;
    const res = await window.NAEPO.http(API_BASE + path, { headers });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }

  async function fetchAll(path, limit = 500) {
    const all = [];
    const seen = new Set();
    let page = 1;
    let pages = 1;
    do {
      const join = path.includes("?") ? "&" : "?";
      const payload = await api(`${path}${join}page=${page}&limit=${limit}`);
      const rows = asArray(payload);
      const isPlainArrayPayload = Array.isArray(payload);
      rows.forEach((row, idx) => {
        const key = String(row && row.id ? row.id : `${page}|${idx}|${JSON.stringify(row)}`);
        if (seen.has(key)) return;
        seen.add(key);
        all.push(row);
      });
      const reportedPages = Number(payload && payload.pages);
      if (isPlainArrayPayload) pages = page;
      else if (reportedPages > 0) pages = reportedPages;
      else pages = rows.length < limit ? page : page + 1;
      page += 1;
      if (page > 200) break;
    } while (page <= pages);
    return all;
  }

  function today() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function monthStart() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  }

  function normalizeInventoryClass(value, fallback = "일반판매") {
    const raw = String(value || "").trim();
    if (!raw) return fallback;
    if (/계통/.test(raw)) return "계통물품";
    if (/자체/.test(raw)) return "자체물품";
    if (/수리/.test(raw)) return "수리부품";
    if (/보조/.test(raw)) return "보조사업";
    if (/일반|판매/.test(raw)) return "일반판매";
    return fallback || raw;
  }

  function partInventoryClass(part) {
    if (!part) return "일반판매";
    return normalizeInventoryClass(
      part.inventoryClass || part.itemClass || part.saleType || part.classification || part.category,
      "일반판매",
    );
  }

  function recordInventoryClass(record) {
    if (!record) return "";
    return normalizeInventoryClass(
      record.cat || record.category || record.majorCategory || record.saleType || record.partClass,
      "",
    );
  }


  function buildInferredPartClasses(parts, records, from, to) {
    const partMap = new Map(parts.map((part) => [String(part.id), part]));
    const candidates = new Map();
    records.forEach((record) => {
      const date = recordDate(record);
      if (!date || (from && date < from) || (to && date > to)) return;
      const cls = recordInventoryClass(record);
      if (!cls || cls === "일반판매") return;
      (Array.isArray(record.items) ? record.items : []).forEach((item) => {
        const part = findPart(parts, partMap, item);
        const name = exactItemName(item) || String(part && part.name || "").trim();
        const keys = [];
        if (part && part.id) keys.push(`id:${part.id}`);
        if (name) keys.push(`name:${name}`);
        keys.forEach((key) => {
          if (!candidates.has(key)) candidates.set(key, new Set());
          candidates.get(key).add(cls);
        });
      });
    });
    const inferred = new Map();
    candidates.forEach((classes, key) => {
      if (classes.size === 1) inferred.set(key, [...classes][0]);
    });
    return inferred;
  }

  function stripGroupPrefix(value) {
    return String(value || "").replace(/^\[[^\]]+\]\s*/, "").trim();
  }

  function exactItemName(item) {
    return stripGroupPrefix(item && (item.item || item.name || item.partName || ""));
  }

  function findPart(parts, partMap, itemOrLog) {
    const partId = String(itemOrLog && itemOrLog.partId || "").trim();
    if (partId && partMap.has(partId)) return partMap.get(partId);
    const rawName = String(itemOrLog && (itemOrLog.partName || itemOrLog.item || itemOrLog.name) || "").trim();
    const baseName = stripGroupPrefix(rawName);
    return parts.find((p) => String(p.name || "").trim() === rawName)
      || parts.find((p) => String(p.name || "").trim() === baseName)
      || null;
  }

  function recordDate(record) {
    return String(record && record.date || "").slice(0, 10);
  }

  function customerFromRecord(record, fallback) {
    if (!record) return String(fallback || "미지정").replace(/님$/, "");
    const company = String(record.company || "").trim();
    const name = String(record.name || "").trim();
    const region = String(record.region || "").trim();
    if (company && company !== "-") return company;
    if (name && name !== "-") return name;
    return region || String(fallback || "미지정").replace(/님$/, "");
  }

  function rowAmount(row) {
    if (row && row.amountOverride !== undefined && row.amountOverride !== null) {
      return Number(row.amountOverride) || 0;
    }
    return (Number(row && row.qty) || 0) * (Number(row && row.unitPrice) || 0);
  }

  function groupRows(list, keyFn) {
    const map = new Map();
    list.forEach((r) => {
      const keyObj = keyFn(r);
      const key = typeof keyObj === "string" ? keyObj : keyObj.key;
      const cur = map.get(key) || Object.assign({
        key,
        count: 0,
        qty: 0,
        amount: 0,
        latest: "",
        itemSet: new Set(),
        itemQtyMap: new Map(),
      }, typeof keyObj === "string" ? {} : keyObj);
      const qty = Number(r.qty) || 0;
      cur.count += 1;
      cur.qty += qty;
      cur.amount += rowAmount(r);
      if (r.partName) {
        cur.itemSet.add(r.partName);
        cur.itemQtyMap.set(r.partName, (cur.itemQtyMap.get(r.partName) || 0) + qty);
      }
      if (!cur.latest || String(r.date || "") > cur.latest) cur.latest = String(r.date || "");
      map.set(key, cur);
    });
    return [...map.values()].map((x) => {
      const itemEntries = x.itemQtyMap
        ? [...x.itemQtyMap.entries()].map(([name, qty]) => `${name} ${money(qty)}개`)
        : [];
      const visibleItems = itemEntries.slice(0, 3);
      const itemSummary = itemEntries.length > 3
        ? `${visibleItems.join(" / ")} 외 ${money(itemEntries.length - 3)}종`
        : visibleItems.join(" / ");
      return Object.assign(x, {
        itemCount: x.itemSet ? x.itemSet.size : 0,
        itemSummary,
      });
    });
  }

  function ensureModal() {
    let modal = $("inventory-monthly-report-modal-v65");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "inventory-monthly-report-modal-v65";
    modal.className = "inventory-monthly-report-modal-v65";
    modal.innerHTML = `
      <div class="inventory-monthly-backdrop" data-monthly-close="1"></div>
      <div class="inventory-monthly-box">
        <div class="inventory-monthly-head">
          <strong><i class="fa-solid fa-chart-column"></i> 월말정산 / 재고 보고</strong>
          <div class="inventory-monthly-head-actions-v78">
            <label class="inventory-monthly-print-scope-v78">인쇄 범위
              <select id="inventory-monthly-print-scope-v78">
                <option value="summary">정산 요약본 (권장)</option>
                <option value="out-detail">요약 + 출고상세</option>
                <option value="full">전체 + 재고목록</option>
              </select>
            </label>
            <button type="button" class="btn btn-o btn-sm" id="inventory-monthly-print-v65"><i class="fa-solid fa-print"></i> 인쇄</button>
            <button type="button" class="btn btn-o btn-sm" data-monthly-close="1"><i class="fa-solid fa-xmark"></i> 닫기</button>
          </div>
        </div>
        <div class="inventory-monthly-filter">
          <label>시작일<input type="date" id="monthly-from-v65"></label>
          <label>종료일<input type="date" id="monthly-to-v65"></label>
          <label>물품구분<select id="monthly-class-v65"><option value="">전체</option><option value="계통물품">계통물품</option><option value="자체물품">자체물품</option><option value="일반판매">일반판매</option><option value="수리부품">수리부품</option><option value="보조사업">보조사업</option></select></label>
          <label>농협/거래처<input id="monthly-customer-v65" placeholder="예: 홍성농협"></label>
          <label>품목명<input id="monthly-part-v65" placeholder="예: 분무기"></label>
          <button type="button" class="btn btn-p btn-sm" id="monthly-run-v65"><i class="fa-solid fa-rotate"></i> 조회</button>
        </div>
        <div id="inventory-monthly-body-v65"></div>
      </div>`;
    document.body.appendChild(modal);
    $("monthly-from-v65").value = monthStart();
    $("monthly-to-v65").value = today();
    return modal;
  }

  function table(title, headers, rows, rowFn, sectionClass = "") {
    return `<section class="monthly-print-section ${safe(sectionClass)}"><h4>${safe(title)}</h4><table class="monthly-table"><thead><tr>${headers.map((h) => `<th>${safe(h)}</th>`).join("")}</tr></thead><tbody>${rows.length ? rows.map(rowFn).join("") : `<tr><td colspan="${headers.length}" class="empty">내역 없음</td></tr>`}</tbody></table></section>`;
  }

  function buildActualOutRows(parts, records, logs, from, to) {
    const partMap = new Map(parts.map((p) => [String(p.id), p]));
    const recordMap = new Map(records.map((r) => [String(r.id), r]));
    return logs
      .filter((log) => {
        if (String(log.type || "") !== "out") return false;
        const related = recordMap.get(String(log.relatedRecordId || ""));
        const date = String(log.date || recordDate(related) || "").slice(0, 10);
        if (from && date < from) return false;
        if (to && date > to) return false;
        return true;
      })
      .map((log) => {
        const record = recordMap.get(String(log.relatedRecordId || ""));
        const part = findPart(parts, partMap, log) || {};
        const transactionClass = recordInventoryClass(record);
        const inventoryClass = transactionClass || partInventoryClass(part);
        return Object.assign({}, log, {
          date: String(log.date || recordDate(record) || "").slice(0, 10),
          partName: log.partName || part.name || "-",
          customer: customerFromRecord(record, log.relatedRecordCustomer),
          inventoryClass,
          storageLocation: part.storageLocation || part.location || "",
          source: "재고 출고기록",
          sourceType: "inventory-log",
        });
      });
  }

  function buildRecordSupplementRows(parts, records, actualRows, from, to) {
    const partMap = new Map(parts.map((p) => [String(p.id), p]));
    const actualQty = new Map();
    const actualRecordIds = new Set();

    actualRows.forEach((row) => {
      const recordId = String(row.relatedRecordId || "");
      if (recordId) actualRecordIds.add(recordId);
      const part = findPart(parts, partMap, row);
      const name = stripGroupPrefix(row.partName || part && part.name || "");
      const identity = String(row.partId || part && part.id || `name:${name}`);
      if (!recordId || !identity) return;
      const key = `${recordId}|${identity}`;
      actualQty.set(key, (actualQty.get(key) || 0) + (Number(row.qty) || 0));
    });

    const supplement = [];
    records.forEach((record) => {
      const date = recordDate(record);
      if (!date || (from && date < from) || (to && date > to)) return;
      const recordId = String(record.id || "");
      const inventoryClass = recordInventoryClass(record);
      const items = Array.isArray(record.items) ? record.items : [];

      if (items.length) {
        items.forEach((item) => {
          const part = findPart(parts, partMap, item);
          const name = exactItemName(item) || String(part && part.name || "").trim();
          if (!name) return;
          const qty = Number(item.qty) || 0;
          if (qty <= 0) return;
          const identity = String(item.partId || part && part.id || `name:${name}`);
          const key = `${recordId}|${identity}`;
          const loggedQty = actualQty.get(key) || 0;
          const missingQty = Math.max(0, qty - loggedQty);
          if (missingQty <= 0) return;
          actualQty.set(key, loggedQty + missingQty);
          const unitPrice = Number(item.price) || (Number(item.amount) && qty ? Number(item.amount) / qty : Number(part && part.unitPrice) || 0);
          const amountOverride = Number(item.amount) && qty ? Number(item.amount) * (missingQty / qty) : missingQty * unitPrice;
          supplement.push({
            id: `record-supplement-${recordId}-${identity}`,
            date,
            partId: item.partId || part && part.id || "",
            partName: name,
            type: "out",
            qty: missingQty,
            unitPrice,
            amountOverride,
            relatedRecordId: recordId,
            customer: customerFromRecord(record, ""),
            inventoryClass: inventoryClass || partInventoryClass(part),
            storageLocation: part && (part.storageLocation || part.location) || "",
            note: "재고 출고기록이 없는 거래내역을 보고서에 보완 표시",
            source: "거래내역 보완",
            sourceType: "record-supplement",
          });
        });
        return;
      }

      if (actualRecordIds.has(recordId)) return;
      const legacyName = stripGroupPrefix(record.part || record.note || "구형 거래기록") || "구형 거래기록";
      const supplyAmount = Number(record.amount) || 0;
      supplement.push({
        id: `record-legacy-${recordId}`,
        date,
        partId: "",
        partName: legacyName,
        type: "out",
        qty: 1,
        unitPrice: supplyAmount,
        amountOverride: supplyAmount,
        relatedRecordId: recordId,
        customer: customerFromRecord(record, ""),
        inventoryClass: inventoryClass || "일반판매",
        storageLocation: "",
        note: "품목 상세/재고 출고기록이 없는 구형 거래내역",
        source: "구형 거래내역",
        sourceType: "legacy-record",
      });
    });
    return supplement;
  }

  function render(parts, logs, records) {
    const cls = $("monthly-class-v65")?.value || "";
    const customerQ = String($("monthly-customer-v65")?.value || "").trim().toLowerCase();
    const partQ = String($("monthly-part-v65")?.value || "").trim().toLowerCase();
    const from = $("monthly-from-v65")?.value || "";
    const to = $("monthly-to-v65")?.value || "";

    const inferredPartClasses = buildInferredPartClasses(parts, records, from, to);
    const normalizedParts = parts.map((part) => {
      const rawClass = String(part.inventoryClass || part.itemClass || part.saleType || part.classification || part.category || "").trim();
      const explicitClass = partInventoryClass(part);
      const nameKey = `name:${String(part.name || "").trim()}`;
      const inferredClass = inferredPartClasses.get(`id:${part.id}`) || inferredPartClasses.get(nameKey) || "";
      const useInferred = Boolean(inferredClass && (!rawClass || explicitClass === "일반판매"));
      return Object.assign({}, part, {
        inventoryClass: useInferred ? inferredClass : explicitClass,
        inventoryClassInferred: useInferred,
        storageLocation: part.storageLocation || part.location || "",
      });
    });

    const filteredParts = normalizedParts.filter((part) => {
      if (cls && part.inventoryClass !== cls) return false;
      if (partQ && !String(part.name || "").toLowerCase().includes(partQ)) return false;
      return true;
    });

    const actualRows = buildActualOutRows(normalizedParts, records, logs, from, to);
    const supplementRows = buildRecordSupplementRows(normalizedParts, records, actualRows, from, to);
    const outRows = actualRows.concat(supplementRows).filter((row) => {
      if (cls && row.inventoryClass !== cls) return false;
      if (customerQ && !String(row.customer || "").toLowerCase().includes(customerQ)) return false;
      if (partQ && !String(row.partName || "").toLowerCase().includes(partQ)) return false;
      return true;
    });

    const inventoryValue = filteredParts.reduce((sum, part) => sum + (Number(part.stock) || 0) * (Number(part.unitPrice) || 0), 0);
    const outQty = outRows.reduce((sum, row) => sum + (Number(row.qty) || 0), 0);
    const outAmount = outRows.reduce((sum, row) => sum + rowAmount(row), 0);
    const shortage = filteredParts.filter((part) => Number(part.minStock) > 0 && Number(part.stock) <= Number(part.minStock));
    const supplementCount = outRows.filter((row) => row.sourceType !== "inventory-log").length;

    const byCustomer = groupRows(outRows, (row) => row.customer)
      .sort((a, b) => b.amount - a.amount || String(a.key).localeCompare(String(b.key), "ko-KR"));
    const byDateCustomerPart = groupRows(outRows, (row) => ({
      key: `${row.date}|${row.customer}|${row.partName}|${row.inventoryClass}|${row.source}`,
      date: row.date,
      customer: row.customer,
      partName: row.partName,
      inventoryClass: row.inventoryClass,
      source: row.source,
    })).sort((a, b) => String(a.date).localeCompare(String(b.date))
      || String(a.customer).localeCompare(String(b.customer), "ko-KR")
      || String(a.partName).localeCompare(String(b.partName), "ko-KR"));
    const byClass = groupRows(filteredParts.map((part) => ({
      partName: part.name,
      qty: Number(part.stock) || 0,
      unitPrice: Number(part.unitPrice) || 0,
      inventoryClass: part.inventoryClass,
    })), (row) => row.inventoryClass).sort((a, b) => String(a.key).localeCompare(String(b.key), "ko-KR"));
    const byLocation = groupRows(filteredParts.map((part) => ({
      partName: part.name,
      qty: Number(part.stock) || 0,
      unitPrice: Number(part.unitPrice) || 0,
      storageLocation: part.storageLocation || "미지정",
    })), (row) => row.storageLocation).sort((a, b) => String(a.key).localeCompare(String(b.key), "ko-KR"));

    const classSection = table("물품구분별 현재 재고", ["물품구분", "품목수", "현재수량", "재고가치"], byClass, (row) => `<tr><td>${safe(row.key)}</td><td class="tr">${money(row.itemCount)}</td><td class="tr">${money(row.qty)}</td><td class="tr">${money(row.amount)}원</td></tr>`, "section-class");
    const locationSection = table("보관위치별 현재 재고", ["보관위치", "품목수", "현재수량", "재고가치"], byLocation, (row) => `<tr><td>${safe(row.key)}</td><td class="tr">${money(row.itemCount)}</td><td class="tr">${money(row.qty)}</td><td class="tr">${money(row.amount)}원</td></tr>`, "section-location");
    const shortageSection = table("부족/최소재고 이하 품목", ["품목명", "보관위치", "구분", "현재", "최소", "단가"], shortage, (part) => `<tr><td>${safe(part.name)}</td><td>${safe(part.storageLocation || "-")}</td><td>${safe(part.inventoryClass)}</td><td class="tr">${money(part.stock)}</td><td class="tr">${money(part.minStock)}</td><td class="tr">${money(part.unitPrice)}원</td></tr>`, "section-shortage");

    $("inventory-monthly-body-v65").innerHTML = `
      <div class="monthly-cards">
        <div><span>현재 재고 품목</span><b>${money(filteredParts.length)}개</b></div>
        <div><span>현재 재고가치</span><b>${money(inventoryValue)}원</b></div>
        <div><span>기간 출고/거래수량</span><b>${money(outQty)}개</b></div>
        <div><span>기간 출고/거래금액</span><b>${money(outAmount)}원</b></div>
        <div><span>부족품목</span><b>${money(shortage.length)}개</b></div>
      </div>
      ${supplementCount ? `<div class="monthly-source-note-v776"><i class="fa-solid fa-circle-info"></i> 재고 출고기록이 없거나 부족한 거래내역 <b>${money(supplementCount)}행</b>을 거래분류(계통/자체 등)와 거래 품목을 기준으로 보완 표시했습니다. 새 물품구분 도입 전 품목은 해당 기간의 거래분류가 한 종류로 일치할 때만 보고서에서 계통/자체로 보완 분류합니다. 원본 재고와 거래내역은 변경하지 않습니다.</div>` : ""}
      <div class="monthly-summary-grid-v78">${classSection}${locationSection}${shortageSection}</div>
      ${table("농협/거래처별 출고 합계", ["농협/거래처", "판매품목", "품목수", "수량", "금액", "최근출고일"], byCustomer, (row) => `<tr><td>${safe(row.key)}</td><td>${safe(row.itemSummary || "-")}</td><td class="tr">${money(row.itemCount)}</td><td class="tr">${money(row.qty)}</td><td class="tr">${money(row.amount)}원</td><td>${safe(row.latest || "-")}</td></tr>`, "section-customer")}
      ${table("날짜·거래처·품목별 출고 상세", ["날짜", "농협/거래처", "품목명", "구분", "수량", "금액", "자료기준"], byDateCustomerPart, (row) => `<tr><td>${safe(row.date)}</td><td>${safe(row.customer)}</td><td>${safe(row.partName)}</td><td>${safe(row.inventoryClass)}</td><td class="tr">${money(row.qty)}</td><td class="tr">${money(row.amount)}원</td><td><span class="monthly-source-badge-v776 ${row.source === "재고 출고기록" ? "is-log" : "is-record"}">${safe(row.source)}</span></td></tr>`, "section-out-detail")}
      ${table("재고 전체 목록", ["품목명", "규격", "보관위치", "구분", "단가", "현재", "최소", "재고가치"], filteredParts, (part) => `<tr><td>${safe(part.name)}</td><td>${safe(part.spec || "-")}</td><td>${safe(part.storageLocation || "-")}</td><td>${safe(part.inventoryClass)}</td><td class="tr">${money(part.unitPrice)}원</td><td class="tr">${money(part.stock)}</td><td class="tr">${money(part.minStock)}</td><td class="tr">${money((Number(part.stock) || 0) * (Number(part.unitPrice) || 0))}원</td></tr>`, "section-inventory")}
    `;
  }

  async function load() {
    const body = $("inventory-monthly-body-v65");
    body.innerHTML = `<div class="monthly-loading">전체 재고·입출고·거래내역을 불러오는 중...</div>`;
    try {
      const [parts, logs, records] = await Promise.all([
        fetchAll("/api/parts", 500),
        fetchAll("/api/inventory-log", 500),
        fetchAll("/api/records", 500),
      ]);
      render(parts, logs, records);
    } catch (error) {
      body.innerHTML = `<div class="monthly-error">${safe(error.message || "조회 실패")}</div>`;
    }
  }

  function open() {
    ensureModal().classList.add("show");
    const scope = $("inventory-monthly-print-scope-v78");
    if (scope) scope.value = "summary";
    load();
  }

  /* v77.18: 기본 인쇄는 요약본, 상세/전체는 사용자가 선택한 경우에만 출력 */
  function print() {
    const body = $("inventory-monthly-body-v65")?.innerHTML || "";
    const from = $("monthly-from-v65")?.value || "";
    const to = $("monthly-to-v65")?.value || "";
    const cls = $("monthly-class-v65")?.value || "전체";
    const customer = $("monthly-customer-v65")?.value || "전체";
    const part = $("monthly-part-v65")?.value || "전체";
    const scope = $("inventory-monthly-print-scope-v78")?.value || "summary";
    const scopeLabel = scope === "full" ? "전체 보고서" : scope === "out-detail" ? "요약 + 출고상세" : "정산 요약본";
    const printedAt = new Date().toLocaleString("ko-KR");
    const win = window.open("", "_blank", "width=1280,height=900");
    if (!win) return alert("팝업이 차단되었습니다.");
    win.document.write(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>월말_재고출고_정산서</title><style>
      *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}body{font-family:'Malgun Gothic','Noto Sans KR',Arial,sans-serif;color:#172033}.report-shell{width:100%}.report-head{display:flex;justify-content:space-between;align-items:flex-end;gap:7mm;border-bottom:2.2px solid #0f766e;padding:0 0 2mm;margin-bottom:1.5mm}.report-head h1{margin:0;font-size:18px;letter-spacing:-.5px;color:#0f172a;white-space:nowrap}.report-head p{margin:.7mm 0 0;font-size:8px;color:#64748b;font-weight:700}.report-period{text-align:right;font-size:10.8px;font-weight:900;white-space:nowrap}.report-scope{display:inline-block;margin-top:.7mm;padding:.65mm 1.8mm;border:1px solid #99f6e4;border-radius:999px;background:#f0fdfa;color:#0f766e;font-size:7.5px;font-weight:900}.report-meta{margin-bottom:1.7mm;padding:1mm 1.8mm;border:1px solid #dbe4ee;border-radius:1.5mm;background:#f8fafc;color:#475569;font-size:7.7px}.monthly-cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:1.5mm;margin:0 0 1.8mm}.monthly-cards div{border:1px solid #cbd5e1;border-radius:1.5mm;background:#fff;padding:1.35mm 1.8mm}.monthly-cards span{display:block;margin:0 0 .45mm;color:#64748b;font-size:7.2px;font-weight:900}.monthly-cards b{display:block;color:#0f172a;font-size:10.8px;line-height:1.08;white-space:nowrap}.monthly-source-note-v776{display:none!important}.monthly-summary-grid-v78{display:grid;grid-template-columns:.9fr .9fr 1.2fr;gap:2mm;align-items:start;margin-bottom:1.8mm}.monthly-print-section{margin:0 0 1.8mm;break-inside:auto;page-break-inside:auto}.monthly-summary-grid-v78 .monthly-print-section{margin:0;break-inside:avoid;page-break-inside:avoid}.monthly-print-section h4{margin:0 0 .7mm;padding:0 0 .7mm;border-bottom:1.3px solid #0f766e;color:#0f172a;font-size:9.3px;line-height:1.12}.monthly-table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:7.7px;line-height:1.16}.monthly-table thead{display:table-header-group}.monthly-table tr{break-inside:avoid;page-break-inside:avoid}.monthly-table th,.monthly-table td{border:1px solid #cbd5e1;padding:.75mm 1mm;vertical-align:middle;overflow-wrap:anywhere;word-break:keep-all}.monthly-table th{background:#eef6f5;color:#334155;text-align:center;font-weight:900}.monthly-table .tr{text-align:right;white-space:nowrap}.monthly-table .empty{text-align:center;color:#94a3b8;padding:3mm}.monthly-source-badge-v776{display:inline-block;border:1px solid #cbd5e1;border-radius:999px;padding:.35mm 1mm;font-size:6.7px;font-weight:900;white-space:nowrap}.section-customer .monthly-table th:nth-child(1),.section-customer .monthly-table td:nth-child(1){width:16%}.section-customer .monthly-table th:nth-child(2),.section-customer .monthly-table td:nth-child(2){width:48%}.section-customer .monthly-table th:nth-child(3),.section-customer .monthly-table td:nth-child(3){width:7%}.section-customer .monthly-table th:nth-child(4),.section-customer .monthly-table td:nth-child(4){width:7%}.section-customer .monthly-table th:nth-child(5),.section-customer .monthly-table td:nth-child(5){width:13%}.section-customer .monthly-table th:nth-child(6),.section-customer .monthly-table td:nth-child(6){width:9%}.section-customer .monthly-table{font-size:7.45px}.section-out-detail .monthly-table,.section-inventory .monthly-table{font-size:7.4px}.section-out-detail,.section-inventory{break-before:page;page-break-before:always}.print-scope-summary .section-out-detail,.print-scope-summary .section-inventory{display:none!important}.print-scope-out-detail .section-inventory{display:none!important}.report-foot{margin-top:2mm;padding-top:1.3mm;border-top:1px solid #cbd5e1;color:#64748b;font-size:7.2px;text-align:right}@media print{@page{size:A4 landscape;margin:6mm}.report-shell{padding:0}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body class="print-scope-${safe(scope)}"><main class="report-shell"><header class="report-head"><div><h1>월말 재고·출고 정산서</h1><p>내포농기계 · 현재 재고와 기간 출고/거래내역 기준</p></div><div class="report-period">${safe(from)} ~ ${safe(to)}<br><span class="report-scope">${safe(scopeLabel)}</span></div></header><div class="report-meta">물품구분 ${safe(cls)} · 농협/거래처 ${safe(customer)} · 품목 ${safe(part)}</div>${body}<div class="report-foot">출력일시 ${safe(printedAt)} · 상세 출력은 인쇄 범위에서 선택</div></main></body></html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 300);
  }

  window.addEventListener("click", (ev) => {
    if (ev.target.closest && ev.target.closest("#btn-inventory-out-report")) {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      open();
      return;
    }
    if (ev.target.closest && ev.target.closest("#monthly-run-v65")) {
      ev.preventDefault();
      load();
      return;
    }
    if (ev.target.closest && ev.target.closest("#inventory-monthly-print-v65")) {
      ev.preventDefault();
      print();
      return;
    }
    if (ev.target.closest && ev.target.closest("[data-monthly-close]")) {
      ev.preventDefault();
      $("inventory-monthly-report-modal-v65")?.classList.remove("show");
    }
  }, true);
})();
