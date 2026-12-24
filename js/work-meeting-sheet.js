/* 일일 업무 회의 인쇄 양식 — 한글 양식(업무회의.hwpx)의 위치·크기를 그대로 옮김(A4 세로 한 장).
   원본 왼쪽 빈 칸(폭 9mm)에 직원 이름·직함을 세로로 넣고, 내용 칸을 직원별로 나눈다. */
(function (root) {
  "use strict";
  var PX = 96 / 25.4;
  var ROWS_MM = 122.4;               // 내용 칸 전체 높이(원본)
  var MEMO_TOP = 184.7, MEMO_MM = 75.21; // 아래 메모칸 위치·높이(원본)
  var MEMO_MIN = 15, ROW_MIN = 17;   // 최소 높이
  var FONT = 12, FONT_KEEP = 10, FONT_MIN = 7; // 본문 글자(pt): 기본 / 원본 칸 크기를 지키는 하한 / 최종 하한
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function mm(v) { return v.toFixed(2) + "mm"; }
  function letters(s) { return Array.from(String(s || "").replace(/\s+/g, "")).map(function (c) { return "<i>" + esc(c) + "</i>"; }).join(""); }
  function dateText(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
    return m ? m[1] + "년 " + +m[2] + "월 " + +m[3] + "일" : "년   월   일";
  }
  function render(r) {
    r = r || {};
    var members = (r.members || []).length ? r.members : [{}];
    var h = mm(ROWS_MM / members.length);
    return '<div class="wms-page">' +
      '<img class="wms-logo" src="img/tym-logo.jpg" alt="TYM" />' +
      '<div class="wms-title">일일 업무 회의</div>' +
      '<div class="wms-date">' + esc(dateText(r.meetingDate)) + "</div>" +
      '<table class="wms-table"><colgroup><col style="width:8.98mm"><col style="width:163.72mm"><col style="width:16.97mm"></colgroup>' +
      "<thead><tr><th></th><th>내용</th><th>비고</th></tr></thead><tbody>" +
      members.map(function (m) {
        return '<tr class="wms-row" style="height:' + h + '">' +
          '<td class="wms-name"><div>' + letters(m.name) + (m.name && m.title ? '<i class="wms-gap"></i>' : "") + letters(m.title) + "</div></td>" +
          '<td class="wms-cell"><div class="wms-text">' + esc(m.content) + "</div></td>" +
          '<td class="wms-cell"><div class="wms-text wms-note">' + esc(m.note) + "</div></td></tr>";
      }).join("") +
      "</tbody></table>" +
      '<div class="wms-memo" style="top:' + mm(MEMO_TOP) + ";height:" + mm(MEMO_MM) + '"><div class="wms-text">' + esc(r.memo) + "</div></div>" +
      '<div class="wms-foot">충남 홍성군 구항면 구항길 264번길 22 -내포 농기계-</div></div>';
  }
  // 직원별로 필요한 만큼 칸을 나누고, 모자라면 글자를 줄이고 아래 메모칸의 남는 자리를 빌려 한 장에 맞춘다.
  // 그래도 다 못 들어가면 false(화면에서 안내).
  function fit(rootEl) {
    var page = rootEl && rootEl.querySelector(".wms-page"); if (!page) return true;
    var rows = Array.prototype.slice.call(page.querySelectorAll(".wms-row"));
    var memo = page.querySelector(".wms-memo"), memoText = memo.firstChild;
    var table = page.querySelector(".wms-table");
    var minRow = Math.min(ROW_MIN, ROWS_MM / rows.length);
    var sum = function (a) { return a.reduce(function (x, y) { return x + y; }, 0); };
    var needs, memoNeed, size = FONT;
    function measure(pt) {
      size = pt;
      table.style.fontSize = memo.style.fontSize = pt + "pt";
      needs = rows.map(function (tr) {
        var h = 0;
        tr.querySelectorAll(".wms-text").forEach(function (t) { h = Math.max(h, t.scrollHeight / PX); });
        return Math.max(minRow, h + 0.3);
      });
      memoNeed = memoText.scrollHeight / PX + 0.3;
    }
    var keepsFrame = function () { return sum(needs) <= ROWS_MM && memoNeed <= MEMO_MM; };
    var fitsPage = function () { return sum(needs) + Math.max(memoNeed, MEMO_MIN) <= ROWS_MM + MEMO_MM; };
    measure(FONT);
    while (!keepsFrame() && size > FONT_KEEP) measure(size - 0.5);
    if (!keepsFrame()) {
      measure(FONT);
      while (!fitsPage() && size > FONT_MIN) measure(size - 0.5);
    }
    var ok = keepsFrame() || fitsPage();
    var total = ROWS_MM;
    if (!keepsFrame()) {
      var maxRows = ROWS_MM + MEMO_MM - MEMO_MIN;
      total = sum(needs) > ROWS_MM ? Math.min(sum(needs), maxRows) : Math.max(sum(needs), ROWS_MM + MEMO_MM - memoNeed);
    }
    // 똑같이 나눈 높이를 기본으로, 넘치는 직원에게 여유 있는 직원의 자리를 나눠 준다
    var heights = share(needs, total);
    rows.forEach(function (tr, i) {
      tr.style.height = mm(heights[i]);
      tr.querySelectorAll(".wms-text").forEach(function (t) { t.style.maxHeight = mm(heights[i] - 0.15); });
      var name = tr.querySelector(".wms-name div"), pt = 11;
      while (name.offsetHeight / PX > heights[i] - 1 && pt > 5) { pt -= 0.5; name.style.fontSize = pt + "pt"; }
    });
    var shift = total - ROWS_MM;
    memo.style.top = mm(MEMO_TOP + shift);
    memo.style.height = mm(MEMO_MM - shift);
    return ok;
  }
  function share(needs, total) {
    var fixed = needs.map(function () { return false; }), rest = total, count = needs.length, again = true;
    while (again && count) {
      again = false;
      var each = rest / count;
      for (var i = 0; i < needs.length; i++) {
        if (!fixed[i] && needs[i] > each + 0.001) { fixed[i] = true; rest -= needs[i]; count--; again = true; break; }
      }
    }
    var out = needs.map(function (n, i) { return fixed[i] ? n : rest / count; });
    var s = out.reduce(function (a, b) { return a + b; }, 0);
    return s > total ? out.map(function (v) { return v * total / s; }) : out;
  }
  root.NaepoWorkMeetingSheet = { render: render, fit: fit };
})(window);
