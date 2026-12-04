/* site.js: theme toggle, scroll reveal, log filters, maths rendering. */
(() => {
  "use strict";
  const root = document.documentElement;

  // ---- theme -------------------------------------------------------------
  function setTheme(t) {
    root.setAttribute("data-theme", t);
    try { localStorage.setItem("ak-theme", t); } catch (e) { /* private mode */ }
    document.querySelectorAll(".theme-toggle .t").forEach(el => { el.textContent = t === "light" ? "Dark" : "Light"; });
    document.dispatchEvent(new Event("themechange"));
  }
  document.querySelectorAll(".theme-toggle").forEach(b => {
    b.addEventListener("click", () => setTheme(root.getAttribute("data-theme") === "light" ? "dark" : "light"));
  });
  document.querySelectorAll(".theme-toggle .t").forEach(el => { el.textContent = root.getAttribute("data-theme") === "light" ? "Dark" : "Light"; });

  // ---- reveal on scroll ----------------------------------------------------
  const rv = document.querySelectorAll(".reveal");
  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    rv.forEach(el => io.observe(el));
  } else rv.forEach(el => el.classList.add("in"));

  // ---- log filters + show more ------------------------------------------
  const log = document.querySelector(".log");
  if (log) {
    const rows = [...log.querySelectorAll(".r")];
    const btns = [...document.querySelectorAll(".filters button")];
    const more = document.querySelector("#log-more");
    const count = document.querySelector("#log-count");
    let filter = "all", expanded = false;
    const LIMIT = 10;
    function apply() {
      const match = rows.filter(r => filter === "all" || (r.dataset.k || "").split(" ").includes(filter));
      rows.forEach(r => { r.hidden = true; });
      match.forEach((r, i) => { r.hidden = !expanded && i >= LIMIT; });
      const shown = match.filter(r => !r.hidden).length;
      if (count) count.textContent = `Showing ${shown} of ${match.length}`;
      if (more) {
        more.hidden = match.length <= LIMIT;
        more.querySelector(".t").textContent = expanded ? "Show less" : `Show all (${match.length})`;
      }
    }
    btns.forEach(b => b.addEventListener("click", () => {
      filter = b.dataset.f;
      btns.forEach(x => x.classList.toggle("on", x === b));
      b.setAttribute("aria-pressed", "true");
      btns.filter(x => x !== b).forEach(x => x.setAttribute("aria-pressed", "false"));
      apply();
    }));
    if (more) more.addEventListener("click", () => { expanded = !expanded; apply(); });
    apply();
  }

  // ---- KaTeX ----------------------------------------------------------------
  function renderMath() {
    if (window.renderMathInElement) {
      window.renderMathInElement(document.body, {
        delimiters: [{ left: "$$", right: "$$", display: true }, { left: "\\(", right: "\\)", display: false }],
        throwOnError: false
      });
    }
  }
  if (document.querySelector("[data-math]")) {
    if (window.renderMathInElement) renderMath();
    else window.addEventListener("load", renderMath);
  }

  // ---- code highlighting ------------------------------------------------
  function hl() { if (window.hljs) document.querySelectorAll('.code pre code').forEach(el => window.hljs.highlightElement(el)); }
  if (document.querySelector('.code pre code')) { if (window.hljs) hl(); else window.addEventListener('load', hl); }

  // ---- year -----------------------------------------------------------------
  document.querySelectorAll("[data-year]").forEach(el => { el.textContent = new Date().getFullYear(); });
})();
