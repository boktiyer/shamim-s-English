"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, ChevronLeft, ChevronRight, CloudOff, CloudUpload, Check, LoaderCircle, TimerIcon, Eraser, AlertTriangle } from "lucide-react";
import { recordTabViolation, saveAnswers, submitExam } from "@/app/exam/actions";
import { Button } from "@/components/ui/button";
import { AutoSubmittedModal, TabWarningModal } from "@/components/exam/violation-modals";
import {
  applyAnswerPatch,
  buildAnswerPayload,
  buildFullSubmissionPayload,
  getDirtyQuestionIds,
  initAnswers,
  markSnapshotSaved,
  mergeLocalDraft,
  type Answer,
  type Letter,
  type LocalDraft,
} from "@/lib/exam-answer-sync";
import {
  BLUR_CONFIRM_DELAY_MS,
  createInitialDetectorState,
  createViolationEventId,
  evaluateDeparture,
  evaluateReturn,
  type TabDetectorState,
  type ViolationEventType,
} from "@/lib/exam-anti-cheat";
import { cn } from "@/lib/utils";

export type Paper = {
  attempt_id: string;
  title: string;
  expires_at: string;
  server_now: string;
  marks_per_question: number;
  negative_marking: number;
  tab_switch_count?: number;
  auto_submitted_reason?: string | null;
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
  onViolation = recordTabViolation,
  resultBasePath = "/exam/result",
  loginPath = "/login",
}: {
  paper: Paper;
  onSave?: typeof saveAnswers;
  onSubmit?: typeof submitExam;
  onViolation?: typeof recordTabViolation;
  resultBasePath?: string;
  loginPath?: string;
}) {
  const router = useRouter();
  const storageKey = `exam-answers:${paper.attempt_id}`;
  const pendingViolationKey = `exam-pending-violation:${paper.attempt_id}`;
  const initialViolations = Number(paper.tab_switch_count ?? 0);
  const initiallyAutoSubmitted = initialViolations >= 2 || paper.auto_submitted_reason === "tab_switch_limit";

  const [answers, setAnswers] = useState<Record<string, Answer>>(() => initAnswers(paper.questions));
  const answersRef = useRef(answers);
  const versionsRef = useRef<Record<string, number>>({});
  const savedVersionsRef = useRef<Record<string, number>>({});
  const inflight = useRef(false);
  const inflightPromise = useRef<Promise<void> | null>(null);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const retryDelay = useRef(2000);
  const finishing = useRef(initiallyAutoSubmitted);
  const deadline = useRef<number | null>(null);
  const detectorRef = useRef<TabDetectorState>(createInitialDetectorState());
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const violationCountRef = useRef(initialViolations);
  const violationInflightRef = useRef(false);
  const pendingViolationRef = useRef<{ eventId: string; eventType: ViolationEventType } | null>(null);

  const [index, setIndex] = useState(0);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [status, setStatus] = useState<"saved" | "saving" | "offline" | "error">("saved");
  const [submitError, setSubmitError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const [announce, setAnnounce] = useState("");
  const [violationCount, setViolationCount] = useState(initialViolations);
  const [showWarningModal, setShowWarningModal] = useState(false);
  const [lockedByViolation, setLockedByViolation] = useState(initiallyAutoSubmitted);
  const [autoSubmittedModal, setAutoSubmittedModal] = useState(initiallyAutoSubmitted);
  const [autoSubmitPending, setAutoSubmitPending] = useState(false);
  const [autoSubmitError, setAutoSubmitError] = useState<string>();
  const [autoSubmittedAt, setAutoSubmittedAt] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const total = paper.questions.length;
  const q = paper.questions[index];

  const persistLocal = useCallback(() => {
    try {
      const dirty = getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current);
      localStorage.setItem(storageKey, JSON.stringify({ answers: answersRef.current, dirty }));
    } catch {
      /* storage full or blocked: server copy still works */
    }
  }, [storageKey]);

  const finish = useCallback(async () => {
    if (finishing.current) return;
    finishing.current = true;
    setSubmitting(true);
    setSubmitError(undefined);
    clearTimeout(debounceTimer.current);
    clearTimeout(retryTimer.current);
    try {
      if (inflightPromise.current) {
        try {
          await inflightPromise.current;
        } catch {
          /* ignore background save failure; full payload below saves everything */
        }
      }
      const allItems = buildFullSubmissionPayload(
        paper.questions.map((item) => item.id),
        answersRef.current
      );
      if (allItems.length > 500) {
        for (let offset = 0; offset < allItems.length - 500; offset += 500) {
          const chunk = allItems.slice(offset, offset + 500);
          const saveRes = await onSave(paper.attempt_id, chunk);
          if (!saveRes.ok && saveRes.reason !== "time_over" && saveRes.reason !== "submitted") {
            setSubmitError("Could not save all answers. Please check your connection and try again.");
            finishing.current = false;
            setSubmitting(false);
            return;
          }
        }
      }
      const finalChunk = allItems.slice(-500);
      const res = await onSubmit(paper.attempt_id, finalChunk); // redirects to the result page on success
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
  }, [onSave, onSubmit, paper.attempt_id, paper.questions, resultBasePath, router]);

  const flush = useCallback(async () => {
    if (inflight.current || finishing.current) return;
    const dirtyIds = getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current);
    if (dirtyIds.length === 0) return;

    const snapshotVersions = Object.fromEntries(dirtyIds.map((id) => [id, versionsRef.current[id] ?? 0]));
    const items = buildAnswerPayload(answersRef.current, dirtyIds);
    inflight.current = true;
    setStatus("saving");

    const run = (async () => {
      let immediateFollowUp = false;
      try {
        const res = await onSave(paper.attempt_id, items);
        if (res.ok) {
          savedVersionsRef.current = markSnapshotSaved(savedVersionsRef.current, snapshotVersions);
          retryDelay.current = 2000;
          const remainingDirty = getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0;
          setStatus(remainingDirty ? "saving" : "saved");
          persistLocal();
          immediateFollowUp = remainingDirty;
        } else if (res.reason === "time_over" || res.reason === "submitted") {
          router.replace(`${resultBasePath}/${paper.attempt_id}`);
        } else if (["session", "suspended", "login", "access"].includes(res.reason)) {
          window.location.href = res.reason === "login" || res.reason === "access" ? loginPath : `/auth/signout?reason=${res.reason}`;
        } else {
          setStatus("error");
        }
      } catch {
        setStatus("offline");
      } finally {
        inflight.current = false;
        inflightPromise.current = null;
        persistLocal();
        if (getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0 && !finishing.current) {
          clearTimeout(retryTimer.current);
          retryTimer.current = setTimeout(flush, immediateFollowUp ? 0 : retryDelay.current);
          if (!immediateFollowUp) {
            retryDelay.current = Math.min(retryDelay.current * 2, 15000);
          }
        }
      }
    })();

    inflightPromise.current = run;
    await run;
  }, [loginPath, onSave, paper.attempt_id, persistLocal, resultBasePath, router]);

  const reportViolation = useCallback(
    async (eventType: ViolationEventType, existingEventId?: string) => {
      if (violationInflightRef.current) return;
      if (finishing.current && !existingEventId && !pendingViolationRef.current) return;

      const eventId = existingEventId ?? pendingViolationRef.current?.eventId ?? createViolationEventId(paper.attempt_id);
      const pending = { eventId, eventType };
      pendingViolationRef.current = pending;
      try {
        localStorage.setItem(pendingViolationKey, JSON.stringify(pending));
      } catch {
        /* ignore storage failure */
      }

      const expectsAutoSubmit = violationCountRef.current >= 1;
      if (expectsAutoSubmit) {
        if (dialogRef.current?.open) dialogRef.current.close();
        setShowWarningModal(false);
        setLockedByViolation(true);
        setAutoSubmittedModal(true);
        setAutoSubmitPending(true);
        setAutoSubmitError(undefined);
      }

      violationInflightRef.current = true;
      clearTimeout(debounceTimer.current);
      clearTimeout(retryTimer.current);

      try {
        if (inflightPromise.current) {
          try {
            await inflightPromise.current;
          } catch {
            /* ignore background save error; full latest snapshot is sent below */
          }
        }

        const snapshotVersions = { ...versionsRef.current };
        const allItems = buildFullSubmissionPayload(
          paper.questions.map((item) => item.id),
          answersRef.current
        );

        if (allItems.length > 500) {
          for (let offset = 0; offset < allItems.length - 500; offset += 500) {
            const chunk = allItems.slice(offset, offset + 500);
            const saveRes = await onSave(paper.attempt_id, chunk);
            if (!saveRes.ok && saveRes.reason !== "time_over" && saveRes.reason !== "submitted") {
              throw new Error(saveRes.reason);
            }
          }
        }

        const res = await onViolation(paper.attempt_id, eventId, eventType, allItems.slice(-500));
        if (res.ok) {
          pendingViolationRef.current = null;
          try {
            localStorage.removeItem(pendingViolationKey);
          } catch {
            /* ignore */
          }

          savedVersionsRef.current = markSnapshotSaved(savedVersionsRef.current, snapshotVersions);
          persistLocal();
          const remainingDirty = getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0;
          setStatus(remainingDirty ? "saving" : "saved");

          violationCountRef.current = res.violationCount;
          setViolationCount(res.violationCount);

          if (res.autoSubmitted || res.violationCount >= 2 || res.status !== "in_progress") {
            finishing.current = true;
            clearTimeout(debounceTimer.current);
            clearTimeout(retryTimer.current);
            setLockedByViolation(true);
            setShowWarningModal(false);
            setAutoSubmitPending(false);
            setAutoSubmitError(undefined);
            setAutoSubmittedAt(res.submittedAt);
            setAutoSubmittedModal(true);
          } else if (res.violationCount === 1) {
            if (dialogRef.current?.open) dialogRef.current.close();
            setShowWarningModal(true);
          }
        } else if (["session", "suspended", "login", "access"].includes(res.reason)) {
          window.location.href = res.reason === "login" || res.reason === "access" ? loginPath : `/auth/signout?reason=${res.reason}`;
        } else if (res.reason === "unavailable") {
          pendingViolationRef.current = null;
          if (expectsAutoSubmit) {
            setAutoSubmitPending(false);
            setAutoSubmitError("Anti-cheat RPC is not available on the database yet. Use Submit exam instead.");
            setLockedByViolation(false);
            setAutoSubmittedModal(false);
          }
        } else {
          if (expectsAutoSubmit) {
            setAutoSubmitPending(false);
            setAutoSubmitError("Could not finalize automatic submission. Check your connection and retry.");
          }
        }
      } catch {
        if (expectsAutoSubmit) {
          setAutoSubmitPending(false);
          setAutoSubmitError("Network unavailable while submitting. Your answers are saved locally — tap Retry when connected.");
        }
      } finally {
        violationInflightRef.current = false;
      }
    },
    [loginPath, onSave, onViolation, paper.attempt_id, paper.questions, pendingViolationKey, persistLocal]
  );

  const update = (id: string, patch: Partial<Answer>) => {
    if (finishing.current || lockedByViolation) return;
    const next = applyAnswerPatch(answersRef.current, versionsRef.current, id, patch);
    answersRef.current = next.answers;
    versionsRef.current = next.versions;
    setAnswers(next.answers);
    persistLocal();
    clearTimeout(debounceTimer.current);
    debounceTimer.current = setTimeout(flush, 700);
  };

  const goToQuestion = (nextIndex: number) => {
    if (lockedByViolation) return;
    const clamped = Math.max(0, Math.min(total - 1, nextIndex));
    setIndex(clamped);
    if (getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0 && !inflight.current && !finishing.current) {
      clearTimeout(debounceTimer.current);
      void flush();
    }
  };

  // Restore unsynced answers/violations after a refresh + periodic 20s autosave.
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) ?? "null") as LocalDraft | null;
      const merged = mergeLocalDraft(answersRef.current, saved);
      if (merged.restoredIds.length) {
        answersRef.current = merged.answers;
        versionsRef.current = { ...versionsRef.current, ...merged.versions };
        setAnswers(merged.answers);
        void flush();
      }
    } catch {
      /* ignore bad local data */
    }
    try {
      const savedViolation = JSON.parse(localStorage.getItem(pendingViolationKey) ?? "null") as {
        eventId?: string;
        eventType?: ViolationEventType;
      } | null;
      if (savedViolation?.eventId && savedViolation.eventType) {
        pendingViolationRef.current = { eventId: savedViolation.eventId, eventType: savedViolation.eventType };
        void reportViolation(savedViolation.eventType, savedViolation.eventId);
      }
    } catch {
      /* ignore bad local violation data */
    }
    const onOnline = () => {
      retryDelay.current = 2000;
      void flush();
      if (pendingViolationRef.current) {
        void reportViolation(pendingViolationRef.current.eventType, pendingViolationRef.current.eventId);
      }
    };
    const onLeave = (e: BeforeUnloadEvent) => {
      if (getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0 && !finishing.current) e.preventDefault();
    };
    const periodicTimer = setInterval(() => {
      if (getDirtyQuestionIds(versionsRef.current, savedVersionsRef.current).length > 0 && !inflight.current && !finishing.current) {
        void flush();
      }
    }, 20_000);
    window.addEventListener("online", onOnline);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("beforeunload", onLeave);
      clearTimeout(debounceTimer.current);
      clearTimeout(retryTimer.current);
      clearInterval(periodicTimer);
    };
  }, [flush, pendingViolationKey, reportViolation, storageKey]);

  // Countdown from the server deadline; auto-submit at zero.
  useEffect(() => {
    deadline.current = Date.now() + (Date.parse(paper.expires_at) - Date.parse(paper.server_now)) - SAFETY_MS;
    let warned5 = false;
    let warned1 = false;
    const tick = () => {
      if (finishing.current) return;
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

  // Anti-cheat: Page Visibility API (primary) + Window Blur/Focus (secondary, deduplicated).
  useEffect(() => {
    if (lockedByViolation || finishing.current) return;

    const triggerDeparture = (eventType: ViolationEventType) => {
      if (finishing.current) return;
      const { shouldTrigger, nextState } = evaluateDeparture(detectorRef.current, Date.now());
      detectorRef.current = nextState;
      if (!shouldTrigger) return;
      void reportViolation(eventType);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        clearTimeout(blurTimerRef.current);
        triggerDeparture("visibility_hidden");
      } else {
        detectorRef.current = evaluateReturn(detectorRef.current, true);
      }
    };

    const onWindowBlur = () => {
      if (finishing.current || dialogRef.current?.open) return;
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = setTimeout(() => {
        if (document.visibilityState === "hidden" || !document.hasFocus()) {
          triggerDeparture("window_blur");
        }
      }, BLUR_CONFIRM_DELAY_MS);
    };

    const onWindowFocus = () => {
      clearTimeout(blurTimerRef.current);
      if (document.visibilityState === "visible") {
        detectorRef.current = evaluateReturn(detectorRef.current, true);
      }
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onWindowBlur);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onWindowBlur);
      window.removeEventListener("focus", onWindowFocus);
      clearTimeout(blurTimerRef.current);
    };
  }, [lockedByViolation, reportViolation]);

  const answered = Object.values(answers).filter((a) => a.o).length;
  const marked = Object.values(answers).filter((a) => a.m).length;
  const low = remaining !== null && remaining <= 5 * 60_000;
  const current = answers[q.id] ?? { o: null, m: false };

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
        {violationCount > 0 && !lockedByViolation && (
          <p role="alert" className="mt-2 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-100 px-3 py-1.5 text-xs font-medium text-amber-900">
            <AlertTriangle className="size-4 shrink-0 text-amber-700" aria-hidden />
            <span>
              <strong>Warning Count: {violationCount}/2</strong> — Tab switch detected. Leaving the exam one more time will automatically submit your exam.
            </span>
          </p>
        )}
      </div>

      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_284px] lg:items-start">
        {/* Question */}
        <section aria-labelledby="q-title" className="min-w-0">
          <p className="text-sm text-muted-foreground">
            Question {index + 1} of {total} · {paper.marks_per_question} mark{paper.marks_per_question === 1 ? "" : "s"}
            {paper.negative_marking ? ` · −${paper.negative_marking} if wrong` : ""}
          </p>
          <h2 id="q-title" lang="bn" className="mt-2 text-lg leading-relaxed font-semibold whitespace-pre-line sm:text-xl">
            {q.text}
          </h2>
          <fieldset key={q.id} className="mt-5 space-y-3" lang="bn">
            <legend className="sr-only">Options</legend>
            {q.options.map((o) => {
              const checked = current.o === o.key;
              const inputId = `q-${q.id}-${o.key}`;
              return (
                <label
                  key={`${q.id}-${o.key}`}
                  htmlFor={inputId}
                  className={cn(
                    "relative flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border-2 p-4 transition-colors has-focus-visible:ring-3 has-focus-visible:ring-ring/50",
                    checked ? "border-primary bg-primary/5" : "hover:border-primary/40"
                  )}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name={`q-${q.id}`}
                    value={o.key}
                    checked={checked}
                    disabled={lockedByViolation}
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
              variant={current.m ? "default" : "outline"}
              disabled={lockedByViolation}
              onClick={() => update(q.id, { m: !current.m })}
              aria-pressed={current.m}
              className={cn("h-11 px-4", current.m && "bg-amber-500 text-white hover:bg-amber-600")}
            >
              <Bookmark data-icon="inline-start" aria-hidden /> {current.m ? "Marked for review" : "Mark for review"}
            </Button>
            {current.o && (
              <Button type="button" variant="ghost" disabled={lockedByViolation} onClick={() => update(q.id, { o: null })} className="h-11 px-4">
                <Eraser data-icon="inline-start" aria-hidden /> Clear answer
              </Button>
            )}
          </div>

          {/* Question navigation (fixed bar on mobile/tablet, directly below question on desktop) */}
          <nav
            aria-label="Question navigation"
            className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 p-3 backdrop-blur lg:static lg:mt-6 lg:border-t lg:border-border/60 lg:bg-transparent lg:px-0 lg:pt-5 lg:pb-0 lg:backdrop-blur-none"
          >
            <div className="mx-auto flex max-w-5xl items-center gap-2 lg:mx-0 lg:max-w-none lg:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={() => goToQuestion(index - 1)}
                disabled={lockedByViolation || index === 0}
                className="h-12 flex-1 sm:flex-none sm:px-5"
              >
                <ChevronLeft data-icon="inline-start" aria-hidden /> Previous
              </Button>
              {index < total - 1 ? (
                <Button
                  type="button"
                  disabled={lockedByViolation}
                  onClick={() => goToQuestion(index + 1)}
                  className="h-12 flex-1 sm:flex-none sm:px-5"
                >
                  Next <ChevronRight data-icon="inline-end" aria-hidden />
                </Button>
              ) : (
                <Button
                  type="button"
                  disabled={lockedByViolation}
                  onClick={() => dialogRef.current?.showModal()}
                  className="h-12 flex-1 bg-success text-white hover:bg-success/90 sm:flex-none sm:px-5"
                >
                  Submit exam
                </Button>
              )}
              <Button type="button" variant="ghost" disabled={lockedByViolation} onClick={() => dialogRef.current?.showModal()} className="h-12 px-3 lg:hidden">
                Submit
              </Button>
            </div>
          </nav>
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
            <ol className="mt-3 grid max-h-60 grid-cols-6 gap-2 overflow-y-auto p-1 sm:grid-cols-8 lg:max-h-[min(24rem,calc(100vh-21rem))] lg:grid-cols-5">
              {paper.questions.map((item, i) => {
                const a = answers[item.id];
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      disabled={lockedByViolation}
                      onClick={() => goToQuestion(i)}
                      aria-current={i === index ? "step" : undefined}
                      aria-label={`Question ${i + 1}${a?.o ? ", answered" : ", not answered"}${a?.m ? ", marked for review" : ""}`}
                      className={cn(
                        "relative flex h-10 w-full items-center justify-center rounded-lg border text-sm font-semibold tabular-nums",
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
            <Button type="button" disabled={lockedByViolation} onClick={() => dialogRef.current?.showModal()} className="mt-4 hidden h-11 w-full lg:flex">
              Submit exam
            </Button>
          </details>
        </aside>
      </div>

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

      <TabWarningModal
        open={showWarningModal && !autoSubmittedModal}
        violationCount={Math.max(1, violationCount)}
        onContinue={() => setShowWarningModal(false)}
      />

      <AutoSubmittedModal
        open={autoSubmittedModal}
        pendingSync={autoSubmitPending}
        syncError={autoSubmitError}
        submittedAt={autoSubmittedAt}
        onRetry={() => {
          const pending = pendingViolationRef.current;
          void reportViolation(pending?.eventType ?? "visibility_hidden", pending?.eventId);
        }}
        onViewResult={() => router.replace(`${resultBasePath}/${paper.attempt_id}`)}
      />
    </div>
  );
}
