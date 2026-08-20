import type { MetadataRoute } from "next";

function baseUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) return new URL("/", url);
    } catch { /* Use local fallback. */ }
  }
  // Never infer VERCEL_URL because it may expose a branch-preview hostname.
  return new URL("http://localhost:3000/");
}

export default function sitemap(): MetadataRoute.Sitemap {
  const base = baseUrl();
  return [
    { url: new URL("/", base).toString(), changeFrequency: "weekly", priority: 1 },
    { url: new URL("/methodology", base).toString(), changeFrequency: "monthly", priority: 0.7 },
  ];
}
