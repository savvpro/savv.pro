/* ─────────────────────────────────────────────────────────────────────────
   SavvPro — stats-data.js
   ─────────────────────────────────────────────────────────────────────────
   One data layer for the State frame, the activity graph and the terminal's
   `stats` command. Runs in two places:

     · build time (src/pages/index.astro) — numbers are rendered into the
       HTML so crawlers never see an empty stats block
     · the browser (stats.js, app.js) — refreshes from the live endpoint

   Live data only. The single source is the Nexus tracker endpoint
   (aggregates only — no names, repos, products, clients' identities or
   money). Its series run from the first month with commits through the
   current month, rebuilt every ~15 minutes. Nothing here falls back to a
   static file: if the endpoint fails, the page shows a skeleton /
   "unavailable · retry" state, never old numbers. Fields the endpoint does
   not send are simply not shown.

   No DOM here — statsHTML() returns a string so the same markup is used by
   Astro (set:html) and by the client (innerHTML).
   ───────────────────────────────────────────────────────────────────────── */

export const STATS_URL =
  import.meta.env.PUBLIC_STATS_URL || "https://nexus.savv.pro/api/v1/public/stats";
export const LIVE_TIMEOUT_MS = 4000;

/* ─── formatting ───────────────────────────────────────────────────── */

export const fmt = (n) => {
  if (n == null || Number.isNaN(n)) return "—";
  const a = Math.abs(n);
  if (a >= 1e9) return (n / 1e9).toFixed(2).replace(/\.?0+$/, "") + "B";
  if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (a >= 10000) return (n / 1000).toFixed(0) + "K";
  return Math.round(n).toLocaleString("en-US");
};

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export const monthLabel = (ym) => {
  if (!ym || !/^\d{4}-\d{2}/.test(ym)) return "—";
  const [y, m] = String(ym).split("-");
  return MONTHS[Number(m) - 1] + " ’" + y.slice(2);
};

export function agoLabel(iso, now = Date.now()) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "";
  const min = Math.max(0, Math.round((now - t) / 60000));
  if (min < 1) return "just now";
  if (min < 60) return min + " min ago";
  const h = Math.round(min / 60);
  if (h < 48) return h + " h ago";
  return Math.round(h / 24) + " d ago";
}

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/* ─── fetching ─────────────────────────────────────────────────────── */

export async function fetchJson(url, { timeoutMs = LIVE_TIMEOUT_MS, cache } = {}) {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, cache });
    if (!res.ok) throw new Error(url + " " + res.status);
    return await res.json();
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Live payload, normalised and merged with the fixed pre-tracking history,
 * or null. Never throws. Without live data there is nothing to show — the
 * history alone is never rendered.
 * @param {string} [url]
 * @param {any} [history] parsed /data/pre-nexus-history.json, or null
 */
export async function fetchLive(url = STATS_URL, history = null) {
  if (import.meta.env.DEV && url === "mock") return mergeHistory(normalizeLive(devMock()), history);
  try {
    const data = await fetchJson(url, { cache: "no-store" });
    return data && Array.isArray(data.counts) ? mergeHistory(normalizeLive(data), history) : null;
  } catch (err) {
    if (typeof console !== "undefined") console.warn("[savv] live stats unavailable:", err && err.message);
    return null;
  }
}

// Counts the site never shows, even if the endpoint sends them.
// clients: removed by decision; the tracker stops sending it too.
const HIDDEN_COUNTS = new Set(["clients"]);

function normalizeLive(live) {
  return {
    ...live,
    counts: (live.counts || []).filter((c) => !HIDDEN_COUNTS.has(c.label)),
    live: true,
    source: live.generated_by === "dev-mock" ? "mock" : "live",
  };
}

/* ─── fixed pre-tracking history ──────────────────────────────────────
   /data/pre-nexus-history.json holds estimates for the months before Nexus
   measured meetings, tasks and AI tokens (Oct 2025 – Oct 2026). It is
   calculated once and never regenerated here. Rules:
     · graph: those four fields use the history value for months the file
       covers, the live value after; each such month is tagged estimated
     · counts: live total + history total, marked "est"
     · progression: history series through its last month, live after
   Git-based fields (commits, PRs, lines, hours) are always live.        */

export const HISTORY_PATH = "/data/pre-nexus-history.json";
const HISTORY_FIELDS = ["meetings", "meeting_hours", "tasks_done", "ai_tokens"];
const HISTORY_COUNTS = { meetings: "meetings", meeting_hours: "meeting_hours", tasks_done: "tasks_done", tokens_consumed: "ai_tokens" };

export function mergeHistory(live, history) {
  if (!live || !history || !Array.isArray(history.activity_monthly)) return live;
  const range = history.covers || {};
  const histBy = new Map(history.activity_monthly.map((h) => [h.month, h]));

  // Graph rows: history values replace live ones inside the covered months.
  const rows = (live.activity_monthly || []).map((r) => {
    const h = histBy.get(r.month);
    if (!h) return r;
    const est = HISTORY_FIELDS.filter((f) => h[f] != null);
    const out = { ...r, _est: est };
    est.forEach((f) => { out[f] = h[f]; });
    return out;
  });
  if (rows.length) {
    histBy.forEach((h, month) => {
      if (rows.some((r) => r.month === month)) return;
      const est = HISTORY_FIELDS.filter((f) => h[f] != null);
      const row = { month, _est: est };
      est.forEach((f) => { row[f] = h[f]; });
      rows.push(row);
    });
    rows.sort((a, b) => (a.month < b.month ? -1 : 1));
  }

  // Counts: add the fixed history totals and mark them as estimates.
  const totals = history.totals || {};
  const counts = (live.counts || []).map((c) => {
    const field = HISTORY_COUNTS[c.label];
    if (!field || totals[field] == null) return c;
    const value = Math.round((Number(c.value) + Number(totals[field])) * 10) / 10;
    return {
      ...c,
      value,
      capture: "modeled",
      capture_live: c.capture,
      note:
        "live total + estimate for " + monthLabel(range.start) + " – " + monthLabel(range.end) +
        " (per-commit rates measured by Nexus × each month's real commits)",
    };
  });

  // Progression: history through its last month, live afterwards.
  const histProg = (history.progression && history.progression.series) || [];
  const cut = histProg.length ? histProg[histProg.length - 1].month : null;
  const progression = cut
    ? [...histProg, ...(live.progression || []).filter((p) => p.month > cut)]
    : live.progression;

  // Window: extend the start if the history reaches further back.
  let window = live.window;
  if (window && range.start && range.start < window.start) {
    const [ys, ms] = range.start.split("-").map(Number);
    const [ye, me] = window.end.split("-").map(Number);
    window = { ...window, start: range.start, months: (ye - ys) * 12 + (me - ms) + 1 };
  }

  return {
    ...live,
    window,
    counts,
    progression,
    activity_monthly: rows.length ? rows : live.activity_monthly,
    history: { start: range.start, end: range.end, calculated_on: history.calculated_on },
  };
}

/* ─── activity series for the graph ───────────────────────────────── */

const countByLabel = (s, label) => (s.counts || []).find((c) => c.label === label);

/**
 * One row per month with every metric the graph can show, straight from
 * the live activity_monthly (or the live commits_monthly if that is all the
 * payload carries). Hours are joined in from the live effort_monthly. The
 * range is whatever the response covers — through the current month.
 */
export function activitySeries(s) {
  const effort = (s.effort_monthly && s.effort_monthly.series) || [];
  const effBy = new Map(effort.map((e) => [e.month, e]));
  const rows = s.activity_monthly && s.activity_monthly.length
    ? s.activity_monthly.map((a) => ({ ...a }))
    : (s.commits_monthly || []).map((c) => {
        const e = effBy.get(c.month);
        return { month: c.month, commits: c.commits, ai_tokens: e ? e.tokens : null };
      });
  rows.forEach((r) => {
    // Per-month human_hours from activity_monthly first, else effort_monthly.
    if (r.hours == null && r.human_hours != null) r.hours = r.human_hours;
    if (r.hours == null) {
      const e = effBy.get(r.month);
      r.hours = e && e.hours != null ? e.hours : null;
    }
  });
  return rows.sort((a, b) => (a.month < b.month ? -1 : 1));
}

/** Graph metrics, in switcher order. `modeled` drives the "est" chip. */
export function graphMetrics(s) {
  const tokens = countByLabel(s, "tokens_consumed");
  const tokensModeled = tokens
    ? (tokens.capture_live || tokens.capture) === "modeled"
    : (s.effort_monthly || {}).capture === "modeled";
  const hrs = countByLabel(s, "human_hours");
  const hoursModeled = hrs ? hrs.capture === "modeled" : true;
  return [
    { key: "commits", label: "commits", get: (m) => m.commits },
    { key: "lines", label: "lines", get: (m) => m.lines_added, read: (m) =>
        m.lines_added == null ? "—" : "+" + fmt(m.lines_added) + (m.lines_removed != null ? " / −" + fmt(m.lines_removed) : "") },
    { key: "prs", label: "PRs", get: (m) => m.prs_merged },
    { key: "meetings", label: "meetings", fields: ["meetings", "meeting_hours"], get: (m) => m.meetings, read: (m) =>
        m.meetings == null ? "—" : fmt(m.meetings) + (m.meeting_hours != null ? " · " + fmt(m.meeting_hours) + "h" : "") },
    { key: "tasks", label: "tasks", fields: ["tasks_done"], get: (m) => m.tasks_done },
    { key: "tokens", label: "tokens", fields: ["ai_tokens"], get: (m) => m.ai_tokens, modeled: tokensModeled },
    { key: "hours", label: "hours", get: (m) => m.hours, modeled: hoursModeled },
  ];
}

/** True when this metric's value for this month is an estimate. */
export function isEstimate(metric, row) {
  if (metric.modeled) return true;
  return !!(metric.fields && row && row._est && metric.fields.some((f) => row._est.includes(f)));
}

/** The State frame's header meta line. */
export function statsMeta(s) {
  if (s && s.source === "mock") return "mock data · dev only";
  return "nexus · live aggregates · counts only · stealth";
}

/** Placeholder while the live call is in flight (or failed at build time). */
export function statsSkeletonHTML() {
  const cell = '<div class="stats-cell stats-cell--skel"><span class="skel skel--label"></span><span class="skel skel--value"></span></div>';
  const group = (n) => '<div class="stats-group">' + cell.repeat(n) + "</div>";
  return (
    '<div class="stats-head" aria-hidden="true"><span class="skel skel--chip"></span><span class="skel skel--label skel--wide"></span></div>' +
    '<div class="stats-groups stats-groups--skel" aria-hidden="true">' + group(4) + group(5) + group(3) + group(3) + group(2) + "</div>" +
    '<p class="stats-foot" role="status">loading live stats …</p>'
  );
}

/** Shown when the live endpoint fails in the browser — never old numbers. */
export function statsUnavailableHTML() {
  return (
    '<div class="stats-down" role="status">' +
    '<span class="stats-down__dot" aria-hidden="true"></span>' +
    "<span>live stats unavailable</span>" +
    '<button class="pg__tab stats-retry" type="button">retry</button>' +
    "</div>"
  );
}

/* ─── the State frame markup (shared by build + client) ───────────── */

export const CELL_LABELS = {
  humans: "humans",
  engineers: "engineers",
  design_research: "design / research",
  agents: "agents",
  products: "products",
  repos: "repos",
  commits: "commits",
  lines_of_code: "lines of code",
  prs_merged: "PRs merged",
  deployments: "deployments",
  skills: "skills",
  capabilities: "capabilities",
  services: "services",
  meetings: "meetings",
  meeting_hours: "meeting hours",
  tasks_done: "tasks done",
  human_hours: "human hours",
  tokens_consumed: "tokens consumed",
};

// team · output · ledger · operations · effort
export const GROUPS = [
  ["humans", "engineers", "design_research", "agents"],
  ["products", "repos", "commits", "lines_of_code", "prs_merged", "deployments"],
  ["skills", "capabilities", "services"],
  ["meetings", "meeting_hours", "tasks_done"],
  ["human_hours", "tokens_consumed"],
];

function cellHTML(c) {
  const est = c.capture === "modeled";
  return (
    '<div class="stats-cell' + (est ? " stats-cell--est" : "") + '">' +
    '<span class="stats-cell__label">' + esc(CELL_LABELS[c.label] || c.label.replace(/_/g, " ")) + "</span>" +
    '<span class="stats-cell__value" data-value="' + Number(c.value) + '" data-est="' + (est ? 1 : 0) + '">' +
    (est ? "~" : "") + esc(fmt(c.value)) + "</span>" +
    (est ? '<span class="stats-chip stats-chip--est" title="' + esc(c.note || "modeled estimate, not a measurement") + '">est</span>' : "") +
    "</div>"
  );
}

function complianceHTML(label, aligned, total) {
  let dots = "";
  for (let i = 0; i < total; i++) dots += '<i class="stats-dot' + (i < aligned ? " stats-dot--on" : "") + '"></i>';
  return (
    '<div class="stats-comp__row"><span class="stats-comp__label">' + esc(label) + "</span>" +
    '<span class="stats-dots" aria-label="' + aligned + " of " + total + " services " + esc(label) + '-aligned">' + dots + "</span>" +
    '<span class="stats-comp__count">' + aligned + "/" + total + "</span></div>"
  );
}

export function statsHTML(s) {
  const byLabel = new Map((s.counts || []).map((c) => [c.label, c]));
  const placed = new Set(GROUPS.flat());
  const extra = (s.counts || []).filter((c) => !placed.has(c.label)).map((c) => c.label);
  const groups = extra.length ? [...GROUPS, extra] : GROUPS;

  const liveMark = s.generated_at || s.source === "mock"
    ? '<span class="stats-live" data-generated-at="' + esc(s.generated_at || "") + '">' +
      '<i class="stats-live__dot" aria-hidden="true"></i>' +
      (s.source === "mock" ? "mock data · dev only" : "live" + (s.generated_at ? " · updated " + esc(agoLabel(s.generated_at)) : "")) +
      "</span>"
    : "";

  let html =
    '<div class="stats-head">' + (s.as_of ? '<span class="stats-datechip">' + esc(monthLabel(s.as_of)) + "</span>" : "") +
    liveMark +
    '<span class="stats-window">' +
    (s.window ? esc(s.window.months + " months · " + monthLabel(s.window.start) + " – " + monthLabel(s.window.end)) : "") +
    "</span></div>";

  html += '<div class="stats-groups">';
  groups.forEach((labels) => {
    const cells = labels.filter((l) => byLabel.has(l)).map((l) => cellHTML(byLabel.get(l))).join("");
    if (cells) html += '<div class="stats-group">' + cells + "</div>";
  });
  html += "</div>";

  const comp = s.compliance;
  if (comp && comp.services_total) {
    html += '<div class="stats-comp">' +
      complianceHTML("FINRA", comp.services_finra_aligned, comp.services_total) +
      complianceHTML("HIPAA", comp.services_hipaa_aligned, comp.services_total) +
      "</div>";
  }

  html += '<p class="stats-foot">' +
    "live counts from git, PR, meeting and task evidence via the tracker · refreshed every ~15 min · “est” values are modeled and marked" +
    (s.history
      ? " · meetings, tasks and tokens include estimates for " + esc(monthLabel(s.history.start) + " – " + monthLabel(s.history.end)) +
        ", before tracking began (per-commit rates measured by Nexus × each month's real commits)"
      : "") +
    " · identities, products, and commercials do not render — by design" +
    "</p>";
  return html;
}

/* ─── browser: one shared, memoised load ──────────────────────────── */

let clientPromise = null;
/** Live stats, or null if the endpoint is unavailable. `refresh` refetches. */
let historyPromise = null;
export function loadStats({ refresh = false } = {}) {
  // The history file is fixed: fetch it once; if it fails, show live only.
  if (!historyPromise) historyPromise = fetchJson(HISTORY_PATH).catch(() => null);
  if (!clientPromise || refresh) clientPromise = historyPromise.then((h) => fetchLive(STATS_URL, h));
  return clientPromise;
}

/* ─── dev-only mock (PUBLIC_STATS_URL=mock) ───────────────────────────
   Lets the graph's full metric switcher be exercised before the tracker
   endpoint is reachable. Synthetic, deterministic, runs from 2024-09 to the
   current month, and is labelled "mock" on the page. Stripped from builds:
   import.meta.env.DEV is false there.                                   */
function devMock() {
  const now = new Date();
  const end = now.getFullYear() * 12 + now.getMonth();
  const start = 2024 * 12 + 8; // 2024-09
  const ym = (k) => Math.floor(k / 12) + "-" + String((k % 12) + 1).padStart(2, "0");
  const activity = [];
  for (let k = start; k <= end; k++) {
    const i = k - start;
    const commits = Math.round(40 + 30 * Math.sin(i / 2.2) + i * 9);
    activity.push({
      month: ym(k),
      commits,
      prs_merged: Math.round(commits / 6),
      lines_added: commits * 210,
      lines_removed: commits * 70,
      meetings: 4 + (i % 5) * 3,
      meeting_hours: 3 + (i % 5) * 2,
      tasks_done: Math.round(commits / 3) + 5,
      ai_tokens: commits * 900000,
    });
  }
  const sum = (f) => activity.reduce((t, a) => t + (a[f] || 0), 0);
  return {
    generated_by: "dev-mock",
    generated_at: new Date(Date.now() - 6 * 60000).toISOString(),
    as_of: ym(end),
    window: { start: ym(start), end: ym(end), months: end - start + 1 },
    counts: [
      { label: "humans", value: 12, capture: "measured" },
      { label: "engineers", value: 10, capture: "measured" },
      { label: "products", value: 25, capture: "measured" },
      { label: "repos", value: 18, capture: "measured" },
      { label: "commits", value: sum("commits"), capture: "measured" },
      { label: "lines_of_code", value: sum("lines_added") - sum("lines_removed"), capture: "measured" },
      { label: "prs_merged", value: sum("prs_merged"), capture: "measured" },
      { label: "deployments", value: 212, capture: "measured" },
      { label: "skills", value: 3710, capture: "modeled" },
      { label: "capabilities", value: 194, capture: "measured" },
      { label: "services", value: 47, capture: "measured" },
      { label: "meetings", value: sum("meetings"), capture: "measured" },
      { label: "meeting_hours", value: sum("meeting_hours"), capture: "measured" },
      { label: "tasks_done", value: sum("tasks_done"), capture: "measured" },
      { label: "human_hours", value: sum("commits") * 4, capture: "modeled" },
      { label: "tokens_consumed", value: sum("ai_tokens"), capture: "modeled" },
    ],
    effort_monthly: { capture: "modeled", series: activity.map((a) => ({ month: a.month, hours: a.commits * 4, tokens: a.ai_tokens })) },
    activity_monthly: activity,
  };
}
