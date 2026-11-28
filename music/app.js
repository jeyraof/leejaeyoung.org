(() => {
  const root = document.documentElement;
  const LANG_KEY = "running-dashboard-lang";
  const lang = () => root.dataset.lang;

  // Language: both languages are rendered, CSS shows the one in data-lang.
  function setLang(value) {
    root.dataset.lang = value;
    root.lang = value;
    try { localStorage.setItem(LANG_KEY, value); } catch (_) {}
  }
  try {
    const saved = new URLSearchParams(location.search).get("lang") || localStorage.getItem(LANG_KEY);
    if (saved === "en" || saved === "ko") setLang(saved);
  } catch (_) {}
  document.querySelector(".lang-toggle")?.addEventListener("click", () => setLang(lang() === "en" ? "ko" : "en"));

  // Theme: the head script already set data-theme. The toggle flips and remembers it;
  // without a saved choice the page keeps following the system setting.
  const THEME_KEY = "running-dashboard-theme";
  const savedTheme = () => { try { return localStorage.getItem(THEME_KEY); } catch (_) { return null; } };
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (!savedTheme()) root.dataset.theme = e.matches ? "dark" : "light";
  });
  document.querySelector(".theme-toggle")?.addEventListener("click", () => {
    const next = root.dataset.theme === "dark" ? "light" : "dark";
    root.dataset.theme = next;
    try { localStorage.setItem(THEME_KEY, next); } catch (_) {}
  });

  // Tooltips for anything with data-tip-en / data-tip-ko.
  const tip = document.querySelector(".tooltip");
  function showTip(text, x, y) {
    if (!text) return hideTip();
    tip.textContent = text;
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2)) + "px";
    tip.style.top = Math.max(8, y - 38) + "px";
  }
  function hideTip() { tip.hidden = true; }
  const tipText = (el) => (lang() === "ko" ? el.dataset.tipKo : el.dataset.tipEn);
  document.addEventListener("pointermove", (e) => {
    if (e.target.closest(".mini-chart")) return;
    const el = e.target.closest("[data-tip-en]");
    if (el) showTip(tipText(el), e.clientX, e.clientY);
    else if (!tip.hidden) hideTip();
  });
  document.addEventListener("pointerdown", (e) => {
    const el = e.target.closest("[data-tip-en]");
    if (el && e.pointerType !== "mouse") showTip(tipText(el), e.clientX, e.clientY);
  });
  window.addEventListener("scroll", hideTip, { passive: true });

  // Route maps animate when they come into view (and again when re-selected).
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) entry.target.classList.toggle("animate", entry.isIntersecting);
  }, { threshold: 0.4 });
  document.querySelectorAll(".route-map").forEach((m) => observer.observe(m));
  function replay(detail) {
    const map = detail?.querySelector(".route-map");
    if (!map) return;
    map.classList.remove("animate");
    void map.getBoundingClientRect();
    requestAnimationFrame(() => {
      const r = map.getBoundingClientRect();
      if (r.bottom > 0 && r.top < window.innerHeight) map.classList.add("animate");
    });
  }

  // Tabs switch the panels of their own section (notable runs, music top lists).
  document.querySelectorAll("section").forEach((section) => {
    const tabs = section.querySelectorAll(".tabs .tab");
    tabs.forEach((btn) => btn.addEventListener("click", () => {
      tabs.forEach((b) => b.classList.toggle("active", b === btn));
      section.querySelectorAll(".tab-panel").forEach((p) => { p.hidden = p.dataset.panel !== btn.dataset.tab; });
      replay(section.querySelector(`.tab-panel[data-panel="${btn.dataset.tab}"] .detail:not([hidden])`));
    }));
  });

  // Notable runs: run selection.
  document.querySelectorAll("#notable .tab-panel").forEach((panel) => {
    const select = (id) => {
      panel.querySelectorAll("tr[data-entry]").forEach((tr) => tr.classList.toggle("active", tr.dataset.entry === id));
      panel.querySelectorAll(".detail").forEach((d) => { d.hidden = d.dataset.entry !== id; });
      const sel = panel.querySelector(".notable-select");
      if (sel) sel.value = id;
      replay(panel.querySelector(`.detail[data-entry="${id}"]`));
    };
    panel.querySelectorAll("tr[data-entry]").forEach((tr) => {
      tr.addEventListener("click", () => select(tr.dataset.entry));
      tr.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); select(tr.dataset.entry); }
      });
    });
    panel.querySelector(".notable-select")?.addEventListener("change", (e) => select(e.target.value));
  });

  // B6b: elevation/pace chart hover.
  const pace = (p) => (p == null ? "–" : `${Math.floor(p / 60)}:${String(Math.round(p % 60)).padStart(2, "0")}`);
  const clock = (t) => {
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
    return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + ":" + String(s).padStart(2, "0");
  };
  document.querySelectorAll(".mini-chart").forEach((chart) => {
    const s = JSON.parse(chart.dataset.series);
    const svg = chart.querySelector("svg");
    const cursor = chart.querySelector(".cursor");
    const tmax = s.t[s.t.length - 1] || 1;
    chart.addEventListener("pointermove", (e) => {
      const r = svg.getBoundingClientRect();
      const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
      let i = 0;
      while (i < s.t.length - 1 && s.t[i + 1] <= f * tmax) i++;
      cursor.setAttribute("x1", f * 400);
      cursor.setAttribute("x2", f * 400);
      chart.classList.add("hovering");
      const alt = s.a[i] == null ? "–" : s.a[i];
      showTip(`${s.d[i].toFixed(2)} km · ${pace(s.p[i])} /km · ${alt} m · ${clock(s.t[i])}`, e.clientX, r.top + 6);
    });
    chart.addEventListener("pointerleave", () => { chart.classList.remove("hovering"); hideTip(); });
  });

  // D1/D2: sortable tables, expandable rows, table ↔ map highlight.
  document.querySelectorAll(".geo-table").forEach((table) => {
    const buttons = table.querySelectorAll("th button[data-sort]");
    buttons.forEach((btn) => btn.addEventListener("click", () => {
      const key = btn.dataset.sort;
      const desc = btn.classList.contains("active") ? !btn.classList.contains("desc") : key !== "name";
      buttons.forEach((b) => b.classList.remove("active", "desc", "asc"));
      btn.classList.add("active", desc ? "desc" : "asc");
      const groups = [...table.querySelectorAll("tbody.group")];
      groups.sort((a, b) => {
        if (key === "name") {
          const k = lang() === "ko" ? "nameKo" : "nameEn";
          return desc ? b.dataset[k].localeCompare(a.dataset[k]) : a.dataset[k].localeCompare(b.dataset[k]);
        }
        return desc ? b.dataset[key] - a.dataset[key] : a.dataset[key] - b.dataset[key];
      });
      groups.forEach((g) => table.appendChild(g));
    }));
    table.querySelectorAll("tr.expandable").forEach((tr) => tr.addEventListener("click", () => tr.parentElement.classList.toggle("open")));
  });
  document.querySelectorAll(".geo-card").forEach((card) => {
    const clear = () => card.querySelectorAll(".hover").forEach((x) => x.classList.remove("hover"));
    card.addEventListener("pointerover", (e) => {
      const el = e.target.closest("tbody.group, .tile");
      if (!el) return;
      clear();
      const key = CSS.escape(el.dataset.key);
      card.querySelectorAll(`tbody.group[data-key="${key}"], .tile[data-key="${key}"]`).forEach((x) => x.classList.add("hover"));
    });
    card.addEventListener("pointerleave", clear);
    card.querySelectorAll(".tile.visited").forEach((tile) => tile.addEventListener("click", () => {
      const group = card.querySelector(`tbody.group[data-key="${CSS.escape(tile.dataset.key)}"]`);
      if (!group) return;
      if (group.querySelector(".expandable")) group.classList.add("open");
      group.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }));
  });
})();
