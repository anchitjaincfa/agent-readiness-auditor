import type { MetadataRoute } from "next";
import { absolutePublicUrl } from "./fixtures/public-base";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/fixtures/cart"] },
    sitemap: absolutePublicUrl("/sitemap.xml"),
  };
}
