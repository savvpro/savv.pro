import type { APIRoute, GetStaticPaths } from "astro";
import fs from "node:fs";
import path from "node:path";

/*
 * Serves the doctrines on-origin as plain markdown: /library/<slug>.md.
 *
 * The source files stay in /library at the repo root (not public/) because the
 * site, agent-context.json and the JSON-LD all link to them on GitHub at
 * github.com/savvpro/savv.pro/tree/main/library — moving them would 404 every
 * one of those links.
 */
const LIBRARY_DIR = path.resolve(process.cwd(), "library");

export const getStaticPaths = (() =>
  fs
    .readdirSync(LIBRARY_DIR)
    .filter((file) => file.endsWith(".md"))
    .map((file) => ({ params: { slug: file.slice(0, -3) } }))) satisfies GetStaticPaths;

export const GET: APIRoute = ({ params }) => {
  const body = fs.readFileSync(path.join(LIBRARY_DIR, `${params.slug}.md`), "utf8");
  return new Response(body, {
    headers: { "Content-Type": "text/markdown; charset=utf-8" },
  });
};
