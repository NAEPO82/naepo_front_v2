/* 업무보고서 인쇄 양식 — 업무보고서.xlsx 를 그대로 옮김(열 너비·행 높이 비율 동일, A4 세로).
   원본: A~J 10열, 18행. 열 너비(엑셀 글자단위) → px(=글자*7+5) → mm, 행 높이 pt → mm, 전체를 1.16배 확대해 A4에 맞춤. */
(function (root) {
  "use strict";
  var K = 1.16;
  var COLS = [4.75, 6.5, 2.5, 6.88, 18.5, 3.12, 7.5, 7.25, 7.5, 7.25].map(function (c) { return ((c * 7 + 5) * 25.4 / 96) * K; });
  var ROWS = [47.1, 9.95, 41.25, 8.85, 32.45, 39.95, 8.1, 68.85, 68.85, 68.85, 68.85, 8.1, 37.5, 27.6, 27.6, 27.6, 27.6, 38.85].map(function (p) { return p * 0.3528 * K; });
  var TABLE_W = COLS.reduce(function (x, y) { return x + y; }, 0); // 표 전체 너비를 고정해야 긴 글자가 있어도 칸이 밀리지 않는다
  var sum = function (a, b) { return ROWS.slice(a, b + 1).reduce(function (x, y) { return x + y; }, 0); };
  var BLOCK_A = sum(6, 11), BLOCK_B = sum(12, 17), BLOCK_T = BLOCK_A + BLOCK_B, EDGE = ROWS[6];
  var PAD_V = 5; // 본문 위·아래 여백 합(mm)
  var MIN_A = 30, MIN_B = 22; // 칸 최소 높이(mm)
  function block(key, labels, text, hmm) {
    return '<tr class="wrs-block" data-block="' + key + '" style="height:' + mm(hmm) + '">' +
      '<td class="wrs-side wrs-box"><div class="wrs-labels" style="height:' + mm(hmm) + ';padding:' + mm(EDGE) + ' 0">' +
        labels.map(function (l) { return "<span>" + l + "</span>"; }).join("") + "</div></td>" +
      '<td colspan="9" class="wrs-body wrs-box"><div class="wrs-text" data-fit="1" style="height:' + mm(hmm - PAD_V) + '">' + esc(text) + "</div></td></tr>";
  }
  function esc(v) { return String(v == null ? "" : v).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function mm(v) { return v.toFixed(2) + "mm"; }
  // 칸을 넘는 글자는 줄을 바꾸고, 그래도 넘치면 fitText가 글자를 줄인다
  function fit(text, hmm) { return '<div class="wrs-fit" style="max-height:' + mm(hmm - 3) + '">' + esc(text) + "</div>"; }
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
    html += '<div class="wrs-page"><table class="wrs-table" style="width:' + mm(TABLE_W) + '"><colgroup>' + col + "</colgroup><tbody>";
    html += "<tr" + h(0) + '><td colspan="10" class="wrs-title">업　무　보　고　서</td></tr>';
    html += "<tr" + h(1) + '><td colspan="10" class="wrs-gap"></td></tr>';
    // 3행: 작성일 / 결재 머리
    html += "<tr" + h(2) + '>' +
      '<td colspan="3" class="wrs-lbl wrs-bl wrs-bt wrs-bb">작 성 일 :</td>' +
      '<td colspan="2" class="wrs-val wrs-br wrs-bt wrs-bb wrs-date">' +
        (dp.y ? esc(dp.y) + "년 " + esc(dp.m) + "월 " + esc(dp.d) + "일" : '<span class="wrs-blank">년　　 월　　일</span>') + "</td>" +
      '<td rowspan="4" class="wrs-gyeol wrs-box">결<br><br>재</td>' +
      ap.map(function (a) { return '<td rowspan="2" class="wrs-ap-title wrs-box">' + fit(a.title, ROWS[2] + ROWS[3]) + "</td>"; }).join("") +
      "</tr>";
    // 4행: 업무명(4~5행 병합) / 결재 머리 이어짐
    html += "<tr" + h(3) + '>' +
      '<td colspan="3" rowspan="2" class="wrs-lbl wrs-bl wrs-bt wrs-bb">업 무 명 :</td>' +
      '<td colspan="2" rowspan="2" class="wrs-val wrs-br wrs-bt wrs-bb">' + fit(r.title, ROWS[3] + ROWS[4]) + "</td>" +
      "</tr>";
    // 5행: 서명칸 시작(5~6행)
    html += "<tr" + h(4) + '>' + ap.map(function (a) { return '<td rowspan="2" class="wrs-sign wrs-box">' + fit(a.name, ROWS[4] + ROWS[5]) + "</td>"; }).join("") + "</tr>";
    // 6행: 작성자
    html += "<tr" + h(5) + '>' +
      '<td colspan="3" class="wrs-lbl wrs-bl wrs-bt wrs-bb">작 성 자 :</td>' +
      '<td colspan="2" class="wrs-val wrs-br wrs-bt wrs-bb">' + fit(r.author, ROWS[5]) + "</td>" +
      "</tr>";
    // 7~18행: 보고내용·건의사항 — 두 칸이 같은 높이(원본 7~18행 합계)를 나눠 씀.
    // 기본은 원본 비율, 보고내용이 길어지면 건의사항 칸이 줄어들고(반대도 동일) A4 한 장 안에 맞춤.
    html += block("wr-content", ["보", "고", "내", "용"], r.content, BLOCK_A);
    html += block("wr-suggestion", ["건", "의", "사", "항"], r.suggestion, BLOCK_B);
    html += "</tbody></table></div>";
    return html;
  }
  // 보고내용·건의사항 높이 배분 → 그래도 넘치면 글자 크기를 줄여 A4 한 장에 맞춤
  var PX = 96 / 25.4;
  function setBlock(tr, hmm) {
    tr.style.height = mm(hmm);
    tr.querySelector(".wrs-labels").style.height = mm(hmm);
    tr.querySelector(".wrs-text").style.height = mm(hmm - PAD_V);
  }
  function need(tr) {
    var box = tr.querySelector(".wrs-text");
    var prev = box.style.height;
    box.style.height = "auto";
    var h = box.scrollHeight / PX + PAD_V + 1;
    box.style.height = prev;
    return h;
  }
  function fitText(rootEl) {
    if (!rootEl) return;
    var trA = rootEl.querySelector('tr[data-block="wr-content"]');
    var trB = rootEl.querySelector('tr[data-block="wr-suggestion"]');
    if (trA && trB) {
      var boxes = [trA.querySelector(".wrs-text"), trB.querySelector(".wrs-text")];
      var size = parseFloat(getComputedStyle(boxes[0]).fontSize), guard = 0;
      var nA = need(trA), nB = need(trB);
      while (Math.max(nA, MIN_A) + Math.max(nB, MIN_B) > BLOCK_T && size > 7 && guard < 60) {
        size -= 0.25; guard++;
        boxes.forEach(function (b) { b.style.fontSize = size + "px"; });
        nA = need(trA); nB = need(trB);
      }
      var a = BLOCK_A, b = BLOCK_B;
      if (nA > a || nB > b) {
        if (nA > a) { a = Math.min(Math.max(nA, MIN_A), BLOCK_T - Math.max(nB, MIN_B)); b = BLOCK_T - a; }
        else { b = Math.min(Math.max(nB, MIN_B), BLOCK_T - Math.max(nA, MIN_A)); a = BLOCK_T - b; }
      }
      setBlock(trA, a); setBlock(trB, b);
    }
    rootEl.querySelectorAll(".wrs-fit").forEach(function (box) {
      var size = parseFloat(getComputedStyle(box).fontSize);
      while (box.scrollHeight > box.clientHeight + 1 && size > 7) { size -= 0.5; box.style.fontSize = size + "px"; }
    });
  }
  root.NaepoWorkReportSheet = { render: render, fitText: fitText, approvers: approvers };
})(window);
