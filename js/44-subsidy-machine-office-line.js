/* ============================================================
 * 보조사업 기대번호·서류제출일 표시 (v57)
 * (원본 app.js 10161~10187행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v57-subsidy-machine-office-line-decorator-20260714 ===== */
(() => {
  function fmtDate(v) {
    if (!v) return "";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v).slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }
  async function decorate() {
    // 서버에서 받은 최신 값으로 재렌더까지는 v53.load가 처리하고,
    // 여기서는 혹시 따로 떨어져 보이는 줄들을 한 줄 스타일로 정리한다.
    document.querySelectorAll("#subsidy-body tr[data-id]").forEach((tr) => {
      const statusCell = tr.children && tr.children[10];
      if (!statusCell) return;
      const lines = [...statusCell.querySelectorAll(".subsidy-machine")];
      if (lines.length >= 2) {
        lines[0].textContent = lines.map((el) => el.textContent.trim()).filter(Boolean).join(" · ");
        lines.slice(1).forEach((el) => el.remove());
      }
    });
  }
  const mo = new MutationObserver(() => decorate());
  document.addEventListener("DOMContentLoaded", () => {
    const body = document.getElementById("subsidy-body");
    if (body) mo.observe(body, { childList:true, subtree:true });
    setInterval(decorate, 1000);
  });
})();
