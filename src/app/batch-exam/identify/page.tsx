import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, UserCheck } from "lucide-react";
import { getStepAccessInfo, readStepCookie } from "@/lib/shared-exam";
import { Container } from "@/components/layout/container";
import { GuestIdentifyForm } from "@/components/exam/guest-exam-forms";
import { DashboardSkeleton, Panel } from "@/components/dashboard/ui";

export const metadata: Metadata = {
  title: "Enter Your Name",
  robots: { index: false },
};

export default function IdentifyGuestPage() {
  return (
    <Container className="flex min-h-[75vh] items-center justify-center py-10">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <span className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <UserCheck className="size-6" aria-hidden />
          </span>
          <h1 className="text-h2">Who is taking this exam?</h1>
          <p className="mt-1.5 text-sm text-muted-foreground" lang="bn">
            তোমার নাম ও রোল দিয়ে ইউনিক সেশন শুরু করো।
          </p>
        </div>

        <Suspense fallback={<DashboardSkeleton />}>
          <IdentifyContent />
        </Suspense>

        <p className="text-center">
          <Link href="/batch-exam" className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-3.5" aria-hidden /> Use a different batch login
          </Link>
        </p>
      </div>
    </Container>
  );
}

async function IdentifyContent() {
  const step = await readStepCookie();
  if (!step) redirect("/batch-exam?error=expired");

  const access = await getStepAccessInfo(step.accessId);
  if (!access) redirect("/batch-exam?error=session");

  return (
    <Panel>
      <GuestIdentifyForm accessLabel={access.label} />
    </Panel>
  );
}
