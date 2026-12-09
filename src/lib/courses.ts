import { getPublishedCourses, getStudentStats } from "@/lib/catalog";
import { catalogToCourse, courses as sampleCourses, type Course } from "@/data/courses";
import { displayStudentCount, siteConfig } from "@/lib/site-config";
import { getSiteConfig } from "@/lib/site-settings";

/**
 * THE list of courses the public site shows (cards, categories, JSON-LD).
 * Published courses from the Admin Panel; until one is published, the
 * sample courses in src/data/courses.ts. Student numbers = the course's
 * starting number (matched by slug) + its active enrollments.
 */
export async function getDisplayCourses(): Promise<{ courses: Course[]; totalStudents: number | null }> {
  const [catalog, stats, cfg] = await Promise.all([getPublishedCourses(), getStudentStats(), getSiteConfig()]);
  const showRating = !!cfg.links.displayRating;
  const base = new Map(sampleCourses.map((c) => [c.id, c]));
  const withStudents = (c: Course, slug: string): Course => ({
    ...c,
    rating: showRating ? c.rating : undefined,
    students: (base.get(slug)?.students ?? 0) + (stats.bySlug[slug] ?? 0) || undefined,
  });
  const courses = catalog.length
    ? catalog.map((c) => withStudents({ ...catalogToCourse(c), lessons: base.get(c.slug)?.lessons }, c.slug))
    : sampleCourses.map((c) => withStudents(c, c.id));
  return { courses, totalStudents: displayStudentCount(stats.total, cfg.stats.studentBase) };
}

/** schema.org Course list for the homepage. */
export function coursesJsonLd(courses: Course[]) {
  return {
    "@context": "https://schema.org",
    "@graph": courses.map((c) => ({
      "@type": "Course",
      name: c.title,
      description: `${c.title} by ${siteConfig.teacherName} at ${siteConfig.name}, Chawkbazar, Chattogram.`,
      url: `${siteConfig.url}${c.href ?? "/#courses"}`,
      ...(c.image ? { image: c.image.startsWith("http") ? c.image : `${siteConfig.url}${c.image}` } : {}),
      inLanguage: ["bn", "en"],
      provider: { "@type": "EducationalOrganization", name: siteConfig.name, sameAs: siteConfig.url },
      offers: {
        "@type": "Offer",
        price: c.price,
        priceCurrency: "BDT",
        category: "Paid",
        availability: "https://schema.org/InStock",
      },
      hasCourseInstance: {
        "@type": "CourseInstance",
        courseMode: "Blended",
        ...(c.durationWeeks ? { courseWorkload: `P${c.durationWeeks}W` } : {}),
      },
    })),
  };
}
