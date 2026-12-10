// Unit tests for pure helpers (question import, CSV, temp passwords).
// Run with: npm run test:unit   (Node 22.6+ strips TypeScript types)
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, normalizeAnswer, parsePastedQuestions, rowsFromTable } from "../src/lib/questions.ts";
import { parseCsv, toCsv } from "../src/lib/csv.ts";
import { hashSharedPassword, hashSessionToken, signStepToken, verifySharedPassword, verifyStepToken } from "../src/lib/shared-exam-crypto.ts";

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
