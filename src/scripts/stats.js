/* ─────────────────────────────────────────────────────────────────────────
   SavvPro — stats.js
   ─────────────────────────────────────────────────────────────────────────
   Two places on the home page:

     1. #stats-body   — Frame 1: NUMBERS ONLY. Already rendered at build time
                        (index.astro). Here it is refreshed from the live
                        tracker, the "live · updated X ago" marker is kept
                        current, and the values count up on first view.
     2. #panel-graph  — the stage's right panel: an interactive activity
                        graph. Metric switcher (commits / lines / PRs /
                        meetings / tasks / tokens / hours — whichever the
                        data carries), 12-month / all range, hover or tap a
                        month to read it, ←/→ on the chart, and the original
                        auto-cycle with play/pause. Modeled series carry
                        "est". Company state only — never index selection.

   Data comes from stats-data.js (live endpoint over the static file, with
   a 4s timeout and static fallback).
   ───────────────────────────────────────────────────────────────────────── */

import {
  loadStats, statsHTML, statsMeta, statsSkeletonHTML, statsUnavailableHTML,
  activitySeries, graphMetrics, isEstimate, fmt, monthLabel, agoLabel,
} from "./stats-data.js";

(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const el = (tag, attrs, ...children) => {
    const node = document.createElement(tag);
    if (attrs) {
      for (const k in attrs) {
        if (k === "class") node.className = attrs[k];
        else if (k.startsWith("on")) node.addEventListener(k.slice(2), attrs[k]);
        else node.setAttribute(k, attrs[k]);
      }
    }
    for (const c of children) {
      if (c == null) continue;
      node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    }
    return node;
  };
  const svgEl = (tag, attrs) => {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    if (attrs) for (const k in attrs) node.setAttribute(k, attrs[k]);
    return node;
  };

  const REDUCE = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ══ Frame 1 — refresh + count-up + live marker ══════════════════════ */

  function countUp(root) {
    if (REDUCE) return;
    const cells = root.querySelectorAll(".stats-cell__value[data-value]");
    const DUR = 1100;
    const t0 = performance.now();
    const targets = Array.from(cells).map((c) => ({
      node: c, to: Number(c.dataset.value), est: c.dataset.est === "1",
    }));
    const ease = (t) => 1 - Math.pow(1 - t, 3);
    function frame(now) {
      // rAF timestamps can predate t0 (frame start < performance.now()):
      // clamp, or the first frame would render negative numbers.
      const p = Math.max(0, Math.min(1, (now - t0) / DUR));
      targets.forEach(({ node, to, est }) => {
        node.textContent = (est ? "~" : "") + fmt(p === 1 ? to : Math.round(to * ease(p)));
      });
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  function tickLiveMarker() {
    const mark = $(".stats-live[data-generated-at]");
    if (!mark || !mark.dataset.generatedAt || mark.textContent.startsWith("mock")) return;
    const dot = mark.querySelector(".stats-live__dot");
    mark.textContent = "live · updated " + agoLabel(mark.dataset.generatedAt);
    if (dot) mark.prepend(dot);
  }

  function renderStats(s) {
    const body = $("#stats-body");
    if (!body) return;
    body.innerHTML = statsHTML(s);
    body.dataset.source = s.source;
    const meta = $("#stats-meta");
    if (meta) meta.textContent = statsMeta(s);
  }

  /* ══ Right panel — interactive activity graph ════════════════════════ */

  const W = 280, H = 108, PAD = 6, PAD_T = 10, PAD_B = 6;
  const STEP_MS = 2500;

  // Visitor choices survive the periodic live refresh (graph is rebuilt).
  const prefs = { metric: null, range: null, month: null, playing: !REDUCE };
  let graph = null; // { destroy } of the current graph instance

  function graphMessage(html) {
    if (graph) { graph.destroy(); graph = null; }
    const slot = $("#panel-graph");
    if (slot) slot.innerHTML = html;
  }

  function renderPanelGraph(s) {
    const slot = $("#panel-graph");
    if (!slot) return;
    if (graph) { graph.destroy(); graph = null; }
    slot.innerHTML = "";

    const all = activitySeries(s);
    const metrics = graphMetrics(s).filter((m) => all.some((row) => typeof m.get(row) === "number"));
    // A fresh tracker sends window: null and empty series — not an error.
    if (!all.length || !metrics.length) {
      slot.appendChild(el("p", { class: "gf-fallback" }, "no activity recorded yet"));
      return;
    }

    const state = {
      metric: metrics.find((m) => m.key === prefs.metric) || metrics[0],
      range: all.length > 12 ? prefs.range || "12" : "all",
      cur: 0,
      playing: prefs.playing,
      hovering: false,
      timer: null,
    };
    const months = () => (state.range === "12" ? all.slice(-12) : all);
    // Open on the held month if the visitor picked one, else on the latest
    // (current) month; the cycle then wraps from the start of the range.
    const held = prefs.month ? months().findIndex((m) => m.month === prefs.month) : -1;
    state.cur = held >= 0 ? held : months().length - 1;

    /* — static chrome — */
    const chip = el("span", { class: "stats-datechip" }, "");
    const live = el("span", { class: "pg__live", "aria-hidden": "true" });
    const playBtn = el("button", { class: "pg__play", type: "button" }, "");
    const estChip = el("span", { class: "stats-chip stats-chip--est", title: "modeled estimate, not a measurement" }, "est");
    const title = el("div", { class: "pg__title" }, el("span", { class: "pg__title-text" }, ""), estChip);

    const metricBar = el("div", { class: "pg__tabs", role: "group", "aria-label": "Graph metric" });
    const metricBtns = metrics.map((m) => {
      const b = el("button", { class: "pg__tab", type: "button", "aria-pressed": "false" }, m.label);
      b.addEventListener("click", () => { state.metric = m; prefs.metric = m.key; draw(); });
      metricBar.appendChild(b);
      return b;
    });

    const rangeBar = el("div", { class: "pg__range", role: "group", "aria-label": "Graph range" });
    const rangeBtns = all.length > 12
      ? ["12", "all"].map((r) => {
          const b = el("button", { class: "pg__tab", type: "button", "aria-pressed": "false" }, r === "12" ? "12 mo" : "all");
          b.addEventListener("click", () => {
            const keep = months()[state.cur];
            state.range = r;
            prefs.range = r;
            const idx = months().findIndex((m) => keep && m.month === keep.month);
            state.cur = idx >= 0 ? idx : months().length - 1;
            draw();
          });
          rangeBar.appendChild(b);
          return b;
        })
      : [];

    const chartWrap = el("div", { class: "pg__chart" });
    const progFill = el("i", { class: "pg__prog-fill" });
    const prog = el("div", { class: "pg__prog", "aria-hidden": "true" }, progFill);
    const read = el("div", { class: "pg__read" });
    const note = el("p", { class: "pg__note" }, "");

    const wrap = el("div", { class: "pg" },
      el("div", { class: "pg__head" }, el("span", { class: "pg__chipwrap" }, chip, live), playBtn),
      title,
      metricBar,
      chartWrap,
      prog,
      rangeBtns.length ? rangeBar : null,
      read,
      note
    );

    /* — chart (rebuilt on metric / range change) — */
    let dots = [], marker = null, xAt = () => 0;

    function draw() {
      const ms = months();
      const n = ms.length;
      const m = state.metric;
      if (state.cur > n - 1) state.cur = n - 1;

      metricBtns.forEach((b, i) => b.setAttribute("aria-pressed", String(metrics[i] === m)));
      rangeBtns.forEach((b, i) => b.setAttribute("aria-pressed", String((i === 0 ? "12" : "all") === state.range)));
      title.firstChild.textContent = m.label + " / month";
      estChip.hidden = !ms.some((row) => isEstimate(m, row));

      const vals = ms.map((row) => m.get(row));
      const max = Math.max(1, ...vals.filter((v) => typeof v === "number"));
      xAt = (i) => PAD + (n === 1 ? 0.5 : i / (n - 1)) * (W - PAD * 2);
      const y = (v) => PAD_T + (1 - v / max) * (H - PAD_T - PAD_B);

      // Gaps (null months) break the line instead of drawing to zero.
      let line = "", open = false, first = -1, last = -1;
      vals.forEach((v, i) => {
        if (typeof v !== "number") { open = false; return; }
        line += (open ? "L" : "M") + xAt(i).toFixed(1) + " " + y(v).toFixed(1) + " ";
        open = true;
        if (first < 0) first = i;
        last = i;
      });
      const area = first >= 0
        ? line + `L ${xAt(last).toFixed(1)} ${H - PAD_B} L ${xAt(first).toFixed(1)} ${H - PAD_B} Z`
        : "";

      const svg = svgEl("svg", {
        viewBox: `0 0 ${W} ${H}`, class: "pg__svg" + (m.modeled ? " pg__svg--est" : ""), role: "img", tabindex: "0",
        "aria-label": m.label + " per month, " + monthLabel(ms[0].month) + " to " + monthLabel(ms[n - 1].month) +
          ". Use left and right arrow keys to read each month.",
      });
      if (area) svg.appendChild(svgEl("path", { d: area, class: "pg__area" }));
      svg.appendChild(svgEl("path", { d: line, class: "pg__line" }));
      marker = svgEl("g", { class: "pg__marker" });
      marker.appendChild(svgEl("line", { class: "pg__guide", x1: 0, x2: 0, y1: PAD_T - 2, y2: H - PAD_B }));
      svg.appendChild(marker);
      dots = vals.map((v, i) => {
        if (typeof v !== "number") return null;
        // Hollow dot = estimated month (before tracking began).
        const c = svgEl("circle", { cx: xAt(i), cy: y(v), r: 2.4, class: "pg__pt" + (isEstimate(m, ms[i]) ? " pg__pt--est" : "") });
        svg.appendChild(c);
        return c;
      });
      ms.forEach((_, i) => {
        const hit = svgEl("rect", { x: xAt(i) - W / n / 2, y: 0, width: W / n, height: H, class: "pg__hit" });
        hit.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") hover(i); });
        hit.addEventListener("click", () => select(i, true));
        svg.appendChild(hit);
      });
      svg.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") unhover(); });
      svg.addEventListener("keydown", (e) => {
        if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          const d = e.key === "ArrowRight" ? 1 : -1;
          select((state.cur + d + n) % n, true);
        }
      });

      chartWrap.innerHTML = "";
      chartWrap.appendChild(svg);
      updateNote();
      paint(state.cur);
    }

    function updateNote() {
      note.textContent =
        (state.playing ? "auto-cycling · " : "") + "hover or tap a month · ←/→ on the chart" +
        (metrics.some((x) => x.modeled) ? " · “est” series are modeled" : "");
    }

    function paint(i) {
      const ms = months();
      const row = ms[i];
      if (!row) return;
      chip.textContent = monthLabel(row.month);
      if (marker) marker.style.transform = "translateX(" + xAt(i).toFixed(1) + "px)";
      dots.forEach((d, di) => d && d.classList.toggle("is-active", di === i));

      read.innerHTML = "";
      metrics.forEach((m) => {
        const v = m.get(row);
        const est = isEstimate(m, row);
        const text = m.read ? (est ? "~" : "") + m.read(row) : v == null ? "—" : (est ? "~" : "") + fmt(v);
        const r = el("div", { class: "pg__row" + (m === state.metric ? " is-current" : "") },
          el("span", { class: "pg__rk" }, m.label),
          el("span", { class: "pg__rv" }, text),
          est ? el("span", { class: "stats-chip stats-chip--est", title: m.modeled ? "modeled estimate" : "estimate · before tracking began" }, "est") : null
        );
        r.addEventListener("click", () => { state.metric = m; prefs.metric = m.key; draw(); });
        read.appendChild(r);
      });
    }

    /* — cycle state machine (unchanged behaviour: 2.5s per month) — */
    function runProgress() {
      if (REDUCE) return;
      progFill.style.transition = "none";
      progFill.style.width = "0%";
      void progFill.offsetWidth;
      progFill.style.transition = "width " + STEP_MS + "ms linear";
      progFill.style.width = "100%";
    }
    function freezeProgress() {
      progFill.style.transition = "none";
      progFill.style.width = getComputedStyle(progFill).width;
    }
    function step() { state.cur = (state.cur + 1) % months().length; paint(state.cur); runProgress(); }
    function start() {
      if (!state.timer && state.playing && !state.hovering && !document.hidden) {
        state.timer = setInterval(step, STEP_MS);
        runProgress();
      }
    }
    function stop() { clearInterval(state.timer); state.timer = null; freezeProgress(); }
    function setPlaying(on) {
      state.playing = on;
      prefs.playing = on;
      if (on) prefs.month = null;
      // Announce month changes only when the visitor is driving, not every
      // 2.5s while auto-cycling.
      read.setAttribute("aria-live", on ? "off" : "polite");
      playBtn.textContent = on ? "❚❚ pause" : "▶ play";
      playBtn.classList.toggle("is-paused", !on);
      playBtn.setAttribute("aria-label", on ? "Pause the month cycle" : "Resume the month cycle");
      wrap.classList.toggle("is-playing", on);
      if (on) start(); else stop();
      updateNote();
    }
    function select(i, hold) {
      state.cur = i;
      paint(i);
      if (hold) {
        if (state.playing) setPlaying(false);
        prefs.month = months()[i].month;
      }
    }
    // Hover reads a month without changing play state; the cycle resumes
    // from there when the pointer leaves.
    function hover(i) {
      state.hovering = true;
      stop();
      select(i, false);
    }
    function unhover() {
      state.hovering = false;
      start();
    }

    playBtn.addEventListener("click", () => {
      if (state.playing) setPlaying(false);
      else { setPlaying(true); step(); }
    });
    const onVisibility = () => { if (document.hidden) stop(); else start(); };
    document.addEventListener("visibilitychange", onVisibility);

    slot.appendChild(wrap); // attach before start() so the progress reflow works
    draw();
    setPlaying(state.playing);

    graph = {
      destroy() {
        clearInterval(state.timer);
        state.timer = null;
        document.removeEventListener("visibilitychange", onVisibility);
      },
    };
  }

  /* ══ boot + live refresh ════════════════════════════════════════════ */

  const REFRESH_MS = 5 * 60 * 1000; // endpoint rebuilds every ~15 min
  let lastGenerated = null;
  let counted = false;

  function showUnavailable() {
    const body = $("#stats-body");
    if (body) {
      body.innerHTML = statsUnavailableHTML();
      body.dataset.source = "none";
      const btn = body.querySelector(".stats-retry");
      if (btn) btn.addEventListener("click", () => refresh(true));
    }
    graphMessage('<p class="gf-fallback">live activity unavailable</p>');
    lastGenerated = null;
  }

  async function refresh(manual) {
    const body = $("#stats-body");
    if (manual && body) {
      body.innerHTML = statsSkeletonHTML();
      graphMessage('<p class="gf-fallback">loading live activity …</p>');
    }
    const stats = await loadStats({ refresh: true });
    if (!stats) { showUnavailable(); return; }

    // Re-render only when the tracker published something new (or the page
    // is still showing the build-time render / skeleton / error state).
    if (stats.generated_at !== lastGenerated || (body && body.dataset.source !== stats.source)) {
      renderStats(stats);
      renderPanelGraph(stats);
      lastGenerated = stats.generated_at;
      if (!counted && body) { countUp(body); counted = true; }
    }
    tickLiveMarker();
  }

  function init() {
    refresh(false);
    setInterval(tickLiveMarker, 60 * 1000);
    setInterval(() => { if (!document.hidden) refresh(false); }, REFRESH_MS);
    // Coming back to a long-hidden tab: refresh right away.
    let hiddenAt = 0;
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > REFRESH_MS) refresh(false);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
