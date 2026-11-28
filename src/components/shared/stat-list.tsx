import { siteConfig, displayRating } from "@/lib/site-config";
import { getStudentTotal } from "./student-total";
import { CountUp } from "./count-up";

type Stat = { label: string; value: React.ReactNode };

/** Students / years / rating from the site config. Missing or zero values are skipped. */
export async function getStats(): Promise<Stat[]> {
  const students = await getStudentTotal();
  const { yearsTeaching } = siteConfig.stats;
  const stats: (Stat | null)[] = [
    students ? { label: "Students", value: <CountUp value={students} suffix="+" /> } : null,
    yearsTeaching > 0 ? { label: "Years Teaching", value: `${yearsTeaching}+` } : null,
    displayRating ? { label: "Average Rating", value: `${displayRating.value}★` } : null,
  ];
  return stats.filter((s): s is Stat => s !== null);
}
