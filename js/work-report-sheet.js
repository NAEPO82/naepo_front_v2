/* 업무보고서 인쇄 양식 — 업무보고서.xlsx 를 그대로 옮김(열 너비·행 높이 비율 동일, A4 세로).
   원본: A~J 10열, 18행. 열 너비(엑셀 글자단위) → px(=글자*7+5) → mm, 행 높이 pt → mm, 전체를 1.16배 확대해 A4에 맞춤. */
(function (root) {
  "use strict";
  var K = 1.16;
  var COLS = [4.75, 6.5, 2.5, 6.88, 18.5, 3.12, 7.5, 7.25, 7.5, 7.25].map(function (c) { return ((c * 7 + 5) * 25.4 / 96) * K; });
  var ROWS = [47.1, 9.95, 41.25, 8.85, 32.45, 39.95, 8.1, 68.85, 68.85, 68.85, 68.85, 8.1, 37.5, 27.6, 27.6, 27.6, 27.6, 38.85].map(function (p) { return p * 0.3528 * K; });
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function mm(v) { return v.toFixed(2) + "mm"; }
  function dateParts(d) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ""));
    return m ? { y: m[1], m: String(+m[2]), d: String(+m[3]) } : { y: "", m: "", d: "" };
  }
  function approvers(list) {
    var def = [{ title: "담 당" }, { title: "과장" }, { title: "전무" }, { title: "대표" }];
    return [0, 1, 2, 3].map(function (i) { var a = (list || [])[i] || {}; return { title: a.title != null ? a.title : def[i].title, name: a.name || "" }; });
  }
  function render(r) {
    r = r || {};
    var dp = dateParts(r.reportDate);
    var ap = approvers(r.approvers);
    var col = COLS.map(function (w) { return '<col style="width:' + mm(w) + '">'; }).join("");
    var h = function (i) { return ' style="height:' + mm(ROWS[i]) + '"'; };
    var html = "";
    html += '<div class="wrs-page"><table class="wrs-table"><colgroup>' + col + "</colgroup><tbody>";
    html += "<tr" + h(0) + '><td colspan="10" class="wrs-title">업　무　보　고　서</td></tr>';
    html += "<tr" + h(1) + '><td colspan="10" class="wrs-gap"></td></tr>';
    // 3행: 작성일 / 결재 머리
    html += "<tr" + h(2) + '>' +
      '<td colspan="3" class="wrs-lbl wrs-bl wrs-bt wrs-bb">작 성 일 :</td>' +
      '<td colspan="2" class="wrs-val wrs-br wrs-bt wrs-bb wrs-date">' +
        (dp.y ? esc(dp.y) + "년 " + esc(dp.m) + "월 " + esc(dp.d) + "일" : '<span class="wrs-blank">년　　 월　　일</span>') + "</td>" +
      '<td rowspan="4" class="wrs-gyeol wrs-box">결<br><br>재</td>' +
      ap.map(function (a) { return '<td rowspan="2" class="wrs-ap-title wrs-box">' + esc(a.title) + "</td>"; }).join("") +
      "</tr>";
    // 4행: 업무명(4~5행 병합) / 결재 머리 이어짐
    html += "<tr" + h(3) + '>' +
      '<td colspan="4" rowspan="2" class="wrs-lbl wrs-bl wrs-bt wrs-bb">업 무 명 :</td>' +
      '<td rowspan="2" class="wrs-val wrs-br wrs-bt wrs-bb wrs-fit">' + esc(r.title) + "</td>" +
      "</tr>";
    // 5행: 서명칸 시작(5~6행)
    html += "<tr" + h(4) + '>' + ap.map(function (a) { return '<td rowspan="2" class="wrs-sign wrs-box"><span>' + esc(a.name) + "</span></td>"; }).join("") + "</tr>";
    // 6행: 작성자
    html += "<tr" + h(5) + '>' +
      '<td colspan="4" class="wrs-lbl wrs-bl wrs-bt wrs-bb">작 성 자 :</td>' +
      '<td class="wrs-val wrs-br wrs-bt wrs-bb wrs-fit">' + esc(r.author) + "</td>" +
      "</tr>";
    // 7~12행: 보고내용 (A열: 7·12행 빈칸, 8~11 보/고/내/용), B7:J12 본문
    var labels = ["보", "고", "내", "용"];
    html += "<tr" + h(6) + '><td class="wrs-side wrs-bl wrs-br wrs-bt"></td><td colspan="9" rowspan="6" class="wrs-body wrs-box"><div class="wrs-text" data-fit="1">' + esc(r.content) + "</div></td></tr>";
    for (var i = 0; i < 4; i++) html += "<tr" + h(7 + i) + '><td class="wrs-side wrs-bl wrs-br">' + labels[i] + "</td></tr>";
    html += "<tr" + h(11) + '><td class="wrs-side wrs-bl wrs-br wrs-bb"></td></tr>';
    // 13~18행: 건의사항 (A13 빈칸, A14~17 건/의/사/항, A18 빈칸), B13:J18 본문
    var labels2 = ["건", "의", "사", "항"];
    html += "<tr" + h(12) + '><td class="wrs-side wrs-bl wrs-br wrs-bt"></td><td colspan="9" rowspan="6" class="wrs-body wrs-box"><div class="wrs-text" data-fit="1">' + esc(r.suggestion) + "</div></td></tr>";
    for (var j = 0; j < 4; j++) html += "<tr" + h(13 + j) + '><td class="wrs-side wrs-bl wrs-br">' + labels2[j] + "</td></tr>";
    html += "<tr" + h(17) + '><td class="wrs-side wrs-bl wrs-br wrs-bb"></td></tr>';
    html += "</tbody></table></div>";
    return html;
  }
  // 본문이 칸을 넘으면 글자를 줄여 한 장에 맞춤
  function fitText(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll(".wrs-text[data-fit]").forEach(function (box) {
      var cell = box.parentElement;
      var max = cell.clientHeight - 6;
      var size = parseFloat(getComputedStyle(box).fontSize);
      var guard = 0;
      while (box.scrollHeight > max && size > 7 && guard < 40) { size -= 0.25; box.style.fontSize = size + "px"; guard++; }
    });
    rootEl.querySelectorAll(".wrs-fit").forEach(function (td) {
      var size = parseFloat(getComputedStyle(td).fontSize), guard = 0;
      while (td.scrollWidth > td.clientWidth + 1 && size > 7 && guard < 20) { size -= 0.5; td.style.fontSize = size + "px"; guard++; }
    });
  }
  root.NaepoWorkReportSheet = { render: render, fitText: fitText, approvers: approvers };
})(window);
