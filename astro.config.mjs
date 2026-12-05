// @ts-check
import { defineConfig } from "astro/config";

// https://docs.astro.build/en/reference/configuration-reference/
export default defineConfig({
  site: "https://savv.pro",
  // Emit join.html / privacy.html / terms.html (not join/index.html) so every
  // URL the plain-HTML site published keeps working unchanged — no redirects,
  // no lost link equity.
  build: { format: "file" },
  trailingSlash: "never",
  // Keep authored whitespace. Compression drops the line break between text
  // and an inline tag, gluing words together ("feels off, tell us" renders
  // as "feels off,tell us"), so it stays off.
  compressHTML: false,
});
