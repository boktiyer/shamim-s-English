import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireAdmin } from "@/lib/auth/dal";
import { getAdminBatches } from "@/lib/admin/accounts-data";
import { DashboardSkeleton, PageHeader, Panel } from "@/components/dashboard/ui";
import { ImportStudentsForm } from "@/components/admin/student-forms";

export const metadata: Metadata = { title: "Import students" };

export default function ImportPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Import />
    </Suspense>
  );
}

async function Import() {
  await requireAdmin("/admin/students/import");
  const batches = await getAdminBatches();
  const sample = "name,phone,email,batch,college\nRahim Uddin,01712345678,,hsc-2027,Chittagong College\nনুসরাত জাহান,01812345678,nusrat@example.com,SE25,";
  return (
    <div className="space-y-6">
      <Link href="/admin/students" className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="size-4" aria-hidden /> Students
      </Link>
      <PageHeader title="Import students from CSV" description="Each row gets a Student ID and a temporary password (shown once, then download them as CSV)." />
      <Panel title="File format">
        <p className="text-sm text-muted-foreground">
          First row must be the header. Columns: <code>name</code>, <code>phone</code>, <code>email</code> (optional), <code>batch</code>, <code>college</code> (optional).
          The batch can be its slug or ID prefix: {batches.map((b) => `${b.slug} / ${b.id_prefix}`).join(", ") || "create a batch first"}.
          Save from Excel as “CSV UTF-8” so Bangla names stay correct. Up to 200 rows at a time.
        </p>
        <pre className="mt-3 overflow-x-auto rounded-lg bg-muted p-3 text-xs">{sample}</pre>
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + sample)}`}
          download="students-sample.csv"
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
        >
          Download sample file
        </a>
      </Panel>
      <Panel title="Upload">
        <ImportStudentsForm />
      </Panel>
    </div>
  );
}
