"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { buttonClass } from "@/lib/button-class";

/**
 * Phone-only sticky "Enroll Now" bar on the homepage. Appears after the hero
 * has scrolled away; the floating WhatsApp button moves up above it (globals.css).
 */
export function StickyEnrollBar() {
  const pathname = usePathname();
  const [show, setShow] = useState(false);

  useEffect(() => {
    const onScroll = () => setShow(window.scrollY > 520);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (pathname !== "/") return null;
  return (
    <div
      id="sticky-enroll"
      data-show={show}
      className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgb(0_0_0/0.08)] backdrop-blur transition-transform duration-300 data-[show=false]:translate-y-full sm:hidden print:hidden"
      aria-hidden={!show}
      inert={!show}
    >
      <div className="flex items-center gap-3 pr-16">
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-semibold" lang="bn">নতুন ব্যাচে ভর্তি চলছে</p>
          <p className="truncate text-xs text-muted-foreground">HSC &amp; Admission English</p>
        </div>
        <Link href="/#courses" className={buttonClass({ size: "lg", className: "h-11 shrink-0 px-5" })}>
          Enroll Now
        </Link>
      </div>
    </div>
  );
}
