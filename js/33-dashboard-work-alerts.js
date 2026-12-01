/* ============================================================
 * 대시보드 업무 알림 카드 (v46)
 * (원본 app.js 7757~7992행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v46-dashboard-work-alerts-20260710 =====
   로그인 후 메인화면에서 미수금/거래미완료/수리미완료 알림을 보여줍니다.
   localStorage 기반으로 1/3/6/12/24시간 안 보기 지원.
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const SNOOZE_KEY = "naepo_dashboard_work_alert_snoozed_until_v46";
  let loading = false;

  const $ = (id) => document.getElementById(id);
  const money = (value) => (Number(value) || 0).toLocaleString("ko-KR");
  const safe = (value) => String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

  function getToken() {
    try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; }
  }

  async function api(path) {
    const headers = { "Content-Type": "application/json" };
    const token = getToken();
    if (token) headers.Authorization = "Bearer " + token;
    const res = await window.NAEPO.http(API_BASE + path, { headers });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : [];
  }

  function snoozedUntil() {
    const value = Number(localStorage.getItem(SNOOZE_KEY) || 0);
    return Number.isFinite(value) ? value : 0;
  }

  function isSnoozed() {
    return Date.now() < snoozedUntil();
  }

  function formatSnoozeLeft() {
    const leftMs = Math.max(0, snoozedUntil() - Date.now());
    if (!leftMs) return "";
    const mins = Math.ceil(leftMs / 60000);
    if (mins < 60) return `${mins}분`;
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    return rem ? `${hours}시간 ${rem}분` : `${hours}시간`;
  }

  function setSnooze(hours) {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + Number(hours) * 60 * 60 * 1000));
    renderAlert(lastSummary);
  }

  function clearSnooze() {
    localStorage.removeItem(SNOOZE_KEY);
    renderAlert(lastSummary);
  }

  function recordTotal(row) {
    return (Number(row.amount) || 0) + (Number(row.tax) || 0);
  }

  function buildSummary(records, repairs) {
    const unpaidCredits = records.filter((r) => r && r.payMethod === "외상" && !r.collected);
    const pendingRecords = records.filter((r) => r && String(r.status || "done") === "pending");
    const undoneRepairs = repairs.filter((r) => r && !r.repairDone);

    const creditTotal = unpaidCredits.reduce((sum, r) => sum + recordTotal(r), 0);
    const pendingTotal = pendingRecords.reduce((sum, r) => sum + recordTotal(r), 0);
    const repairTotal = undoneRepairs.reduce((sum, r) => sum + (Number(r.repairCost) || 0), 0);

    return {
      unpaidCredits,
      pendingRecords,
      undoneRepairs,
      creditTotal,
      pendingTotal,
      repairTotal,
      totalCount: unpaidCredits.length + pendingRecords.length + undoneRepairs.length,
    };
  }

  function ensureAlertNode() {
    let node = $("dash-work-alert-v46");
    if (node) return node;

    node = document.createElement("section");
    node.id = "dash-work-alert-v46";
    node.className = "dash-work-alert-v46";

    const page = $("page-dashboard");
    const toolbar = page && page.querySelector(".dash-toolbar");
    if (toolbar && toolbar.parentNode) toolbar.insertAdjacentElement("afterend", node);
    else if (page) page.prepend(node);
    return node;
  }

  function goTab(tabId) {
    const tab = $(tabId);
    if (tab) tab.click();
  }

  let lastSummary = null;

  function renderAlert(summary) {
    lastSummary = summary;
    const node = ensureAlertNode();
    if (!node || !summary) return;

    const hidden = isSnoozed();
    const left = formatSnoozeLeft();

    if (hidden) {
      node.className = "dash-work-alert-v46 snoozed";
      node.innerHTML = `
        <div class="dash-alert-snoozed">
          <div>
            <strong><i class="fa-solid fa-bell-slash"></i> 업무 알림 숨김 중</strong>
            <span>${safe(left)} 후 다시 표시됩니다. 미수금 ${summary.unpaidCredits.length}건 · 거래미완료 ${summary.pendingRecords.length}건 · 수리미완료 ${summary.undoneRepairs.length}건</span>
          </div>
          <button type="button" class="dash-alert-btn primary" data-alert-action="show-now">지금 보기</button>
        </div>`;
      return;
    }

    const hasIssue = summary.totalCount > 0;
    node.className = "dash-work-alert-v46" + (hasIssue ? " has-issue" : " all-clear");
    node.innerHTML = `
      <div class="dash-alert-head">
        <div>
          <strong><i class="fa-solid ${hasIssue ? "fa-triangle-exclamation" : "fa-circle-check"}"></i> 오늘 확인할 업무 알림</strong>
          <span>${hasIssue ? "처리가 필요한 항목이 있습니다." : "현재 크게 확인할 미처리 항목이 없습니다."}</span>
        </div>
        <div class="dash-alert-snooze">
          <button type="button" data-alert-snooze="1">1시간 안보기</button>
          <button type="button" data-alert-snooze="3">3시간</button>
          <button type="button" data-alert-snooze="6">6시간</button>
          <button type="button" data-alert-snooze="12">12시간</button>
          <button type="button" data-alert-snooze="24">24시간</button>
        </div>
      </div>
      <div class="dash-alert-grid">
        <button type="button" class="dash-alert-card credit" data-alert-tab="tab-customer">
          <span>미수금 현황</span>
          <strong>${summary.unpaidCredits.length}건</strong>
          <em>${money(summary.creditTotal)}원</em>
        </button>
        <button type="button" class="dash-alert-card pending" data-alert-tab="tab-list">
          <span>거래 미완료건</span>
          <strong>${summary.pendingRecords.length}건</strong>
          <em>${money(summary.pendingTotal)}원</em>
        </button>
        <button type="button" class="dash-alert-card repair" data-alert-tab="tab-repair">
          <span>접수대장 수리미완료</span>
          <strong>${summary.undoneRepairs.length}건</strong>
          <em>수리비 ${money(summary.repairTotal)}원</em>
        </button>
      </div>
      ${hasIssue ? `
        <div class="dash-alert-preview">
          ${summary.unpaidCredits.slice(0, 3).map((r) => `<span class="credit">미수 ${safe(r.company && r.company !== "-" ? r.company : r.name || "고객")} · ${money(recordTotal(r))}원</span>`).join("")}
          ${summary.pendingRecords.slice(0, 3).map((r) => `<span class="pending">거래미완료 ${safe(r.note || r.part || "명세서")}</span>`).join("")}
          ${summary.undoneRepairs.slice(0, 3).map((r) => `<span class="repair">수리미완료 ${safe(r.modelName || r.name || "접수건")}</span>`).join("")}
        </div>` : ""}
    `;
  }

  async function loadAndRenderAlert() {
    if (loading || !getToken() || !$("page-dashboard")) return;
    loading = true;
    try {
      const [records, repairs] = await Promise.all([
        api("/api/records"),
        api("/api/repair-log"),
      ]);
      renderAlert(buildSummary(records, repairs));
    } catch (err) {
      const node = ensureAlertNode();
      if (node) {
        node.className = "dash-work-alert-v46 error";
        node.innerHTML = `
          <div class="dash-alert-snoozed">
            <div>
              <strong><i class="fa-solid fa-circle-exclamation"></i> 업무 알림을 불러오지 못했습니다</strong>
              <span>${safe(err.message || "서버 연결을 확인해주세요.")}</span>
            </div>
            <button type="button" class="dash-alert-btn primary" data-alert-action="reload">다시 불러오기</button>
          </div>`;
      }
    } finally {
      loading = false;
    }
  }

  function bindAlertEvents() {
    document.addEventListener("click", (ev) => {
      const snoozeBtn = ev.target.closest("[data-alert-snooze]");
      if (snoozeBtn) {
        ev.preventDefault();
        setSnooze(Number(snoozeBtn.getAttribute("data-alert-snooze") || 6));
        return;
      }
      const actionBtn = ev.target.closest("[data-alert-action]");
      if (actionBtn) {
        ev.preventDefault();
        const action = actionBtn.getAttribute("data-alert-action");
        if (action === "show-now") clearSnooze();
        if (action === "reload") loadAndRenderAlert();
        return;
      }
      const tabBtn = ev.target.closest("[data-alert-tab]");
      if (tabBtn) {
        ev.preventDefault();
        goTab(tabBtn.getAttribute("data-alert-tab"));
      }
    });
  }

  function initDashboardAlerts() {
    bindAlertEvents();
    const tryLoad = () => {
      if (getToken() && $("page-dashboard")) loadAndRenderAlert();
    };
    setTimeout(tryLoad, 600);
    setTimeout(tryLoad, 1600);
    window.addEventListener("focus", () => {
      if (document.visibilityState !== "hidden") loadAndRenderAlert();
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") loadAndRenderAlert();
    });
  }

  document.addEventListener("DOMContentLoaded", initDashboardAlerts);
  window.NaepoDashboardAlertsV46 = { reload: loadAndRenderAlert, clearSnooze };
})();
