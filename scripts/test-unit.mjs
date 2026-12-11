// Unit tests for pure helpers (question import, CSV, temp passwords).
// Run with: npm run test:unit   (Node 22.6+ strips TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, normalizeAnswer, parsePastedQuestions, rowsFromTable } from "../src/lib/questions.ts";
import { parseCsv, toCsv } from "../src/lib/csv.ts";
import { hashSharedPassword, hashSessionToken, signStepToken, verifySharedPassword, verifyStepToken } from "../src/lib/shared-exam-crypto.ts";
import {
  applyAnswerPatch,
  buildAnswerPayload,
  buildFullSubmissionPayload,
  getDirtyQuestionIds,
  initAnswers,
  markSnapshotSaved,
  mergeLocalDraft,
} from "../src/lib/exam-answer-sync.ts";
import {
  createInitialDetectorState,
  createViolationEventId,
  evaluateDeparture,
  evaluateReturn,
} from "../src/lib/exam-anti-cheat.ts";
import { detectPwaPlatform } from "../src/lib/pwa-platform.ts";

const row = (o = {}) => ({ question: "Q?", option_a: "a", option_b: "b", option_c: "c", option_d: "d", answer: "B", explanation: "", topic: "", ...o });

test("answers: letters, lower case, brackets, numbers and Bangla letters", () => {
  assert.equal(normalizeAnswer("b"), "B");
  assert.equal(normalizeAnswer("(c)"), "C");
  assert.equal(normalizeAnswer("Option D"), "D");
  assert.equal(normalizeAnswer("2"), "B");
  assert.equal(normalizeAnswer("ক"), "A");
  assert.equal(normalizeAnswer("E"), "");
});

test("row validation: missing option, bad answer, duplicates (in file and in exam)", () => {
  const checked = checkRows(
    [row(), row({ option_c: "" }), row({ answer: "X", question: "Other" }), row(), row({ question: "Already there" })],
    ["already there"]
  );
  assert.deepEqual(checked[0].errors, []);
  assert.match(checked[1].errors.join(), /option_c is missing/);
  assert.match(checked[2].errors.join(), /must be A, B, C or D/);
  assert.match(checked[3].errors.join(), /duplicate of line 2/);
  assert.match(checked[4].errors.join(), /already in this exam/);
});

test("same option twice is rejected", () => {
  assert.match(checkRows([row({ option_b: "A" , option_a: "a" })])[0].errors.join(), /two options are the same/);
});

test("CSV with BOM, quotes, commas, new lines and Bangla", () => {
  const csv = "﻿question,option_a,option_b,option_c,option_d,answer\n\"বাংলা, প্রশ্ন\",\"ক \"\"খ\"\"\",b,c,\"d\nd\",a\n";
  const { rows, error } = rowsFromTable(parseCsv(csv));
  assert.equal(error, undefined);
  assert.equal(rows[0].question, "বাংলা, প্রশ্ন");
  assert.equal(rows[0].option_a, 'ক "খ"');
  assert.equal(rows[0].option_d, "d\nd");
  assert.equal(checkRows(rows)[0].row.answer, "A");
});

test("missing required columns are reported", () => {
  assert.match(rowsFromTable([["question", "option_a"]]).error, /Missing column/);
});

test("pasted text parser", () => {
  const rows = parsePastedQuestions(
    "1. Choose the correct sentence.\nA) He go\nB) He goes\nC) He going\nD) He gone\nAnswer: B\nExplanation: third person\nTopic: Verb\n\n2) 'Abundant' শব্দের অর্থ?\nক) কম\nখ) প্রচুর\nগ) খালি\nঘ) ছোট\nউত্তর: খ"
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].question, "Choose the correct sentence.");
  assert.equal(rows[0].option_b, "He goes");
  assert.equal(rows[0].topic, "Verb");
  const checked = checkRows(rows);
  assert.deepEqual(checked.map((c) => c.errors), [[], []]);
  assert.equal(checked[1].row.answer, "B");
  assert.equal(rows[1].option_b, "প্রচুর");
});

test("CSV export escapes formulas and keeps Bangla", () => {
  const out = toCsv([["name", "score"], ["=HYPERLINK(1)", 5], ["নুসরাত", "a,b"]]);
  assert.ok(out.startsWith("﻿"));
  assert.match(out, /'=HYPERLINK/);
  assert.match(out, /নুসরাত,"a,b"/);
});

test("shared exam password hashing and step tokens", () => {
  const h1 = hashSharedPassword("Batch@2026");
  const h2 = hashSharedPassword("Batch@2026");
  assert.notEqual(h1, h2);
  assert.ok(verifySharedPassword("Batch@2026", h1));
  assert.ok(!verifySharedPassword("wrong", h1));
  assert.ok(!verifySharedPassword("Batch@2026", "bad-format"));

  const secret = "test-secret-key";
  const now = 1_700_000_000_000;
  const tok = signStepToken("acc-123", secret, now);
  assert.deepEqual(verifyStepToken(tok, secret, now + 60_000), { accessId: "acc-123" });
  assert.equal(verifyStepToken(tok, "other-secret", now + 60_000), null);
  assert.equal(verifyStepToken(tok, secret, now + 20 * 60_000), null);
  assert.equal(hashSessionToken("abc").length, 64);
});

test("exam answer sync: selecting, navigating, changing, clearing, and in-flight race protection", () => {
  const initial = initAnswers([
    { id: "q1", selected: null, marked: false },
    { id: "q2", selected: "B", marked: true },
    { id: "q3", selected: null, marked: false },
  ]);
  let versions = {};
  let savedVersions = {};

  // Select A on q1, then C on q3, verify q1 remains A when moving back
  let next = applyAnswerPatch(initial, versions, "q1", { o: "A" });
  let answers = next.answers;
  versions = next.versions;

  next = applyAnswerPatch(answers, versions, "q3", { o: "C" });
  answers = next.answers;
  versions = next.versions;

  assert.equal(answers.q1.o, "A");
  assert.equal(answers.q2.o, "B");
  assert.equal(answers.q2.m, true);
  assert.equal(answers.q3.o, "C");

  // Simulate snapshot starting to save q1=A and q3=C
  const dirtyBeforeSave = getDirtyQuestionIds(versions, savedVersions);
  assert.deepEqual(dirtyBeforeSave.sort(), ["q1", "q3"]);
  const snapshot1 = Object.fromEntries(dirtyBeforeSave.map((id) => [id, versions[id]]));

  // While q1=A save is still in-flight, student changes q1 from A -> B
  next = applyAnswerPatch(answers, versions, "q1", { o: "B" });
  answers = next.answers;
  versions = next.versions;

  // First save confirms snapshot1 (q1 v1, q3 v1); q1 must STILL be dirty at v2!
  savedVersions = markSnapshotSaved(savedVersions, snapshot1);
  assert.deepEqual(getDirtyQuestionIds(versions, savedVersions), ["q1"]);
  assert.deepEqual(buildAnswerPayload(answers, getDirtyQuestionIds(versions, savedVersions)), [
    { q: "q1", o: "B", m: false },
  ]);

  // Clear q3 and verify latest full submission payload includes every question's latest answer
  next = applyAnswerPatch(answers, versions, "q3", { o: null });
  answers = next.answers;
  versions = next.versions;

  const full = buildFullSubmissionPayload(["q1", "q2", "q3", "q1"], answers);
  assert.deepEqual(full, [
    { q: "q1", o: "B", m: false },
    { q: "q2", o: "B", m: true },
    { q: "q3", o: null, m: false },
  ]);
});

test("exam answer sync: localStorage draft restoration preserves unsynced changes after refresh", () => {
  const server = initAnswers([
    { id: "q1", selected: "A", marked: false },
    { id: "q2", selected: null, marked: false },
  ]);
  const restored = mergeLocalDraft(server, {
    answers: {
      q1: { o: "D", m: true },
      q2: { o: "C", m: false },
      unknown: { o: "A", m: false },
    },
    dirty: ["q1", "q1", "unknown"],
  });

  // q1 had dirty local change D; q2 wasn't marked dirty so keeps server state
  assert.deepEqual(restored.answers.q1, { o: "D", m: true });
  assert.deepEqual(restored.answers.q2, { o: null, m: false });
  assert.deepEqual(restored.restoredIds, ["q1"]);
  assert.deepEqual(getDirtyQuestionIds(restored.versions, {}), ["q1"]);
});

test("anti-cheat detector: triggers once per tab switch, deduplicates blur+visibility, rearms on return", () => {
  let state = createInitialDetectorState();

  // First departure at t=10_000 triggers
  const first = evaluateDeparture(state, 10_000);
  assert.equal(first.shouldTrigger, true);
  state = first.nextState;

  // Duplicate event (e.g. window.blur right after visibilitychange) while still away does not trigger
  const dupWhileAway = evaluateDeparture(state, 10_150);
  assert.equal(dupWhileAway.shouldTrigger, false);

  // Student returns at t=11_000
  state = evaluateReturn(state, true);
  assert.equal(state.awayActive, false);

  // Too-rapid re-trigger within 2000ms cooldown does not count
  const withinCooldown = evaluateDeparture(state, 11_500);
  assert.equal(withinCooldown.shouldTrigger, false);
  state = evaluateReturn(withinCooldown.nextState, true);

  // Second distinct departure after cooldown triggers 2nd violation
  const second = evaluateDeparture(state, 12_500);
  assert.equal(second.shouldTrigger, true);

  // Event IDs are unique and satisfy DB check constraint (8..100 chars)
  const id1 = createViolationEventId("12345678-aaaa-bbbb-cccc-1234567890ab");
  const id2 = createViolationEventId("12345678-aaaa-bbbb-cccc-1234567890ab");
  assert.notEqual(id1, id2);
  assert.ok(id1.length >= 8 && id1.length <= 100);
});

test("pwa platform detection: Android, iPhone, iPadOS, Mac, Windows", () => {
  assert.equal(detectPwaPlatform("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/125.0"), "android");
  assert.equal(detectPwaPlatform("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) Safari/605.1.15"), "ios");
  assert.equal(detectPwaPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15", 5), "ios");
  assert.equal(detectPwaPlatform("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) Chrome/124.0", 0), "mac");
  assert.equal(detectPwaPlatform("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Edg/124.0", 0), "windows");
});
