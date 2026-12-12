/* how-it-works page: renders the shared header/footer and reveals sections */
(function () {
  function boot() {
    var A = window.Antika;
    if (!A) return;
    if (A.renderChrome) A.renderChrome();
    if (A.reveal) A.reveal();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
