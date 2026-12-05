/*
 * Site-wide SEO facts and schema.org builders, shared by Base.astro and pages.
 *
 * Structured data is emitted as one JSON-LD @graph per page with stable @ids,
 * so Organization / WebSite are declared once and referenced, not repeated.
 * Types used are the ones Google still documents for this kind of site
 * (Organization, WebSite, WebPage, BreadcrumbList). No FAQ/HowTo (retired
 * rich results) and no SearchAction (the sitelinks search box is retired).
 */

export const SITE = {
  url: "https://savv.pro",
  name: "SavvPro",
  tagline: "Intelligence backbone for the agentic era.",
  locale: "en_US",
  twitter: "@savvpro",
  themeColor: "#f4eddb", // --paper
  ogImage: "/og.png",
  ogImageAlt: "SavvPro — intelligence backbone for the agentic era",
  logo: "/apple-touch-icon.png", // 180×180 PNG (Google: ≥112×112)
  sameAs: ["https://github.com/savvpro", "https://x.com/savvpro"],
} as const;

export interface Crumb {
  name: string;
  path: string;
}

const abs = (path: string) => new URL(path, SITE.url).href;
export const ORG_ID = `${SITE.url}/#organization`;
export const WEBSITE_ID = `${SITE.url}/#website`;

export function organizationNode() {
  return {
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE.name,
    url: SITE.url + "/",
    logo: { "@type": "ImageObject", url: abs(SITE.logo), width: 180, height: 180 },
    description: "AI-native technology organization. Intelligence backbone for the agentic era.",
    slogan: SITE.tagline,
    foundingDate: "2026",
    email: "privacy@savv.pro",
    knowsAbout: [
      "AI-native capabilities",
      "Agentic systems",
      "Voice agents",
      "Conversational AI",
      "Organizational intelligence",
      "World Model architecture",
      "Capability-driven operating models",
      "Partner ecosystem design",
    ],
    publishingPrinciples: "https://github.com/savvpro/savv.pro/tree/main/library",
    sameAs: [...SITE.sameAs],
    subjectOf: [
      {
        "@type": "DataFeed",
        name: "SavvPro Agent Context",
        url: abs("/agent-context.json"),
        encodingFormat: "application/json",
      },
      {
        "@type": "Dataset",
        name: "SavvPro World Model (public, redacted)",
        description:
          "A public render of SavvPro's own world model, passed through its three-tier boundary filter. Structure and provenance are visible; identity is hashed; commercials are never rendered.",
        url: abs("/data/world-model.public.json"),
        encodingFormat: "application/json",
      },
    ],
  };
}

export function websiteNode() {
  return {
    "@type": "WebSite",
    "@id": WEBSITE_ID,
    url: SITE.url + "/",
    name: SITE.name,
    description: SITE.tagline,
    inLanguage: "en",
    publisher: { "@id": ORG_ID },
  };
}

export function webPageNode(opts: {
  path: string;
  title: string;
  description: string;
  type?: string;
  crumbs?: Crumb[];
}) {
  const url = abs(opts.path);
  return {
    "@type": opts.type ?? "WebPage",
    "@id": `${url}#webpage`,
    url,
    name: opts.title,
    description: opts.description,
    inLanguage: "en",
    isPartOf: { "@id": WEBSITE_ID },
    about: { "@id": ORG_ID },
    primaryImageOfPage: { "@type": "ImageObject", url: abs(SITE.ogImage), width: 1200, height: 630 },
    ...(opts.crumbs?.length ? { breadcrumb: { "@id": `${url}#breadcrumb` } } : {}),
  };
}

export function breadcrumbNode(path: string, crumbs: Crumb[]) {
  return {
    "@type": "BreadcrumbList",
    "@id": `${abs(path)}#breadcrumb`,
    itemListElement: crumbs.map((c, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: c.name,
      item: abs(c.path),
    })),
  };
}
