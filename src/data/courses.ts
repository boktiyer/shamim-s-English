import type { CatalogCourse } from "@/lib/catalog";
/**
 * Sample courses: shown until a course is published in the Admin Panel.
 * Also the starting student number / lesson count for a published course
 * with the same slug. Read through getDisplayCourses() in src/lib/courses.ts.
 * Ratings are only shown when site-config has a rating source.
 */

export type CourseCategoryId = "hsc-1st" | "hsc-2nd" | "admission";

export type CourseCategory = {
  id: CourseCategoryId;
  title: string;
  banglaTitle: string;
  description: string;
  /** Tailwind classes for the category's accent color */
  tone: string;
};

export type Course = {
  id: string;
  title: string;
  category: CourseCategoryId;
  lessons?: number;
  durationWeeks?: number;
  students?: number;
  rating?: number;
  price: number;
  /** Where "Enroll Now" goes. Database courses use /enroll/<slug>. */
  href?: string;
  originalPrice?: number;
  /** Put a real image in /public/images and set the path, e.g. "/images/course-1.jpg" */
  image?: string;
  tag?: "Bestseller" | "New" | "Live";
};

export const courseCategories: CourseCategory[] = [
  {
    id: "hsc-1st",
    title: "HSC 1st Year",
    banglaTitle: "এইচএসসি ১ম বর্ষ",
    description:
      "Build a strong foundation in grammar, reading and writing for English 1st & 2nd Paper.",
    tone: "bg-brand-blush/60 text-brand-deep dark:text-brand-blush",
  },
  {
    id: "hsc-2nd",
    title: "HSC 2nd Year",
    banglaTitle: "এইচএসসি ২য় বর্ষ",
    description:
      "Complete syllabus revision, board question solving and model tests for GPA 5.",
    tone: "bg-primary/10 text-primary",
  },
  {
    id: "admission",
    title: "Admission Batch",
    banglaTitle: "ভর্তি প্রস্তুতি",
    description:
      "Targeted English preparation for DU, CU, RU, JU, GST and medical admission tests.",
    tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  },
];

export const courses: Course[] = [
  {
    id: "hsc-2028-regular-batch",
    title: "HSC 2028 Regular Batch: English Preparation",
    category: "hsc-1st",
    lessons: 48,
    durationWeeks: 36,
    students: 200,
    rating: 4.9,
    price: 8000,
    originalPrice: 10000,
    // Add the poster as public/images/courses/hsc-2028-regular-batch.jpg, then uncomment:
    // image: "/images/courses/hsc-2028-regular-batch.jpg",
    tag: "Bestseller",
  },
  {
    id: "hsc-2027-regular-batch",
    title: "HSC 2027 Regular Batch: English Preparation",
    category: "hsc-2nd",
    lessons: 48,
    durationWeeks: 36,
    students: 200,
    rating: 4.9,
    price: 8000,
    originalPrice: 10000,
    tag: "Bestseller",
  },
  {
    id: "hsc2-full-revision",
    title: "HSC Final Revision Batch",
    category: "hsc-2nd",
    lessons: 60,
    durationWeeks: 14,
    students: 300,
    rating: 4.9,
    price: 4000,
    originalPrice: 5000,
    tag: "Live",
  },
  {
    id: "admission-varsity-english",
    title: "Medical & Varsity Admission English",
    category: "admission",
    lessons: 55,
    durationWeeks: 14,
    students: 200,
    rating: 4.9,
    price: 5500,
    originalPrice: 7000,
    tag: "Bestseller",
  },
];

/** Turns a published database course into the shape the course cards use. */
export function catalogToCourse(c: CatalogCourse): Course {
  return {
    id: c.id,
    title: c.title,
    category: (c.category === "hsc_1st" ? "hsc-1st" : c.category === "hsc_2nd" ? "hsc-2nd" : "admission") as CourseCategoryId,
    durationWeeks: c.duration_weeks ?? undefined,
    price: Number(c.price),
    originalPrice: c.original_price ? Number(c.original_price) : undefined,
    image: c.thumbnail_url ?? undefined,
    tag: c.is_featured ? "Bestseller" : undefined,
    href: `/enroll/${c.slug}`,
  };
}

export function getCategory(id: CourseCategoryId) {
  return courseCategories.find((c) => c.id === id)!;
}

