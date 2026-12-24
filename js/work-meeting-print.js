/* 일일 업무 회의 인쇄 전용 페이지 */
(function () {
  "use strict";
  var rootEl = document.getElementById("sheet-root");
  var isPreview = /[?&]mode=preview(&|$)/.test(location.search);
  if (isPreview) document.documentElement.classList.add("qp-preview");
  function draw(data) {
    document.title = "일일 업무 회의" + (data && data.meetingDate ? " (" + data.meetingDate + ")" : "");
    rootEl.innerHTML = window.NaepoWorkMeetingSheet.render(data || {});
    return window.NaepoWorkMeetingSheet.fit(rootEl);
  }
  window.NaepoWorkMeetingPrint = {
    render: draw,
    renderAndPrint: function (data) {
      draw(data);
      var logo = rootEl.querySelector("img");
      var ready = [document.fonts && document.fonts.ready, logo && logo.decode ? logo.decode().catch(function () {}) : null];
      return Promise.all(ready).then(function () { return new Promise(function (resolve) { setTimeout(function () { window.focus(); window.print(); resolve(); }, 120); }); });
    },
  };
  try { if (!isPreview && window.opener && window.opener.NaepoWorkMeetingPrintData) window.NaepoWorkMeetingPrint.renderAndPrint(window.opener.NaepoWorkMeetingPrintData); } catch (_) {}
})();
