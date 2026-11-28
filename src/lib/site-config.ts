/**
 * SINGLE SOURCE of business settings (contact, payments, social, stats).
 * Every component reads from here. Keep the shape flat and JSON-friendly:
 * a later admin panel will load/save this same object.
 *
 * Empty string ("") or null = the feature/line is hidden.
 */

export type PaymentMethod = {
  id: "bkash" | "nagad" | "rocket";
  name: string;
  number: string;
  accountType: "Personal" | "Agent" | "Merchant";
  instruction: string;
  /** Tailwind background class for the badge */
  color: string;
};

export type SiteConfig = {
  name: string;
  tagline: string;
  teacherName: string;
  description: string;
  /** Public site address (no trailing slash) */
  url: string;
  contact: {
    phone: string;
    email: string;
    /** Digits only with country code, e.g. "8801713620014". "" hides WhatsApp. */
    whatsappNumber: string;
    whatsappMessage: string;
    /** e.g. "https://m.me/yourpage". "" hides the Messenger link. */
    messengerUrl: string;
    hours: string;
    /** schema.org format, e.g. ["Sa-Th 15:00-21:00"]. Empty = not published. */
    openingHours: string[];
  };
  address: {
    full: string;
    street: string;
    locality: string;
    region: string;
    country: string;
    /** Google Maps embed (iframe src). "" = built from the address. */
    mapEmbedUrl: string;
  };
  payments: PaymentMethod[];
  social: Record<"facebook" | "facebookGroup" | "youtube" | "instagram" | "telegram", string>;
  stats: {
    /** Students before online enrollment; shown when live counts are 0/unavailable. 0 hides the number. */
    studentBase: number;
    yearsTeaching: number;
    /** Students with GPA 5 in English. 0 hides the badge. */
    gpa5Count: number;
    /** Rating is hidden unless BOTH value and source are set. */
    rating: { value: number | null; source: string };
  };
  /** YouTube link for the free sample class. "" hides the section. */
  sampleClassYoutubeUrl: string;
};

export const siteConfig: SiteConfig = {
  name: "Shamim's English",
  tagline: "HSC ও ভর্তি পরীক্ষার সেরা ইংরেজি প্রস্তুতি",
  teacherName: "Shamim Sir (CU)",
  description:
    "HSC and university admission English, made simple. Learn from Shamim Sir with structured courses, books and exam-focused practice.",
  url: (
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.NEXT_PUBLIC_VERCEL_PROJECT_PRODUCTION_URL}`
      : "http://localhost:3000")
  ).replace(/\/+$/, ""),
  contact: {
    phone: "01713-620014",
    // TODO(confirm): coaching's own contact email. Empty = hidden.
    email: "",
    whatsappNumber: "8801713620014",
    whatsappMessage: "আসসালামু আলাইকুম, আমি Shamim's English এর কোর্স সম্পর্কে জানতে চাই।",
    // TODO(confirm): e.g. https://m.me/<page-username>
    messengerUrl: "",
    hours: "",
    openingHours: [],
  },
  address: {
    full: "Lokman Tower (3rd Floor), Lal Chand Road, Gulzar Circle, Chawkbazar, Chattogram",
    street: "Lokman Tower (3rd Floor), Lal Chand Road, Gulzar Circle, Chawkbazar",
    locality: "Chattogram",
    region: "Chattogram Division",
    country: "BD",
    mapEmbedUrl: "",
  },
  payments: [
    { id: "bkash", name: "bKash", number: "01713620014", accountType: "Personal", instruction: "Use Send Money", color: "bg-pink-600" },
    { id: "nagad", name: "Nagad", number: "01713620014", accountType: "Personal", instruction: "Use Send Money", color: "bg-orange-600" },
  ],
  social: {
    facebook: "https://www.facebook.com/share/1UfP99kn5f/",
    facebookGroup: "https://www.facebook.com/share/g/1JEcnxLRJh/",
    youtube: "https://www.youtube.com/@mmhshamimsir",
    instagram: "",
    telegram: "",
  },
  stats: {
    studentBase: 1500,
    yearsTeaching: 5,
    gpa5Count: 300,
    rating: { value: null, source: "" },
  },
  sampleClassYoutubeUrl: "",
};

/* ---------- Derived helpers (no data here) ----------
 * deriveLinks() works on any config: the defaults above or the merged
 * database settings from getSiteConfig() (src/lib/site-settings.ts).
 * The constants below use the defaults, for code that can't await.
 */

export type SiteLinks = {
  telHref: string;
  whatsappHref: string;
  mapEmbedSrc: string;
  directionsHref: string;
  activePaymentMethods: PaymentMethod[];
  displayRating: { value: number; source: string } | null;
};

export function deriveLinks(cfg: SiteConfig): SiteLinks {
  const { contact, address, stats } = cfg;
  return {
    telHref: `tel:+88${contact.phone.replace(/\D/g, "")}`,
    whatsappHref: contact.whatsappNumber
      ? `https://wa.me/${contact.whatsappNumber}?text=${encodeURIComponent(contact.whatsappMessage)}`
      : "",
    mapEmbedSrc: address.mapEmbedUrl || `https://www.google.com/maps?q=${encodeURIComponent(address.full)}&output=embed`,
    directionsHref: `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address.full)}`,
    activePaymentMethods: cfg.payments.filter((m) => m.number),
    displayRating: stats.rating.value && stats.rating.source ? { value: stats.rating.value, source: stats.rating.source } : null,
  };
}

export const { telHref, whatsappHref, mapEmbedSrc, directionsHref, activePaymentMethods, displayRating } = deriveLinks(siteConfig);

/** Student number to show: base + live enrollments; null when there is nothing real to show. */
export function displayStudentCount(liveCount: number | null | undefined, base = siteConfig.stats.studentBase) {
  const live = Number.isFinite(liveCount) && (liveCount as number) > 0 ? (liveCount as number) : 0;
  const total = base + live;
  return total > 0 ? total : null;
}

/** YouTube video id from any common URL form, or null. */
export function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{11})/);
  return m ? m[1] : null;
}
