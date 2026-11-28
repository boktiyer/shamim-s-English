import { CircleCheck, CircleMinus, CircleX } from "lucide-react";
import { cn } from "@/lib/utils";

export type ReviewItem = {
  id: string;
  text: string;
  options: { key: string; text: string }[];
  selected: string | null;
  correct: string;
  is_correct: boolean | null;
  explanation: string | null;
  topic?: string | null;
};

/** Every question with the student's answer vs the correct answer, plus the explanation. */
export function ReviewList({ items }: { items: ReviewItem[] }) {
  return (
    <ol className="space-y-4" lang="bn">
      {items.map((q, i) => {
        const status = !q.selected ? "skipped" : q.selected === q.correct ? "correct" : "wrong";
        return (
          <li key={q.id} className="rounded-2xl border bg-card p-4 sm:p-5">
            <div className="flex items-start gap-3">
              {status === "correct" ? (
                <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-label="Correct" />
              ) : status === "wrong" ? (
                <CircleX className="mt-0.5 size-5 shrink-0 text-destructive" aria-label="Wrong" />
              ) : (
                <CircleMinus className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-label="Skipped" />
              )}
              <p className="font-medium whitespace-pre-line">
                <span className="tabular-nums">{i + 1}.</span> {q.text}
              </p>
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {q.options.map((o) => {
                const isCorrect = o.key === q.correct;
                const isMine = o.key === q.selected;
                return (
                  <li
                    key={o.key}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm",
                      isCorrect && "border-success bg-success/10 font-medium",
                      isMine && !isCorrect && "border-destructive bg-destructive/10"
                    )}
                  >
                    <span className="font-semibold">{o.key})</span> {o.text}
                    {isCorrect && <span className="ml-1 text-xs text-success">✓ correct</span>}
                    {isMine && <span className="ml-1 text-xs">{isCorrect ? "(your answer)" : "✗ your answer"}</span>}
                  </li>
                );
              })}
            </ul>
            {status === "skipped" && <p className="mt-2 text-sm text-muted-foreground">Not answered / উত্তর দেওয়া হয়নি</p>}
            {q.explanation && (
              <p className="mt-3 rounded-lg bg-muted/60 p-3 text-sm whitespace-pre-line">
                <strong>Explanation:</strong> {q.explanation}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
