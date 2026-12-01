/* ============================================================
 * 보조사업 명단·일괄수정·보고서 (v53)
 * (원본 app.js 8680~9721행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v49-v50-subsidy-modules-disabled-by-v52-20260710 ===== */

/* ===== v52-subsidy-list-bulk-edit-fix-20260710 REPLACED_BY_V53 ===== */


/* ===== v53-subsidy-report-pagination-fit-20260710 =====
   보조사업: 가로스크롤 제거형 압축표, 지역+기종 복합필터, 페이지, 비고 표시, 보고서 기능
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  let rows = [];
  let projectRegistryRows = [];
  let projectRegistryAvailable = true;
  let selected = new Set();
  let bound = false;
  let page = 1;
  let pageSize = 20;

  const $ = (id) => document.getElementById(id);
  const token = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };
  const safe = (v) => String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const money = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  const num = (v) => Number(String(v == null ? "" : v).replace(/[,원\s]/g, "")) || 0;
  const today = () => new Date().toISOString().slice(0, 10);
  const PROJECT_KEY = "naepo_subsidy_active_project_v63";
  const PROJECT_LIST_KEY = "naepo_subsidy_project_list_v63";
  const PROJECT_LIST_BY_YEAR_KEY = "naepo_subsidy_project_list_by_year_v70";
  const PROJECT_SERVER_MIGRATION_KEY = "naepo_subsidy_project_registry_migrated_v72";
  const DEFAULT_PROJECT_NAME = "여성농업";
  const PROJECT_YEAR_KEY = "naepo_subsidy_active_year_v65";
  function currentProjectYear() {
    return String(new Date().getFullYear());
  }
  function normalizeProjectYear(year) {
    const y = String(year || "").replace(/[^\d]/g, "").slice(0, 4);
    return y || currentProjectYear();
  }
  function activeProjectYear() {
    try { return normalizeProjectYear(localStorage.getItem(PROJECT_YEAR_KEY) || currentProjectYear()); } catch (_) { return currentProjectYear(); }
  }
  function setActiveProjectYear(year) {
    try { localStorage.setItem(PROJECT_YEAR_KEY, normalizeProjectYear(year)); } catch (_) {}
    page = 1;
    selected.clear();
    render();
  }
  function normalizeProjectName(name) {
    const raw = String(name || "").trim();
    if (!raw) return DEFAULT_PROJECT_NAME;
    if (/여성\s*농업|여성농업인|편의장비/.test(raw)) return DEFAULT_PROJECT_NAME;
    return raw;
  }
  function getProjectRegistry() {
    try {
      const parsed = JSON.parse(localStorage.getItem(PROJECT_LIST_BY_YEAR_KEY) || "{}");
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch (_) {}
    return {};
  }
  function saveProjectRegistry(registry) {
    try { localStorage.setItem(PROJECT_LIST_BY_YEAR_KEY, JSON.stringify(registry || {})); } catch (_) {}
  }
  function getSavedProjectList(year) {
    const y = normalizeProjectYear(year || activeProjectYear());
    const registry = getProjectRegistry();
    const list = Array.isArray(registry[y]) ? registry[y] : [];
    return [...new Set([DEFAULT_PROJECT_NAME].concat(list.map(normalizeProjectName).filter(Boolean)))];
  }
  function saveProjectList(list, year) {
    const y = normalizeProjectYear(year || activeProjectYear());
    const registry = getProjectRegistry();
    const existing = Array.isArray(registry[y]) ? registry[y] : [];
    const uniq = [...new Set([DEFAULT_PROJECT_NAME].concat(existing.map(normalizeProjectName).filter(Boolean)).concat((list || []).map(normalizeProjectName).filter(Boolean)))];
    registry[y] = uniq;
    saveProjectRegistry(registry);

    // 현재연도는 예전 키도 같이 맞춰둬서 구버전 캐시와 충돌하지 않게 합니다.
    if (y === currentProjectYear()) {
      try { localStorage.setItem(PROJECT_LIST_KEY, JSON.stringify(uniq)); } catch (_) {}
    }
    return uniq;
  }
  function removeProjectFromList(projectName, year) {
    const y = normalizeProjectYear(year || activeProjectYear());
    const name = normalizeProjectName(projectName);
    const registry = getProjectRegistry();
    const list = getSavedProjectList(y).filter((p) => p !== name);
    registry[y] = [...new Set([DEFAULT_PROJECT_NAME].concat(list))];
    saveProjectRegistry(registry);
    if (y === currentProjectYear()) {
      try { localStorage.setItem(PROJECT_LIST_KEY, JSON.stringify(registry[y])); } catch (_) {}
    }
    return registry[y];
  }
  function activeProjectName() {
    try { return normalizeProjectName(localStorage.getItem(PROJECT_KEY) || DEFAULT_PROJECT_NAME); } catch (_) { return DEFAULT_PROJECT_NAME; }
  }
  function setActiveProjectName(name) {
    const next = normalizeProjectName(name);
    try {
      const yy = activeProjectYear();
      const k = `naepo_subsidy_removed_projects_${yy}_v71`;
      const arr = JSON.parse(localStorage.getItem(k) || "[]").filter((x) => normalizeProjectName(x) !== next);
      localStorage.setItem(k, JSON.stringify(arr));
      localStorage.setItem(PROJECT_KEY, next);
    } catch (_) {
      try { localStorage.setItem(PROJECT_KEY, next); } catch (_) {}
    }
    saveProjectList(getProjectNames().concat(next), activeProjectYear());
    page = 1;
    selected.clear();
    render();
  }
  function rowProjectName(row) {
    return normalizeProjectName(row.projectDisplayName || row.projectTitle || row.projectName || row.businessName || row.subsidyName || DEFAULT_PROJECT_NAME);
  }
  function rowProjectYear(row) {
    return normalizeProjectYear(row.projectYear || row.year || currentProjectYear());
  }
  function getProjectNames() {
    const activeYear = activeProjectYear();
    const fromRegistry = projectRegistryRows
      .filter((r) => normalizeProjectYear(r.projectYear || r.year) === activeYear)
      .map((r) => normalizeProjectName(r.projectName || r.projectDisplayName || r.businessName || r.subsidyName))
      .filter(Boolean);
    const fromRows = rows.map(normalizeRow)
      .filter((r) => rowProjectYear(r) === activeYear)
      .map(rowProjectName)
      .filter(Boolean);
    const localFallback = projectRegistryAvailable ? [] : getSavedProjectList(activeYear);
    const serverNames = [...new Set([DEFAULT_PROJECT_NAME].concat(fromRegistry, fromRows, localFallback))];
    saveProjectList(serverNames, activeYear);
    return serverNames;
  }
  function renderProjectSwitcher() {
    const box = $("subsidy-project-switcher-v63");
    if (!box) return;
    let active = activeProjectName();
    const activeYear = activeProjectYear();
    let names = getProjectNames();
    if (!names.includes(active)) {
      active = DEFAULT_PROJECT_NAME;
      try { localStorage.setItem(PROJECT_KEY, active); } catch (_) {}
    }
    const counts = new Map();
    rows.map(normalizeRow).filter((r) => rowProjectYear(r) === activeYear).forEach((r) => counts.set(rowProjectName(r), (counts.get(rowProjectName(r)) || 0) + 1));
    const yearSet = new Set([currentProjectYear(), String(Number(currentProjectYear()) + 1), activeYear]);
    rows.map(normalizeRow).forEach((r) => yearSet.add(rowProjectYear(r)));
    projectRegistryRows.forEach((r) => yearSet.add(normalizeProjectYear(r.projectYear || r.year)));
    const years = [...yearSet].filter(Boolean).sort();
    box.innerHTML = `
      <div class="subsidy-project-switcher-head">
        <strong><i class="fa-solid fa-folder-tree"></i> 보조사업 선택</strong>
        <span>사업별·연도별로 명단과 상태를 따로 관리합니다.</span>
      </div>
      <div class="subsidy-project-year-row">
        <label>사업연도
          <select id="subsidy-project-year-v65">
            ${years.map((y) => `<option value="${safe(y)}" ${y === activeYear ? "selected" : ""}>${safe(y)}년</option>`).join("")}
          </select>
        </label>
        <button type="button" class="subsidy-project-delete" id="subsidy-project-delete-v65"><i class="fa-solid fa-trash"></i> 현재 사업 삭제</button>
      </div>
      <div class="subsidy-project-buttons">
        ${names.map((name) => `<button type="button" class="subsidy-project-btn ${name === active ? "on" : ""}" data-subsidy-project="${safe(name)}">${safe(name)}<em>${money(counts.get(name) || 0)}명</em></button>`).join("")}
        <button type="button" class="subsidy-project-add" id="subsidy-project-add-v63"><i class="fa-solid fa-plus"></i> 사업추가</button>
      </div>`;
    const title = $("subsidy-current-title");
    if (title) title.textContent = `${activeYear}년 ${active} 보조사업 관리`;
    const desc = $("subsidy-current-desc");
    if (desc) desc.textContent = `${activeYear}년 ${active} 명단을 엑셀 또는 직접 입력하고, 견적서/연락/기대번호/사진/서류/입금/영수증 상태를 관리합니다.`;
  }

  async function api(path, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    const t = token();
    if (t) headers.Authorization = "Bearer " + t;
    const res = await window.NAEPO.http(API_BASE + path, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }
  const asArray = (payload) => Array.isArray(payload) ? payload : payload && Array.isArray(payload.items) ? payload.items : [];

  function phone(v) {
    const s = String(v || "").replace(/[^\d]/g, "");
    if (!s) return "";
    return s.replace(/^(\d{2,3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
  }
  function canonicalHeader(h) {
    return String(h || "").replace(/\s+/g, "").replace(/[()（）]/g, "").toLowerCase();
  }
  function get(row, names) {
    const keys = Object.keys(row || {});
    for (const name of names) {
      const n = canonicalHeader(name);
      const exact = keys.find((k) => canonicalHeader(k) === n);
      if (exact && row[exact] != null && String(row[exact]).trim() !== "") return row[exact];
    }
    for (const name of names) {
      const n = canonicalHeader(name);
      const found = keys.find((k) => canonicalHeader(k).includes(n) || n.includes(canonicalHeader(k)));
      if (found && row[found] != null && String(row[found]).trim() !== "") return row[found];
    }
    return "";
  }

  function normalizeImportedRow(raw, idx) {
    const provincialAid = num(get(raw, ["도비", "신청사업비도비", "사업비도비"]));
    const countyAid = num(get(raw, ["군비", "신청사업비군비", "사업비군비"]));
    let supportTotal = num(get(raw, ["지원금액합계", "지원금액 합계", "보조금", "지원금"]));
    if (!supportTotal) supportTotal = provincialAid + countyAid;
    const totalCost = num(get(raw, ["신청사업비원계", "신청사업비계", "신청 사업비 계", "총사업비", "사업비", "계"]));
    let selfPay = num(get(raw, ["자부담", "자부담20%", "자부담금"]));
    if (!selfPay && totalCost) selfPay = Math.max(0, totalCost - supportTotal);
    const yearRaw = get(raw, ["사업연도", "연도", "년도"]) || activeProjectYear();
    const equipment = String(get(raw, ["신청기종", "기종", "품목", "장비"]) || "").trim();
    const model = String(get(raw, ["형식명", "형식명농업기계모", "모델명", "모델", "형식"]) || "").trim();
    return {
      seq: String(get(raw, ["연번", "번호", "순번"]) || idx + 1),
      year: String(yearRaw).replace(/[^\d]/g, "").slice(0,4) || String(new Date().getFullYear()),
      projectYear: String(yearRaw).replace(/[^\d]/g, "").slice(0,4) || String(new Date().getFullYear()),
      projectName: activeProjectName(),
      projectDisplayName: activeProjectName(),
      town: String(get(raw, ["읍면동", "읍면", "지역"]) || "").trim(),
      name: String(get(raw, ["성명", "신청자성명", "이름", "대상자"]) || "").trim(),
      phone: phone(get(raw, ["연락처", "신청자연락처", "전화번호", "휴대폰"])),
      birthDate: String(get(raw, ["생년월일", "생년", "생일", "생년월일성별"]) || "").trim(),
      address: String(get(raw, ["주소", "거주지", "농가주소", "소재지"]) || "").trim(),
      itemName: equipment,
      equipment,
      maker: String(get(raw, ["제조회사", "제조사", "회사", "브랜드"]) || "").trim(),
      model,
      modelName: model,
      totalCost,
      provincialAid,
      provincialSupport: provincialAid,
      countyAid,
      countySupport: countyAid,
      supportTotal,
      selfPay,
      note: String(get(raw, ["비고", "메모", "특이사항"]) || "").trim(),
      statuses: { quote:false, contact:"미연락", machineNo:false, photo:false, document:false, payment:false, receipt:false, officeSubmit:false, complete:false },
    };
  }

  function buildRowsFromSheet(ws) {
    const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false });
    const headerIdx = raw.findIndex((row, i) => {
      const line = (row || []).map((c) => String(c || "").trim()).join(" ");
      const next = raw[i + 1] ? raw[i + 1].map((c) => String(c || "").trim()).join(" ") : "";
      return line.includes("연번") && (line + " " + next).includes("성명") && (line + " " + next).includes("연락");
    });
    if (headerIdx < 0) return [];
    const h1 = raw[headerIdx] || [];
    const h2 = raw[headerIdx + 1] || [];
    const max = Math.max(h1.length, h2.length);
    const headers = [];
    for (let i = 0; i < max; i++) {
      const a = String(h1[i] || "").trim();
      const b = String(h2[i] || "").trim();
      let h = b || a || `빈칸${i}`;
      if (a && b && a !== "신청자" && a !== b) h = `${a} ${b}`;
      if (a === "신청자" && b) h = b;
      headers.push(h);
    }
    return raw.slice(headerIdx + 2)
      .filter((row) => row && row.some((c) => String(c || "").trim() !== ""))
      .map((row) => {
        const obj = {};
        headers.forEach((h, i) => { obj[h] = row[i] ?? ""; });
        return obj;
      });
  }

  function normalizeRow(row) {
    // v73: statuses에 명시된 false도 최종값으로 인정한다.
    // 이전에는 photoStatus 같은 구형 문자열 필드가 false를 다시 true로 덮어써서
    // 완료 상태를 되돌려도 화면에서 계속 완료로 보이는 문제가 있었다.
    const rawStatuses = row && row.statuses && typeof row.statuses === "object" ? row.statuses : {};
    const hasStatus = (key) => Object.prototype.hasOwnProperty.call(rawStatuses, key);
    const st = Object.assign({
      quote:false, contact:"미연락", machineNo:false, photo:false, document:false, payment:false, receipt:false, officeSubmit:false, complete:false,
    }, rawStatuses);
    if (!hasStatus("quote") && row.quoteStatus === "견적서 발행완료") st.quote = true;
    if (!hasStatus("contact") && row.contactStatus) st.contact = row.contactStatus;
    if (!hasStatus("machineNo") && row.machineNo) st.machineNo = true;
    if (!hasStatus("photo") && row.photoStatus === "사진촬영 완료") st.photo = true;
    if (!hasStatus("document") && row.documentStatus === "서류완료") st.document = true;
    if (!hasStatus("officeSubmit") && row.officeSubmitStatus === "서류제출 완료") st.officeSubmit = true;
    if (!hasStatus("payment") && row.paymentStatus === "입금확인") st.payment = true;
    if (!hasStatus("receipt") && row.receiptStatus === "영수증 첨부완료") st.receipt = true;
    if (!hasStatus("complete") && (row.done || String(row.currentStatus || "") === "완료")) st.complete = true;
    return Object.assign({}, row, {
      year: row.year || row.projectYear || "",
      projectYear: row.projectYear || row.year || "",
      projectName: rowProjectName(row),
      projectDisplayName: rowProjectName(row),
      itemName: row.itemName || row.equipment || "",
      equipment: row.equipment || row.itemName || "",
      model: row.model || row.modelName || "",
      modelName: row.modelName || row.model || "",
      birthDate: row.birthDate || row.birth || row.birthday || "",
      address: row.address || row.addr || "",
      note: row.note || row.memo || "",
      statuses: st,
    });
  }

  function filteredRows() {
    const q = ($("subsidy-search")?.value || "").trim().toLowerCase();
    const status = $("subsidy-status-filter")?.value || "";
    const town = $("subsidy-town-filter")?.value || "";
    const equipment = $("subsidy-equipment-filter")?.value || "";
    return rows.map(normalizeRow).filter((r) => {
      const st = r.statuses || {};
      const item = r.itemName || r.equipment || "";
      if (rowProjectName(r) !== activeProjectName() || rowProjectYear(r) !== activeProjectYear()) return false;
      if (town && r.town !== town) return false;
      if (equipment && item !== equipment) return false;
      if ((status === "pending" || status === "active") && st.complete) return false;
      if ((status === "complete" || status === "done") && !st.complete) return false;
      if (status === "quote" && st.quote) return false;
      if (status === "contact" && st.contact === "연락완료") return false;
      if (status === "document" && st.document) return false;
      if (status === "payment" && st.payment) return false;
      if (status === "receipt" && st.receipt) return false;
      if (q) {
        const hay = [r.year,r.town,r.name,r.phone,r.birthDate,r.address,r.itemName,r.equipment,r.maker,r.model,r.modelName,r.note,r.memo,r.machineNo].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }).sort((a,b) => Number(a.seq || 999999) - Number(b.seq || 999999) || String(a.town || "").localeCompare(String(b.town || "")));
  }

  function pageRows(all) {
    pageSize = Number($("subsidy-page-size")?.value || pageSize || 20);
    const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    page = Math.min(Math.max(1, page), totalPages);
    return all.slice((page - 1) * pageSize, page * pageSize);
  }

  function statusBtn(row, key, off, on) {
    const st = row.statuses || {};
    if (key === "contact") {
      const v = st.contact || "미연락";
      const cls = v === "연락완료" ? "ok" : v === "연락안됨" ? "bad" : "warn";
      return `<button type="button" class="subsidy-status-btn ${cls}" data-v53-status="${safe(key)}" data-id="${safe(row.id)}">${safe(v)}</button>`;
    }
    const done = Boolean(st[key]);
    return `<button type="button" class="subsidy-status-btn ${done ? "ok" : "warn"}" data-v53-status="${safe(key)}" data-id="${safe(row.id)}">${done ? safe(on) : safe(off)}</button>`;
  }

  function updateFilters() {
    const townSel = $("subsidy-town-filter");
    const equipSel = $("subsidy-equipment-filter");
    if (townSel) {
      const cur = townSel.value;
      const projectRows = rows.map(normalizeRow).filter((r) => rowProjectName(r) === activeProjectName() && rowProjectYear(r) === activeProjectYear());
      const towns = [...new Set(projectRows.map((r) => r.town).filter(Boolean))].sort();
      townSel.innerHTML = `<option value="">전체지역</option>` + towns.map((t) => `<option value="${safe(t)}">${safe(t)}</option>`).join("");
      townSel.value = towns.includes(cur) ? cur : "";
    }
    if (equipSel) {
      const cur = equipSel.value;
      const projectRows = rows.map(normalizeRow).filter((r) => rowProjectName(r) === activeProjectName() && rowProjectYear(r) === activeProjectYear());
      const items = [...new Set(projectRows.map((r) => r.itemName || r.equipment).filter(Boolean))].sort();
      equipSel.innerHTML = `<option value="">전체기종</option>` + items.map((t) => `<option value="${safe(t)}">${safe(t)}</option>`).join("");
      equipSel.value = items.includes(cur) ? cur : "";
    }
  }

  function updateSummary(allFiltered) {
    const normalized = rows.map(normalizeRow).filter((r) => rowProjectName(r) === activeProjectName() && rowProjectYear(r) === activeProjectYear());
    const total = normalized.length;
    const pending = normalized.filter((r) => !r.statuses.complete).length;
    const quote = normalized.filter((r) => !r.statuses.quote).length;
    const contact = normalized.filter((r) => r.statuses.contact !== "연락완료").length;
    const selfPay = normalized.reduce((s,r)=>s+(Number(r.selfPay)||0),0);
    [["subsidy-sum-total", total], ["subsidy-sum-pending", pending], ["subsidy-sum-quote", quote], ["subsidy-sum-contact", contact], ["subsidy-sum-selfpay", selfPay]].forEach(([id, v]) => {
      const el = $(id);
      if (el) el.textContent = money(v);
    });
    const btn = $("subsidy-selected-delete");
    if (btn) btn.innerHTML = `<i class="fa-solid fa-trash-check"></i> 선택삭제 ${selected.size ? `(${selected.size})` : ""}`;
  }

  function renderPagination(all) {
    const box = $("subsidy-pagination-v53");
    if (!box) return;
    const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
    const start = all.length ? ((page - 1) * pageSize + 1) : 0;
    const end = Math.min(all.length, page * pageSize);
    box.innerHTML = `
      <div class="subsidy-page-info">총 ${money(all.length)}명 · ${start}-${end} 표시 · ${page}/${totalPages}페이지</div>
      <div class="subsidy-page-actions">
        <button type="button" class="btn btn-o btn-sm" data-v53-page="first" ${page <= 1 ? "disabled" : ""}>처음</button>
        <button type="button" class="btn btn-o btn-sm" data-v53-page="prev" ${page <= 1 ? "disabled" : ""}>이전</button>
        <button type="button" class="btn btn-o btn-sm" data-v53-page="next" ${page >= totalPages ? "disabled" : ""}>다음</button>
        <button type="button" class="btn btn-o btn-sm" data-v53-page="last" ${page >= totalPages ? "disabled" : ""}>마지막</button>
      </div>`;
  }

  function render() {
    renderProjectSwitcher();
    updateFilters();
    const all = filteredRows();
    updateSummary(all);
    const list = pageRows(all);
    selected = new Set([...selected].filter((id) => rows.some((r) => String(r.id) === String(id))));
    const body = $("subsidy-body");
    if (!body) return;
    body.innerHTML = list.length ? list.map((r, idx) => {
      const displaySeq = (page - 1) * pageSize + idx + 1;
      return `
      <tr data-id="${safe(r.id)}" data-updated-at="${safe(r.updatedAt || r.createdAt || "")}" class="${selected.has(String(r.id)) ? "subsidy-selected-row" : ""}">
        <td class="subsidy-check-cell"><input type="checkbox" class="subsidy-row-check" data-v53-check="${safe(r.id)}" ${selected.has(String(r.id)) ? "checked" : ""} /></td>
        <td class="subsidy-col-no">${displaySeq}</td>
        <td><span class="subsidy-town">${safe(r.town || "")}</span></td>
        <td class="subsidy-person-cell">
          <strong>${safe(r.name || "")}</strong>
          <small>${safe(r.phone || "-")}</small>
          <small>생년: ${safe(r.birthDate || "-")}</small>
          <small class="addr">주소: ${safe(r.address || "-")}</small>
        </td>
        <td class="subsidy-item-cell">${safe(r.itemName || r.equipment || "")}</td>
        <td><strong>${safe(r.maker || "")}</strong><small>${safe(r.model || r.modelName || "")}</small></td>
        <td class="tr">${money(r.totalCost)}</td>
        <td class="tr">${money(r.supportTotal)}</td>
        <td class="tr subsidy-selfpay">${money(r.selfPay)}</td>
        <td class="subsidy-note-cell" title="${safe(r.note || "")}">${safe(r.note || "-")}</td>
        <td><div class="subsidy-status-grid">
          ${statusBtn(r,"quote","견적 미발행","견적 완료")}
          ${statusBtn(r,"contact","미연락","연락완료")}
          ${statusBtn(r,"machineNo","기대번호 미입력","기대번호 완료")}
          ${statusBtn(r,"photo","사진 미촬영","사진 완료")}
          ${statusBtn(r,"document","서류 미완료","서류 완료")}
          ${statusBtn(r,"officeSubmit","서류제출 전","서류제출 완료")}
          ${statusBtn(r,"payment","입금대기","입금확인")}
          ${statusBtn(r,"receipt","영수증 미첨부","영수증 완료")}
          ${statusBtn(r,"complete","완료처리 전","완료")}
        </div>${r.machineNo ? `<div class="subsidy-machine">기대번호: ${safe(r.machineNo)}</div>` : ""}${(r.officeSubmittedAt || (r.statuses && r.statuses.officeSubmit && r.updatedAt)) ? `<div class="subsidy-machine">서류제출: ${safe((window.NaepoSubsidyFormatDateV57 && window.NaepoSubsidyFormatDateV57.fmtDateTime ? window.NaepoSubsidyFormatDateV57.fmtDateTime(r.officeSubmittedAt || r.updatedAt) : String(r.officeSubmittedAt || r.updatedAt).replace("T"," ").replace("Z","").slice(0,16)))}</div>` : ""}</td>
        <td class="subsidy-manage-cell"><div class="subsidy-row-actions">
          <button type="button" class="btn btn-o btn-sm subsidy-invoice" data-v53-invoice="${safe(r.id)}"><i class="fa-solid fa-file-invoice"></i> 명세서</button>
          <button type="button" class="btn btn-o btn-sm subsidy-detail" data-v56-detail="${safe(r.id)}"><i class="fa-solid fa-circle-info"></i> 상세</button>
          <button type="button" class="btn btn-o btn-sm subsidy-machine-btn" data-v53-machine="${safe(r.id)}"><i class="fa-solid fa-hashtag"></i> 기대번호</button>
          <button type="button" class="btn btn-o btn-sm subsidy-edit" data-v53-edit="${safe(r.id)}"><i class="fa-solid fa-pen"></i> 수정</button>
          <button type="button" class="btn btn-o btn-sm d subsidy-delete" data-v53-delete="${safe(r.id)}"><i class="fa-solid fa-trash"></i> 삭제</button>
        </div></td>
      </tr>`; }).join("") : `<tr><td colspan="12" class="empty-td">조건에 맞는 대상자가 없습니다.</td></tr>`;
    const allCheck = $("subsidy-check-all");
    if (allCheck) {
      const ids = list.map((r) => String(r.id));
      allCheck.checked = ids.length > 0 && ids.every((id) => selected.has(id));
      allCheck.indeterminate = ids.some((id) => selected.has(id)) && !allCheck.checked;
    }
    renderPagination(all);
  }

  async function migrateLocalProjectRegistryToServer() {
    try { if (localStorage.getItem(PROJECT_SERVER_MIGRATION_KEY) === "1") return 0; } catch (_) {}
    const localRegistry = getProjectRegistry();
    const existing = new Set(projectRegistryRows.map((r) => `${normalizeProjectYear(r.projectYear || r.year)}|${normalizeProjectName(r.projectName || r.projectDisplayName || r.businessName || r.subsidyName).replace(/\s+/g, "").toLowerCase()}`));
    let created = 0;
    let failed = 0;
    for (const [year, names] of Object.entries(localRegistry || {})) {
      if (!Array.isArray(names)) continue;
      for (const rawName of names) {
        const projectName = normalizeProjectName(rawName);
        const projectYear = normalizeProjectYear(year);
        if (!projectName || projectName === DEFAULT_PROJECT_NAME) continue;
        const key = `${projectYear}|${projectName.replace(/\s+/g, "").toLowerCase()}`;
        if (existing.has(key)) continue;
        try {
          const result = await api("/api/subsidy-project-registry", { method: "POST", body: JSON.stringify({ projectName, projectYear }) });
          if (result && result.project) projectRegistryRows.push(result.project);
          existing.add(key);
          created += result && result.created ? 1 : 0;
        } catch (_) { failed += 1; }
      }
    }
    if (!failed) { try { localStorage.setItem(PROJECT_SERVER_MIGRATION_KEY, "1"); } catch (_) {} }
    return created;
  }

  async function createProjectOnServer(projectName, projectYear) {
    const name = normalizeProjectName(projectName);
    const year = normalizeProjectYear(projectYear || activeProjectYear());
    const result = await api("/api/subsidy-project-registry", { method: "POST", body: JSON.stringify({ projectName: name, projectYear: year }) });
    if (result && result.project) {
      const key = `${year}|${name.replace(/\s+/g, "").toLowerCase()}`;
      projectRegistryRows = projectRegistryRows.filter((r) => `${normalizeProjectYear(r.projectYear || r.year)}|${normalizeProjectName(r.projectName).replace(/\s+/g, "").toLowerCase()}` !== key);
      projectRegistryRows.push(result.project);
    }
    saveProjectList([name], year);
    setActiveProjectName(name);
    await load();
    return result;
  }

  async function load() {
    if (!$("page-subsidy") || !token()) return;
    const [payload, registryPayload] = await Promise.all([
      api("/api/subsidy-projects"),
      api("/api/subsidy-project-registry")
        .then((value) => { projectRegistryAvailable = true; return value; })
        .catch(() => { projectRegistryAvailable = false; return []; }),
    ]);
    rows = asArray(payload).map(normalizeRow);
    projectRegistryRows = asArray(registryPayload);
    const migrated = projectRegistryAvailable ? await migrateLocalProjectRegistryToServer() : 0;
    if (migrated) {
      projectRegistryRows = asArray(await api("/api/subsidy-project-registry").catch(() => projectRegistryRows));
    }
    render();
  }

  async function importFile(file) {
    if (!file) return;
    if (typeof XLSX === "undefined") return alert("엑셀 라이브러리를 불러오지 못했습니다. 새로고침 후 다시 시도해줘.");
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: false });
    const ws = wb.Sheets[wb.SheetNames[0]];
    let data = buildRowsFromSheet(ws);
    if (!data.length) data = XLSX.utils.sheet_to_json(ws, { defval: "", raw: false });
    const sendRows = data.map(normalizeImportedRow).filter((r) => r.name || r.phone || r.itemName || r.model);
    if (!sendRows.length) return alert("가져올 대상자를 찾지 못했습니다. 엑셀 제목/헤더를 확인해줘.");
    if (!confirm(`[${activeProjectYear()}년 ${activeProjectName()}] 사업에 ${sendRows.length}명을 가져올까?\n같은 대상자는 중복등록하지 않고 업데이트돼.`)) return;
    const result = await api("/api/subsidy-projects/import", { method: "POST", body: JSON.stringify({ rows: sendRows }) });
    alert(`가져오기 완료\n신규 ${result.created || 0}명 / 업데이트 ${result.updated || 0}명 / 제외 ${result.skipped || 0}명`);
    selected.clear();
    page = 1;
    await load();
  }

  async function patchStatus(row, key) {
    let body = { key };
    if (key === "machineNo") {
      const value = prompt("기대번호를 입력해줘.", row.machineNo || "");
      if (value == null) return;
      body = { key, machineNo: value, value: Boolean(value.trim()) };
    }
    const updated = await api(`/api/subsidy-projects/${encodeURIComponent(row.id)}/status`, { method: "PATCH", body: JSON.stringify(body) });
    const idx = rows.findIndex((r) => String(r.id) === String(row.id));
    if (idx >= 0) rows[idx] = normalizeRow(updated);
    render();
  }

  function toInvoice(row) {
    const tab = $("tab-form");
    if (tab) tab.click();
    setTimeout(() => {
      const set = (id, value) => {
        const el = $(id);
        if (!el) return;
        el.value = value || "";
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      };
      set("f-company", "-");
      set("f-name", row.name || "");
      set("f-phone", row.phone || "");
      set("f-region", row.town || "");
      set("f-request-note", "");
      const root = $("items-builder-root");
      const first = root && (root.querySelector(".item-row-card") || (() => { $("btn-add-item-row")?.click(); return root.querySelector(".item-row-card"); })());
      if (first) {
        const item = first.querySelector(".p-item");
        const spec = first.querySelector(".p-spec");
        const qty = first.querySelector(".p-qty");
        const price = first.querySelector(".p-price");
        const amount = first.querySelector(".p-amount");
        const tax = first.querySelector(".p-tax");
        const note = first.querySelector(".p-item-note");
        if (item) item.value = row.itemName || row.equipment || "";
        if (spec) spec.value = [row.maker, row.model || row.modelName].filter(Boolean).join(" / ");
        if (qty) qty.value = "1";
        if (price) price.value = row.totalCost || row.selfPay || 0;
        if (amount) amount.value = row.totalCost || row.selfPay || 0;
        if (tax) tax.value = 0;
        if (note) note.value = `여성농업인 보조사업 / 지원금 ${money(row.supportTotal)}원 / 자부담 ${money(row.selfPay)}원`;
        [item,spec,qty,price,amount,tax,note].filter(Boolean).forEach((el) => el.dispatchEvent(new Event("input", { bubbles: true })));
      }
      alert("거래명세서 작성란에 불러왔어. 품목/금액 확인 후 저장하면 돼.");
    }, 160);
  }

  function ensureEditModal() {
    let modal = $("subsidy-edit-modal-v53");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "subsidy-edit-modal-v53";
    modal.className = "subsidy-edit-modal-v52";
    modal.innerHTML = `
      <div class="subsidy-edit-backdrop" data-v53-edit-close="1"></div>
      <div class="subsidy-edit-box">
        <div class="subsidy-edit-head">
          <strong id="subsidy-edit-title-v74"><i class="fa-solid fa-pen-to-square"></i> 보조사업 대상자 수정</strong>
          <button type="button" data-v53-edit-close="1"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div class="subsidy-edit-grid">
          <label>사업연도<input id="se-project-year" readonly /></label>
          <label>사업명<input id="se-project-name" readonly /></label>
          <label>원본 연번(선택)<input id="se-seq" /></label>
          <label>읍면동<input id="se-town" /></label>
          <label>성명<input id="se-name" /></label>
          <label>연락처<input id="se-phone" /></label>
          <label>생년월일<input id="se-birth" /></label>
          <label>주소<input id="se-address" /></label>
          <label>신청기종<input id="se-item" /></label>
          <label>제조회사<input id="se-maker" /></label>
          <label>형식명<input id="se-model" /></label>
          <label>총사업비<input id="se-total" type="number" /></label>
          <label>도비<input id="se-provincial" type="number" /></label>
          <label>군비<input id="se-county" type="number" /></label>
          <label>보조금 합계<input id="se-support" type="number" /></label>
          <label>자부담<input id="se-self" type="number" /></label>
          <label class="wide">비고/메모<input id="se-note" /></label>
        </div>
        <div class="subsidy-edit-actions">
          <button type="button" class="btn btn-o" data-v53-edit-close="1">취소</button>
          <button type="button" class="btn btn-p" id="subsidy-edit-save-v53">저장</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  function setEditModalValues(row = {}) {
    const set = (id, v) => { const el = $(id); if (el) el.value = v == null ? "" : v; };
    set("se-project-year", row.projectYear || row.year || activeProjectYear());
    set("se-project-name", row.projectName || row.projectDisplayName || activeProjectName());
    set("se-seq", row.seq);
    set("se-town", row.town);
    set("se-name", row.name);
    set("se-phone", row.phone);
    set("se-birth", row.birthDate);
    set("se-address", row.address);
    set("se-item", row.itemName || row.equipment);
    set("se-maker", row.maker);
    set("se-model", row.model || row.modelName);
    set("se-total", row.totalCost);
    set("se-provincial", row.provincialAid || row.provincialSupport);
    set("se-county", row.countyAid || row.countySupport);
    set("se-support", row.supportTotal);
    set("se-self", row.selfPay);
    set("se-note", row.note || row.memo);
  }

  function openAdd() {
    const modal = ensureEditModal();
    modal.dataset.mode = "add";
    delete modal.dataset.id;
    const title = $("subsidy-edit-title-v74");
    if (title) title.innerHTML = '<i class="fa-solid fa-user-plus"></i> 보조사업 대상자 직접 추가';
    setEditModalValues({ projectYear: activeProjectYear(), projectName: activeProjectName() });
    modal.classList.add("show");
    setTimeout(() => $("se-name")?.focus(), 50);
  }

  function openEdit(row) {
    const modal = ensureEditModal();
    modal.dataset.mode = "edit";
    modal.dataset.id = row.id;
    const title = $("subsidy-edit-title-v74");
    if (title) title.innerHTML = '<i class="fa-solid fa-pen-to-square"></i> 보조사업 대상자 수정';
    setEditModalValues(row);
    modal.classList.add("show");
  }

  async function saveEdit() {
    const modal = $("subsidy-edit-modal-v53");
    if (!modal) return;
    const mode = modal.dataset.mode === "add" ? "add" : "edit";
    const val = (id) => ($(id)?.value || "").trim();
    if (!val("se-name")) {
      alert("성명을 입력해줘.");
      $("se-name")?.focus();
      return;
    }

    const provincialAid = num(val("se-provincial"));
    const countyAid = num(val("se-county"));
    const enteredSupport = num(val("se-support"));
    const supportTotal = enteredSupport || provincialAid + countyAid;
    const totalCost = num(val("se-total"));
    const enteredSelfPay = num(val("se-self"));
    const selfPay = enteredSelfPay || Math.max(0, totalCost - supportTotal);

    let payload;
    let endpoint;
    let method;
    if (mode === "add") {
      payload = {
        projectYear: activeProjectYear(),
        year: activeProjectYear(),
        projectName: activeProjectName(),
        projectDisplayName: activeProjectName(),
        statuses: {
          quote: false,
          contact: "미연락",
          machineNo: false,
          photo: false,
          document: false,
          officeSubmit: false,
          payment: false,
          receipt: false,
          complete: false,
        },
      };
      endpoint = "/api/subsidy-projects";
      method = "POST";
    } else {
      if (!modal.dataset.id) return;
      const old = rows.map(normalizeRow).find((r) => String(r.id) === String(modal.dataset.id));
      if (!old) return alert("수정할 대상자를 찾지 못했어. 새로고침 후 다시 시도해줘.");
      payload = Object.assign({}, old);
      endpoint = `/api/subsidy-projects/${encodeURIComponent(old.id)}`;
      method = "PUT";
    }

    Object.assign(payload, {
      seq: val("se-seq"),
      town: val("se-town"),
      name: val("se-name"),
      phone: val("se-phone"),
      birthDate: val("se-birth"),
      address: val("se-address"),
      itemName: val("se-item"),
      equipment: val("se-item"),
      maker: val("se-maker"),
      model: val("se-model"),
      modelName: val("se-model"),
      totalCost,
      provincialAid,
      provincialSupport: provincialAid,
      countyAid,
      countySupport: countyAid,
      supportTotal,
      selfPay,
      note: val("se-note"),
      memo: val("se-note"),
    });

    const saveBtn = $("subsidy-edit-save-v53");
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = "저장중"; }
    try {
      const updated = await api(endpoint, { method, body: JSON.stringify(payload) });
      modal.classList.remove("show");
      selected.clear();
      page = 1;
      await load();
      if (mode === "add") alert(`${updated.name || payload.name} 대상자를 직접 추가했어.`);
    } finally {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = "저장"; }
    }
  }

  async function bulkDeleteSelected() {
    const ids = [...selected];
    if (!ids.length) return alert("삭제할 대상자를 체크해줘.");
    if (!confirm(`선택한 ${ids.length}명을 삭제할까?\n관리자 복구함에서 복구할 수 있어.`)) return;
    const result = await api("/api/subsidy-projects/bulk-delete", { method: "POST", body: JSON.stringify({ ids }) });
    selected.clear();
    alert(`${result.deleted || 0}명 삭제 완료`);
    await load();
  }

  function makeGroup(list, keyFn, sorter) {
    const map = new Map();
    list.forEach((r) => {
      const rawKey = keyFn(r) || "미지정";
      const key = typeof rawKey === "string" ? rawKey : rawKey.key;
      const cur = map.get(key) || { key, town: rawKey.town || "", item: rawKey.item || "", count: 0, totalCost: 0, supportTotal: 0, selfPay: 0 };
      cur.count += 1;
      cur.totalCost += Number(r.totalCost) || 0;
      cur.supportTotal += Number(r.supportTotal) || 0;
      cur.selfPay += Number(r.selfPay) || 0;
      map.set(key, cur);
    });
    const arr = [...map.values()];
    if (sorter) return arr.sort(sorter);
    return arr.sort((a,b) => String(a.key).localeCompare(String(b.key), "ko-KR"));
  }

  function sortTownItem(a, b) {
    return String(a.town || "").localeCompare(String(b.town || ""), "ko-KR") ||
      String(a.item || "").localeCompare(String(b.item || ""), "ko-KR") ||
      String(a.key || "").localeCompare(String(b.key || ""), "ko-KR");
  }

  function reportHtml(list) {
    const project = activeProjectName();
    const projectYear = activeProjectYear();
    const town = $("subsidy-town-filter")?.value || "전체지역";
    const equipment = $("subsidy-equipment-filter")?.value || "전체기종";
    const status = $("subsidy-status-filter")?.selectedOptions?.[0]?.textContent || "전체상태";
    const total = list.reduce((s,r)=>s+(Number(r.totalCost)||0),0);
    const support = list.reduce((s,r)=>s+(Number(r.supportTotal)||0),0);
    const self = list.reduce((s,r)=>s+(Number(r.selfPay)||0),0);
    const byItem = makeGroup(list, (r)=>r.itemName || r.equipment);
    const byTown = makeGroup(list, (r)=>r.town);
    const byCombo = makeGroup(list, (r)=>{
      const town = r.town || "미지정";
      const item = r.itemName || r.equipment || "미지정";
      return { key: `${town} / ${item}`, town, item };
    }, sortTownItem);
    const row = (g) => `<tr><td>${safe(g.key)}</td><td class="tr">${money(g.count)}대</td><td class="tr">${money(g.totalCost)}</td><td class="tr">${money(g.supportTotal)}</td><td class="tr">${money(g.selfPay)}</td></tr>`;
    return `
      <div class="subsidy-report-doc">
        <h2>${safe(projectYear)}년 ${safe(project)} 보조사업 보고서</h2>
        <div class="subsidy-report-meta">기준: ${safe(projectYear)}년 ${safe(project)} · ${safe(town)} · ${safe(equipment)} · ${safe(status)} · 출력일 ${today()}</div>
        <div class="subsidy-report-cards">
          <div><span>대상자</span><b>${money(list.length)}명</b></div>
          <div><span>총사업비</span><b>${money(total)}원</b></div>
          <div><span>보조금</span><b>${money(support)}원</b></div>
          <div><span>자부담</span><b>${money(self)}원</b></div>
        </div>
        <h3>신청기종 / 제품명별 대수</h3>
        <table><thead><tr><th>신청기종/제품명</th><th>대수</th><th>총사업비</th><th>보조금</th><th>자부담</th></tr></thead><tbody>${byItem.map(row).join("") || `<tr><td colspan="5">없음</td></tr>`}</tbody></table>
        <h3>지역별 현황</h3>
        <table><thead><tr><th>지역</th><th>대수</th><th>총사업비</th><th>보조금</th><th>자부담</th></tr></thead><tbody>${byTown.map(row).join("") || `<tr><td colspan="5">없음</td></tr>`}</tbody></table>
        <h3>지역 + 신청기종별 현황</h3>
        <table><thead><tr><th>지역 / 신청기종</th><th>대수</th><th>총사업비</th><th>보조금</th><th>자부담</th></tr></thead><tbody>${byCombo.map(row).join("") || `<tr><td colspan="5">없음</td></tr>`}</tbody></table>
      </div>`;
  }

  function ensureReportModal() {
    let modal = $("subsidy-report-modal-v53");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "subsidy-report-modal-v53";
    modal.className = "subsidy-report-modal-v53";
    modal.innerHTML = `
      <div class="subsidy-report-backdrop" data-v53-report-close="1"></div>
      <div class="subsidy-report-box">
        <div class="subsidy-report-head">
          <strong><i class="fa-solid fa-chart-pie"></i> 보조사업 보고</strong>
          <div>
            <button type="button" class="btn btn-o btn-sm" id="subsidy-report-print-v53"><i class="fa-solid fa-print"></i> 인쇄</button>
            <button type="button" class="btn btn-o btn-sm" data-v53-report-close="1"><i class="fa-solid fa-xmark"></i> 닫기</button>
          </div>
        </div>
        <div id="subsidy-report-body-v53"></div>
      </div>`;
    document.body.appendChild(modal);
    return modal;
  }

  function openReport() {
    const list = filteredRows();
    const modal = ensureReportModal();
    $("subsidy-report-body-v53").innerHTML = reportHtml(list);
    modal.classList.add("show");
  }

  function printReport() {
    const html = $("subsidy-report-body-v53")?.innerHTML || reportHtml(filteredRows());
    const win = window.open("", "_blank", "width=900,height=900");
    if (!win) return alert("팝업이 차단되었습니다. 브라우저 팝업 허용 후 다시 시도해줘.");
    win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>보조사업 보고서</title><style>
      body{font-family:'Noto Sans KR',Arial,sans-serif;margin:22px;color:#0f172a}
      h2{text-align:center;margin:0 0 8px;font-size:22px}
      h3{margin:22px 0 8px;font-size:15px}
      .subsidy-report-meta{text-align:center;color:#64748b;font-size:12px;margin-bottom:12px}
      .subsidy-report-cards{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:12px 0}
      .subsidy-report-cards div{border:1px solid #cbd5e1;border-radius:10px;padding:10px}
      .subsidy-report-cards span{display:block;color:#64748b;font-size:11px;font-weight:800}.subsidy-report-cards b{font-size:17px}
      table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #cbd5e1;padding:6px 7px}th{background:#f1f5f9}.tr{text-align:right}
      @page{size:A4 portrait;margin:10mm}
    </style></head><body>${html}</body></html>`);
    win.document.close();
    setTimeout(() => { win.focus(); win.print(); }, 250);
  }

  function exportCsv() {
    const list = filteredRows();
    const headers = ["연번","읍면동","성명","연락처","생년월일","주소","신청기종","제조회사","형식명","총사업비","보조금","자부담","비고","견적서","연락","기대번호","사진","서류","서류제출","입금","영수증","완료"];
    const lines = [headers.join(",")].concat(list.map((r, idx) => {
      const st = r.statuses || {};
      const vals = [idx + 1,r.town,r.name,r.phone,r.birthDate,r.address,r.itemName,r.maker,r.model,r.totalCost,r.supportTotal,r.selfPay,r.note,st.quote?"완료":"미발행",st.contact,r.machineNo,st.photo?"완료":"미촬영",st.document?"완료":"미완료",st.officeSubmit?"제출완료":"제출전",st.payment?"확인":"대기",st.receipt?"첨부":"미첨부",st.complete?"완료":"진행중"];
      return vals.map((v) => `"${String(v == null ? "" : v).replace(/"/g,'""')}"`).join(",");
    }));
    const blob = new Blob(["\ufeff" + lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `보조사업관리_${today()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function clearFilters() {
    if ($("subsidy-search")) $("subsidy-search").value = "";
    if ($("subsidy-status-filter")) $("subsidy-status-filter").value = "";
    if ($("subsidy-town-filter")) $("subsidy-town-filter").value = "";
    if ($("subsidy-equipment-filter")) $("subsidy-equipment-filter").value = "";
    page = 1;
    render();
  }

  function bind() {
    if (bound) return;
    bound = true;
    $("subsidy-add-manual")?.addEventListener("click", openAdd);
    $("subsidy-import-file")?.addEventListener("change", (ev) => {
      importFile(ev.target.files && ev.target.files[0]).catch((e) => alert(e.message)).finally(() => { ev.target.value = ""; });
    });
    $("subsidy-refresh")?.addEventListener("click", () => load().catch((e) => alert(e.message)));
    $("subsidy-csv")?.addEventListener("click", exportCsv);
    $("subsidy-filter-clear")?.addEventListener("click", clearFilters);
    $("subsidy-selected-delete")?.addEventListener("click", bulkDeleteSelected);
    $("subsidy-report-btn")?.addEventListener("click", openReport);

    document.addEventListener("click", async (ev) => {
      const projectBtn = ev.target.closest("[data-subsidy-project]");
      if (projectBtn) {
        ev.preventDefault();
        setActiveProjectName(projectBtn.getAttribute("data-subsidy-project"));
        return;
      }
      const addBtn = ev.target.closest("#subsidy-project-add-v63");
      if (addBtn) {
        ev.preventDefault();
        const name = prompt("추가할 보조사업 이름을 입력해줘.\\n예: 청년농업, 고령농업, 자체지원사업");
        if (!name || !name.trim()) return;
        try {
          const year = activeProjectYear();
          const result = await createProjectOnServer(name.trim(), year);
          alert(result && result.created ? `${year}년 ${normalizeProjectName(name)} 사업을 서버에 추가했어.` : "이미 등록된 사업이야.");
        } catch (e) {
          alert(e.message || "사업 추가 저장에 실패했어.");
        }
      }
    });

    const search = $("subsidy-search");
    if (search) ["input", "keyup", "change", "search"].forEach((ev) => search.addEventListener(ev, () => { page = 1; render(); }));
    ["subsidy-status-filter","subsidy-town-filter","subsidy-equipment-filter","subsidy-page-size"].forEach((id) => {
      $(id)?.addEventListener("change", () => { page = 1; render(); });
      $(id)?.addEventListener("input", () => { page = 1; render(); });
    });
    $("subsidy-check-all")?.addEventListener("change", (ev) => {
      const ids = pageRows(filteredRows()).map((r) => String(r.id));
      if (ev.target.checked) ids.forEach((id) => selected.add(id));
      else ids.forEach((id) => selected.delete(id));
      render();
    });

    document.addEventListener("click", async (ev) => {
      const pbtn = ev.target.closest("[data-v53-page]");
      if (pbtn) {
        ev.preventDefault();
        const all = filteredRows();
        const totalPages = Math.max(1, Math.ceil(all.length / pageSize));
        const act = pbtn.getAttribute("data-v53-page");
        if (act === "first") page = 1;
        if (act === "prev") page = Math.max(1, page - 1);
        if (act === "next") page = Math.min(totalPages, page + 1);
        if (act === "last") page = totalPages;
        render();
        return;
      }
      if (ev.target.closest("#subsidy-report-print-v53")) { ev.preventDefault(); printReport(); return; }
      if (ev.target.closest("[data-v53-report-close]")) { ev.preventDefault(); $("subsidy-report-modal-v53")?.classList.remove("show"); return; }
      if (ev.target.closest("#subsidy-edit-save-v53")) {
        ev.preventDefault();
        try { await saveEdit(); } catch (e) { alert(e.message); }
        return;
      }
      if (ev.target.closest("[data-v53-edit-close]")) {
        ev.preventDefault();
        $("subsidy-edit-modal-v53")?.classList.remove("show");
        return;
      }
      const check = ev.target.closest("[data-v53-check]");
      if (check) {
        ev.stopPropagation();
        const id = String(check.getAttribute("data-v53-check"));
        check.checked ? selected.add(id) : selected.delete(id);
        render();
        return;
      }
      const rowEl = ev.target.closest("#subsidy-body tr[data-id]");
      const buttonLike = ev.target.closest("button,a,input,select,textarea,label");
      if (rowEl && !buttonLike) {
        const id = String(rowEl.dataset.id);
        selected.has(id) ? selected.delete(id) : selected.add(id);
        render();
        return;
      }
      const status = ev.target.closest("[data-v53-status]");
      if (status) {
        ev.preventDefault();
        ev.stopPropagation();
        sessionStorage.setItem("naepo_dashboard_work_alert_popup_closed_v48", "1");
        sessionStorage.setItem("naepo_dashboard_work_alert_popup_closed_v47", "1");
        document.getElementById("dashboard-work-alert-popup-v48")?.classList.remove("show");
        document.getElementById("dashboard-work-alert-popup-v47")?.classList.remove("show");
        const row = rows.map(normalizeRow).find((r) => String(r.id) === String(status.getAttribute("data-id")));
        if (!row) return;
        try { await patchStatus(row, status.getAttribute("data-v53-status")); } catch (e) { alert(e.message); }
        return;
      }
      const invoice = ev.target.closest("[data-v53-invoice]");
      if (invoice) {
        ev.preventDefault();
        const row = rows.map(normalizeRow).find((r) => String(r.id) === String(invoice.getAttribute("data-v53-invoice")));
        if (row) toInvoice(row);
        return;
      }
      const machine = ev.target.closest("[data-v53-machine]");
      if (machine) {
        ev.preventDefault();
        const row = rows.map(normalizeRow).find((r) => String(r.id) === String(machine.getAttribute("data-v53-machine")));
        if (row) { try { await patchStatus(row, "machineNo"); } catch (e) { alert(e.message); } }
        return;
      }
      const edit = ev.target.closest("[data-v53-edit]");
      if (edit) {
        ev.preventDefault();
        const row = rows.map(normalizeRow).find((r) => String(r.id) === String(edit.getAttribute("data-v53-edit")));
        if (row) openEdit(row);
        return;
      }
      const del = ev.target.closest("[data-v53-delete]");
      if (del) {
        ev.preventDefault();
        const row = rows.map(normalizeRow).find((r) => String(r.id) === String(del.getAttribute("data-v53-delete")));
        if (!row) return;
        if (!confirm(`${row.name || "대상자"} 항목을 삭제할까?\n관리자 복구함에서 복구할 수 있어.`)) return;
        try {
          await api(`/api/subsidy-projects/${encodeURIComponent(row.id)}`, { method: "DELETE" });
          selected.delete(String(row.id));
          rows = rows.filter((r) => String(r.id) !== String(row.id));
          render();
        } catch (e) { alert(e.message); }
      }
    }, true);
  }

  document.addEventListener("DOMContentLoaded", () => {
    bind();
    setTimeout(() => load().catch(() => {}), 1200);
  });

  window.NaepoSubsidyV49 = { load, render, clearFilters };
  window.NaepoSubsidyV52 = { load, render, clearFilters };
  window.NaepoSubsidyV53 = { load, render, clearFilters, openReport, createProjectOnServer };
})();
