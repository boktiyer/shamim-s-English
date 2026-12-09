import Image from "next/image";
import Link from "next/link";
import { BookOpen, Clock, Star, Users } from "lucide-react";
import { getCategory, type Course } from "@/data/courses";
import { formatTaka, plural, pluralize } from "@/lib/format";
import { CountUp } from "@/components/shared/count-up";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/lib/button-class";
import { cn } from "@/lib/utils";

const thumbnailTones: Record<Course["category"], string> = {
  "hsc-1st": "from-brand-crimson to-brand-deep",
  "hsc-2nd": "from-brand-plum to-brand-deep",
  admission: "from-amber-500 to-rose-600",
};

export function CourseCard({ course }: { course: Course }) {
  const category = getCategory(course.category);
  const discount = course.originalPrice
    ? Math.round((1 - course.price / course.originalPrice) * 100)
    : 0;

  return (
    <article className="card-lift group flex h-full flex-col overflow-hidden rounded-2xl border bg-card">
      {/* Thumbnail */}
      <div
        className={cn(
          "relative aspect-video overflow-hidden bg-linear-to-br",
          thumbnailTones[course.category]
        )}
      >
        {course.image ? (
          <Image
            src={course.image}
            unoptimized={course.image.startsWith("http")}
            alt={`${course.title} course poster`}
            fill
            sizes="(min-width: 1280px) 384px, (min-width: 1024px) 30vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full flex-col justify-end p-5 text-white">
            <div aria-hidden className="absolute -top-10 -right-10 size-40 rounded-full bg-white/10" />
            <div aria-hidden className="absolute top-6 right-8 size-16 rounded-full bg-white/10" />
            <p lang="bn" className="text-xs font-medium tracking-wide text-white/80 uppercase">
              {category.banglaTitle}
            </p>
            <p className="mt-1 line-clamp-2 font-heading text-xl font-bold">
              {course.title}
            </p>
          </div>
        )}
        {course.tag && !course.image && (
          <Badge
            className={cn(
              "absolute top-3 left-3 h-6 px-2.5",
              course.tag === "Live"
                ? "bg-red-500 text-white"
                : "bg-highlight text-highlight-foreground"
            )}
          >
            {course.tag === "Live" && (
              <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden />
            )}
            {course.tag}
          </Badge>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary">{category.title}</Badge>
            {course.image && course.tag && (
              <Badge
                className={cn(
                  "h-5 px-2 text-xs",
                  course.tag === "Live"
                    ? "bg-red-500 text-white"
                    : "bg-highlight text-highlight-foreground"
                )}
              >
                {course.tag === "Live" && (
                  <span className="size-1.5 animate-pulse rounded-full bg-white" aria-hidden />
                )}
                {course.tag}
              </Badge>
            )}
          </div>
          {course.rating ? (
            <span className="flex items-center gap-1 text-sm font-medium">
              <Star className="size-4 fill-highlight text-highlight" aria-hidden />
              {course.rating.toFixed(1)}
            </span>
          ) : null}
        </div>

        <h3 className="mt-3 line-clamp-2 text-lg leading-snug font-semibold">
          {course.title}
        </h3>

        <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-sm text-muted-foreground">
          {course.lessons ? (
            <li className="flex items-center gap-1.5">
              <BookOpen className="size-4" aria-hidden />
              {pluralize(course.lessons, "lesson")}
            </li>
          ) : null}
          {course.durationWeeks ? (
            <li className="flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />
              {pluralize(course.durationWeeks, "week")}
            </li>
          ) : null}
          {course.students ? (
            <li className="flex items-center gap-1.5">
              <Users className="size-4" aria-hidden />
              <CountUp value={course.students} suffix="+" /> {plural(course.students, "student")}
            </li>
          ) : null}
        </ul>

        <div className="mt-auto pt-5">
        <div className="flex items-end justify-between gap-3 border-t pt-4">
          <div>
            <p className="font-heading text-2xl font-bold text-primary">
              {formatTaka(course.price)}
            </p>
            {course.originalPrice && (
              <p className="text-sm text-muted-foreground">
                <span className="line-through">{formatTaka(course.originalPrice)}</span>
                <span className="ml-2 font-medium text-success">{discount}% off</span>
              </p>
            )}
          </div>
          <Link
            href={course.href ?? `/register?course=${course.id}`}
            className={buttonClass({ size: "lg", className: "px-4" })}
          >
            Enroll Now
          </Link>
        </div>
        </div>
      </div>
    </article>
  );
}
