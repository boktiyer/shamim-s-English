import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, KeyRound } from "lucide-react";
import { getActiveGuestSession } from "@/lib/shared-exam";
import { buttonClass } from "@/lib/button-class";
import { Container } from "@/components/layout/container";
import { GuestSignOutButton, SharedLoginForm } from "@/components/exam/guest-exam-forms";
import { DashboardSkeleton, Panel } from "@/components/dashboard/ui";

export const metadata: Metadata = {
  title: "Batch Exam Login",
  description: "Take Shamim's English batch exams using your shared batch username and password.",
};

const notices: Record<string, { type: "error" | "info"; text: string }> = {
  expired: { type: "info", text: "Your verification step expired. Please enter the batch username and password again." },
  session: { type: "info", text: "Your exam session expired or was disabled. Please log in again." },
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default function BatchExamLoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <Container className="flex min-h-[75vh] items-center justify-center py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <KeyRound className="size-6" aria-hidden />
          </span>
          <h1 className="text-h2">Shared Batch Exam Login</h1>
          <p className="mt-1.5 text-sm text-muted-foreground" lang="bn">
            স্যারের দেওয়া ব্যাচ ইউজারনেম ও পাসওয়ার্ড দিয়ে সরাসরি পরীক্ষায় অংশ নাও — আলাদা রেজিস্ট্রেশন লাগবে না।
          </p>
        </div>

        <Suspense fallback={<DashboardSkeleton />}>
          <BatchExamLoginContent searchParams={searchParams} />
        </Suspense>

        <p className="text-center text-xs text-muted-foreground">
          Have a Student ID account?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Regular Student Login
          </Link>
        </p>
      </div>
    </Container>
  );
}

async function BatchExamLoginContent({ searchParams }: { searchParams: SearchParams }) {
  const [params, session] = await Promise.all([searchParams, getActiveGuestSession()]);
  const errKey = String(params.error ?? "");
  const notice = notices[errKey];
  const rawExam = typeof params.exam === "string" ? params.exam : "";
  const examId = /^[0-9a-f-]{36}$/i.test(rawExam) ? rawExam : undefined;
  const continueHref = examId ? `/batch-exam/exams?exam=${examId}` : "/batch-exam/exams";

  return (
    <div className="space-y-4">
      {session && (
        <Panel className="border-primary/30 bg-primary/5">
          <p className="text-xs font-semibold tracking-wide text-primary uppercase">Active Exam Session</p>
          <p className="mt-1 font-semibold">
            {session.studentName}
            {session.studentRoll && <span className="ml-2 text-xs text-muted-foreground">({session.studentRoll})</span>}
          </p>
          <p className="text-xs text-muted-foreground">{session.accessLabel}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link href={continueHref} className={buttonClass({ size: "sm", className: "h-10 gap-1.5 px-4" })}>
              Continue to Exams
              <ArrowRight className="size-4" aria-hidden />
            </Link>
            <GuestSignOutButton label="New Student" />
          </div>
        </Panel>
      )}

      <Panel>
        <SharedLoginForm notice={notice} examId={examId} />
      </Panel>
    </div>
  );
}
