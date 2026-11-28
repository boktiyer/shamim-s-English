import type { MetadataRoute } from "next";
import { siteConfig } from "@/lib/site-config";
import { getPublishedCourses } from "@/lib/catalog";
import { getPublishedBooks } from "@/lib/books";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteConfig.url;
  const [courses, books] = await Promise.all([getPublishedCourses(), getPublishedBooks()]);
  return [
    { url: base, changeFrequency: "weekly", priority: 1 },
    ...courses.map((c) => ({ url: `${base}/enroll/${c.slug}`, changeFrequency: "weekly" as const, priority: 0.8 })),
    ...books.map((b) => ({ url: `${base}/books/${b.slug}`, changeFrequency: "monthly" as const, priority: 0.7 })),
    { url: `${base}/exam/demo`, changeFrequency: "weekly", priority: 0.7 },
    { url: `${base}/register`, changeFrequency: "monthly", priority: 0.6 },
    { url: `${base}/login`, changeFrequency: "yearly", priority: 0.3 },
  ];
}
