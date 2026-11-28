import { displayStudentCount } from "@/lib/site-config";
import { getSiteConfig } from "@/lib/site-settings";
import { getStudentStats } from "@/lib/catalog";
import { CountUp } from "./count-up";

type Stat = { label: string; value: React.ReactNode };

/** Students / years / rating from the site settings. Missing or zero values are skipped. */
export async function getStats(): Promise<Stat[]> {
  const [cfg, { total }] = await Promise.all([getSiteConfig(), getStudentStats()]);
  const students = displayStudentCount(total, cfg.stats.studentBase);
  const { yearsTeaching } = cfg.stats;
  const rating = cfg.links.displayRating;
  const stats: (Stat | null)[] = [
    students ? { label: "Students", value: <CountUp value={students} suffix="+" /> } : null,
    yearsTeaching > 0 ? { label: "Years Teaching", value: `${yearsTeaching}+` } : null,
    rating ? { label: "Average Rating", value: `${rating.value}★` } : null,
  ];
  return stats.filter((s): s is Stat => s !== null);
}
