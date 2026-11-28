# Shamim's English

An online English learning platform built with **Next.js 16 (App Router)**, **TypeScript**, **Tailwind CSS v4**, **shadcn/ui** and **Supabase**.

> **Status:** Phase 1 — project foundation (structure, design system, layout, Supabase wiring).

---

## Getting started

You need **Node.js 20 or newer** installed.

```bash
# 1. Install the packages
npm install

# 2. Create your local settings file
cp .env.example .env.local      # then open .env.local and paste your Supabase keys

# 3. Start the development server
npm run dev
```

Open <http://localhost:3000> in your browser.

The site runs without Supabase keys. Login and database features need them.

### Useful commands

| Command         | What it does                                 |
| --------------- | -------------------------------------------- |
| `npm run dev`   | Start the site locally with live reload      |
| `npm run build` | Build the production version (checks errors) |
| `npm run start` | Run the production build                     |
| `npm run lint`  | Check the code for common mistakes           |

---

## Folder structure

```
src/
├── app/                    # Pages (each folder = a URL)
│   ├── layout.tsx          # Wraps every page: header, footer, fonts
│   ├── page.tsx            # Home page (placeholder for now)
│   └── globals.css         # Colors, fonts, typography — the design system
├── components/
│   ├── ui/                 # shadcn/ui building blocks (Button, Card, Sheet…)
│   ├── layout/             # Header, footer, mobile menu, Container, Section
│   └── shared/             # Reusable site pieces (Logo, …)
├── config/
│   └── site.ts             # Site name, description and menu links
├── lib/
│   ├── fonts.ts            # Font setup
│   ├── utils.ts            # cn() helper for combining CSS classes
│   └── supabase/           # Supabase clients (browser, server, proxy)
└── proxy.ts                # Runs before each request (keeps logins fresh)
```

### Editing homepage content

The homepage text, courses, books, testimonials and FAQs are dummy data. Edit them here:

| What                                   | File                                         |
| -------------------------------------- | -------------------------------------------- |
| Courses & categories                   | `src/data/courses.ts`                        |
| Books                                  | `src/data/books.ts`                          |
| Teacher bio, stats, features, reviews, FAQ | `src/data/home.ts`                       |
| Phone, email, address, social links    | `src/config/site.ts`                         |

**Adding real photos:** put the image in `public/images/` (e.g. `public/images/shamim-sir.jpg`), then set
`photo: "/images/shamim-sir.jpg"` in `src/data/home.ts`. Courses (`image`) and books (`cover`) work the same way.
Until then, styled placeholders are shown.

**Button-styled links:** use `buttonClass()` from `@/lib/button-class`, e.g.
`<Link className={buttonClass({ size: "lg", className: "px-6" })}>`.

**Rule of thumb:** pages go in `app/`, reusable pieces go in `components/`, settings go in `config/`, and helpers go in `lib/`.

---

## Design system

All colors are defined once in [`src/app/globals.css`](src/app/globals.css). Change them there and the whole site updates.

| Token       | Use for                         | Tailwind class example            |
| ----------- | ------------------------------- | --------------------------------- |
| `primary`   | Main brand color (deep indigo)  | `bg-primary`, `text-primary`      |
| `highlight` | Warm amber for emphasis & CTAs  | `bg-highlight`                    |
| `secondary` | Soft indigo tint surfaces       | `bg-secondary`                    |
| `muted`     | Quiet backgrounds & helper text | `bg-muted`, `text-muted-foreground` |
| `success` / `destructive` | Status messages   | `text-success`                    |

**Fonts:** *Plus Jakarta Sans* for headings and *Inter* for body text.

**Text styles** (responsive, grow on bigger screens):
`text-display` · `text-h1` · `text-h2` · `text-h3` · `text-lead`

**Breakpoints:** phone (default) → `sm` 640px → `md` 768px (tablet) → `lg` 1024px (desktop) → `xl` 1280px.

### Adding more shadcn/ui components

```bash
npx shadcn@latest add dialog tabs avatar
```

They appear in `src/components/ui/`.

---

## Supabase

1. Create a project at [supabase.com](https://supabase.com).
2. In the project dashboard, open **Connect** (or **Project Settings → API**).
3. Copy the **Project URL** and the **publishable (anon) key** into `.env.local`.

4. Create the database tables: follow **[supabase/README.md](supabase/README.md)** (copy-paste in the SQL Editor, or `npx supabase db push`).

Which client to use:

- **In Client Components** (`"use client"`): `import { createClient } from "@/lib/supabase/client"`
- **In Server Components / Server Actions**: `import { createClient } from "@/lib/supabase/server"`

Never commit `.env.local`. It is already ignored by git.

---

## Enrollment & payments

Students open **Enroll Now** on a published course (`/enroll/<slug>`) and can pay in two ways:

- **Manual bKash / Nagad:** they Send Money to the number in [`src/config/payments.ts`](src/config/payments.ts), then submit their number, the **Transaction ID** and a **screenshot**. An admin approves or rejects it in **Admin → Approvals**, and approval unlocks the course.
- **Online (SSLCommerz):** after payment, the server confirms it with SSLCommerz's Validation API (amount, currency and transaction must match) before unlocking the course. Payments that SSLCommerz flags as high risk wait for admin approval.

Duplicates are blocked: a Transaction ID can be used only once, and a student can have only one manual payment waiting per course.

**To turn on online payments**, add to `.env.local` (server-only):
```
SUPABASE_SECRET_KEY=sb_secret_...     # Supabase → Project Settings → API Keys → Secret keys
SSLCOMMERZ_STORE_ID=...
SSLCOMMERZ_STORE_PASSWORD=...
SSLCOMMERZ_SANDBOX=true               # false when you go live
```
Without these, the enroll page shows only the bKash/Nagad option. SSLCommerz's IPN can't reach `localhost`; it works once the site is online.

## Cloudflare Stream (lesson videos)

Videos are private: they play only through short-lived tokens that the server signs **after** checking the student has an approved, active enrollment. All Cloudflare settings are server-only (no `NEXT_PUBLIC_`).

1. In Cloudflare, open **Stream** and copy your **Account ID**.
2. Create an API token (**My Profile → API Tokens → Create Token**) with the permission **Stream: Edit**.
3. Find your customer code: open any video in Stream, then **Embed**. It's the `<CODE>` in `customer-<CODE>.cloudflarestream.com`.
4. Add to `.env.local`:
   ```
   CLOUDFLARE_ACCOUNT_ID=...
   CLOUDFLARE_STREAM_API_TOKEN=...
   CLOUDFLARE_STREAM_CUSTOMER_CODE=...
   ```
5. Run `npm run stream:setup` once. It creates a signing key and saves it to `.env.local` without showing it.
6. Restart `npm run dev`. In **Admin → Courses → a lesson** you can now upload videos (up to 200 MB) or paste the ID of a video uploaded in the Cloudflare dashboard.

When you deploy, add the same five `CLOUDFLARE_*` values to your host's environment variables.

## Student accounts, batches & MCQ exams

**Setup (once):**

1. **Run the migrations.** In Supabase, open **SQL Editor**, paste [`supabase/apply-pending.sql`](supabase/apply-pending.sql) (migrations 13–15) and click **Run**. This creates:
   - batches, Student-ID accounts, registration requests
   - exams, questions and attempts
   - batch notices and site settings
   - the 3 default batches: `SE25` Admission, `2627` HSC 2027, `2628` HSC 2028
2. **Add the secret key.** In Vercel, set the env var `SUPABASE_SECRET_KEY` (Supabase → Project Settings → API Keys → Secret key), then redeploy. It is required for Student ID login and for creating students.
3. **Create the first admin.** Run:
   ```
   ADMIN_EMAIL=you@x.com ADMIN_PASSWORD='long-password' npm run seed:admin
   ```
   Admins log in at `/login` with their email.
4. **Optional email.** Set `EMAIL_FROM` and `RESEND_API_KEY` (or `BREVO_API_KEY`). Credentials and reset links are then emailed; without it, use the copy and WhatsApp buttons.
5. **Recommended.** In Supabase → Authentication → Sign In / Providers, turn off **"Allow new users to sign up"**. Accounts are now created only by admins (`auth.admin.createUser` still works).

**How it works:**

- **Login:** Student ID + password. Passwords live in Supabase Auth (bcrypt), so nobody can read them.
- **Lock-out:** 5 wrong passwords lock the account for 15 minutes.
- **Single session:** a new login signs the student out everywhere else.
- **Temporary passwords** must be changed on first login.
- **Exam security:** timer, schedule, enrollment and attempt limits are enforced in Postgres functions using the server clock (migration 14). Students cannot read the `questions` table at all, so correct answers never reach the browser during an exam.

**Tests:**

- `npm test` runs both suites below.
- `npm run test:unit` covers the import parsers.
- `npm run test:db` runs 176 database and security checks in an in-memory Postgres: ID generation, timer enforcement, negative marking, answer secrecy, RLS.

The admin user guide (Bangla + English) is in [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md).
