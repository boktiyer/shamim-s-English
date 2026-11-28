import { z } from "zod";

/** Bangladeshi mobile number: 01XXXXXXXXX, optionally with +88 / 88 in front. */
const BD_PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;

// Trim/lowercase first, then validate (so " Name@Mail.com " is accepted).
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address").max(254));

const password = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must be 72 characters or fewer")
  .regex(/[A-Za-z]/, "Password must contain at least one letter")
  .regex(/\d/, "Password must contain at least one number");

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(3, "Enter your full name").max(120),
    email,
    phone: z
      .string()
      .trim()
      .transform((v) => v.replace(/[\s-]/g, ""))
      .pipe(z.string().regex(BD_PHONE, "Enter a valid Bangladeshi mobile number (e.g. 01712345678)")),
    college: z.string().trim().min(2, "Enter your college name").max(160),
    password,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Student ID (e.g. 2627001, SE25001) or an email address. */
const identifier = z
  .string()
  .trim()
  .min(3, "Enter your Student ID or email")
  .max(254)
  .transform((v) => (v.includes("@") ? v.toLowerCase() : v.toUpperCase().replace(/\s/g, "")));

export const loginSchema = z.object({
  identifier,
  password: z.string().min(1, "Enter your password").max(72),
});

export const forgotPasswordSchema = z.object({ email });
export const forgotIdentifierSchema = z.object({ identifier });

export const bdPhone = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^\+?88/, ""))
  .pipe(z.string().regex(/^01[3-9]\d{8}$/, "Enter a valid Bangladeshi mobile number (e.g. 01712345678)"));

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .transform((v) => v || undefined)
  .pipe(z.email("Enter a valid email address").max(254).optional());

/** Public "join a batch" request. */
export const registrationRequestSchema = z.object({
  fullName: z.string().trim().min(3, "Enter your full name").max(120),
  phone: bdPhone,
  email: optionalEmail,
  college: z.string().trim().max(160).optional(),
  batchId: z.uuid("Choose your batch"),
  paymentMethod: z.enum(["", "bkash", "nagad"]).transform((v) => v || undefined),
  transactionId: z
    .string()
    .trim()
    .max(40)
    .regex(/^[A-Za-z0-9]*$/, "Transaction ID has letters and numbers only")
    .transform((v) => v.toUpperCase() || undefined),
});

/** Admin creates one student. */
export const newStudentSchema = z.object({
  fullName: z.string().trim().min(3, "Enter the student's full name").max(120),
  phone: bdPhone,
  email: optionalEmail,
  college: z.string().trim().max(160).optional(),
  batchId: z.uuid("Choose a batch"),
});

export const resetPasswordSchema = z
  .object({ password, confirmPassword: z.string() })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

/** Shape returned by every auth form action. */
export type FormState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  /** Previously entered (non-secret) values, so the form keeps them after an error */
  values?: Record<string, string>;
};
