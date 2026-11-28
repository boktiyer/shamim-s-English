/**
 * Student achievement photos for the homepage.
 *
 * To add a photo:
 *  1. Put the image in public/images/achievements/ (JPG, under ~500 KB is best)
 *  2. Add an entry below. The first entry is shown large (featured).
 */
export type Achievement = {
  image: string;
  /** Main line, e.g. the student's name or result */
  title: string;
  /** Second line, e.g. exam, score and school */
  subtitle?: string;
  /** Small label on the photo, e.g. "SSC 2026" */
  tag?: string;
  /** true for designed posters that already contain text (hides the caption overlay) */
  poster?: boolean;
  /** Screen-reader/SEO description of the photo: who, what result, which year. */
  alt: string;
};

export const achievements: Achievement[] = [
  {
    image: "/images/achievements/achievement-1.jpg",
    title: "Millat — 1st in Moheshkhali Upazila",
    subtitle: "SSC 2026 · 1242 out of 1300 · Moheshkhali Island High School",
    tag: "SSC 2026",
    poster: true,
    alt: "Millat, Shamim's English student, 1st in Moheshkhali Upazila in SSC 2026 with 1242 out of 1300 marks, Moheshkhali Island High School",
  },
  {
    image: "/images/achievements/achievement-2.jpg",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English",
    tag: "Top Result",
    // TODO(confirm): student name, result and year
    alt: "Shamim Sir presenting a bouquet of red roses to a top-result student at the Shamim's English centre",
  },
  {
    image: "/images/achievements/achievement-3.jpg",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English",
    tag: "Top Result",
    // TODO(confirm): student name, result and year
    alt: "Shamim Sir congratulating a high-achieving student with a bouquet of flowers",
  },
  {
    image: "/images/achievements/achievement-4.jpg",
    title: "Student of the Year",
    subtitle: "Shamim's English Annual Award",
    tag: "Award",
    // TODO(confirm): student name, result and year
    alt: "Shamim Sir handing the Student of the Year trophy to a male student at the Shamim's English annual award",
  },
  {
    image: "/images/achievements/achievement-5.jpg",
    title: "Student of the Year",
    subtitle: "Shamim's English Annual Award",
    tag: "Award",
    // TODO(confirm): student name, result and year
    alt: "Shamim Sir handing the Student of the Year trophy to a female student at the Shamim's English annual award",
  },
];
