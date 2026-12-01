/* ============================================================
 * 거래내역 기준 월말정산 PDF (v77.5)
 * (원본 app.js 11341~11843행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v77.5-records-monthly-pdf-20260727 =====
   거래내역 원본 기준 월말정산 PDF
   - 재고 입출고기록과 분리하여 거래내역의 건수/공급가액/세액을 그대로 집계
   - 품목 상세가 없는 구형 거래내역도 대표품목으로 출력
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const safe = (value) =>
    String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  const num = (value) => Number(value) || 0;
  const money = (value) => num(value).toLocaleString("ko-KR");
  const asArray = (payload) =>
    Array.isArray(payload) ? payload : payload && Array.isArray(payload.items) ? payload.items : [];
  const getToken = () => {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (_) {
      return "";
    }
  };

  async function api(path) {
    const headers = { "Content-Type": "application/json" };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await window.NAEPO.http(API_BASE + path, { headers });
    let data = null;
    try {
      data = await response.json();
    } catch (_) {}
    if (!response.ok) throw new Error((data && data.error) || `서버 오류 (${response.status})`);
    return data;
  }

  function localDateParts(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return { year, month, day, ym: `${year}-${month}`, ymd: `${year}-${month}-${day}` };
  }

  function monthRange(ym) {
    const match = /^(\d{4})-(\d{2})$/.exec(String(ym || ""));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month < 1 || month > 12) return null;
    const last = new Date(year, month, 0).getDate();
    return {
      from: `${match[1]}-${match[2]}-01`,
      to: `${match[1]}-${match[2]}-${String(last).padStart(2, "0")}`,
    };
  }

  function initialPeriod() {
    const current = localDateParts(new Date());
    const pageFrom = $("fl-sdate")?.value || "";
    const pageTo = $("fl-edate")?.value || "";
    if (pageFrom || pageTo) {
      const from = pageFrom || pageTo;
      const to = pageTo || pageFrom;
      const ym = from && to && from.slice(0, 7) === to.slice(0, 7) ? from.slice(0, 7) : "";
      return { ym, from, to };
    }
    const range = monthRange(current.ym);
    return { ym: current.ym, from: range.from, to: range.to };
  }

  function ensureModal() {
    let modal = $("records-monthly-pdf-modal-v775");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "records-monthly-pdf-modal-v775";
    modal.className = "records-monthly-pdf-modal-v775";
    modal.innerHTML = `
      <div class="records-monthly-pdf-backdrop-v775" data-record-monthly-close="1"></div>
      <div class="records-monthly-pdf-box-v775" role="dialog" aria-modal="true" aria-labelledby="records-monthly-pdf-title-v775">
        <div class="records-monthly-pdf-head-v775">
          <div>
            <strong id="records-monthly-pdf-title-v775"><i class="fa-solid fa-file-pdf"></i> 거래내역 월말정산 PDF</strong>
            <small>재고 출고기록이 아닌 거래내역 원본의 건수·공급가액·세액을 기준으로 출력합니다.</small>
          </div>
          <button type="button" class="btn btn-o btn-sm" data-record-monthly-close="1"><i class="fa-solid fa-xmark"></i> 닫기</button>
        </div>
        <div class="records-monthly-pdf-form-v775">
          <label>정산 월
            <input type="month" id="record-monthly-month-v775" />
          </label>
          <label>시작일
            <input type="date" id="record-monthly-from-v775" />
          </label>
          <label>종료일
            <input type="date" id="record-monthly-to-v775" />
          </label>
          <label>인쇄 범위
            <select id="record-monthly-scope-v78">
              <option value="summary">요약본 (권장)</option>
              <option value="detail">요약 + 거래내역</option>
              <option value="full">전체 + 품목상세</option>
            </select>
          </label>
          <label class="records-monthly-check-v775">
            <input type="checkbox" id="record-monthly-use-filters-v775" />
            <span>현재 거래내역의 검색·지역·분류·상태·결제 필터도 반영</span>
          </label>
        </div>
        <div class="records-monthly-pdf-note-v775">
          <i class="fa-solid fa-circle-info"></i>
          요약본은 결제·분류·일자·거래처 정산을 한눈에 볼 수 있게 압축하여 출력합니다. 거래별 또는 품목별 원장이 필요할 때만 인쇄 범위를 확장하세요.
        </div>
        <div class="records-monthly-pdf-actions-v775">
          <span id="record-monthly-status-v775">기간을 확인한 뒤 PDF 출력을 누르세요.</span>
          <button type="button" class="btn btn-p" id="record-monthly-generate-v775"><i class="fa-solid fa-file-pdf"></i> PDF 출력</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  function openModal() {
    const modal = ensureModal();
    const period = initialPeriod();
    $("record-monthly-month-v775").value = period.ym;
    $("record-monthly-from-v775").value = period.from;
    $("record-monthly-to-v775").value = period.to;
    $("record-monthly-use-filters-v775").checked = false;
    $("record-monthly-scope-v78").value = "summary";
    $("record-monthly-status-v775").textContent = "기간을 확인한 뒤 PDF 출력을 누르세요.";
    modal.classList.add("show");
  }

  function closeModal() {
    $("records-monthly-pdf-modal-v775")?.classList.remove("show");
  }

  async function fetchAllRecords() {
    const all = [];
    const seen = new Set();
    let page = 1;
    let pages = 1;
    do {
      const payload = await api(`/api/records?page=${page}&limit=500`);
      const rows = asArray(payload);
      rows.forEach((row) => {
        const key = String(row && row.id ? row.id : `${row.date || ""}|${row.createdAt || ""}|${all.length}`);
        if (seen.has(key)) return;
        seen.add(key);
        all.push(row);
      });
      pages = payload && Number(payload.pages) > 0 ? Number(payload.pages) : rows.length < 500 ? page : page + 1;
      page += 1;
      if (page > 200) break;
    } while (page <= pages);
    return all;
  }

  function recordDate(row) {
    return String((row && row.date) || "").slice(0, 10);
  }

  function recordSupply(row) {
    if (row && Object.prototype.hasOwnProperty.call(row, "amount")) return num(row.amount);
    return Array.isArray(row && row.items) ? row.items.reduce((sum, item) => sum + num(item.amount), 0) : 0;
  }

  function recordTax(row) {
    if (row && Object.prototype.hasOwnProperty.call(row, "tax")) return num(row.tax);
    return Array.isArray(row && row.items) ? row.items.reduce((sum, item) => sum + num(item.tax), 0) : 0;
  }

  function customerName(row) {
    const company = row && row.company && row.company !== "-" ? String(row.company).trim() : "";
    const name = row && row.name && row.name !== "-" ? String(row.name).trim() : "";
    return [company, name].filter(Boolean).join(" / ") || "미기재";
  }

  function itemNameList(row) {
    const names = [];
    if (Array.isArray(row && row.items)) {
      row.items.forEach((item) => {
        const name = String((item && (item.item || item.name)) || "").trim();
        if (name && !names.includes(name)) names.push(name);
      });
    }
    if (!names.length) {
      const fallback = String((row && (row.note || row.part)) || "").trim();
      if (fallback) names.push(fallback);
    }
    return names;
  }

  function itemNames(row) {
    const names = itemNameList(row);
    if (!names.length) return "-";
    if (names.length <= 3) return names.join(" / ");
    return `${names.slice(0, 3).join(" / ")} 외 ${names.length - 3}종`;
  }

  function currentFilterValues() {
    return {
      search: String($("fl-search")?.value || "").trim().toLowerCase(),
      region: String($("fl-region")?.value || "").trim(),
      cat: String($("fl-cat")?.value || "").trim(),
      status: String($("fl-status")?.value || "").trim(),
      payment: String($("fl-payment")?.value || "").trim(),
    };
  }

  function matchesCurrentFilters(row, filters) {
    if (filters.region && String(row.region || "") !== filters.region) return false;
    if (filters.cat && String(row.cat || "") !== filters.cat) return false;
    if (filters.status && String(row.status || "done") !== filters.status) return false;
    if (filters.payment && String(row.payMethod || "미기재") !== filters.payment) return false;
    if (filters.search) {
      const haystack = [
        row.company,
        row.name,
        row.phone,
        row.note,
        row.author,
        row.part,
        row.region,
        ...(Array.isArray(row.items)
          ? row.items.flatMap((item) => [item && (item.item || item.name), item && item.spec, item && item.note])
          : []),
      ]
        .map((value) => String(value || "").toLowerCase())
        .join(" ");
      if (!haystack.includes(filters.search)) return false;
    }
    return true;
  }

  function groupRows(rows, keyFn) {
    const map = new Map();
    rows.forEach((row) => {
      const key = keyFn(row);
      const current = map.get(key) || { key, count: 0, supply: 0, tax: 0, total: 0, rows: [] };
      const supply = recordSupply(row);
      const tax = recordTax(row);
      current.count += 1;
      current.supply += supply;
      current.tax += tax;
      current.total += supply + tax;
      current.rows.push(row);
      map.set(key, current);
    });
    return [...map.values()];
  }

  function filterDescription(useFilters, filters) {
    if (!useFilters) return "기간 내 전체 거래내역";
    const parts = [];
    if (filters.search) parts.push(`검색어: ${filters.search}`);
    if (filters.region) parts.push(`지역: ${filters.region}`);
    if (filters.cat) parts.push(`분류: ${filters.cat}`);
    if (filters.status) parts.push(`상태: ${filters.status === "done" ? "완료" : "미완료"}`);
    if (filters.payment) parts.push(`결제: ${filters.payment}`);
    return parts.length ? parts.join(" · ") : "현재 필터 없음(기간 내 전체)";
  }

  /* v77.18: 월말정산은 요약본을 기본으로 하고 상세 원장은 선택 출력 */
  function reportScopeLabel(scope) {
    if (scope === "full") return "전체 보고서";
    if (scope === "detail") return "요약 + 거래내역";
    return "월말정산 요약본";
  }

  function buildReportHtml(rows, from, to, useFilters, filters, scope = "summary") {
    const sorted = [...rows].sort(
      (a, b) => recordDate(a).localeCompare(recordDate(b)) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")),
    );
    const supply = sorted.reduce((sum, row) => sum + recordSupply(row), 0);
    const tax = sorted.reduce((sum, row) => sum + recordTax(row), 0);
    const total = supply + tax;
    const completed = sorted.filter((row) => String(row.status || "done") === "done").length;
    const pending = sorted.length - completed;
    const creditUnpaid = sorted
      .filter((row) => String(row.payMethod || "") === "외상" && !row.collected)
      .reduce((sum, row) => sum + recordSupply(row) + recordTax(row), 0);

    const byPayment = groupRows(sorted, (row) => String(row.payMethod || "미기재"))
      .sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key), "ko-KR"));
    const byCategory = groupRows(sorted, (row) => String(row.cat || row.part || "미분류"))
      .sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key), "ko-KR"));
    const byDate = groupRows(sorted, (row) => recordDate(row) || "날짜 미기재")
      .sort((a, b) => String(a.key).localeCompare(String(b.key)));
    const byCustomer = groupRows(sorted, (row) => customerName(row))
      .map((group) => {
        const names = [];
        group.rows.forEach((row) => {
          itemNameList(row).forEach((name) => {
            if (name && !names.includes(name)) names.push(name);
          });
        });
        group.itemSummary = names.length > 4 ? `${names.slice(0, 4).join(" / ")} 외 ${names.length - 4}종` : names.join(" / ") || "-";
        return group;
      })
      .sort((a, b) => b.total - a.total || String(a.key).localeCompare(String(b.key), "ko-KR"));

    const itemRows = [];
    sorted.forEach((record, recordIndex) => {
      const items = Array.isArray(record.items) && record.items.length ? record.items : null;
      if (!items) {
        itemRows.push({
          record,
          recordIndex,
          old: true,
          name: record.note || record.part || "-",
          spec: "",
          qty: "",
          price: "",
          amount: recordSupply(record),
          tax: recordTax(record),
        });
        return;
      }
      items.forEach((item) => {
        itemRows.push({
          record,
          recordIndex,
          old: false,
          name: item.item || item.name || "-",
          spec: item.spec || "",
          qty: item.qty == null ? "" : item.qty,
          price: item.price == null ? "" : item.price,
          amount: item.amount == null ? "" : item.amount,
          tax: item.tax == null ? "" : item.tax,
        });
      });
    });

    const paymentRows = byPayment.length
      ? byPayment.map((row) => `<tr><td>${safe(row.key)}</td><td class="num">${money(row.count)}</td><td class="num">${money(row.supply)}</td><td class="num">${money(row.tax)}</td><td class="num strong">${money(row.total)}</td></tr>`).join("")
      : '<tr><td colspan="5" class="empty">내역 없음</td></tr>';
    const categoryRows = byCategory.length
      ? byCategory.map((row) => `<tr><td>${safe(row.key)}</td><td class="num">${money(row.count)}</td><td class="num">${money(row.supply)}</td><td class="num">${money(row.tax)}</td><td class="num strong">${money(row.total)}</td></tr>`).join("")
      : '<tr><td colspan="5" class="empty">내역 없음</td></tr>';
    const dateRows = byDate.length
      ? byDate.map((row) => `<tr><td>${safe(row.key)}</td><td class="num">${money(row.count)}</td><td class="num">${money(row.supply)}</td><td class="num">${money(row.tax)}</td><td class="num strong">${money(row.total)}</td></tr>`).join("")
      : '<tr><td colspan="5" class="empty">내역 없음</td></tr>';
    const customerRows = byCustomer.length
      ? byCustomer.map((row) => `<tr><td>${safe(row.key)}</td><td>${safe(row.itemSummary)}</td><td class="num">${money(row.count)}</td><td class="num strong">${money(row.total)}</td></tr>`).join("")
      : '<tr><td colspan="4" class="empty">내역 없음</td></tr>';

    const detailRows = sorted.length
      ? sorted.map((row, index) => {
          const rowSupply = recordSupply(row);
          const rowTax = recordTax(row);
          const statusText = String(row.status || "done") === "done" ? "완료" : "미완료";
          const credit = row.payMethod === "외상" ? (row.collected ? "수금완료" : "미수") : "-";
          return `<tr>
            <td class="center">${index + 1}</td>
            <td class="center">${safe(recordDate(row) || "-")}</td>
            <td>${safe(customerName(row))}</td>
            <td>${safe(row.cat || row.part || "미분류")}</td>
            <td>${safe(itemNames(row))}</td>
            <td class="center payment-cell"><b>${safe(row.payMethod || "미기재")}</b><small>${safe(statusText)}</small></td>
            <td class="num">${money(rowSupply)}</td>
            <td class="num">${money(rowTax)}</td>
            <td class="num strong">${money(rowSupply + rowTax)}</td>
            <td class="center">${safe(credit)}</td>
          </tr>`;
        }).join("")
      : '<tr><td colspan="10" class="empty">해당 기간 거래내역이 없습니다.</td></tr>';

    const itemDetailRows = itemRows.length
      ? itemRows.map((row, index) => `<tr>
          <td class="center">${index + 1}</td>
          <td class="center">${safe(recordDate(row.record) || "-")}</td>
          <td>${safe(customerName(row.record))}</td>
          <td>${safe(row.name)}</td>
          <td>${safe(row.spec)}</td>
          <td class="num">${row.qty === "" ? "" : money(row.qty)}</td>
          <td class="num">${row.price === "" ? "" : money(row.price)}</td>
          <td class="num">${row.amount === "" ? "" : money(row.amount)}</td>
          <td class="num">${row.tax === "" ? "" : money(row.tax)}</td>
          <td class="center">${row.old ? '<span class="legacy">구형기록</span>' : "품목상세"}</td>
        </tr>`).join("")
      : '<tr><td colspan="10" class="empty">품목 상세가 없습니다.</td></tr>';

    const includeDetail = scope === "detail" || scope === "full";
    const includeItems = scope === "full";
    const printedAt = new Date().toLocaleString("ko-KR");
    const titlePeriod = from === to ? from : `${from} ~ ${to}`;
    const scopeLabel = reportScopeLabel(scope);
    return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>거래내역_월말정산_${safe(from)}_${safe(to)}</title><style>
      *{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}body{font-family:'Malgun Gothic',Arial,sans-serif;color:#111827}.sheet{width:100%}.head{display:flex;justify-content:space-between;align-items:flex-end;gap:8mm;border-bottom:2.5px solid #991b1b;padding:0 0 3mm;margin-bottom:2.5mm}.head>div:first-child{flex:1;min-width:0}.head>div:last-child{flex:0 0 auto}.head h1{margin:0;font-size:20px;letter-spacing:-.7px;white-space:nowrap}.head .type{font-size:8.5px;color:#991b1b;font-weight:900;margin-top:1mm}.period{font-size:12px;font-weight:900;color:#991b1b;text-align:right;white-space:nowrap}.filter{font-size:7.7px;color:#64748b;margin-top:.8mm;max-width:120mm;text-align:right}.scope-badge{display:inline-block;margin-top:1mm;padding:.8mm 2mm;border:1px solid #fecaca;border-radius:999px;background:#fff7f7;color:#991b1b;font-size:7.5px;font-weight:900}.cards{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1.8mm;margin-bottom:2.8mm}.card{border:1px solid #cbd5e1;border-radius:1.7mm;background:#fff;padding:1.8mm 2mm}.card span{display:block;color:#64748b;font-size:7.2px;font-weight:900}.card b{display:block;font-size:11.5px;margin-top:.6mm;line-height:1.08;white-space:nowrap}.summary-board{display:flex;align-items:flex-start;gap:2.7mm}.summary-left{flex:0 0 23%}.summary-date{flex:0 0 25%}.summary-customer{flex:1;min-width:0}.summary-section{margin:0 0 2.2mm;break-inside:avoid;page-break-inside:avoid}.summary-section h2,.appendix h2{font-size:10.2px;margin:0 0 1mm;padding:0 0 .9mm;border-bottom:1.5px solid #991b1b;color:#1f2937}.summary-section table{font-size:8px}.summary-customer table{font-size:7.8px}table{width:100%;border-collapse:collapse;table-layout:fixed;line-height:1.18}thead{display:table-header-group}tfoot{display:table-row-group}tr{break-inside:avoid;page-break-inside:avoid}th,td{border:1px solid #cbd5e1;padding:1.05mm 1.2mm;vertical-align:middle;word-break:keep-all;overflow-wrap:anywhere}th{background:#f8eef0;text-align:center;font-weight:900;color:#3f3f46}.num{text-align:right;font-family:Consolas,'Courier New',monospace;white-space:nowrap}.center{text-align:center}.strong{font-weight:900;color:#111827}.empty{text-align:center;color:#94a3b8;padding:3mm}.summary-left .summary-section:first-child{margin-bottom:3mm}.summary-customer th:nth-child(1),.summary-customer td:nth-child(1){width:24%}.summary-customer th:nth-child(2),.summary-customer td:nth-child(2){width:50%}.summary-customer th:nth-child(3),.summary-customer td:nth-child(3){width:8%}.summary-customer th:nth-child(4),.summary-customer td:nth-child(4){width:18%}.summary-note{margin-top:1.5mm;padding-top:1.2mm;border-top:1px solid #e2e8f0;color:#64748b;font-size:6.9px}.page-break{break-before:page;page-break-before:always}.appendix{margin:0}.appendix table{font-size:7.4px}.appendix h2{font-size:11px;margin-bottom:1.5mm}.payment-cell b,.payment-cell small{display:block}.payment-cell b{font-size:7.3px}.payment-cell small{margin-top:.4mm;color:#64748b;font-size:6.6px}.legacy{display:inline-block;border:1px solid #f59e0b;color:#92400e;background:#fffbeb;border-radius:999px;padding:.3mm 1mm;font-size:6.4px;font-weight:900}.detail-total td{background:#f8fafc;font-weight:900}.foot{margin-top:2mm;padding-top:1.2mm;border-top:1px solid #cbd5e1;text-align:right;font-size:6.8px;color:#64748b}@media print{@page{size:A4 landscape;margin:6mm}.sheet{padding:0}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
    </style></head><body><main class="sheet">
      <header class="head"><div><h1>거래내역 월말정산서</h1><div class="type">내포농기계 · 거래내역 원본 기준</div></div><div><div class="period">${safe(titlePeriod)}</div><div class="filter">${safe(filterDescription(useFilters, filters))}</div><span class="scope-badge">${safe(scopeLabel)}</span></div></header>
      <div class="cards">
        <div class="card"><span>거래 건수</span><b>${money(sorted.length)}건</b></div>
        <div class="card"><span>공급가액</span><b>${money(supply)}원</b></div>
        <div class="card"><span>세액</span><b>${money(tax)}원</b></div>
        <div class="card"><span>총 거래금액</span><b>${money(total)}원</b></div>
        <div class="card"><span>완료 / 미완료</span><b>${money(completed)} / ${money(pending)}건</b></div>
        <div class="card"><span>외상 미수금</span><b>${money(creditUnpaid)}원</b></div>
      </div>
      <div class="summary-board">
        <div class="summary-left">
          <section class="summary-section"><h2>결제방식별 정산</h2><table><thead><tr><th>결제</th><th>건수</th><th>공급</th><th>세액</th><th>합계</th></tr></thead><tbody>${paymentRows}</tbody></table></section>
          <section class="summary-section"><h2>거래분류별 정산</h2><table><thead><tr><th>분류</th><th>건수</th><th>공급</th><th>세액</th><th>합계</th></tr></thead><tbody>${categoryRows}</tbody></table></section>
        </div>
        <section class="summary-section summary-date"><h2>일자별 정산</h2><table><thead><tr><th>일자</th><th>건수</th><th>공급</th><th>세액</th><th>합계</th></tr></thead><tbody>${dateRows}</tbody></table></section>
        <section class="summary-section summary-customer"><h2>거래처별 정산</h2><table><thead><tr><th>거래처</th><th>대표품목</th><th>건수</th><th>합계</th></tr></thead><tbody>${customerRows}</tbody></table></section>
      </div>
      <div class="summary-note">총 건수와 금액은 거래내역에 저장된 공급가액·세액을 직접 합산합니다. 품목 상세가 없는 구형 기록도 대표품목과 거래금액으로 포함됩니다.</div>
      ${includeDetail ? `<section class="appendix page-break"><h2>거래내역 상세</h2><table><thead><tr><th style="width:6mm">No</th><th style="width:18mm">일자</th><th style="width:31mm">거래처</th><th style="width:20mm">분류</th><th>대표품목</th><th style="width:18mm">결제/상태</th><th style="width:22mm">공급가액</th><th style="width:18mm">세액</th><th style="width:23mm">합계</th><th style="width:16mm">외상</th></tr></thead><tbody>${detailRows}</tbody><tfoot><tr class="detail-total"><td colspan="6" class="num">거래내역 합계</td><td class="num">${money(supply)}</td><td class="num">${money(tax)}</td><td class="num">${money(total)}</td><td></td></tr></tfoot></table></section>` : ""}
      ${includeItems ? `<section class="appendix page-break"><h2>품목 상세 / 구형기록 보완표</h2><table><thead><tr><th style="width:7mm">No</th><th style="width:18mm">일자</th><th style="width:32mm">거래처</th><th>품목명</th><th style="width:24mm">규격</th><th style="width:13mm">수량</th><th style="width:20mm">단가</th><th style="width:22mm">공급가액</th><th style="width:18mm">세액</th><th style="width:17mm">자료</th></tr></thead><tbody>${itemDetailRows}</tbody></table></section>` : ""}
      <footer class="foot">출력일시 ${safe(printedAt)} · ${safe(scopeLabel)}</footer>
    </main></body></html>`;
  }

  async function generatePdf() {
    const from = $("record-monthly-from-v775")?.value || "";
    const to = $("record-monthly-to-v775")?.value || "";
    const useFilters = Boolean($("record-monthly-use-filters-v775")?.checked);
    const scope = $("record-monthly-scope-v78")?.value || "summary";
    const status = $("record-monthly-status-v775");
    const button = $("record-monthly-generate-v775");
    if (!from || !to) {
      alert("시작일과 종료일을 선택해주세요.");
      return;
    }
    if (from > to) {
      alert("시작일은 종료일보다 늦을 수 없습니다.");
      return;
    }

    const printWindow = window.open("", "_blank", "width=1280,height=900");
    if (!printWindow) {
      alert("팝업이 차단되었습니다. 이 사이트의 팝업을 허용한 뒤 다시 시도해주세요.");
      return;
    }
    printWindow.document.write('<!doctype html><html><head><meta charset="utf-8"><title>월말정산 준비 중</title></head><body style="font-family:Malgun Gothic;padding:30px"><h2>거래내역을 불러오는 중입니다...</h2></body></html>');
    printWindow.document.close();

    const oldHtml = button ? button.innerHTML : "";
    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 생성 중';
    }
    if (status) status.textContent = "전체 거래내역을 불러와 월말정산서를 생성하고 있습니다...";

    try {
      const filters = currentFilterValues();
      const allRecords = await fetchAllRecords();
      const rows = allRecords.filter((row) => {
        const date = recordDate(row);
        if (!date || date < from || date > to) return false;
        if (useFilters && !matchesCurrentFilters(row, filters)) return false;
        return true;
      });
      const html = buildReportHtml(rows, from, to, useFilters, filters, scope);
      printWindow.document.open();
      printWindow.document.write(html);
      printWindow.document.close();
      if (status) status.textContent = `${rows.length.toLocaleString("ko-KR")}건 · ${reportScopeLabel(scope)} 생성 완료`;
      setTimeout(() => {
        printWindow.focus();
        printWindow.print();
      }, 350);
    } catch (error) {
      try { printWindow.close(); } catch (_) {}
      if (status) status.textContent = "월말정산서 생성에 실패했습니다.";
      alert("월말정산 PDF 생성 실패: " + (error.message || "서버 오류가 발생했습니다."));
    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = oldHtml;
      }
    }
  }

  document.addEventListener("click", (event) => {
    const openButton = event.target.closest("#btn-record-monthly-pdf");
    if (openButton) {
      event.preventDefault();
      openModal();
      return;
    }
    if (event.target.closest("[data-record-monthly-close]")) {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.target.closest("#record-monthly-generate-v775")) {
      event.preventDefault();
      generatePdf();
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target && event.target.id === "record-monthly-month-v775") {
      const range = monthRange(event.target.value);
      if (!range) return;
      $("record-monthly-from-v775").value = range.from;
      $("record-monthly-to-v775").value = range.to;
    }
  });
})();
