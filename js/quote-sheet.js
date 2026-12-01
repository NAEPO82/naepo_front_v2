/* ============================================================
 * 견적서 A4 양식 렌더러 (견적서.hwp 기준)
 * - 화면 미리보기와 인쇄 페이지가 같은 함수를 사용 → 미리보기 = 인쇄 결과
 * - 치수(mm)는 원본 HWP 표의 열 너비·행 높이를 그대로 사용
 * ============================================================ */
(function (root) {
  "use strict";

  // 원본 HWP 품목 행 높이(mm): 1~18번 + 19번째 빈 행
  var ROW_HEIGHTS = [10.43, 8.11, 6.12, 6.12, 6.12, 6.12, 6.12, 5.86, 7.06, 6.12, 6.12, 5.86, 7.06, 6.12, 6.12, 6.12, 6.12, 6.12, 6.12];
  var FIRST_PAGE_ROWS = ROW_HEIGHTS.length; // 19
  var CONT_PAGE_ROWS = 34;

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function num(v) {
    if (v === null || v === undefined || v === "") return "";
    var n = Number(v);
    if (!Number.isFinite(n)) return "";
    return n.toLocaleString("ko-KR");
  }

  var DIGITS = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
  var SMALL = ["", "십", "백", "천"];
  var BIG = ["", "만", "억", "조"];
  function koreanAmount(value) {
    var n = Math.round(Math.abs(Number(value) || 0));
    if (n === 0) return "영";
    var groups = [];
    while (n > 0) { groups.push(n % 10000); n = Math.floor(n / 10000); }
    var out = "";
    for (var g = groups.length - 1; g >= 0; g--) {
      var chunk = groups[g];
      if (!chunk) continue;
      var digits = String(chunk).padStart(4, "0").split("").map(Number);
      var s = "";
      digits.forEach(function (d, i) { if (d) s += DIGITS[d] + SMALL[3 - i]; });
      out += s + BIG[g];
    }
    return (Number(value) < 0 ? "마이너스 " : "") + out;
  }

  function dateText(iso) {
    var m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return "　　년　　월　　일";
    return m[1] + "년 " + Number(m[2]) + "월 " + Number(m[3]) + "일";
  }

  function itemAmount(it) {
    if (!it) return null;
    if (it.amountManual) return it.amount === "" || it.amount === null || it.amount === undefined ? null : Number(it.amount);
    var q = it.qty === "" || it.qty === null || it.qty === undefined ? null : Number(it.qty);
    var p = it.unitPrice === "" || it.unitPrice === null || it.unitPrice === undefined ? null : Number(it.unitPrice);
    if (q !== null && p !== null && Number.isFinite(q) && Number.isFinite(p)) return Math.round(q * p);
    return it.amount === "" || it.amount === null || it.amount === undefined ? null : Number(it.amount);
  }

  function isBlank(it) {
    return !it || (!it.model && !it.typeName && !it.spec && (it.qty === "" || it.qty === null || it.qty === undefined) &&
      (it.unitPrice === "" || it.unitPrice === null || it.unitPrice === undefined) && (it.amount === "" || it.amount === null || it.amount === undefined) && !it.note);
  }

  function totalOf(items) {
    return (items || []).reduce(function (s, it) { var a = itemAmount(it); return s + (Number.isFinite(a) ? a : 0); }, 0);
  }

  function itemRow(it, no, height) {
    var hasData = !isBlank(it);
    var amt = hasData ? itemAmount(it) : null;
    return '<tr class="qs-item" style="height:' + height + 'mm">' +
      '<td class="qs-no">' + (no ? esc(no) : "") + "</td>" +
      '<td class="qs-c">' + (hasData ? esc(it.model) : "") + "</td>" +
      '<td class="qs-c">' + (hasData ? esc(it.typeName) : "") + "</td>" +
      '<td class="qs-c">' + (hasData ? esc(it.spec) : "") + "</td>" +
      '<td class="qs-r" colspan="2">' + (hasData ? num(it.qty) : "") + "</td>" +
      '<td class="qs-r" colspan="2">' + (hasData ? num(it.unitPrice) : "") + "</td>" +
      '<td class="qs-r" colspan="2">' + (hasData && amt !== null ? num(amt) : "") + "</td>" +
      '<td class="qs-c qs-note">' + (hasData ? esc(it.note) : "") + "</td>" +
      "</tr>";
  }

  // 열 구성(원본 11열 그리드): 9.16 | 34.47 | 28 | 22.2 | 8 | 3.66 | 15.46 | 8.68 | 17.37 | 8.68 | 22.76  (합 178.44)
  var COLS = [9.16, 34.47, 28, 22.2, 8, 3.66, 15.46, 8.68, 17.37, 8.68, 22.76];
  function colgroup() {
    return "<colgroup>" + COLS.map(function (w) { return '<col style="width:' + w + 'mm">'; }).join("") + "</colgroup>";
  }

  function itemHead() {
    return '<tr class="qs-head" style="height:6.12mm">' +
      '<th class="qs-dbl-top">번호</th><th class="qs-dbl-top qs-h12">기&nbsp;종</th><th class="qs-dbl-top qs-h12">형식명</th><th class="qs-dbl-top qs-h12">규격</th>' +
      '<th class="qs-dbl-top qs-h12" colspan="2">수량</th><th class="qs-dbl-top qs-h12" colspan="2">단&nbsp;가</th><th class="qs-dbl-top qs-h12" colspan="2">금&nbsp;액</th>' +
      '<th class="qs-dbl-top qs-h12">비&nbsp;고</th></tr>';
  }

  function totalCell(items, total) {
    var hasAny = (items || []).some(function (it) { return !isBlank(it); });
    if (!hasAny) return '<span class="qs-total-krw">금&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;정</span>';
    return '<span class="qs-total-krw">금&nbsp;' + esc(koreanAmount(total)) + '&nbsp;원정</span><span class="qs-total-num">(￦' + num(total) + ")</span>";
  }

  function firstPage(q, items, total, pageInfo) {
    var s = q.supplier || {};
    var rows = [];
    for (var i = 0; i < FIRST_PAGE_ROWS; i++) {
      var it = items[i];
      var no = i < 18 ? i + 1 : (!isBlank(it) ? i + 1 : "");
      rows.push(itemRow(it, no, ROW_HEIGHTS[i]));
    }
    var memo = String(q.memo || "");
    return '<section class="qs-page">' +
      '<table class="qs-table">' + colgroup() +
      '<tr style="height:14.55mm"><td class="qs-title" colspan="11">견&nbsp;&nbsp;&nbsp;&nbsp;적&nbsp;&nbsp;&nbsp;&nbsp;서</td></tr>' +
      '<tr style="height:8.6mm">' +
        '<td class="qs-label" colspan="2" rowspan="2">발&nbsp;행&nbsp;일&nbsp;자</td>' +
        '<td class="qs-val" colspan="2" rowspan="2">' + esc(dateText(q.issueDate)) + "</td>" +
        '<td class="qs-vert qs-dbl-bottom" rowspan="6">공<br><br>급<br><br>자</td>' +
        '<td class="qs-label qs-s10" colspan="2">등록번호</td>' +
        '<td class="qs-val" colspan="4">' + esc(s.regNo) + "</td></tr>" +
      '<tr style="height:5.47mm">' +
        '<td class="qs-label" colspan="2" rowspan="2">상&nbsp;호</td>' +
        '<td class="qs-val qs-fit" colspan="2" rowspan="2">' + esc(s.company) + "</td>" +
        '<td class="qs-label" rowspan="2">성명</td>' +
        '<td class="qs-val qs-fit" rowspan="2">' + esc(s.ceo) + "</td></tr>" +
      '<tr style="height:9.66mm">' +
        '<td class="qs-label" colspan="2" rowspan="2">번&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;호</td>' +
        '<td class="qs-val" colspan="2" rowspan="2">' + esc(q.quoteNo) + "</td></tr>" +
      '<tr style="height:8.33mm">' +
        '<td class="qs-label" colspan="2">주&nbsp;소</td>' +
        '<td class="qs-val qs-s10 qs-fit" colspan="4">' + esc(s.address) + "</td></tr>" +
      '<tr style="height:8.65mm">' +
        '<td class="qs-customer qs-dbl-bottom" colspan="4" rowspan="2"><span class="qs-cust-name">' + esc(q.customerName) + '</span>&nbsp;님 귀하</td>' +
        '<td class="qs-label" colspan="2">이메일</td>' +
        '<td class="qs-val qs-s10 qs-fit" colspan="4">' + esc(s.email) + "</td></tr>" +
      '<tr style="height:10.4mm">' +
        '<td class="qs-label qs-dbl-bottom" colspan="2">전화/팩스</td>' +
        '<td class="qs-val qs-dbl-bottom qs-fit" colspan="4">' + esc(s.telFax) + "</td></tr>" +
      itemHead() + rows.join("") +
      '<tr style="height:13.34mm">' +
        '<td class="qs-total-label" colspan="4">합&nbsp;&nbsp;계&nbsp;&nbsp;금&nbsp;&nbsp;액</td>' +
        '<td class="qs-total" colspan="7">' + totalCell(items, total) + "</td></tr>" +
      '<tr style="height:40.75mm"><td class="qs-memo" colspan="11">' + (memo ? '<div class="qs-memo-text">' + esc(memo) + "</div>" : "") + "</td></tr>" +
      "</table>" +
      (pageInfo ? '<div class="qs-pageno">' + esc(pageInfo) + "</div>" : "") +
      "</section>";
  }

  function contPage(q, items, startIndex, pageInfo, isLast, total) {
    var rows = [];
    for (var i = 0; i < CONT_PAGE_ROWS; i++) {
      var idx = startIndex + i;
      var it = items[idx];
      rows.push(itemRow(it, it && !isBlank(it) ? idx + 1 : "", 6.12));
    }
    return '<section class="qs-page qs-cont">' +
      '<div class="qs-cont-head"><strong>견적 명세 (계속)</strong><span>' + esc(q.customerName ? q.customerName + " 님 귀하" : "") + " · " + esc(dateText(q.issueDate)) + " · " + esc(q.quoteNo || "") + "</span></div>" +
      '<table class="qs-table">' + colgroup() + itemHead() + rows.join("") +
      (isLast ? '<tr style="height:10mm"><td class="qs-total-label" colspan="4">합&nbsp;계&nbsp;금&nbsp;액</td><td class="qs-total" colspan="7">' + totalCell(items, total) + "</td></tr>" : "") +
      "</table>" +
      '<div class="qs-pageno">' + esc(pageInfo) + "</div>" +
      "</section>";
  }

  function render(q) {
    q = q || {};
    var items = (q.items || []).slice();
    while (items.length && isBlank(items[items.length - 1])) items.pop();
    var total = totalOf(items);
    var extra = Math.max(0, items.length - FIRST_PAGE_ROWS);
    var contPages = Math.ceil(extra / CONT_PAGE_ROWS);
    var totalPages = 1 + contPages;
    var html = firstPage(q, items, total, totalPages > 1 ? "1 / " + totalPages : "");
    for (var p = 0; p < contPages; p++) {
      html += contPage(q, items, FIRST_PAGE_ROWS + p * CONT_PAGE_ROWS, (p + 2) + " / " + totalPages, p === contPages - 1, total);
    }
    return '<div class="quote-sheet">' + html + "</div>";
  }

  // 셀보다 긴 글자(상호·주소 등)는 잘리지 않도록 글자 크기를 단계적으로 줄인다.
  function fitText(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll(".qs-fit, .qs-item td, .qs-customer").forEach(function (td) {
      var size = parseFloat(getComputedStyle(td).fontSize);
      var guard = 0;
      while ((td.scrollWidth > td.clientWidth + 1) && size > 7 && guard < 20) {
        size -= 0.5;
        td.style.fontSize = size + "px";
        guard++;
      }
    });
  }

  root.NaepoQuoteSheet = { render: render, fitText: fitText, koreanAmount: koreanAmount, itemAmount: itemAmount, totalOf: totalOf, isBlank: isBlank, FIRST_PAGE_ROWS: FIRST_PAGE_ROWS };
})(window);
