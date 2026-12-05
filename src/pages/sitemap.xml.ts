import type { APIRoute } from "astro";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

/*
 * /sitemap.xml, generated at build time.
 *
 * Google reads <loc> and <lastmod> only (changefreq/priority are ignored), and
 * uses lastmod only when it is consistently accurate. So lastmod is the date
 * of the last git commit that touched the page's source — and it is omitted
 * entirely when git history is shallow or missing (e.g. a depth-1 CI clone),
 * because a wrong date is worse than none.
 *
 * business-profile.html is intentionally absent (noindex verification page).
 * The machine-readable surfaces stay listed so AI crawlers find them.
 */
const SITE = "https://savv.pro";
const ROOT = process.cwd();

const ENTRIES: { loc: string; sources: string[] }[] = [
  { loc: "/", sources: ["src/pages/index.astro", "public/data/world-model.public.json"] },
  { loc: "/join.html", sources: ["src/pages/join.astro"] },
  { loc: "/privacy.html", sources: ["src/pages/privacy.astro"] },
  { loc: "/terms.html", sources: ["src/pages/terms.astro"] },
  { loc: "/llms.txt", sources: ["public/llms.txt"] },
  { loc: "/agent-context.json", sources: ["public/agent-context.json"] },
  { loc: "/data/org-state.json", sources: ["public/data/org-state.json"] },
  { loc: "/data/world-model.public.json", sources: ["public/data/world-model.public.json"] },
  ...fs
    .readdirSync(path.join(ROOT, "library"))
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort()
    .map((f) => ({ loc: `/library/${f}`, sources: [`library/${f}`] })),
];

function git(args: string[]): string | null {
  try {
    return execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

const historyIsComplete = git(["rev-parse", "--is-shallow-repository"]) === "false";

function lastmod(sources: string[]): string | null {
  if (!historyIsComplete) return null;
  const dates = sources
    .map((src) => git(["log", "-1", "--format=%cs", "--", src]))
    .filter((d): d is string => !!d);
  return dates.length ? dates.sort().at(-1)! : null;
}

export const GET: APIRoute = () => {
  const urls = ENTRIES.map(({ loc, sources }) => {
    const mod = lastmod(sources);
    return `  <url>\n    <loc>${SITE}${loc}</loc>\n${mod ? `    <lastmod>${mod}</lastmod>\n` : ""}  </url>`;
  }).join("\n");
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8" } });
};
