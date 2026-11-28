import { Suspense } from "react";
import type { Metadata } from "next";
import { Layers, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getAdminBatches } from "@/lib/admin/accounts-data";
import { getCourses } from "@/lib/admin/data";
import { deleteBatch } from "../account-actions";
import { DashboardSkeleton, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { StatusPill } from "@/components/admin/ui";
import { AccountButton } from "@/components/admin/account-forms";
import { BatchForm } from "@/components/admin/student-forms";

export const metadata: Metadata = { title: "Batches" };

export default function BatchesPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Batches />
    </Suspense>
  );
}

async function Batches() {
  await requireAdmin("/admin/batches");
  const [batches, courses] = await Promise.all([getAdminBatches(), getCourses()]);
  const courseOptions = courses.map((c) => ({ value: c.id, label: c.title }));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Batches"
        description="Each batch has its own Student ID format (prefix + number). Prefixes must not overlap."
      />

      {batches.length === 0 && (
        <Panel>
          <EmptyState icon={Layers} title="No batches yet" text="Run the database migrations, or create your first batch below." />
        </Panel>
      )}

      <ul className="space-y-4">
        {batches.map((b) => (
          <li key={b.id}>
            <Panel>
              <details className="group">
                <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1">
                  <span className="font-semibold">{b.name}</span>
                  <StatusPill status={b.status} />
                  <span className="text-sm text-muted-foreground">
                    Next ID <strong className="font-mono text-foreground">{b.id_prefix}{String(b.next_serial).padStart(b.id_digits, "0")}</strong> · {b.activeStudents} active students
                  </span>
                  <span className="ml-auto text-sm font-medium text-primary group-open:hidden">Edit</span>
                </summary>
                <div className="mt-5 space-y-4">
                  <BatchForm batch={b} courses={courseOptions} />
                  <div className="border-t pt-4">
                    <AccountButton action={deleteBatch} fields={{ id: b.id }} label="Delete batch" variant="destructive" confirmText={`Delete ${b.name}? Only possible when it has no students.`} />
                  </div>
                </div>
              </details>
            </Panel>
          </li>
        ))}
      </ul>

      <Panel>
        <details>
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold">
            <Plus className="size-5 text-primary" aria-hidden /> New batch
          </summary>
          <div className="mt-5">
            <BatchForm courses={courseOptions} />
          </div>
        </details>
      </Panel>
    </div>
  );
}
