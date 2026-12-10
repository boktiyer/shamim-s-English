/**
 * Pure answer-sync state helpers for ExamRunner.
 * Keeps question answers versioned so in-flight autosaves never discard newer
 * selections and every navigation/submit always persists the latest answer.
 */

export type Letter = "A" | "B" | "C" | "D";
export type Answer = { o: Letter | null; m: boolean };
export type AnswerPayloadItem = { q: string; o: Letter | null; m: boolean };
export type LocalDraft = { answers: Record<string, Answer>; dirty: string[] };

export function initAnswers(questions: { id: string; selected: Letter | null; marked: boolean }[]): Record<string, Answer> {
  return Object.fromEntries(questions.map((q) => [q.id, { o: q.selected, m: q.marked }]));
}

export function applyAnswerPatch(
  answers: Record<string, Answer>,
  versions: Record<string, number>,
  id: string,
  patch: Partial<Answer>
): { answers: Record<string, Answer>; versions: Record<string, number> } {
  const prev = answers[id] ?? { o: null, m: false };
  return {
    answers: { ...answers, [id]: { ...prev, ...patch } },
    versions: { ...versions, [id]: (versions[id] ?? 0) + 1 },
  };
}

export function getDirtyQuestionIds(versions: Record<string, number>, savedVersions: Record<string, number>): string[] {
  return Object.keys(versions).filter((id) => (versions[id] ?? 0) > (savedVersions[id] ?? 0));
}

export function buildAnswerPayload(answers: Record<string, Answer>, ids: string[]): AnswerPayloadItem[] {
  return [...new Set(ids)].map((id) => ({
    q: id,
    o: answers[id]?.o ?? null,
    m: answers[id]?.m ?? false,
  }));
}

export function buildFullSubmissionPayload(questionIds: string[], answers: Record<string, Answer>): AnswerPayloadItem[] {
  return buildAnswerPayload(answers, questionIds);
}

export function markSnapshotSaved(
  savedVersions: Record<string, number>,
  snapshotVersions: Record<string, number>
): Record<string, number> {
  const next = { ...savedVersions };
  for (const [id, ver] of Object.entries(snapshotVersions)) {
    next[id] = Math.max(next[id] ?? 0, ver);
  }
  return next;
}

export function mergeLocalDraft(
  serverAnswers: Record<string, Answer>,
  localDraft: LocalDraft | null
): { answers: Record<string, Answer>; versions: Record<string, number>; restoredIds: string[] } {
  const merged = { ...serverAnswers };
  const versions: Record<string, number> = {};
  const restoredIds: string[] = [];

  if (localDraft?.dirty?.length) {
    for (const id of new Set(localDraft.dirty)) {
      if (merged[id] && localDraft.answers?.[id]) {
        const draft = localDraft.answers[id];
        merged[id] = {
          o: draft.o ?? null,
          m: Boolean(draft.m),
        };
        versions[id] = 1;
        restoredIds.push(id);
      }
    }
  }

  return { answers: merged, versions, restoredIds };
}
