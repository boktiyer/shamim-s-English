import "@fontsource/redaction-10/700.css";
import Link from "next/link";
import { ArrowRight, BadgeCheck, CirclePlay, Sparkles, Trophy } from "lucide-react";
import { siteConfig } from "@/config/site";
import { teacher } from "@/data/home";
import { buttonClass } from "@/lib/button-class";
import { Container } from "@/components/layout/container";
import { TeacherPhoto } from "@/components/shared/teacher-photo";
import { CountUp } from "@/components/shared/count-up";
import { getSiteConfig } from "@/lib/site-settings";
import { getStudentStats } from "@/lib/catalog";
import { displayStudentCount, youtubeId } from "@/lib/site-config";

export async function Hero() {
  const [cfg, { total }] = await Promise.all([getSiteConfig(), getStudentStats()]);
  const students = displayStudentCount(total, cfg.stats.studentBase);
  const trust = [
    students ? { label: "Students", value: <CountUp value={students} suffix="+" /> } : null,
    cfg.stats.gpa5Count > 0 ? { label: "GPA 5", value: <CountUp value={cfg.stats.gpa5Count} suffix="+" /> } : null,
    { label: "Rank holders", value: "DU·CU·GST" },
  ].filter((t) => t !== null);
  // "Free demo class": the sample class section if a video is set, otherwise the YouTube channel.
  const hasSample = Boolean(youtubeId(cfg.sampleClassYoutubeUrl));
  const demoHref = hasSample ? "/#sample-class" : cfg.social.youtube || "/exam/demo";
  const demoExternal = !hasSample && Boolean(cfg.social.youtube);
  return (
    <section className="relative overflow-hidden bg-brand-soft">
      {/* Soft background shapes */}
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-primary/10 blur-3xl" />
      <div aria-hidden className="pointer-events-none absolute top-1/2 -left-32 size-80 rounded-full bg-highlight/20 blur-3xl" />

      <Container className="relative grid items-center gap-12 py-14 sm:py-20 lg:grid-cols-2 lg:gap-16 lg:py-24">
        {/* Text */}
        <div className="text-center lg:text-left">
          <p className="hero-enter inline-flex items-center gap-2 rounded-full border border-primary/15 bg-background/80 px-4 py-1.5 text-sm font-medium text-primary shadow-xs">
            <Sparkles className="size-4 text-highlight" aria-hidden />
            <span lang="bn">{cfg.tagline}</span>
          </p>

          <h1 className="hero-enter hero-delay-1 mt-6 font-redaction text-display">
            Master English with{" "}
            <span className="relative whitespace-nowrap text-primary">
              Shamim&apos;s English
              <svg
                aria-hidden
                viewBox="0 0 300 12"
                preserveAspectRatio="none"
                className="absolute -bottom-2 left-0 h-3 w-full text-highlight"
              >
                <path d="M2 9c60-6 180-8 296-3" stroke="currentColor" strokeWidth="4" fill="none" strokeLinecap="round" />
              </svg>
            </span>
          </h1>

          <p className="hero-enter hero-delay-2 mx-auto mt-5 max-w-xl text-xl font-semibold leading-snug text-foreground sm:text-2xl lg:mx-0" lang="bn">
            HSC-তে <span className="text-primary">A+</span> আর Admission-এ <span className="text-primary">চান্স</span> — এক জায়গায় পূর্ণ প্রস্তুতি
          </p>

          <p className="mx-auto mt-4 max-w-xl text-lead lg:mx-0">
            Simple explanations, smart shortcuts and exam-focused practice for
            HSC 1st Year, HSC 2nd Year and university admission. Learn from{" "}
            <strong className="font-semibold text-foreground">
              {siteConfig.teacherName}
            </strong>{" "}
            and study with confidence.
          </p>

          <div className="hero-enter hero-delay-3 mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
            <a
              href={demoHref}
              {...(demoExternal ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className={buttonClass({ size: "lg", className: "h-12 px-6 text-base shadow-lg shadow-primary/25" })}
            >
              <CirclePlay data-icon="inline-start" aria-hidden />
              <span lang="bn">ফ্রি ডেমো ক্লাস</span>
            </a>
            <Link
              href="/#courses"
              className={buttonClass({
                variant: "outline",
                size: "lg",
                className: "h-12 bg-background/80 px-6 text-base",
              })}
            >
              <span lang="bn">কোর্স দেখুন</span>
              <ArrowRight data-icon="inline-end" aria-hidden />
            </Link>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">
            <Link href="/exam/demo" className="font-medium text-primary underline-offset-4 hover:underline">
              <span lang="bn">লগইন ছাড়াই ফ্রি Model Test দাও</span> →
            </Link>
          </p>

          {/* Trust strip */}
          <dl className="hero-enter hero-delay-4 mx-auto mt-8 grid max-w-lg grid-cols-3 divide-x divide-primary/15 rounded-2xl border border-primary/10 bg-background/80 py-4 shadow-sm backdrop-blur lg:mx-0">
            {trust.map((t) => (
              <div key={t.label} className="flex flex-col-reverse items-center px-2 text-center">
                <dt className="mt-1 text-xs text-muted-foreground sm:text-sm">{t.label}</dt>
                <dd className="font-heading text-lg font-bold text-primary sm:text-2xl">{t.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        {/* Teacher photo */}
        <div className="hero-enter hero-delay-2 relative mx-auto w-full max-w-sm sm:max-w-md">
          <div aria-hidden className="absolute inset-4 -z-0 rotate-6 rounded-[2rem] bg-highlight/40" />
          <TeacherPhoto
            src={teacher.heroPhoto ?? teacher.photo}
            alt={`${siteConfig.teacherName}, HSC & admission English teacher at ${siteConfig.name}`}
            preload
            className="relative aspect-square rounded-[2rem] shadow-2xl shadow-primary/20 ring-4 ring-white/70"
          />

          {/* Name card */}
          <div className="absolute inset-x-4 bottom-4 rounded-2xl bg-background/95 p-4 shadow-lg backdrop-blur sm:inset-x-6 sm:bottom-6">
            <p className="flex items-center gap-1.5 font-heading text-xl font-bold">
              {siteConfig.teacherName}
              <BadgeCheck className="size-5 text-primary" aria-label="Verified teacher" />
            </p>
            <p className="mt-0.5 text-sm text-muted-foreground">
              {teacher.qualification}
            </p>
          </div>

          {/* Floating result badge */}
          {cfg.stats.gpa5Count > 0 && (
          <div className="animate-float-slow absolute -top-3 -left-3 flex items-center gap-3 rounded-2xl bg-background p-3 shadow-lg sm:-left-8 sm:top-10">
            <span className="flex size-10 items-center justify-center rounded-xl bg-highlight text-highlight-foreground">
              <Trophy className="size-5" aria-hidden />
            </span>
            <div className="pr-1">
              <p className="font-heading text-lg leading-none font-bold">{cfg.stats.gpa5Count.toLocaleString("en-US")}+</p>
              <p className="mt-1 text-xs text-muted-foreground">GPA 5 in English</p>
            </div>
          </div>
          )}
        </div>
      </Container>
    </section>
  );
}
