import type { MetadataRoute } from "next";
import { absolutePublicUrl } from "./fixtures/public-base";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    { url: absolutePublicUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absolutePublicUrl("/methodology"), changeFrequency: "monthly", priority: 0.7 },
  ];
}
