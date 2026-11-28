/**
 * Business settings (name, contact, social, payments, stats) live in
 * src/lib/site-config.ts. This file re-exports them and holds the menus.
 */
export { siteConfig } from "@/lib/site-config";

export type NavItem = {
  title: string;
  href: string;
};

/** Links shown in the header (desktop + mobile menu). */
export const mainNav: NavItem[] = [
  { title: "Home", href: "/" },
  { title: "Courses", href: "/#courses" },
  { title: "Books", href: "/#books" },
  { title: "About Teacher", href: "/#about" },
  { title: "Contact", href: "/#contact" },
];

export const authNav = {
  login: { title: "Login", href: "/login" },
  register: { title: "Register", href: "/register" },
} as const;

/** Grouped links shown in the footer. */
export const footerNav: { title: string; items: NavItem[] }[] = [
  {
    title: "Courses",
    items: [
      { title: "HSC 1st Year", href: "/#courses" },
      { title: "HSC 2nd Year", href: "/#courses" },
      { title: "Admission Batch", href: "/#courses" },
      { title: "Books", href: "/#books" },
    ],
  },
  {
    title: "Quick Links",
    items: [
      { title: "About Teacher", href: "/#about" },
      { title: "Student Achievements", href: "/#achievements" },
      { title: "Success Stories", href: "/#stories" },
      { title: "How to Enroll", href: "/#enroll" },
      { title: "FAQ", href: "/#faq" },
      { title: "Location", href: "/#location" },
      { title: "Login", href: "/login" },
    ],
  },
];
