/* ============================================================
 * 화면 셸 보조(v80): 상단 바에 현재 메뉴 제목 표시, 세션 만료 안내
 * 업무 로직은 건드리지 않는다.
 * ============================================================ */
(function () {
  "use strict";
  var titleEl = document.getElementById("topbar-title");
  var SUB = {
    "tab-dashboard": "기간별 매출·업무 알림",
    "tab-quote": "견적서.hwp 양식 A4 출력",
    "tab-form": "새 거래명세서 작성",
    "tab-list": "거래명세서 조회·출력",
    "tab-customer": "거래처 관리·외상 수금",
    "tab-inventory": "재고 현황·입출고 기록",
    "tab-order": "발주서 작성·입고 처리",
    "tab-workreport": "업무보고서 작성·결재란·A4 인쇄",
    "tab-repair": "고장·수리 접수",
    "tab-subsidy": "보조사업 대상자·서류 진행",
    "tab-daily": "일일·월말 정산 보고",
    "tab-workmeeting": "직원별 회의 내용·A4 인쇄",
  };
  function update() {
    if (!titleEl) return;
    var on = document.querySelector("nav .tab.on");
    if (!on) { titleEl.textContent = ""; return; }
    var label = (on.textContent || "").replace(/\s+/g, " ").trim();
    titleEl.innerHTML = "";
    titleEl.appendChild(document.createTextNode(label));
    if (SUB[on.id]) {
      var small = document.createElement("small");
      small.textContent = SUB[on.id];
      titleEl.appendChild(small);
    }
    document.title = label + " · 내포농기계 ERP";
  }
  var nav = document.querySelector("nav.wrap");
  if (nav && window.MutationObserver) {
    new MutationObserver(update).observe(nav, { subtree: true, attributes: true, attributeFilter: ["class"] });
  }
  update();

  // 로그인 유지 시간이 지나 서버가 401을 돌려주면 한 번만 안내한다.
  var warned = false;
  window.addEventListener("naepo:session-expired", function () {
    if (warned) return;
    warned = true;
    var box = document.getElementById("msg");
    if (box) {
      box.className = "msg show err";
      box.textContent = "로그인 시간이 만료되었습니다. 작성 중인 내용을 확인한 뒤 새로고침하여 다시 로그인해주세요.";
    }
  });
})();

/* 로그인 화면이 열리면 서버를 미리 깨운다(무료 서버는 15분 미사용 시 잠들고, 깨어나는 데 약 1분).
   비밀번호를 입력하는 동안 서버가 켜지므로 로그인 대기 시간이 줄어든다. */
(function () {
  "use strict";
  function start() {
    var layer = document.getElementById("auth-layer");
    var box = document.getElementById("auth-server");
    if (!layer || !box || layer.classList.contains("hidden") || !window.NAEPO) return;
    var done = false;
    var startedAt = Date.now();
    var timer = null;
    var showTimer = setTimeout(function () {
      if (done) return;
      box.hidden = false;
      box.className = "auth-server is-waking";
      var tick = function () {
        var sec = Math.round((Date.now() - startedAt) / 1000);
        box.textContent = "서버를 깨우는 중입니다… " + sec + "초 (처음 접속 시 최대 1분)";
      };
      tick();
      timer = setInterval(tick, 1000);
    }, 1500);
    window.NAEPO.http(window.NAEPO.config.apiBase + "/api/health", { method: "GET", cache: "no-store" })
      .then(function (r) { return r.ok; })
      .catch(function () { return false; })
      .then(function (ok) {
        done = true;
        clearTimeout(showTimer);
        if (timer) clearInterval(timer);
        if (box.hidden) return; // 바로 응답했으면 안내 없이 끝
        box.className = "auth-server " + (ok ? "is-ready" : "is-error");
        box.textContent = ok ? "서버 준비 완료 — 로그인하세요." : "서버에 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 새로고침해 주세요.";
        if (ok) setTimeout(function () { box.hidden = true; }, 4000);
      });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
