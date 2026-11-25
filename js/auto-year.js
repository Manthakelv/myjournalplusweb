/**
 * Replaces text content of elements with class "auto-year" with the current year.
 * Safe, tiny, no dependencies.
 */
(function () {
  function apply() {
    var y = String(new Date().getFullYear());
    document.querySelectorAll('.auto-year').forEach(function (el) {
      el.textContent = y;
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', apply);
  } else {
    apply();
  }
})();
