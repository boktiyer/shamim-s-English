/** Books by Shamim Sir shown on the homepage. */

export type Book = {
  id: string;
  title: string;
  subtitle: string;
  pages?: number;
  /** Leave empty when the book is free for students */
  price?: number;
  originalPrice?: number;
  /** true = shown as "Free for Students" instead of a price */
  free?: boolean;
  /** Cover image path, e.g. "/images/books/grammar.jpg". Leave empty for a generated cover. */
  cover?: string;
  /** Tailwind gradient classes used for the generated cover */
  coverTone: string;
  /** Details page link (books from the database) */
  href?: string;
};

const tones = ["from-brand-crimson to-brand-deep", "from-purple-700 to-violet-900", "from-emerald-700 to-teal-900", "from-rose-700 to-red-900"];

/** Turns a published database book into the homepage card shape. */
export function catalogToBook(
  b: { slug: string; title: string; subtitle: string | null; pages: number | null; price: number; original_price: number | null; cover: string | null },
  i: number
): Book {
  const price = Number(b.price);
  return {
    id: b.slug,
    title: b.title,
    subtitle: b.subtitle ?? "",
    pages: b.pages ?? undefined,
    price,
    originalPrice: b.original_price ? Number(b.original_price) : undefined,
    free: price === 0,
    cover: b.cover ?? undefined,
    coverTone: tones[i % tones.length],
    href: `/books/${b.slug}`,
  };
}

export const books: Book[] = [
  {
    id: "secret-weapon",
    title: "Secret Weapon",
    subtitle: "English Mastery for University Admission",
    price: 499,
    originalPrice: 550,
    cover: "/images/books/secret-weapon.jpg",
    coverTone: "from-brand-crimson to-brand-deep",
  },
  {
    id: "mastery",
    title: "Mastery",
    subtitle: "A Complete Practice & Concept Guide · HSC & Admission",
    price: 449,
    originalPrice: 500,
    cover: "/images/books/mastery.webp",
    coverTone: "from-slate-900 to-blue-950",
  },
  {
    id: "practice-companion",
    title: "Practice Companion",
    subtitle: "100% Written Exam Preparation · HSC & Admission",
    price: 399,
    originalPrice: 450,
    cover: "/images/books/practice-companion.webp",
    coverTone: "from-emerald-700 to-green-900",
  },
];
