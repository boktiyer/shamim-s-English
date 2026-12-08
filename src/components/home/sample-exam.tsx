import Link from "next/link";
import { ClipboardCheck } from "lucide-react";
import { getDemoExam } from "@/lib/exams";
import { Container } from "@/components/layout/container";
import { Reveal } from "@/components/shared/scroll-reveal";
import { buttonClass } from "@/lib/button-class";

/** "Try a free sample exam" (hidden until an admin publishes a public demo exam). */
export async function SampleExam() {
  const exam = await getDemoExam();
  if (!exam) return null;
  return (
    <section aria-labelledby="sample-exam-h" className="py-12 sm:py-16">
      <Container>
        <Reveal variant="scale">
          <div className="card-lift flex flex-col items-start gap-5 rounded-3xl border bg-card p-6 sm:flex-row sm:items-center sm:p-8">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <ClipboardCheck className="size-7" aria-hidden />
            </span>
            <div className="flex-1">
              <h2 id="sample-exam-h" className="text-h3">Try a free sample exam</h2>
              <p className="mt-1 text-muted-foreground" lang="bn">
                {exam.questions.length}টি প্রশ্নের একটি ফ্রি MCQ পরীক্ষা দিয়ে নিজেকে যাচাই করো। No login needed.
              </p>
            </div>
            <Link href="/exam/demo" className={buttonClass({ size: "lg", className: "h-12 w-full px-6 sm:w-auto" })}>
              Start free exam
            </Link>
          </div>
        </Reveal>
      </Container>
    </section>
  );
}
