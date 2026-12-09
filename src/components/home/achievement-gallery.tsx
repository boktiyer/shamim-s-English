"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Trophy, X, ZoomIn } from "lucide-react";
import type { Achievement } from "@/data/achievements";
import { Reveal } from "@/components/shared/scroll-reveal";
import { cn } from "@/lib/utils";

/**
 * Interactive achievement gallery grid with a fullscreen lightbox modal
 * (supports keyboard navigation, touch swipe, backdrop click, and captions).
 */
export function AchievementGallery({ items }: { items: Achievement[] }) {
  const [active, setActive] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  const close = useCallback(() => setActive(null), []);
  const prev = useCallback(
    () => setActive((i) => (i === null ? null : (i - 1 + items.length) % items.length)),
    [items.length]
  );
  const next = useCallback(
    () => setActive((i) => (i === null ? null : (i + 1) % items.length)),
    [items.length]
  );

  useEffect(() => {
    if (active === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowLeft") prev();
      else if (e.key === "ArrowRight") next();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [active, close, prev, next]);

  const current = active !== null ? items[active] : null;

  return (
    <>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {items.map((a, i) => {
          const featured = i === 0;
          return (
            <li key={a.image} className={cn(featured && "col-span-2 lg:row-span-2")}>
              <Reveal variant="scale" delay={Math.min(i, 7) * 70}>
                <button
                  type="button"
                  onClick={() => setActive(i)}
                  aria-label={`${a.alt} — open in lightbox`}
                  className="card-lift group relative block aspect-square w-full cursor-zoom-in overflow-hidden rounded-2xl bg-muted text-left shadow-sm ring-1 ring-black/5 focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-none"
                >
                  <Image
                    src={a.image}
                    alt={a.alt}
                    fill
                    sizes={
                      featured
                        ? "(min-width: 1280px) 616px, (min-width: 1024px) 50vw, 100vw"
                        : "(min-width: 1280px) 300px, (min-width: 1024px) 25vw, 50vw"
                    }
                    className="object-cover object-top transition-transform duration-500 group-hover:scale-105"
                  />
                  {a.tag && !a.poster && (
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-highlight px-2.5 py-1 text-xs font-semibold text-highlight-foreground shadow">
                      <Trophy className="size-3" aria-hidden />
                      {a.tag}
                    </span>
                  )}
                  <span
                    aria-hidden
                    className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full bg-black/50 text-white opacity-0 backdrop-blur-xs transition-opacity group-hover:opacity-100"
                  >
                    <ZoomIn className="size-4" />
                  </span>
                  {!a.poster && (
                    <div className="absolute inset-x-0 bottom-0 bg-linear-to-t from-black/80 via-black/40 to-transparent p-3 pt-10 text-white sm:p-4 sm:pt-12">
                      <p className={cn("font-semibold leading-snug", featured ? "text-base sm:text-xl" : "text-sm sm:text-base")}>
                        {a.title}
                      </p>
                      {a.subtitle && (
                        <p className={cn("mt-0.5 text-white/80", featured ? "text-xs sm:text-sm" : "hidden text-xs sm:block")}>
                          {a.subtitle}
                        </p>
                      )}
                    </div>
                  )}
                </button>
              </Reveal>
            </li>
          );
        })}
      </ul>

      {current && active !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={current.title}
          onClick={close}
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            const start = touchStartX.current;
            const end = e.changedTouches[0]?.clientX;
            touchStartX.current = null;
            if (start == null || end == null) return;
            const dx = end - start;
            if (dx > 40) prev();
            else if (dx < -40) next();
          }}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          {/* Top controls */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-4xl items-center justify-between pb-3 text-white"
          >
            <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium tabular-nums">
              {active + 1} / {items.length}
            </span>
            <button
              type="button"
              onClick={close}
              aria-label="Close lightbox"
              className="flex size-10 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none"
            >
              <X className="size-5" aria-hidden />
            </button>
          </div>

          {/* Image + prev/next buttons */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex w-full max-w-4xl flex-1 items-center justify-center"
          >
            <button
              type="button"
              onClick={prev}
              aria-label="Previous photo"
              className="absolute left-1 z-10 flex size-11 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:left-3"
            >
              <ChevronLeft className="size-6" aria-hidden />
            </button>

            <div className="relative h-[65vh] w-full sm:h-[74vh]">
              <Image
                src={current.image}
                alt={current.alt}
                fill
                sizes="100vw"
                className="object-contain"
                priority
              />
            </div>

            <button
              type="button"
              onClick={next}
              aria-label="Next photo"
              className="absolute right-1 z-10 flex size-11 items-center justify-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none sm:right-3"
            >
              <ChevronRight className="size-6" aria-hidden />
            </button>
          </div>

          {/* Caption */}
          <div
            onClick={(e) => e.stopPropagation()}
            className="mt-3 max-w-2xl text-center text-white"
          >
            <div className="flex flex-wrap items-center justify-center gap-2">
              {current.tag && (
                <span className="inline-flex items-center gap-1 rounded-full bg-highlight px-2.5 py-0.5 text-xs font-semibold text-highlight-foreground">
                  <Trophy className="size-3" aria-hidden />
                  {current.tag}
                </span>
              )}
              <p className="text-base font-semibold sm:text-lg">{current.title}</p>
            </div>
            {current.subtitle && (
              <p className="mt-1 text-sm text-white/75">{current.subtitle}</p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
