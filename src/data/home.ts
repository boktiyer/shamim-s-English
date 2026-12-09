
/**
 * Homepage content: teacher profile, features, testimonials and FAQs.
 * Numbers (students, years, rating) come from src/lib/site-config.ts.
 */

export const teacher = {
  name: "MMH Shamim",
  title: "Shamim Sir (CU)",
  photo: "/images/shamim-sir.webp" as string | undefined,
  /** Photo in the homepage hero (square) */
  heroPhoto: "/images/shamim-sir-hero.png" as string | undefined,
  qualification: "Ranked in DU B, CU B (English), CU A & GST · Co-Writer, Aspect Series",
  bio: [
    "Shamim Sir has been teaching English to HSC and admission candidates for over 5 years. His classes turn difficult grammar rules into simple, memorable patterns that students can use in the exam hall.",
    "More than {gpa5} of his students have achieved GPA 5 in English, and many have secured seats at top public universities, medical colleges and engineering institutes across Bangladesh.",
  ],
  highlights: [
    "5+ years of classroom & online teaching",
    "Co-Writer, Aspect Series",
    "Ranked in DU B, CU B (English), CU A & GST",
    "Specialist in HSC board & varsity admission English",
    "{gpa5}+ GPA 5 and admission success stories",
  ],
};

export const features = [
  {
    icon: "Video",
    title: "Live & Recorded Classes",
    description: "Join live classes or watch recordings anytime, as many times as you need.",
  },
  {
    icon: "PenLine",
    title: "Easy Bangla Explanations",
    description: "Every topic explained in simple Bangla, so concepts are clear from day one.",
  },
  {
    icon: "ClipboardCheck",
    title: "Weekly Exams",
    description: "Regular model tests with feedback show exactly where you need to improve.",
  },
  {
    icon: "FileText",
    title: "Lecture Notes & PDFs",
    description: "Well-organised notes and practice sheets for every chapter.",
  },
  {
    icon: "MessageCircle",
    title: "Doubt Solving Support",
    description: "Ask questions in the private group and get answers quickly.",
  },
  {
    icon: "Target",
    title: "Exam-Focused Syllabus",
    description: "Built around NCTB board and university question patterns.",
  },
] as const;

export type Testimonial = {
  name: string;
  institution: string;
  result: string;
  quote: string;
  /** Optional photo, e.g. "/images/stories/nusrat.jpg" (square works best). Falls back to initials. */
  photo?: string;
  /** Optional video link (YouTube/Facebook), shown as a "Watch" button. */
  videoUrl?: string;
};

export const testimonials: Testimonial[] = [
  {
    name: "Nusrat Jahan",
    institution: "Chittagong College",
    result: "GPA 5.00, HSC 2025",
    quote:
      "Grammar used to scare me. Shamim Sir's shortcuts made everything easy and I got A+ in both English papers.",
  },
  {
    name: "Tanvir Ahmed",
    institution: "University of Dhaka",
    result: "DU 'B' Unit, Merit 312",
    quote:
      "The admission batch covered exactly what came in the exam. The vocabulary sessions were a game changer for me.",
  },
  {
    name: "Sadia Islam",
    institution: "Chittagong Medical College",
    result: "Medical Admission 2025",
    quote:
      "Weekly model tests kept me on track. I could finish the English part quickly and focus on the rest of the paper.",
  },
  {
    name: "Rahim Uddin",
    institution: "BUET",
    result: "Engineering Admission 2024",
    quote:
      "Clear explanations, great notes and a teacher who actually cares. Highly recommended for every HSC student.",
  },
  {
    name: "Farhana Akter",
    institution: "Hazera-Taju Degree College",
    result: "GPA 5.00, HSC 2024",
    quote:
      "I joined in my 1st year and it built my foundation. By the final exam I was fully confident in writing.",
  },
  {
    name: "Mahmudul Hasan",
    institution: "University of Chittagong",
    result: "CU 'A' Unit, Merit 98",
    quote:
      "Sir's question bank book and the live solving classes were all I needed for the English section.",
  },
];

export const faqs = [
  {
    question: "How do the online classes work?",
    answer:
      "After enrolling, you get access to live classes, recorded lectures, PDF notes and exams from your student dashboard. You can join from your phone, tablet or computer.",
  },
  {
    question: "Can I watch the class later if I miss a live session?",
    answer:
      "Yes. Every live class is recorded and uploaded to your course, so you can watch it any time and as many times as you like.",
  },
  {
    question: "How can I pay for a course?",
    answer:
      "Send the course fee to our {payment_methods} number (Send Money), then submit the Transaction ID on the course's Enroll page. Your course unlocks right after the payment is verified.",
  },
  {
    question: "Are the classes in Bangla or English?",
    answer:
      "Classes are taught mainly in Bangla, with English examples and practice, so every student can follow easily.",
  },
  {
    question: "How do I get the printed books?",
    answer:
      "You can order any printed book directly from the Books section (special discounted price available), or register and contact our Chawkbazar office / WhatsApp support to collect your copy.",
  },
  {
    question: "Payment verify হতে কতক্ষণ লাগে?",
    answer:
      "TrxID ও screenshot submit করার পর সাধারণত কয়েক ঘণ্টার মধ্যে (working hours-এ) payment verify করা হয়। Verify হলেই course auto-unlock হবে, আর Dashboard → My Payments-এ status (Pending / Verified / Rejected) দেখতে পারবে।",
  },
  {
    question: "Refund policy কী?",
    answer:
      "ভুল নাম্বারে টাকা পাঠালে বা একই course-এর জন্য দুবার pay করলে আমাদের support-এ যোগাযোগ করো, যাচাই করে সমাধান করা হবে। Course access চালু হয়ে যাওয়ার পর সাধারণত refund দেওয়া হয় না।",
  },
  {
    question: "Course access কতদিন থাকবে?",
    answer:
      "তোমার batch/course যতদিন চলবে ততদিন সব class recording, PDF ও exam-এ access থাকবে। নির্দিষ্ট course-এর মেয়াদ Enroll page-এ লেখা থাকে।",
  },
  {
    question: "Mobile দিয়ে কি class ও exam দেওয়া যাবে?",
    answer:
      "হ্যাঁ। Website-টা mobile-first বানানো — Android/iPhone, tablet বা laptop যেকোনো browser থেকে class দেখা ও MCQ exam দেওয়া যায়। চাইলে 'Add to Home Screen' দিয়ে app-এর মতো ব্যবহার করতে পারো।",
  },
  {
    question: "Exam চলাকালে internet চলে গেলে কী হবে?",
    answer:
      "তোমার উত্তর phone-এ save থাকে এবং internet ফিরলে auto-sync হয়। Page refresh করলেও উত্তর হারাবে না; সময় শেষ হলে exam নিজে থেকেই submit হয়ে যায়।",
  },
  {
    question: "Who can I contact if I need help?",
    answer:
      "Call or WhatsApp our support number, or send us an email. Our team replies within working hours, Saturday to Thursday.",
  },
];

/** Fills {gpa5} and {payment_methods} in the texts above from the current site settings. */
export function fillText(text: string, vars: { gpa5: number; paymentMethods: string[] }) {
  return text.split("{gpa5}").join(String(vars.gpa5)).split("{payment_methods}").join(vars.paymentMethods.join(" / ") || "bKash");
}
