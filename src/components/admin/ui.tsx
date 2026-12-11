import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { buttonClass } from "@/lib/button-class";

/* ---------------------------------------------------------------------
 * Shared admin building blocks (server components, no client JS).
 * ------------------------------------------------------------------- */

export type Column<T> = {
  header: string;
  cell: (row: T) => React.ReactNode;
  className?: string;
  /** Shown as the card title on phones */
  primary?: boolean;
  /** Hide on phones (e.g. long secondary info) */
  hideOnMobile?: boolean;
};

/** A table on desktop, stacked cards on phones (no horizontal scroll at 320px). */
export function ResponsiveTable<T>({
  columns,
  rows,
  rowKey,
  actions,
  caption,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  actions?: (row: T) => React.ReactNode;
  caption?: string;
}) {
  const primary = columns.find((c) => c.primary) ?? columns[0];
  const rest = columns.filter((c) => c !== primary && !c.hideOnMobile);
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border bg-card md:block">
        <table className="w-full text-sm">
          {caption && <caption className="sr-only">{caption}</caption>}
          <thead className="border-b bg-muted/50 text-left text-xs tracking-wide text-muted-foreground uppercase">
            <tr>
              {columns.map((c) => (
                <th key={c.header} scope="col" className={cn("px-4 py-3 font-medium", c.className)}>
                  {c.header}
                </th>
              ))}
              {actions && <th scope="col" className="px-4 py-3 text-right font-medium">Actions</th>}
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((row) => (
              <tr key={rowKey(row)} className="align-top">
                {columns.map((c) => (
                  <td key={c.header} className={cn("px-4 py-3", c.className)}>
                    {c.cell(row)}
                  </td>
                ))}
                {actions && (
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap justify-end gap-2">{actions(row)}</div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="space-y-3 md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={rowKey(row)} className="overflow-hidden rounded-2xl border bg-card p-4">
            <div className="font-medium">{primary.cell(row)}</div>
            <dl className="mt-3 grid gap-2 text-sm">
              {rest.map((c) => (
                <div key={c.header} className="flex items-start justify-between gap-4">
                  <dt className="shrink-0 text-muted-foreground">{c.header}</dt>
                  <dd className="min-w-0 text-right break-words">{c.cell(row)}</dd>
                </div>
              ))}
            </dl>
            {actions && <div className="mt-4 flex flex-wrap gap-2 border-t pt-3">{actions(row)}</div>}
          </li>
        ))}
      </ul>
    </>
  );
}

const control =
  "h-11 w-full rounded-lg border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:text-sm";

/** GET search + filter bar (works without JavaScript). */
export function FilterBar({
  q,
  searchPlaceholder = "Search…",
  filters = [],
  search = true,
}: {
  q?: string;
  search?: boolean;
  searchPlaceholder?: string;
  filters?: { name: string; label: string; value?: string; options: { value: string; label: string }[] }[];
}) {
  return (
    <form role="search" className="grid gap-2 sm:flex sm:flex-wrap sm:items-end">
      {search && (
        <label className="min-w-0 flex-1 sm:min-w-56">
          <span className="sr-only">Search</span>
          <input name="q" defaultValue={q} placeholder={searchPlaceholder} className={control} />
        </label>
      )}
      {filters.map((f) => (
        <label key={f.name} className="sm:w-48">
          <span className="sr-only">{f.label}</span>
          <select name={f.name} defaultValue={f.value ?? ""} className={control} aria-label={f.label}>
            <option value="">{`All ${f.label.toLowerCase()}`}</option>
            {f.options.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      ))}
      <button type="submit" className={buttonClass({ size: "lg", className: "h-11 px-5" })}>
        <Search data-icon="inline-start" aria-hidden /> {search ? "Search" : "Filter"}
      </button>
    </form>
  );
}

/** Previous / next page links that keep the current filters. */
export function Pagination({
  page,
  pageSize,
  total,
  basePath,
  params,
}: {
  page: number;
  pageSize: number;
  total: number;
  basePath: string;
  params: Record<string, string | undefined>;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return <p className="text-sm text-muted-foreground">{total} total</p>;
  const href = (p: number) => {
    const sp = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    sp.set("page", String(p));
    return `${basePath}?${sp}`;
  };
  const link = "flex h-11 min-w-11 items-center justify-center gap-1 rounded-lg border bg-background px-3 text-sm font-medium hover:bg-accent";
  return (
    <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">
        Page {page} of {pages} · {total} total
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link href={href(page - 1)} className={link} aria-label="Previous page"><ChevronLeft className="size-4" aria-hidden /> Prev</Link>
        ) : null}
        {page < pages ? (
          <Link href={href(page + 1)} className={link} aria-label="Next page">Next <ChevronRight className="size-4" aria-hidden /></Link>
        ) : null}
      </div>
    </nav>
  );
}

export function KpiCard({ icon: Icon, label, value, href, tone = "primary" }: { icon: LucideIcon; label: string; value: React.ReactNode; href?: string; tone?: "primary" | "warning" | "success" }) {
  const tones = { primary: "bg-primary/10 text-primary", warning: "bg-amber-500/15 text-amber-700", success: "bg-success/15 text-success" };
  const body = (
    <>
      <span className={cn("flex size-11 shrink-0 items-center justify-center rounded-xl", tones[tone])}>
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="font-heading text-2xl leading-none font-bold tabular-nums">{value}</p>
        <p className="mt-1 text-sm text-muted-foreground">{label}</p>
      </div>
    </>
  );
  const cls = "flex items-center gap-4 rounded-2xl border bg-card p-4 sm:p-5";
  return href ? (
    <Link href={href} className={cn(cls, "transition-colors hover:border-primary/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none")}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

const pill: Record<string, string> = {
  active: "bg-success/15 text-success",
  approved: "bg-success/15 text-success",
  published: "bg-success/15 text-success",
  submitted: "bg-success/15 text-success",
  pending: "bg-amber-500/15 text-amber-700",
  draft: "bg-muted text-muted-foreground",
  in_progress: "bg-amber-500/15 text-amber-700",
  auto_submitted: "bg-primary/10 text-primary",
  suspended: "bg-destructive/10 text-destructive",
  rejected: "bg-destructive/10 text-destructive",
  expired: "bg-muted text-muted-foreground",
  archived: "bg-muted text-muted-foreground",
};

export function StatusPill({ status }: { status: string }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium capitalize", pill[status] ?? "bg-muted")}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

/** "page" search param as a positive integer. */
export function pageParam(v: string | string[] | undefined) {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isInteger(n) && n > 0 ? n : 1;
}

export function strParam(v: string | string[] | undefined) {
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
}
