# savv.pro.

Astro, static output. Four pages and a chatbot. No server runtime.

This repo is the public source of [savv.pro](https://savv.pro) — the
intelligence-backbone-for-the-agentic-era SavvPro is building. The site is
intentionally minimal: the agent is the front door, the doctrines are the
publication layer, the join page is the contributor pathway.

---

## What's in this repo

```
.
├── astro.config.mjs        ← site URL, .html output (URLs unchanged from the plain-HTML site)
├── package.json
│
├── src/
│   ├── pages/              ← one file per URL
│   │   ├── index.astro     ← /            home (the agent IS the page)
│   │   ├── join.astro      ← /join.html   contributor pathway
│   │   ├── privacy.astro   ← /privacy.html
│   │   ├── terms.astro     ← /terms.html
│   │   ├── business-profile.astro ← /business-profile.html (noindex verification page)
│   │   ├── 404.astro       ← /404.html (noindex)
│   │   └── sitemap.xml.ts  ← /sitemap.xml, generated at build
│   ├── layouts/Base.astro  ← <head>: title, description, robots, canonical, OG/Twitter,
│   │                         JSON-LD @graph, self-hosted fonts; header, breadcrumbs, footer
│   ├── lib/seo.ts          ← site facts + schema.org builders (Organization, WebSite, …)
│   ├── components/         ← Header, Footer, Breadcrumbs
│   ├── styles/             ← tokens.css, style.css, model.css
│   └── scripts/            ← vanilla JS, bundled by Astro
│       ├── config.js       ← BaseEcho creds (committed; publishable token)
│       ├── app.js          ← chatbot, ⌘K palette, mobile menu, etc. (every page)
│       ├── model.js        ← world-model index rail (home)
│       ├── stats-data.js   ← live stats from the Nexus tracker (build + browser)
│       └── stats.js        ← State frame + interactive activity graph (home)
│
├── public/                 ← copied to the site root as-is
│   ├── favicon.svg, og.png, og.svg
│   ├── llms.txt            ← machine-readable org context for AI agents
│   ├── robots.txt          ← explicit AI crawler invitation
│   ├── site.webmanifest, apple-touch-icon.png
│   ├── agent-context.json  ← canonical single-fetch agent context
│   └── data/               ← org-state, world-model.public JSON
│                             (stats.public.json is no longer read by the homepage)
│
├── library/                ← the publication layer (doctrines as markdown);
│                             served at /library/<slug>.md by src/pages/library/[slug].md.ts
│
└── tools/build-stats.mjs   ← legacy: emitted the old static stats file (unused by the homepage)
```

---

## Run locally

Requires Node 22+.

```
npm install
npm run dev        # http://localhost:4321
npm run build      # type-check + static build into dist/
npm run preview    # serve dist/ locally
```

---

## Wiring the BaseEcho agent

The chatbot reads three globals that [`src/scripts/config.js`](./src/scripts/config.js)
sets before `app.js` boots:

```js
window.SAVVPRO_API_URL    = "https://...";
window.SAVVPRO_CHATBOT_ID = "...";
window.SAVVPRO_API_TOKEN  = "base_echo_...";
```

**The defaults are committed to the repo.** BaseEcho's API token is a
**publishable token** — security comes from the backend's domain-allowlist on
the token, not from keeping the token secret. This is the same security model
used by Stripe publishable keys (`pk_live_*`), Google Maps API keys, etc.

Before deploying: make sure your production domain (e.g. `savv.pro`) and any
dev origins (e.g. `localhost:4321`) are whitelisted on this API token in the
BaseEcho dashboard. That is where the actual security lives.

To override per environment without editing the file, set
`PUBLIC_SAVVPRO_API_URL`, `PUBLIC_SAVVPRO_CHATBOT_ID` and
`PUBLIC_SAVVPRO_API_TOKEN` in a gitignored `.env.local` (or in your host's
build settings).

The agent falls back to a polite placeholder reply when any value is empty, so
the site works without any credentials.

## SEO

- Every page sets a unique `title` (~50–60 chars) and `description`
  (~140–160 chars) through `Base.astro`; canonical, OG and Twitter tags,
  and a JSON-LD `@graph` (Organization, WebSite, WebPage, BreadcrumbList)
  follow from those props. Inner pages pass `crumbs` for visible breadcrumbs.
- `/sitemap.xml` is generated at build. `lastmod` comes from git and is
  omitted when the clone is shallow; deploy with full history (e.g.
  `fetch-depth: 0`) to keep it. Add new pages to `src/pages/sitemap.xml.ts`.
- Fonts are self-hosted by Astro's Fonts API (`fonts` in `astro.config.mjs`).
- One `<h1>` per page; section labels are `<h2>`.

## Live stats

The homepage State frame, activity graph and the terminal's `stats` command
read only live data from the Nexus tracker:
`https://nexus.savv.pro/api/v1/public/stats` (override with `PUBLIC_STATS_URL`).
Aggregates only — no names, repos, products, client identities or money.

- **Build time:** the endpoint is fetched and its numbers rendered into the HTML
  for crawlers; if it is unreachable the HTML carries a skeleton.
- **Browser:** refetched on load and every 5 minutes; series run through the
  current month. If the call fails the page shows "live stats unavailable ·
  retry" — never cached or static numbers.
- **Before tracking began:** `public/data/pre-nexus-history.json` holds fixed
  estimates (Oct 2025 – Oct 2026) for meetings, meeting hours, tasks done and
  AI tokens, calculated once from per-commit rates Nexus measured × each
  month's real commits. It is merged under the live data (graph months,
  count totals, progression) and always marked "est". Never regenerate it;
  live months and all Git-based numbers come only from the tracker.
- **Local dev without the tracker:** `PUBLIC_STATS_URL=mock` in
  `.env.development.local` renders a clearly labelled synthetic dataset
  (dev server only; stripped from builds).

---

## Updating organisational state

The ticker, the home page data line, and the `/data/org-state.json` endpoint
all read from a single file: `public/data/org-state.json`. When a capability matures,
a doctrine ships, or any other tracked metric changes, edit that file and
commit. The change appears everywhere on the next deploy.

This is doctrine-consistent: see *The World Model Imperative* in
[`library/world-model-imperative.md`](./library/world-model-imperative.md).

---

## Library structure

Each doctrine is a self-contained markdown document at `library/<slug>.md`,
served on-origin as `/library/<slug>.md`.

The site does not render them — the link from the nav goes directly to GitHub,
which renders the markdown. The intent is twofold: GitHub is itself a developer
signal layer, and the published documents live as plain text under version
control rather than as a CMS export.

Doctrines are versioned. Substantive revisions bump the version number and add
a changelog line at the bottom of the file. Typo fixes do not.

---

## Deploy

This is a static site: build command `npm run build`, output directory `dist/`.

- **Cloudflare Pages / Netlify / Vercel**: connect the repo, set the build
  command and output directory above
- **GitHub Pages**: build in a GitHub Action (`withastro/action`) and deploy `dist/`
- **Anywhere serving static files**: run `npm run build` and copy `dist/`

There is no Node runtime, no edge function, no serverless layer required.

---

## Brand vocabulary

The site uses these terms precisely. They are not interchangeable.

- **Capability** — a formally defined, repeatable, measured production process
- **Contributor** — a person who works at SavvPro (not "employee")
- **World Model** — the explicit organisational intelligence layer
- **Doctrine** — a published operating-principle document (not a blog post)
- **Agentic era** — the period in which AI agents are the primary operational tier

---

## License

Source code: MIT
Library documents (under `library/`): Creative Commons Attribution 4.0

---

*Built without a management layer · savv.pro*
