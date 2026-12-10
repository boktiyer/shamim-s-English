import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList, Plus } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { siteConfig } from "@/lib/site-config";
import { batchOptions, getAdminBatches } from "@/lib/admin/accounts-data";
import { getAdminExams, type AdminExam } from "@/lib/admin/exams-data";
import { deleteExam, duplicateExam } from "./actions";
import { FormAlert } from "@/components/auth/form-parts";
import { DashboardSkeleton, EmptyState, PageHeader, Panel } from "@/components/dashboard/ui";
import { FilterBar, ResponsiveTable, StatusPill, strParam, type Column } from "@/components/admin/ui";
import { ActionButton } from "@/components/admin/forms";
import { CopyUrlButton } from "@/components/admin/shared-exam-forms";
import { buttonClass } from "@/lib/button-class";

export const metadata: Metadata = { title: "Exams" };

const when = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Dhaka" });
const fmt = (iso: string | null) => (iso ? when.format(new Date(iso)) : "Any time");

export default function ExamsPage({ searchParams }: PageProps<"/admin/exams">) {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Exams searchParams={searchParams} />
    </Suspense>
  );
}

const columns: Column<AdminExam>[] = [
  {
    header: "Exam",
    primary: true,
    cell: (e) => (
      <div>
        <Link href={`/admin/exams/${e.id}`} className="font-medium hover:underline">{e.title}</Link>
        {e.is_public_demo && <span className="ml-2 rounded-full bg-highlight/30 px-2 py-0.5 text-xs font-semibold">Public demo</span>}
        <p className="text-sm text-muted-foreground">{e.batchNames.join(", ") || "No batch"}</p>
      </div>
    ),
  },
  { header: "Status", cell: (e) => <StatusPill status={e.status} /> },
  { header: "Schedule", cell: (e) => <span className="text-sm">{fmt(e.start_at)} → {e.end_at ? fmt(e.end_at) : "no end"}</span> },
  { header: "Questions", cell: (e) => e.questionCount },
  { header: "Attempts", cell: (e) => e.attemptCount },
];

function actions(e: AdminExam) {
  return (
    <>
      <Link href={`/admin/exams/${e.id}`} className={buttonClass({ variant: "outline", className: "h-10 px-3" })}>Edit</Link>
      <CopyUrlButton url={`${siteConfig.url}/batch-exam?exam=${e.id}`} label="Copy Link" />
      <Link href={`/admin/results/${e.id}`} className={buttonClass({ variant: "outline", className: "h-10 px-3" })}>Results</Link>
      <ActionButton action={duplicateExam} fields={{ id: e.id }} label="Duplicate" />
      <ActionButton
        action={deleteExam}
        fields={{ id: e.id, stay: "1" }}
        label="Delete"
        variant="destructive"
        confirmText={`Delete "${e.title}"? All its questions and student attempts will be permanently deleted.`}
      />
    </>
  );
}

async function Exams({ searchParams }: Pick<PageProps<"/admin/exams">, "searchParams">) {
  await requireAdmin("/admin/exams");
  const sp = await searchParams;
  const params = { batch: strParam(sp.batch), status: strParam(sp.status) };
  const [batches, exams] = await Promise.all([getAdminBatches(), getAdminExams(params)]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Exams"
        description="MCQ exams for your batches. Students only see published exams of their own batch."
        action={
          <Link href="/admin/exams/new" className={buttonClass({ size: "lg", className: "h-11 px-4" })}>
            <Plus data-icon="inline-start" aria-hidden /> New exam
          </Link>
        }
      />
      {sp.deleted === "1" && <FormAlert type="success">Exam deleted.</FormAlert>}
      <FilterBar
        search={false}
        filters={[
          { name: "batch", label: "Batches", value: params.batch, options: batchOptions(batches) },
          { name: "status", label: "Statuses", value: params.status, options: [{ value: "published", label: "Published" }, { value: "draft", label: "Draft" }] },
        ]}
      />
      {exams.length ? (
        <ResponsiveTable columns={columns} rows={exams} rowKey={(e) => e.id} actions={actions} caption="Exams" />
      ) : (
        <Panel>
          <EmptyState icon={ClipboardList} title="No exams yet" text="Create your first exam, then add questions by form, file upload or paste." cta={{ href: "/admin/exams/new", label: "Create an exam" }} />
        </Panel>
      )}
    </div>
  );
}
