import Link from "next/link";
import { Award, CircleCheck, CirclePlay } from "lucide-react";
import { siteConfig } from "@/config/site";
import { fillText, teacher } from "@/data/home";
import { getSiteConfig } from "@/lib/site-settings";
import { buttonClass } from "@/lib/button-class";
import { Container } from "@/components/layout/container";
import { Reveal } from "@/components/shared/scroll-reveal";
import { TeacherPhoto } from "@/components/shared/teacher-photo";
import { FacebookGroupButton } from "@/components/shared/social-icons";
import { getStats } from "@/components/shared/stat-list";

export async function AboutTeacher() {
  const [stats, cfg] = await Promise.all([getStats(), getSiteConfig()]);
  const vars = { gpa5: cfg.stats.gpa5Count, paymentMethods: cfg.links.activePaymentMethods.map((m) => m.name) };
  return (
    <section id="about" className="scroll-mt-16 bg-muted/40 py-16 sm:py-20 lg:py-24">
      <Container className="grid items-center gap-12 lg:grid-cols-12 lg:gap-16">
        {/* Photo */}
        <Reveal variant="left" className="relative mx-auto w-full max-w-sm lg:col-span-5 lg:max-w-md">
          <div aria-hidden className="absolute inset-0 translate-x-3 translate-y-3 rounded-3xl bg-primary/15" />
          <TeacherPhoto
            src={teacher.photo}
            alt={`${siteConfig.teacherName} (${teacher.name}), English teacher at ${siteConfig.name}, smiling in a dark checked blazer`}
            position="50% 35%"
            sizes="(min-width: 1024px) 448px, (min-width: 640px) 384px, 90vw"
            className="aspect-[4/5] rounded-3xl shadow-xl ring-1 ring-black/5"
          />
          {/* Badge sits over the blurred foliage (top-left), never over the face */}
          <div className="absolute -top-4 -left-3 flex items-center gap-3 rounded-2xl bg-primary p-3 text-primary-foreground shadow-lg sm:-left-6 sm:p-4">
            <Award className="size-7 text-highlight sm:size-8" aria-hidden />
            <div>
              <p className="font-heading text-2xl leading-none font-bold">{cfg.stats.yearsTeaching}+</p>
              <p className="mt-1 text-xs text-primary-foreground/80">Years of teaching</p>
            </div>
          </div>
          <div className="absolute -right-3 bottom-6 rounded-2xl bg-background/95 px-4 py-2.5 shadow-lg backdrop-blur sm:-right-6">
            <p className="text-xs text-muted-foreground">Ranked in</p>
            <p className="text-sm font-bold text-primary">DU · CU · GST</p>
          </div>
        </Reveal>

        {/* Text */}
        <Reveal variant="right" delay={120} className="lg:col-span-7">
          <p className="mb-3 text-sm font-semibold tracking-wide text-primary uppercase">
            About the teacher
          </p>
          <h2 className="text-h1">Meet {teacher.name}</h2>
          <p className="mt-1 font-semibold text-primary">{siteConfig.teacherName}</p>
          <p className="mt-2 font-medium text-muted-foreground">{teacher.qualification}</p>

          <div className="mt-6 space-y-4 leading-relaxed text-muted-foreground">
            {teacher.bio.map((p) => fillText(p, vars)).map((paragraph) => (
              <p key={paragraph}>{paragraph}</p>
            ))}
          </div>

          <ul className="mt-8 grid gap-3 sm:grid-cols-2">
            {teacher.highlights.map((h) => fillText(h, vars)).map((item) => (
              <li key={item} className="flex items-start gap-3 text-sm font-medium">
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
                {item}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-x-8 gap-y-4 border-t pt-8">
            {stats.map((stat) => (
              <div key={stat.label}>
                <p className="font-heading text-2xl font-bold text-primary">{stat.value}</p>
                <p className="text-sm text-muted-foreground">{stat.label}</p>
              </div>
            ))}
            <div className="flex w-full flex-col gap-3 sm:ml-auto sm:w-auto sm:flex-row sm:flex-wrap">
              <Link
                href="/#courses"
                className={buttonClass({ size: "lg", className: "h-11 px-6" })}
              >
                Learn with Shamim Sir
              </Link>
              <a
                href={cfg.social.youtube}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({
                  size: "lg",
                  className: "h-11 bg-red-600 px-6 text-white hover:bg-red-700",
                })}
              >
                <CirclePlay data-icon="inline-start" aria-hidden />
                Watch classes on YouTube
              </a>
              <FacebookGroupButton />
            </div>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
