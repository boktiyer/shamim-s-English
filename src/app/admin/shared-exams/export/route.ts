import { NextResponse, type NextRequest } from "next/server";
import { getAdmin } from "@/lib/auth/dal";
import { getSharedExamAttempts } from "@/lib/shared-exam";
import { toCsv } from "@/lib/csv";

/** Admin-only CSV export of shared batch exam guest attempts. */
export async function GET(request: NextRequest) {
  if (!(await getAdmin())) return new NextResponse("Forbidden", { status: 403 });

  const accessId = request.nextUrl.searchParams.get("access") || undefined;
  const examId = request.nextUrl.searchParams.get("exam") || undefined;
  const { attempts } = await getSharedExamAttempts({ accessId, examId });

  const csv = toCsv([
    [
      "student_name",
      "college_or_roll",
      "shared_login",
      "batch",
      "exam",
      "attempt_no",
      "obtained_marks",
      "total_marks",
      "correct",
      "wrong",
      "skipped",
      "started_at",
      "submitted_at",
      "status",
    ],
    ...attempts.map((a) => [
      a.studentName,
      a.studentRoll,
      a.accessLabel,
      a.batchName,
      a.examTitle,
      a.attemptNo,
      a.score ?? "",
      a.totalMarks,
      a.correct,
      a.wrong,
      a.skipped,
      a.startedAt,
      a.submittedAt ?? "",
      a.status,
    ]),
  ]);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="shared-batch-exam-results.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
