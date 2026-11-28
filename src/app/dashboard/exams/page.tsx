import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock, ClipboardList, Clock, Radio, Trophy } from "lucide-react";
import { requireUser } from "@/lib/auth/dal";
import { getMyExams, type ExamCard } from "@/lib/exams";
import { createClient } from "@/lib/supabase/server";
import { DashboardSkeleton, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { NoticeList } from "@/components/dashboard/notice-list";
import { buttonClass } from "@/lib/button-class";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "My Exams" };

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });

export default function ExamsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Exams />
    </Suspense>
  );
}

function ExamItem({ e }: { e: ExamCard }) {
  const total = (e.best?.correct_count ?? 0) + (e.best?.wrong_count ?? 0) + (e.best?.skipped_count ?? 0);
  return (
    <li className="flex flex-col gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{e.title}</p>
        <p className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span className="flex items-center gap-1"><Clock className="size-4" aria-hidden /> {e.duration_minutes} min</span>
          {e.start_at && e.state === "upcoming" && (
            <span className="flex items-center gap-1"><CalendarClock className="size-4" aria-hidden /> Starts {when.format(new Date(e.start_at))}</span>
          )}
          {e.end_at && e.state === "live" && <span>Ends {when.format(new Date(e.end_at))}</span>}
          {e.best && (
            <span className="flex items-center gap-1 font-medium text-foreground">
              <Trophy className="size-4 text-highlight" aria-hidden /> Best: {Number(e.best.score)} / {total * e.marks_per_question}
            </span>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {e.state === "live" && (
          <Link href={`/exam/${e.id}`} className={buttonClass({ size: "lg", className: "h-11 px-5" })}>
            {e.inProgress ? "Resume" : e.attempts.length ? "Try again" : "Start"}
          </Link>
        )}
        {e.best && (
          <Link href={`/exam/result/${e.best.id}`} className={buttonClass({ variant: "outline", size: "lg", className: "h-11 px-5" })}>
            Result
          </Link>
        )}
      </div>
    </li>
  );
}

async function Exams() {
  await requireUser("/dashboard/exams");
  const exams = await getMyExams();
  const groups = [
    { key: "live", title: "Live now", icon: Radio, items: exams.filter((e) => e.state === "live") },
    { key: "upcoming", title: "Upcoming", icon: CalendarClock, items: exams.filter((e) => e.state === "upcoming") },
    { key: "completed", title: "Completed", icon: Trophy, items: exams.filter((e) => e.state === "completed") },
  ];
  // Score history: each submitted attempt as a percentage, oldest first.
  const history = exams
    .flatMap((e) =>
      e.attempts
        .filter((a) => a.status !== "in_progress" && a.submitted_at)
        .map((a) => {
          const max = a.question_order.length * e.marks_per_question;
          return { id: a.id, title: e.title, at: a.submitted_at!, pct: max ? Math.max(0, Math.round((Number(a.score) / max) * 100)) : 0 };
        })
    )
    .sort((a, b) => a.at.localeCompare(b.at))
    .slice(-12);

  const supabase = await createClient();
  const { data: notices } = await supabase
    .from("notices")
    .select("id, title, body, published_at, is_pinned")
    .not("batch_ids", "is", null)
    .order("published_at", { ascending: false })
    .limit(3);

  return (
    <div className="space-y-6">
      <PageHeader title="My Exams" description="Exams for your batch. পরীক্ষা শুরু করলে টাইমার চলতে থাকবে।" />

      {exams.length === 0 && (
        <Panel>
          <EmptyState
            icon={ClipboardList}
            title="No exams yet"
            text="Exams appear here when your batch enrollment is active and your teacher publishes an exam."
          />
        </Panel>
      )}

      {groups.map(({ key, title, icon: Icon, items }) =>
        items.length ? (
          <section key={key} aria-labelledby={`${key}-h`} className="space-y-3">
            <h2 id={`${key}-h`} className="flex items-center gap-2 text-h3">
              <Icon className={cn("size-5", key === "live" ? "text-destructive" : "text-primary")} aria-hidden /> {title}
            </h2>
            <ul className="space-y-3">
              {items.map((e) => (
                <ExamItem key={e.id} e={e} />
              ))}
            </ul>
          </section>
        ) : null
      )}

      {history.length > 1 && (
        <Panel title="Score history (%)">
          <ol className="space-y-2" aria-label="Score history, oldest first">
            {history.map((h) => (
              <li key={h.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-sm">
                <span className="truncate">{h.title}</span>
                <span className="font-semibold tabular-nums">{h.pct}%</span>
                <span className="col-span-2 mt-1 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span className={cn("block h-full rounded-full", h.pct >= 60 ? "bg-success" : h.pct >= 40 ? "bg-amber-500" : "bg-destructive")} style={{ width: `${h.pct}%` }} />
                </span>
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {notices && notices.length > 0 && (
        <Panel title="Batch notices" action={<Link href="/dashboard/notices" className="text-sm font-medium text-primary hover:underline">All notices</Link>}>
          <NoticeList notices={notices as Parameters<typeof NoticeList>[0]["notices"]} />
        </Panel>
      )}
    </div>
  );
}
