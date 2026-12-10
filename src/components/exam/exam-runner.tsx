"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, ChevronLeft, ChevronRight, CloudOff, CloudUpload, Check, LoaderCircle, TimerIcon, Eraser } from "lucide-react";
import { saveAnswers, submitExam } from "@/app/exam/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Letter = "A" | "B" | "C" | "D";
type Answer = { o: Letter | null; m: boolean };

export type Paper = {
  attempt_id: string;
  title: string;
  expires_at: string;
  server_now: string;
  marks_per_question: number;
  negative_marking: number;
  questions: { id: string; text: string; options: { key: Letter; text: string }[]; selected: Letter | null; marked: boolean }[];
};

const SAFETY_MS = 2000; // finish slightly before the server deadline (network latency)

function formatClock(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

/**
 * Runs one attempt. The countdown is derived from the server's expires_at
 * (relative to the server time sent with the page); the server rejects
 * answers after the deadline anyway. Answers are saved to the server
 * (debounced) and mirrored in localStorage, retried when offline, and
 * restored after a refresh.
 */
export function ExamRunner({
  paper,
  onSave = saveAnswers,
  onSubmit = submitExam,
  resultBasePath = "/exam/result",
  loginPath = "/login",
}: {
  paper: Paper;
  onSave?: typeof saveAnswers;
  onSubmit?: typeof submitExam;
  resultBasePath?: string;
  loginPath?: string;
}) {
  const router = useRouter();
  const storageKey = `exam-answers:${paper.attempt_id}`;
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(paper.questions.map((q) => [q.id, { o: q.selected, m: q.marked }]))
  );
  const answersRef = useRef(answers);
  const dirty = useRef<Set<string>>(new Set());
  const inflight = useRef(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryDelay = useRef(2000);
  const finishing = useRef(false);
  const deadline = useRef<number | null>(null);

  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "offline" | "error">("saved");
  const [submitError, setSubmitError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [announce, setAnnounce] = useState("");
  const dialogRef = useRef<HTMLDialogElement>(null);

  const total = paper.questions.length;
  const q = paper.questions[index];

  const persistLocal = useCallback(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ answers: answersRef.current, dirty: [...dirty.current] }));
    } catch {
      /* storage full or blocked: server copy still works */
    }
  }, [storageKey]);

  const pendingItems = () => [...dirty.current].map((id) => ({ q: id, o: answersRef.current[id]?.o ?? null, m: answersRef.current[id]?.m ?? false }));

  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    setSubmitting(true);
    clearTimeout(debounceTimer.current);
    clearTimeout(retryTimer.current);
    try {
      const res = await onSubmit(paper.attempt_id, pendingItems()); // redirects to the result page on success
      if (res?.error) {
        setSubmitError(res.error);
        finishing.current = false;
        setSubmitting(false);
      }
    } catch {
      // Offline: the server auto-submits at the deadline; show the result page when back online.
      setSubmitError("You're offline. Your saved answers are safe. We'll open your result when the connection is back.");
      const goToResult = () => router.push(`${resultBasePath}/${paper.attempt_id}`);
      window.addEventListener("online", goToResult, { once: true });
      finishing.current = false;
      setSubmitting(false);
    }
  }, [onSubmit, paper.attempt_id, resultBasePath, router]);

  const flush = useCallback(async () => {
    if (inflight.current || finishing.current || dirty.current.size === 0) return;
    const items = pendingItems();
    dirty.current.clear();
    inflight.current = true;
    setStatus("saving");
    try {
      const res = await onSave(paper.attempt_id, items);
      if (res.ok) {
        retryDelay.current = 2000;
        setStatus(dirty.current.size ? "saving" : "saved");
        persistLocal();
      } else if (res.reason === "time_over" || res.reason === "submitted") {
        router.replace(`${resultBasePath}/${paper.attempt_id}`);
      } else if (["session", "suspended", "login", "access"].includes(res.reason)) {
        window.location.href = res.reason === "login" || res.reason === "access" ? loginPath : `/auth/signout?reason=${res.reason}`;
      } else {
        items.forEach((i) => dirty.current.add(i.q));
        setStatus("error");
      }
    } catch {
      items.forEach((i) => dirty.current.add(i.q));
      setStatus("offline");
    } finally {
      inflight.current = false;
      persistLocal();
      if (dirty.current.size && !finishing.current) {
        clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(flush, retryDelay.current);
        retryDelay.current = Math.min(retryDelay.current * 2, 15000);
      }
    }
  }, [loginPath, onSave, paper.attempt_id, persistLocal, resultBasePath, router]);

  const update = (id: string, patch: Partial<Answer>) => {
    const next = { ...answersRef.current, [id]: { ...answersRef.current[id], ...patch } };
    answersRef.current = next;
    setAnswers(next);
    dirty.current.add(id);
    persistLocal();
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(flush, 700);
  };

  // Restore unsynced answers from this device after a refresh / reconnect.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as { answers: Record<string, Answer>; dirty: string[] } | null;
      if (saved?.dirty?.length) {
        const merged = { ...answersRef.current };
        for (const id of saved.dirty) if (merged[id] && saved.answers[id]) merged[id] = saved.answers[id];
        answersRef.current = merged;
        setAnswers(merged);
        saved.dirty.forEach((id) => dirty.current.add(id));
        flush();
      }
    } catch {
      /* ignore bad local data */
    }
    const onOnline = () => {
      retryDelay.current = 2000;
      flush();
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (dirty.current.size && !finishing.current) e.preventDefault();
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onLeave);
      clearTimeout(debounceTimer.current);
      clearTimeout(retryTimer.current);
    };
  }, [flush, storageKey]);

  // Countdown from the server deadline; auto-submit at zero.
  useEffect(() => {
    deadline.current = Date.now() + (Date.parse(paper.expires_at) - Date.parse(paper.server_now)) - SAFETY_MS;
    let warned5 = false;
    let warned1 = false;
    const tick = () => {
      const left = (deadline.current ?? 0) - Date.now();
      setRemaining(left);
      if (!warned5 && left <= 5 * 60_000 && left > 60_000) {
        warned5 = true;
        setAnnounce("5 minutes left");
      }
      if (!warned1 && left <= 60_000) {
        warned1 = true;
        setAnnounce("1 minute left");
      }
      if (left <= 0) finish();
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [paper.expires_at, paper.server_now, finish]);

  // Anti-cheat: warn when the student leaves the exam tab/app (count survives refresh).
  const [tabSwitches, setTabSwitches] = useState(0);
  useEffect(() => {
    const key = `exam-tabs:${paper.attempt_id}`;
    const onHide = () => {
      if (document.visibilityState !== "hidden") return;
      const n = Number(localStorage.getItem(key) ?? 0) + 1;
      localStorage.setItem(key, String(n));
      setTabSwitches(n);
    };
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, [paper.attempt_id]);

  const answered = Object.values(answers).filter((a) => a.o).length;
  const marked = Object.values(answers).filter((a) => a.m).length;
  const low = remaining !== null && remaining <= 5 * 60_000;
  const current = answers[q.id];

  return (
    <div className="mx-auto max-w-5xl pb-28 lg:pb-8">
      {/* Sticky timer bar */}
      <div className="sticky top-16 z-30 -mx-4 border-b bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-b-xl sm:border-x">
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 truncate text-sm font-semibold">{paper.title}</p>
          <span className="hidden text-xs text-muted-foreground sm:inline" aria-live="polite">
            {status === "saving" ? "Saving…" : status === "saved" ? "All answers saved" : status === "offline" ? "Offline — will retry" : "Retrying…"}
          </span>
          <span
            className={cn("flex size-9 items-center justify-center rounded-full", status === "saved" ? "text-success" : status === "saving" ? "text-muted-foreground" : "text-destructive")}
            title={status}
          >
            {status === "saved" ? <Check className="size-4" aria-hidden /> : status === "saving" ? <CloudUpload className="size-4" aria-hidden /> : <CloudOff className="size-4" aria-hidden />}
          </span>
          <span
            className={cn("flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-lg font-bold tabular-nums", low ? "bg-destructive text-white" : "bg-muted")}
            role="timer"
            aria-label="Time left"
          >
            <TimerIcon className="size-4" aria-hidden />
            {remaining === null ? "--:--" : formatClock(remaining)}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
          <div className="h-full bg-primary transition-all" style={{ width: `${(answered / total) * 100}%` }} />
        </div>
        <p className="sr-only" aria-live="assertive">{announce}</p>
        {tabSwitches > 0 && (
          <p role="alert" className="mt-2 rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-900" lang="bn">
            ⚠️ তুমি exam চলাকালে {tabSwitches} বার অন্য tab/app-এ গিয়েছো। অন্য tab-এ গেলেও সময় চলতে থাকে — এখানেই থাকো।
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_260px]">
        {/* Question */}
        <section aria-labelledby="q-title" className="min-w-0">
          <p className="text-sm text-muted-foreground">
            Question {index + 1} of {total} · {paper.marks_per_question} mark{paper.marks_per_question === 1 ? "" : "s"}
            {paper.negative_marking ? ` · −${paper.negative_marking} if wrong` : ""}
          </p>
          <h2 id="q-title" lang="bn" className="mt-2 text-lg leading-relaxed font-semibold whitespace-pre-line sm:text-xl">
            {q.text}
          </h2>
          <fieldset className="mt-5 space-y-3" lang="bn">
            <legend className="sr-only">Options</legend>
            {q.options.map((o) => {
              const checked = current?.o === o.key;
              return (
                <label
                  key={o.key}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked ? "border-primary bg-primary/5" : "hover:border-primary/40"
                  )}
                >
                  <input
                    type="radio"
                    name={`q-${q.id}`}
                    value={o.key}
                    checked={checked}
                    onChange={() => update(q.id, { o: o.key })}
                    className="sr-only"
                  />
                  <span className={cn("flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold", checked ? "border-primary bg-primary text-primary-foreground" : "")}>
                    {o.key}
                  </span>
                  <span className="pt-0.5">{o.text}</span>
                </label>
              );
            })}
          </fieldset>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              variant={current?.m ? "default" : "outline"}
              onClick={() => update(q.id, { m: !current?.m })}
              aria-pressed={!!current?.m}
              className={cn("h-11 px-4", current?.m && "bg-amber-500 text-white hover:bg-amber-600")}
            >
              <Bookmark data-icon="inline-start" aria-hidden /> {current?.m ? "Marked for review" : "Mark for review"}
            </Button>
            {current?.o && (
              <Button type="button" variant="ghost" onClick={() => update(q.id, { o: null })} className="h-11 px-4">
                <Eraser data-icon="inline-start" aria-hidden /> Clear answer
              </Button>
            )}
          </div>
        </section>

        {/* Palette */}
        <aside aria-label="Question palette" className="lg:sticky lg:top-40 lg:self-start">
          <details className="rounded-2xl border bg-card p-4 lg:open:block" open>
            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between font-semibold lg:pointer-events-none">
              Questions
              <span className="text-sm font-normal text-muted-foreground">
                {answered}/{total} answered
              </span>
            </summary>
            <ol className="mt-3 grid grid-cols-6 gap-2 sm:grid-cols-8 lg:grid-cols-5">
              {paper.questions.map((item, i) => {
                const a = answers[item.id];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setIndex(i)}
                      aria-current={i === index ? "step" : undefined}
                      aria-label={`Question ${i + 1}${a?.o ? ", answered" : ", not answered"}${a?.m ? ", marked for review" : ""}`}
                      className={cn(
                        "relative flex size-11 items-center justify-center rounded-lg border text-sm font-semibold tabular-nums",
                        a?.o ? "border-primary bg-primary text-primary-foreground" : "bg-background",
                        a?.m && "ring-2 ring-amber-500 ring-offset-1",
                        i === index && "outline-2 outline-offset-2 outline-foreground"
                      )}
                    >
                      {i + 1}
                      {a?.m && <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-amber-500" aria-hidden />}
                    </button>
                  </li>
                );
              })}
            </ol>
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-primary" aria-hidden /> Answered</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded border" aria-hidden /> Not answered</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded ring-2 ring-amber-500" aria-hidden /> Marked for review ({marked})</li>
            </ul>
            <Button type="button" onClick={() => dialogRef.current?.showModal()} className="mt-4 hidden h-11 w-full lg:flex">
              Submit exam
            </Button>
          </details>
        </aside>
      </div>

      {/* Bottom navigation (sticky on phones) */}
      <nav aria-label="Question navigation" className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur lg:static lg:mt-6 lg:border-0 lg:bg-transparent lg:p-0">
        <div className="mx-auto flex max-w-5xl items-center gap-2">
          <Button type="button" variant="outline" onClick={() => setIndex((i) => Math.max(0, i - 1))} disabled={index === 0} className="h-12 flex-1 sm:flex-none sm:px-5">
            <ChevronLeft data-icon="inline-start" aria-hidden /> Previous
          </Button>
          {index < total - 1 ? (
            <Button type="button" onClick={() => setIndex((i) => Math.min(total - 1, i + 1))} className="h-12 flex-1 sm:flex-none sm:px-5">
              Next <ChevronRight data-icon="inline-end" aria-hidden />
            </Button>
          ) : (
            <Button type="button" onClick={() => dialogRef.current?.showModal()} className="h-12 flex-1 bg-success text-white hover:bg-success/90 sm:flex-none sm:px-5">
              Submit exam
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={() => dialogRef.current?.showModal()} className="h-12 px-3 lg:hidden">
            Submit
          </Button>
        </div>
      </nav>

      {submitError && (
        <div role="alert" className="fixed inset-x-4 bottom-24 z-40 mx-auto max-w-md rounded-xl border border-destructive/40 bg-background p-4 text-sm shadow-lg">
          {submitError}
          <Button type="button" onClick={finish} className="mt-3 h-11 w-full">Try submitting again</Button>
        </div>
      )}

      <dialog ref={dialogRef} aria-labelledby="submit-title" className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl p-0 backdrop:bg-black/50">
        <div className="space-y-4 p-6">
          <h2 id="submit-title" className="text-lg font-bold">Submit your exam? / পরীক্ষা জমা দেবে?</h2>
          <ul className="space-y-1 text-sm">
            <li>Answered: <strong>{answered}</strong> of {total}</li>
            <li>Not answered: <strong>{total - answered}</strong></li>
            {marked > 0 && <li className="text-amber-700">Marked for review: <strong>{marked}</strong></li>}
          </ul>
          <p className="text-sm text-muted-foreground">You can&apos;t change answers after submitting.</p>
          <div className="flex gap-2">
            <Button type="button" variant="outline" onClick={() => dialogRef.current?.close()} className="h-11 flex-1">
              Keep working
            </Button>
            <Button
              type="button"
              disabled={submitting}
              onClick={() => {
                dialogRef.current?.close();
                finish();
              }}
              className="h-11 flex-1"
            >
              {submitting && <LoaderCircle className="animate-spin" aria-hidden />}
              Submit
            </Button>
          </div>
        </div>
      </dialog>

      {submitting && !submitError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80" role="status">
          <p className="flex items-center gap-2 font-semibold"><LoaderCircle className="animate-spin" aria-hidden /> Submitting…</p>
        </div>
      )}
    </div>
  );
}
