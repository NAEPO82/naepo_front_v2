/* ============================================================
 * 보조사업·재고 시간 표기 (v60)
 * (원본 app.js 10406~10430행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v60-subsidy-inventory-timestamps-20260714 ===== */
(() => {
  function fmt(v){
    if(!v) return "";
    const d = new Date(v);
    if(Number.isNaN(d.getTime())) return String(v).replace("T"," ").replace("Z","").slice(0,16);
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  }
  async function decorateSubsidyTimestamp(){
    document.querySelectorAll("#subsidy-body tr[data-id]").forEach((tr)=>{
      const statusCell = [...tr.children].find((td)=>td.querySelector && td.querySelector(".subsidy-status-grid"));
      if(!statusCell || statusCell.querySelector(".subsidy-row-updated-at")) return;
      const text = tr.dataset.updatedAt || "";
      if (!text) return;
      const div = document.createElement("div");
      div.className = "subsidy-row-updated-at";
      div.textContent = "수정: " + fmt(text);
      statusCell.appendChild(div);
    });
  }
  document.addEventListener("DOMContentLoaded", ()=>{
    const body = document.getElementById("subsidy-body");
    if(body && window.MutationObserver) new MutationObserver(decorateSubsidyTimestamp).observe(body,{childList:true,subtree:true});
    setInterval(decorateSubsidyTimestamp, 1500);
  });
})();
