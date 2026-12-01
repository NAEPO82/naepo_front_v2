/* 견적서 인쇄 전용 페이지: 부모 화면이 넘겨준 견적 데이터를 양식에 채워 인쇄한다. */
(function () {
  "use strict";
  var rootEl = document.getElementById("sheet-root");
  var isPreview = /[?&]mode=preview(&|$)/.test(location.search);
  if (isPreview) document.documentElement.classList.add("qp-preview");

  function draw(data) {
    document.title = "견적서" + (data && data.customerName ? " - " + data.customerName : "") + (data && data.quoteNo ? " (" + data.quoteNo + ")" : "");
    rootEl.innerHTML = window.NaepoQuoteSheet.render(data || {});
    window.NaepoQuoteSheet.fitText(rootEl);
    return rootEl.querySelectorAll(".qs-page").length || 1;
  }

  window.NaepoQuotePrint = {
    renderAndPrint: function (data) {
      draw(data);
      var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      return ready.then(function () {
        return new Promise(function (resolve) {
          setTimeout(function () { window.focus(); window.print(); resolve(); }, 120);
        });
      });
    },
    render: draw,
  };

  // 새 창으로 열린 경우(아이프레임이 막힌 환경): opener에서 데이터 가져오기
  try {
    if (!isPreview && window.opener && window.opener.NaepoQuotePrintData) {
      window.NaepoQuotePrint.renderAndPrint(window.opener.NaepoQuotePrintData);
    }
  } catch (_) {}
})();
