import type { MetadataRoute } from "next";

function baseUrl() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if ((url.protocol === "https:" || url.protocol === "http:") && !url.username && !url.password) {
        return new URL("/", url).toString();
      }
    } catch { /* Use local fallback. */ }
  }
  // Never infer VERCEL_URL because it may expose a branch-preview hostname.
  return "http://localhost:3000/";
}

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/fixtures/cart"] },
    sitemap: new URL("/sitemap.xml", baseUrl()).toString(),
  };
}
