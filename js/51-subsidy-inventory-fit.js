/* ============================================================
 * 서류제출일 한줄 표시·재고표 잘림 방지 (v59)
 * (원본 app.js 10382~10402행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v59-subsidy-office-date-inventory-fit-20260714 =====
   서류제출일 한 줄 표시 보강 + 재고관리 표 잘림 방지 보정
*/
(() => {
  function mergeOfficeSubmitLines() {
    document.querySelectorAll("#subsidy-body tr[data-id]").forEach((tr) => {
      const statusCell = [...tr.children].find((td) => td.querySelector && td.querySelector(".subsidy-status-grid"));
      if (!statusCell) return;
      const lines = [...statusCell.querySelectorAll(".subsidy-machine")];
      if (lines.length >= 2) {
        const merged = lines.map((el) => el.textContent.trim()).filter(Boolean).join(" · ");
        lines[0].textContent = merged;
        lines.slice(1).forEach((el) => el.remove());
      }
    });
  }
  document.addEventListener("DOMContentLoaded", () => {
    const body = document.getElementById("subsidy-body");
    if (body && window.MutationObserver) {
      new MutationObserver(mergeOfficeSubmitLines).observe(body, { childList: true, subtree: true });
    }
    setInterval(mergeOfficeSubmitLines, 800);
  });
})();
