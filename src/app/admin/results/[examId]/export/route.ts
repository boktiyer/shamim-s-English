import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth/dal";
import { getAdminExam, getExamResults } from "@/lib/admin/exams-data";
import { toCsv } from "@/lib/csv";

/** CSV export of an exam's results. Admin only (checked on the server). */
export async function GET(request: NextRequest, { params }: RouteContext<"/admin/results/[examId]/export">) {
  if (!(await getAdmin())) return new NextResponse("Forbidden", { status: 403 });
  const { examId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(examId)) return new NextResponse("Not found", { status: 404 });
  const batch = request.nextUrl.searchParams.get("batch") || undefined;
  const [data, results] = await Promise.all([getAdminExam(examId), getExamResults(examId, batch)]);
  if (!data) return new NextResponse("Not found", { status: 404 });

  const csv = toCsv([
    ["rank", "type", "student_id_or_roll", "name", "batch", "attempt", "score", "correct", "wrong", "skipped", "time_seconds", "submitted_at", "status"],
    ...results.map((r) => [r.rank, r.isGuest ? "shared_guest" : "student", r.studentId, r.name, r.batchName, r.attemptNo, r.score, r.correct, r.wrong, r.skipped, r.seconds, r.submittedAt, r.status]),
  ]);
  const name = data.exam.title.replace(/[^\wঀ-৿-]+/g, "-").slice(0, 60) || "exam";
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="results.csv"; filename*=UTF-8''${encodeURIComponent(name)}-results.csv`,
      "Cache-Control": "no-store",
    },
  });
}
