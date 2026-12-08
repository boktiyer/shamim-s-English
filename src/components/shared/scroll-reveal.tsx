"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Variant = "up" | "down" | "left" | "right" | "scale" | "fade";

type RevealProps = {
  children: React.ReactNode;
  variant?: Variant;
  /** Stagger delay in milliseconds (0-600ms recommended). */
  delay?: number;
  /** Transition duration in milliseconds (default 650ms). */
  duration?: number;
  className?: string;
};

type ObserverCallback = () => void;

const callbacks = new WeakMap<Element, ObserverCallback>();
let sharedObserver: IntersectionObserver | null = null;

function getObserver(): IntersectionObserver | null {
  if (typeof window === "undefined" || typeof IntersectionObserver === "undefined") {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const cb = callbacks.get(entry.target);
          if (cb) {
            cb();
            callbacks.delete(entry.target);
          }
          sharedObserver?.unobserve(entry.target);
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -32px 0px" }
    );
  }
  return sharedObserver;
}

/**
 * Reveals children once when scrolled into view using a shared IntersectionObserver.
 * Styling and reduced-motion fallbacks live in globals.css under [data-reveal].
 */
export function Reveal({
  children,
  variant = "up",
  delay = 0,
  duration = 650,
  className,
}: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const observer = reduced ? null : getObserver();
    if (!observer) {
      const raf = requestAnimationFrame(() => setShown(true));
      return () => cancelAnimationFrame(raf);
    }

    callbacks.set(el, () => setShown(true));
    observer.observe(el);
    return () => {
      callbacks.delete(el);
      observer.unobserve(el);
    };
  }, []);

  return (
    <div
      ref={ref}
      data-reveal={variant}
      data-shown={shown ? "true" : "false"}
      style={{
        transitionDelay: delay ? `${delay}ms` : undefined,
        transitionDuration: duration !== 650 ? `${duration}ms` : undefined,
      }}
      className={cn(className)}
    >
      {children}
    </div>
  );
}

/** Thin reading-progress bar fixed at the top edge of the viewport. */
export function ScrollProgress() {
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = barRef.current;
      if (!el) return;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      el.style.transform = `scaleX(${ratio})`;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-0.5 print:hidden"
    >
      <div
        ref={barRef}
        className="h-full origin-left bg-linear-to-r from-primary via-highlight to-primary will-change-transform"
        style={{ transform: "scaleX(0)" }}
      />
    </div>
  );
}
