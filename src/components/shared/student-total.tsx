import { getStudentStats } from "@/lib/catalog";
import { displayStudentCount } from "@/lib/site-config";
import { getSiteConfig } from "@/lib/site-settings";
import { CountUp } from "./count-up";

/** Student total for display (configured base + active enrollments), or null if none. */
export async function getStudentTotal() {
  const [{ total }, cfg] = await Promise.all([getStudentStats(), getSiteConfig()]);
  return displayStudentCount(total, cfg.stats.studentBase);
}

/** "1,500+" style student total. Renders `fallback` when no number is available (never "0+"). */
export async function StudentTotal({ className, fallback = "many" }: { className?: string; fallback?: string }) {
  const total = await getStudentTotal();
  if (!total) return <span className={className}>{fallback}</span>;
  return <CountUp value={total} suffix="+" className={className} />;
}
