// @ts-check
import { defineConfig, fontProviders } from "astro/config";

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
  // Fonts are downloaded at build time and self-hosted (no request to Google
  // at runtime), with metric-matched fallbacks to keep CLS near zero. Same
  // families, weights and styles the site used from Google Fonts before.
  fonts: [
    {
      provider: fontProviders.google(),
      name: "IBM Plex Mono",
      cssVariable: "--font-plex-mono",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["SF Mono", "Courier New", "monospace"],
    },
    {
      provider: fontProviders.google(),
      name: "IBM Plex Sans",
      cssVariable: "--font-plex-sans",
      weights: [400, 500, 600, 700],
      styles: ["normal"],
      subsets: ["latin"],
      fallbacks: ["system-ui", "-apple-system", "sans-serif"],
    },
    {
      provider: fontProviders.google(),
      name: "EB Garamond",
      cssVariable: "--font-eb-garamond",
      weights: [400, 500, 600],
      styles: ["normal", "italic"],
      subsets: ["latin"],
      fallbacks: ["Times New Roman", "Georgia", "serif"],
    },
  ],
});
