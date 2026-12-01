/* ============================================================
 * 보조사업 상세 날짜 표기 (v57)
 * (원본 app.js 10062~10157행에서 분리 — 동작 변경 없이 API 호출만 NAEPO 공통 코어 사용)
 * ============================================================ */
/* ===== v57-subsidy-detail-readable-dates-20260714 ===== */
(() => {
  const API_BASE = window.NAEPO.config.apiBase;
  const TOKEN_KEY = "npo_session_token";
  const $ = (id) => document.getElementById(id);
  const safe = (v) => String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;");
  const money = (v) => (Number(v) || 0).toLocaleString("ko-KR");
  const token = () => { try { return sessionStorage.getItem(TOKEN_KEY) || ""; } catch (_) { return ""; } };
  const fmt = (v) => window.NaepoSubsidyFormatDateV57 ? window.NaepoSubsidyFormatDateV57.fmtDateTime(v) : (v || "-");
  async function api(path, options = {}) {
    const headers = Object.assign({ "Content-Type": "application/json" }, options.headers || {});
    const t = token();
    if (t) headers.Authorization = "Bearer " + t;
    const res = await window.NAEPO.http(API_BASE + path, Object.assign({}, options, { headers }));
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error((data && data.error) || `서버 오류 (${res.status})`);
    return data;
  }
  function ensureModal() {
    let modal = $("subsidy-detail-modal-v57");
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "subsidy-detail-modal-v57";
    modal.className = "subsidy-detail-modal-v56";
    modal.innerHTML = `
      <div class="subsidy-detail-backdrop" data-v57-detail-close="1"></div>
      <div class="subsidy-detail-box">
        <div class="subsidy-detail-head">
          <strong><i class="fa-solid fa-circle-info"></i> 보조사업 상세보기</strong>
          <button type="button" data-v57-detail-close="1"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div id="subsidy-detail-body-v57"></div>
      </div>`;
    document.body.appendChild(modal);
    return modal;
  }
  function statusLabel(v) { return v ? "완료" : "미완료"; }
  async function openDetail(id) {
    const modal = ensureModal();
    const body = $("subsidy-detail-body-v57");
    modal.classList.add("show");
    body.innerHTML = `<div class="v56-loading">상세 정보를 불러오는 중...</div>`;
    try {
      const payload = await api("/api/subsidy-projects");
      const list = Array.isArray(payload) ? payload : payload.items || [];
      const r = list.find((x) => String(x.id) === String(id));
      if (!r) throw new Error("대상자를 찾지 못했어.");
      const st = Object.assign({ quote:false, contact:"미연락", machineNo:false, photo:false, document:false, officeSubmit:false, payment:false, receipt:false, complete:false }, r.statuses || {});
      body.innerHTML = `
        <div class="subsidy-detail-title"><div><h3>${safe(r.name || "-")}</h3><p>${safe(r.town || "-")} · ${safe(r.phone || "-")}</p></div><span>${st.complete ? "완료" : "진행중"}</span></div>
        <div class="subsidy-detail-grid">
          <div><b>연번</b><span>${safe(r.seq || "-")}</span></div>
          <div><b>지역</b><span>${safe(r.town || "-")}</span></div>
          <div><b>성명</b><span>${safe(r.name || "-")}</span></div>
          <div><b>연락처</b><span>${safe(r.phone || "-")}</span></div>
          <div><b>생년월일</b><span>${safe(r.birthDate || "-")}</span></div>
          <div class="wide"><b>주소</b><span>${safe(r.address || "-")}</span></div>
          <div><b>신청기종</b><span>${safe(r.itemName || r.equipment || "-")}</span></div>
          <div><b>제조회사</b><span>${safe(r.maker || "-")}</span></div>
          <div><b>형식명</b><span>${safe(r.model || r.modelName || "-")}</span></div>
          <div><b>총사업비</b><span>${money(r.totalCost)}원</span></div>
          <div><b>보조금</b><span>${money(r.supportTotal)}원</span></div>
          <div><b>자부담</b><span>${money(r.selfPay)}원</span></div>
          <div class="wide"><b>비고/메모</b><span>${safe(r.note || r.memo || "-")}</span></div>
        </div>
        <h4>업무 상태</h4>
        <div class="subsidy-detail-status">
          <div><b>견적서</b><span>${st.quote ? "견적 완료" : "견적 미발행"}</span><small>${fmt(r.quoteIssuedAt)}</small></div>
          <div><b>연락</b><span>${safe(st.contact || "미연락")}</span><small>${fmt(r.contactedAt)}</small></div>
          <div><b>기대번호</b><span>${safe(r.machineNo || (st.machineNo ? "입력완료" : "미입력"))}</span><small>${fmt(r.machineNoAt)}</small></div>
          <div><b>사진</b><span>${statusLabel(st.photo)}</span><small>${fmt(r.photoAt)}</small></div>
          <div><b>서류</b><span>${statusLabel(st.document)}</span><small>${fmt(r.documentAt)}</small></div>
          <div><b>서류제출</b><span>${st.officeSubmit ? "제출완료" : "제출 전"}</span><small>${fmt(r.officeSubmittedAt)}</small></div>
          <div><b>입금</b><span>${st.payment ? "입금확인" : "입금대기"}</span><small>${fmt(r.paymentAt)}</small></div>
          <div><b>영수증</b><span>${st.receipt ? "첨부완료" : "미첨부"}</span><small>${fmt(r.receiptAt)}</small></div>
          <div><b>완료</b><span>${st.complete ? "완료" : "완료처리 전"}</span><small>${fmt(r.completedAt)}</small></div>
        </div>
        <div class="subsidy-detail-foot"><span>등록일: ${fmt(r.createdAt)}</span><span>수정일: ${fmt(r.updatedAt)}</span></div>`;
    } catch (e) {
      body.innerHTML = `<div class="v56-error">${safe(e.message || "상세 정보 불러오기 실패")}</div>`;
    }
  }
  window.addEventListener("click", (ev) => {
    const detail = ev.target.closest && ev.target.closest("[data-v56-detail]");
    if (detail) {
      ev.preventDefault();
      ev.stopPropagation();
      ev.stopImmediatePropagation();
      openDetail(detail.getAttribute("data-v56-detail"));
      return;
    }
    if (ev.target.closest && ev.target.closest("[data-v57-detail-close]")) {
      ev.preventDefault();
      $("subsidy-detail-modal-v57")?.classList.remove("show");
    }
  }, true);
})();
