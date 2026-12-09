/**
 * Student achievement photos for the homepage.
 *
 * Order: featured poster first, then result banners, then individual student photos.
 */
export type Achievement = {
  image: string;
  /** Main line, e.g. the student's name or result */
  title: string;
  /** Second line, e.g. exam, score and school */
  subtitle?: string;
  /** Small label on the photo, e.g. "SSC 2026" */
  tag?: string;
  /** true for designed posters/banners that already contain text */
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
    image: "/images/achievements/banner-admission-25-26.webp",
    title: "25–26 Admission Top Rank Holders",
    subtitle: "CU 4th, 5th, 20th · DU, Medical, RUET, KUET & CUET",
    tag: "Admission 25–26",
    poster: true,
    alt: "Result banner of Shamim's English 25-26 Admission Batch top rank holders including CU 4th, 5th, 20th, DU, Medical, RUET, KUET and CUET",
  },
  {
    image: "/images/achievements/banner-hsc-2026.webp",
    title: "HSC 2026 Chittagong Board Toppers",
    subtitle: "Board Rank 10, 61, 73, 118, 134, 155 & GPA 5",
    tag: "HSC 2026",
    poster: true,
    alt: "Result banner of Shamim's English HSC 2026 Chittagong Board toppers including Board Ranks 10, 61, 73, 118, 134, 155 and GPA 5 achievers",
  },
  {
    image: "/images/achievements/achievement-6.webp",
    title: "Bijoyee",
    subtitle: "Chittagong College · Board Rank 73, HSC 2026",
    tag: "Board Rank 73",
    alt: "Shamim Sir congratulating Bijoyee from Chittagong College on achieving Board Rank 73 in HSC 2026",
  },
  {
    image: "/images/achievements/achievement-7.webp",
    title: "Shorovi",
    subtitle: "Mohsin College · GPA 5, HSC 2026",
    tag: "GPA 5",
    alt: "Shamim Sir presenting a flower bouquet to Shorovi from Mohsin College for achieving GPA 5 in HSC 2026",
  },
  {
    image: "/images/achievements/achievement-8.webp",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English · HSC & Admission",
    tag: "Top Result",
    alt: "Shamim Sir congratulating a high-achieving male student with a Shamim's English award kit",
  },
  {
    image: "/images/achievements/achievement-9.webp",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English · HSC & Admission",
    tag: "Top Result",
    alt: "Shamim Sir presenting a flower bouquet to a female achiever at Shamim's English",
  },
  {
    image: "/images/achievements/achievement-10.webp",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English · HSC & Admission",
    tag: "Top Result",
    alt: "Shamim Sir presenting a flower bouquet to a smiling female achiever at Shamim's English",
  },
  {
    image: "/images/achievements/achievement-11.webp",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English · HSC & Admission",
    tag: "Top Result",
    alt: "Shamim Sir congratulating a male achiever with a Shamim's English award kit",
  },
  {
    image: "/images/achievements/achievement-2.jpg",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English",
    tag: "Top Result",
    alt: "Shamim Sir presenting a bouquet of red roses to a top-result student at the Shamim's English centre",
  },
  {
    image: "/images/achievements/achievement-3.jpg",
    title: "Celebrating our achiever",
    subtitle: "Shamim's English",
    tag: "Top Result",
    alt: "Shamim Sir congratulating a high-achieving student with a bouquet of flowers",
  },
  {
    image: "/images/achievements/achievement-4.jpg",
    title: "Student of the Year",
    subtitle: "Shamim's English Annual Award",
    tag: "Award",
    alt: "Shamim Sir handing the Student of the Year trophy to a male student at the Shamim's English annual award",
  },
  {
    image: "/images/achievements/achievement-5.jpg",
    title: "Student of the Year",
    subtitle: "Shamim's English Annual Award",
    tag: "Award",
    alt: "Shamim Sir handing the Student of the Year trophy to a female student at the Shamim's English annual award",
  },
];
