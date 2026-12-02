/* 업무보고서 인쇄 전용 페이지 */
(function () {
  "use strict";
  var rootEl = document.getElementById("sheet-root");
  var isPreview = /[?&]mode=preview(&|$)/.test(location.search);
  if (isPreview) document.documentElement.classList.add("qp-preview");
  function draw(data) {
    document.title = "업무보고서" + (data && data.title ? " - " + data.title : "") + (data && data.reportDate ? " (" + data.reportDate + ")" : "");
    rootEl.innerHTML = window.NaepoWorkReportSheet.render(data || {});
    window.NaepoWorkReportSheet.fitText(rootEl);
    return 1;
  }
  window.NaepoWorkReportPrint = {
    render: draw,
    renderAndPrint: function (data) {
      draw(data);
      var ready = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
      return ready.then(function () { return new Promise(function (resolve) { setTimeout(function () { window.focus(); window.print(); resolve(); }, 120); }); });
    },
  };
  try { if (!isPreview && window.opener && window.opener.NaepoWorkReportPrintData) window.NaepoWorkReportPrint.renderAndPrint(window.opener.NaepoWorkReportPrintData); } catch (_) {}
})();
