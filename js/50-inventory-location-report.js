/* ============================================================
 * 재고 보관위치·물품구분·출고/재고 보고서 (v58)
 * (원본 app.js 10193~10376행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v58-inventory-location-class-report-20260714 =====
   재고 보관위치/물품구분 + 출고/재고 보고서
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const token = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };
  const safe = (v) => String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const money = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  const asArray = (payload) => Array.isArray(payload) ? payload : payload && Array.isArray(payload.items) ? payload.items : [];

  async function api(path) {
    const headers = {};
    const t = token();
    if (t) headers.Authorization = "Bearer " + t;
    const res = await window.NAEPO.http(API_BASE + path, { headers });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }

  function today() {
    return new Date().toISOString().slice(0, 10);
  }
  function monthStart() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-01`;
  }

  function ensureModal() {
    let modal = $("inventory-report-modal-v58");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "inventory-report-modal-v58";
    modal.className = "inventory-report-modal-v58";
    modal.innerHTML = `
      <div class="inventory-report-backdrop" data-inv-report-close="1"></div>
      <div class="inventory-report-box">
        <div class="inventory-report-head">
          <strong><i class="fa-solid fa-chart-column"></i> 출고/재고 보고</strong>
          <div>
            <button type="button" class="btn btn-o btn-sm" id="inventory-report-print-v58"><i class="fa-solid fa-print"></i> 인쇄</button>
            <button type="button" class="btn btn-o btn-sm" data-inv-report-close="1"><i class="fa-solid fa-xmark"></i> 닫기</button>
          </div>
        </div>
        <div class="inventory-report-filter">
          <label>시작일<input type="date" id="inv-report-from"></label>
          <label>종료일<input type="date" id="inv-report-to"></label>
          <label>물품구분<select id="inv-report-class"><option value="">전체</option><option>계통물품</option><option>자체물품</option><option>일반판매</option><option>수리부품</option><option>보조사업</option></select></label>
          <label>보관위치<input type="text" id="inv-report-location" placeholder="A-1"></label>
          <button type="button" class="btn btn-p btn-sm" id="inv-report-run"><i class="fa-solid fa-rotate"></i> 조회</button>
        </div>
        <div id="inventory-report-body-v58"></div>
      </div>`;
    document.body.appendChild(modal);
    $("inv-report-from").value = monthStart();
    $("inv-report-to").value = today();
    return modal;
  }

  function groupBy(list, keyFn) {
    const map = new Map();
    list.forEach((r) => {
      const key = keyFn(r) || "미지정";
      const cur = map.get(key) || { key, count: 0, qty: 0, amount: 0, rows: [] };
      cur.count += 1;
      cur.qty += Number(r.qty) || 0;
      cur.amount += (Number(r.qty) || 0) * (Number(r.unitPrice) || 0);
      cur.rows.push(r);
      map.set(key, cur);
    });
    return [...map.values()].sort((a,b) => b.qty - a.qty || String(a.key).localeCompare(String(b.key), "ko-KR"));
  }

  function renderReport(parts, logs) {
    const cls = $("inv-report-class")?.value || "";
    const loc = ($("inv-report-location")?.value || "").trim().toLowerCase();
    const from = $("inv-report-from")?.value || "";
    const to = $("inv-report-to")?.value || "";
    const partMap = new Map(parts.map((p) => [String(p.id), p]));

    const filteredParts = parts.filter((p) => {
      if (cls && (p.inventoryClass || p.itemClass || p.saleType || "일반판매") !== cls) return false;
      if (loc && !String(p.storageLocation || p.location || "").toLowerCase().includes(loc)) return false;
      return true;
    });
    const allowedIds = new Set(filteredParts.map((p) => String(p.id)));
    const outLogs = logs.filter((l) => {
      if (l.type !== "out") return false;
      const d = String(l.date || "").slice(0, 10);
      if (from && d < from) return false;
      if (to && d > to) return false;
      if (allowedIds.size && l.partId && !allowedIds.has(String(l.partId))) return false;
      if ((cls || loc) && l.partId && !allowedIds.has(String(l.partId))) return false;
      return true;
    }).map((l) => {
      const p = partMap.get(String(l.partId)) || parts.find((x) => x.name === l.partName) || {};
      return Object.assign({}, l, {
        partClass: p.inventoryClass || p.itemClass || p.saleType || "일반판매",
        storageLocation: p.storageLocation || p.location || "",
        stockNow: p.stock,
      });
    });

    const byPart = groupBy(outLogs, (r) => r.partName);
    const byDate = groupBy(outLogs, (r) => String(r.date || "").slice(0,10));
    const byClass = groupBy(outLogs, (r) => r.partClass);
    const low = filteredParts.filter((p) => Number(p.minStock) > 0 && Number(p.stock) <= Number(p.minStock));
    const valueByClass = groupBy(filteredParts.map((p) => ({ qty:Number(p.stock)||0, unitPrice:Number(p.unitPrice)||0, partName:p.name, partClass:p.inventoryClass || p.itemClass || p.saleType || "일반판매", storageLocation:p.storageLocation || "" })), (r) => r.partClass);

    const table = (title, rows, firstLabel) => `
      <h4>${safe(title)}</h4>
      <table class="inv-report-table"><thead><tr><th>${safe(firstLabel)}</th><th>건수</th><th>수량</th><th>금액</th></tr></thead><tbody>
        ${rows.map((r)=>`<tr><td>${safe(r.key)}</td><td class="tr">${money(r.count)}</td><td class="tr">${money(r.qty)}</td><td class="tr">${money(r.amount)}원</td></tr>`).join("") || `<tr><td colspan="4">내역 없음</td></tr>`}
      </tbody></table>`;

    const body = $("inventory-report-body-v58");
    body.innerHTML = `
      <div class="inv-report-cards">
        <div><span>기간 출고수량</span><b>${money(outLogs.reduce((s,r)=>s+(Number(r.qty)||0),0))}</b></div>
        <div><span>출고품목 수</span><b>${money(byPart.length)}</b></div>
        <div><span>부족품목</span><b>${money(low.length)}</b></div>
        <div><span>현재 재고가치</span><b>${money(filteredParts.reduce((s,p)=>s+(Number(p.stock)||0)*(Number(p.unitPrice)||0),0))}원</b></div>
      </div>
      ${table("품목별 출고 현황", byPart, "품목명")}
      ${table("날짜별 출고 현황", byDate, "날짜")}
      ${table("물품구분별 출고 현황", byClass, "물품구분")}
      ${table("물품구분별 현재 재고가치", valueByClass, "물품구분")}
      <h4>부족/최소재고 이하 품목</h4>
      <table class="inv-report-table"><thead><tr><th>품목명</th><th>보관위치</th><th>구분</th><th>현재</th><th>최소</th></tr></thead><tbody>
        ${low.map((p)=>`<tr><td>${safe(p.name)}</td><td>${safe(p.storageLocation || "-")}</td><td>${safe(p.inventoryClass || "일반판매")}</td><td class="tr">${money(p.stock)}</td><td class="tr">${money(p.minStock)}</td></tr>`).join("") || `<tr><td colspan="5">부족 품목 없음</td></tr>`}
      </tbody></table>
      <h4>최근 출고 상세</h4>
      <table class="inv-report-table"><thead><tr><th>날짜</th><th>품목명</th><th>위치</th><th>구분</th><th>수량</th><th>비고</th></tr></thead><tbody>
        ${outLogs.slice(0, 80).map((r)=>`<tr><td>${safe(String(r.date||"").slice(0,10))}</td><td>${safe(r.partName)}</td><td>${safe(r.storageLocation || "-")}</td><td>${safe(r.partClass)}</td><td class="tr">${money(r.qty)}</td><td>${safe(r.note || "")}</td></tr>`).join("") || `<tr><td colspan="6">출고 상세 없음</td></tr>`}
      </tbody></table>`;
  }

  async function loadReport() {
    const body = $("inventory-report-body-v58");
    body.innerHTML = `<div class="inv-report-loading">불러오는 중...</div>`;
    try {
      const [partsPayload, logsPayload] = await Promise.all([api("/api/parts"), api("/api/inventory-log")]);
      renderReport(asArray(partsPayload), asArray(logsPayload));
    } catch (e) {
      body.innerHTML = `<div class="inv-report-error">${safe(e.message)}</div>`;
    }
  }

  function openReport() {
    ensureModal().classList.add("show");
    loadReport();
  }

  function printReport() {
    const body = $("inventory-report-body-v58")?.innerHTML || "";
    const win = window.open("", "_blank", "width=900,height=900");
    if (!win) return alert("팝업이 차단되었습니다.");
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>출고/재고 보고</title><style>
      body{font-family:'Noto Sans KR',Arial,sans-serif;margin:18px;color:#0f172a} h3{text-align:center} h4{margin:18px 0 8px}
      .inv-report-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:14px}.inv-report-cards div{border:1px solid #cbd5e1;border-radius:10px;padding:10px}.inv-report-cards span{display:block;color:#64748b;font-size:11px;font-weight:800}.inv-report-cards b{font-size:16px}
      table{width:100%;border-collapse:collapse;font-size:11.5px}th,td{border:1px solid #cbd5e1;padding:6px 7px}th{background:#f1f5f9}.tr{text-align:right}@page{size:A4 portrait;margin:10mm}
    </style></head><body><h3>출고/재고 보고</h3>${body}</body></html>`);
    win.document.close();
    setTimeout(()=>{ win.focus(); win.print(); }, 250);
  }

  document.addEventListener("click", (ev) => {
    if (ev.target.closest("#btn-inventory-out-report")) {
      ev.preventDefault();
      openReport();
    }
    if (ev.target.closest("#inv-report-run")) {
      ev.preventDefault();
      loadReport();
    }
    if (ev.target.closest("#inventory-report-print-v58")) {
      ev.preventDefault();
      printReport();
    }
    if (ev.target.closest("[data-inv-report-close]")) {
      ev.preventDefault();
      $("inventory-report-modal-v58")?.classList.remove("show");
    }
  });
})();
