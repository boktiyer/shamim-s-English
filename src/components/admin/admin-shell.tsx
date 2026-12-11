"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BadgeCheck, Bell, BookOpen, ClipboardList, FileSpreadsheet, GraduationCap, KeyRound, Layers, LayoutDashboard,
  Library, Menu, Package, Receipt, Settings, ShieldAlert, UserPlus, Users,
} from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { ToastProvider } from "./toast";

export const adminNavGroups = [
  { title: "", items: [{ title: "Dashboard", href: "/admin", icon: LayoutDashboard }] },
  {
    title: "Students",
    items: [
      { title: "Students", href: "/admin/students", icon: Users },
      { title: "Registrations", href: "/admin/registrations", icon: UserPlus },
      { title: "Batches", href: "/admin/batches", icon: Layers },
    ],
  },
  {
    title: "Exams",
    items: [
      { title: "Exams", href: "/admin/exams", icon: ClipboardList },
      { title: "Shared Exam Access", href: "/admin/shared-exams", icon: KeyRound },
      { title: "Results", href: "/admin/results", icon: FileSpreadsheet },
      { title: "Exam Violations", href: "/admin/violations", icon: ShieldAlert },
    ],
  },
  {
    title: "Courses & payments",
    items: [
      { title: "Admission & Fees", href: "/admin/billing", icon: Receipt },
      { title: "Approvals", href: "/admin/payments", icon: BadgeCheck },
      { title: "Enrollments", href: "/admin/enrollments", icon: GraduationCap },
      { title: "Courses", href: "/admin/courses", icon: BookOpen },
      { title: "Books", href: "/admin/books", icon: Library },
      { title: "Book Orders", href: "/admin/orders", icon: Package },
    ],
  },
  {
    title: "Site",
    items: [
      { title: "Notices", href: "/admin/notices", icon: Bell },
      { title: "Site Settings", href: "/admin/settings", icon: Settings },
    ],
  },
];

const allItems = adminNavGroups.flatMap((g) => g.items);

function isActive(pathname: string, href: string) {
  if (href === "/admin") return pathname === "/admin";
  if (href === "/admin/courses" && pathname.startsWith("/admin/lessons")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLinksList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Admin">
      {adminNavGroups.map((group) => (
        <div key={group.title || "main"} className="mb-4">
          {group.title && (
            <p className="mb-1 px-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</p>
          )}
          <ul className="space-y-0.5">
            {group.items.map(({ title, href, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                      active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                    )}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden />
                    {title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** Nav with the current page highlighted (reads the URL, so it sits behind Suspense). */
function CurrentNav({ onNavigate }: { onNavigate?: () => void }) {
  return <NavLinksList pathname={usePathname()} onNavigate={onNavigate} />;
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavLinksList pathname="" onNavigate={onNavigate} />}>
      <CurrentNav onNavigate={onNavigate} />
    </Suspense>
  );
}

function CurrentTitle() {
  const pathname = usePathname();
  return <>{allItems.find((i) => isActive(pathname, i.href))?.title ?? "Admin"}</>;
}

/**
 * Admin layout: sidebar on desktop; on phones a sticky top bar with the
 * current section and a slide-out drawer. Data and the admin check live in
 * each page (requireAdmin), never here.
 */
export function AdminShell({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <ToastProvider>
      <div className="overflow-x-clip bg-muted/30">
        {/* Mobile top bar */}
        <div className="sticky top-16 z-30 flex h-14 items-center gap-3 border-b bg-background px-4 lg:hidden print:hidden">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              className="-ml-2 flex size-11 items-center justify-center rounded-lg hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
              aria-label="Open admin menu"
            >
              <Menu className="size-5" aria-hidden />
            </SheetTrigger>
            <SheetContent side="left" className="w-72 overflow-y-auto p-4">
              <SheetHeader className="px-0">
                <SheetTitle>Admin Panel</SheetTitle>
              </SheetHeader>
              <NavLinks onNavigate={() => setOpen(false)} />
              <div className="border-t pt-4">{footer}</div>
            </SheetContent>
          </Sheet>
          <p className="truncate font-semibold">
            <Suspense fallback="Admin">
              <CurrentTitle />
            </Suspense>
          </p>
        </div>

        <div className="mx-auto grid max-w-7xl grid-cols-1 lg:grid-cols-[240px_minmax(0,1fr)]">
          <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] overflow-y-auto border-r bg-background p-4 lg:block print:hidden">
            <p className="mb-4 px-3 text-sm font-bold">Admin Panel</p>
            <NavLinks />
            <div className="border-t pt-4">{footer}</div>
          </aside>
          <div className="min-w-0 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 print:p-0">{children}</div>
        </div>
      </div>
    </ToastProvider>
  );
}
