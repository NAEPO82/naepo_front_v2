/* ============================================================
 * 자동 API 폴링 제거(429 방지) (v64)
 * (원본 app.js 10437~10468행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v64-disable-auto-api-polling-20260715 =====
   v61 자동 API 폴링 제거: 목록 보정은 DOM 기준으로만 처리해서 429 방지
*/
(() => {
  function mergeSubsidyLinesDomOnly() {
    document.querySelectorAll("#subsidy-body tr[data-id]").forEach((tr) => {
      const statusCell = [...tr.children].find((td) => td.querySelector && td.querySelector(".subsidy-status-grid"));
      if (!statusCell) return;
      const lines = [...statusCell.querySelectorAll(".subsidy-machine")];
      if (lines.length >= 2) {
        lines[0].textContent = lines.map((el) => el.textContent.trim()).filter(Boolean).join(" · ");
        lines.slice(1).forEach((el) => el.remove());
      }
    });
  }

  function fitInventoryButtonsDomOnly() {
    document.querySelectorAll("#page-inventory .parts-table .ibtns").forEach((box) => {
      box.classList.add("v64-inv-buttons-fit");
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    const subsidyBody = document.getElementById("subsidy-body");
    if (subsidyBody && window.MutationObserver) {
      new MutationObserver(mergeSubsidyLinesDomOnly).observe(subsidyBody, { childList: true, subtree: true });
    }
    const partsBody = document.getElementById("parts-body");
    if (partsBody && window.MutationObserver) {
      new MutationObserver(fitInventoryButtonsDomOnly).observe(partsBody, { childList: true, subtree: true });
    }
    mergeSubsidyLinesDomOnly();
    fitInventoryButtonsDomOnly();
  });
})();
