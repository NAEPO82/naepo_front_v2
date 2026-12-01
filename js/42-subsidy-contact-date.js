/* ============================================================
 * 보조사업 연락 버튼·날짜 표기 (v57)
 * (원본 app.js 9942~10058행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v57-subsidy-contact-date-direct-handler-20260714 =====
   미연락 버튼 직접 처리, 완료 되돌리기 확인, 날짜 표기 정리, 기대번호 옆 서류제출일 표시
*/
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const token = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };

  function fmtDate(v) {
    if (!v) return "-";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v).slice(0, 10) || "-";
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
  }

  function fmtDateTime(v) {
    if (!v) return "-";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return String(v).replace("T", " ").replace("Z", "").slice(0, 16) || "-";
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`;
  }

  function closeWorkPopups() {
    sessionStorage.setItem("naepo_dashboard_work_alert_popup_closed_v48", "1");
    sessionStorage.setItem("naepo_dashboard_work_alert_popup_closed_v47", "1");
    $("dashboard-work-alert-popup-v48")?.classList.remove("show");
    $("dashboard-work-alert-popup-v47")?.classList.remove("show");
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

  function shouldConfirmRevert(btn, key) {
    const text = (btn.textContent || "").trim();
    if (key === "contact") {
      if (text === "연락완료") return confirm("연락완료 상태를 미연락으로 되돌릴까?");
      if (text === "연락안됨") return confirm("연락안됨 상태를 미연락으로 되돌릴까?");
      return true;
    }
    if (btn.classList.contains("ok")) return confirm(`${text || "완료"} 상태를 이전 상태로 되돌릴까?`);
    return true;
  }

  function payloadFor(btn, key) {
    const text = (btn.textContent || "").trim();
    if (key === "contact") {
      if (text === "연락완료" || text === "연락안됨") return { key, value: "미연락" };
      return { key, value: "연락완료" };
    }
    if (key === "machineNo") {
      const td = btn.closest("td");
      const cur = (td?.textContent || "").match(/기대번호:\s*([^·\s]+)/)?.[1] || "";
      const value = prompt("기대번호를 입력해줘.", cur);
      if (value == null) return null;
      return { key, machineNo: value, value: Boolean(value.trim()) };
    }
    return { key, value: !btn.classList.contains("ok") };
  }

  async function handleStatusClick(btn, ev) {
    ev.preventDefault();
    ev.stopPropagation();
    ev.stopImmediatePropagation();

    const id = btn.getAttribute("data-id") || btn.closest("tr[data-id]")?.dataset.id;
    const key = btn.getAttribute("data-v53-status") || btn.getAttribute("data-v56-status") || btn.getAttribute("data-v57-status");
    if (!id || !key) return;

    closeWorkPopups();

    if (!shouldConfirmRevert(btn, key)) return;
    const body = payloadFor(btn, key);
    if (!body) return;

    const before = btn.textContent;
    btn.disabled = true;
    btn.textContent = "처리중";
    try {
      const updated = await api(`/api/subsidy-projects/${encodeURIComponent(id)}/status`, {
        method: "PATCH",
        body: JSON.stringify(body),
      });

      if (window.NaepoSubsidyV53 && window.NaepoSubsidyV53.load) {
        await window.NaepoSubsidyV53.load();
      } else if (window.NaepoSubsidyV52 && window.NaepoSubsidyV52.load) {
        await window.NaepoSubsidyV52.load();
      } else {
        location.reload();
      }

      if (key === "officeSubmit" && updated.officeSubmittedAt) {
        alert(`서류제출 완료 처리됐어.\n제출일: ${fmtDate(updated.officeSubmittedAt)}`);
      }
    } catch (e) {
      btn.disabled = false;
      btn.textContent = before;
      alert(e.message || "상태 변경 실패");
    }
  }

  // window capture 단계에서 먼저 잡아야 기존 document capture 핸들러가 미연락 클릭을 가로채지 못함.
  window.addEventListener("click", (ev) => {
    const btn = ev.target.closest && ev.target.closest("[data-v53-status],[data-v56-status],[data-v57-status]");
    if (btn && btn.closest("#page-subsidy")) {
      handleStatusClick(btn, ev);
    }
  }, true);

  // 기존 상세보기의 ISO 시간을 사람이 읽기 쉬운 형태로 바꿔주는 보정
  window.NaepoSubsidyFormatDateV57 = { fmtDate, fmtDateTime };
})();
