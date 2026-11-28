import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/dashboard", "/payments", "/auth"] },
    sitemap: `${siteConfig.url}/sitemap.xml`,
  };
}
