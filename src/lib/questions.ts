/**
 * MCQ question import helpers, shared by the browser (preview) and the
 * server (which re-validates everything before saving). Plain functions,
 * no dependencies, safe for Bangla (UTF-8) text.
 */

export const QUESTION_COLUMNS = ["question", "option_a", "option_b", "option_c", "option_d", "answer", "explanation", "topic"] as const;

export type QuestionRow = {
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  answer: string;
  explanation: string;
  topic: string;
};

export type CheckedRow = { line: number; row: QuestionRow; errors: string[] };

const LIMITS = { question: 4000, option: 1000, explanation: 4000, topic: 120 };
const BANGLA_ANSWERS: Record<string, string> = { "ক": "A", "খ": "B", "গ": "C", "ঘ": "D" };

/** "a", "(B)", "option c", "ক" ... -> "A".."D" (or "" if not recognisable). */
export function normalizeAnswer(v: string) {
  const t = v.trim().replace(/^option\s*/i, "").replace(/[().\s]/g, "");
  if (BANGLA_ANSWERS[t]) return BANGLA_ANSWERS[t];
  const up = t.toUpperCase();
  if (["A", "B", "C", "D"].includes(up)) return up;
  if (["1", "2", "3", "4"].includes(up)) return "ABCD"[Number(up) - 1];
  return "";
}

/** Same text ignoring spaces/case: used to detect duplicate questions. */
export const questionKey = (text: string) => text.normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase();

const clean = (v: unknown) => (v == null ? "" : String(v)).normalize("NFC").trim();

/** Turns header + rows (from CSV or XLSX) into question rows. Returns an error if columns are missing. */
export function rowsFromTable(table: unknown[][]): { rows: QuestionRow[]; error?: string } {
  const [header, ...body] = table;
  if (!header) return { rows: [], error: "The file is empty." };
  const keys = header.map((h) => clean(h).toLowerCase().replace(/\s+/g, "_"));
  const missing = QUESTION_COLUMNS.filter((c) => !["explanation", "topic"].includes(c) && !keys.includes(c));
  if (missing.length) {
    return { rows: [], error: `Missing column(s): ${missing.join(", ")}. The first row must be: ${QUESTION_COLUMNS.join(", ")}` };
  }
  const rows = body
    .filter((r) => r.some((v) => clean(v) !== ""))
    .map((r) => Object.fromEntries(QUESTION_COLUMNS.map((c) => [c, clean(r[keys.indexOf(c)])])) as QuestionRow);
  return { rows };
}

/** Validates every row; `existing` = question texts already in the exam. */
export function checkRows(rows: QuestionRow[], existing: string[] = [], firstLine = 2): CheckedRow[] {
  const seen = new Map<string, number>();
  const existingKeys = new Set(existing.map(questionKey));
  return rows.map((raw, i) => {
    const line = firstLine + i;
    const row = { ...raw, answer: normalizeAnswer(raw.answer) };
    const errors: string[] = [];
    if (!row.question) errors.push("question is empty");
    else if (row.question.length > LIMITS.question) errors.push("question is too long");
    for (const k of ["option_a", "option_b", "option_c", "option_d"] as const) {
      if (!row[k]) errors.push(`${k} is missing`);
      else if (row[k].length > LIMITS.option) errors.push(`${k} is too long`);
    }
    if (!row.answer) errors.push(`answer "${raw.answer}" must be A, B, C or D`);
    if (row.explanation.length > LIMITS.explanation) errors.push("explanation is too long");
    if (row.topic.length > LIMITS.topic) errors.push("topic is too long");
    const opts = [row.option_a, row.option_b, row.option_c, row.option_d].filter(Boolean).map(questionKey);
    if (new Set(opts).size !== opts.length) errors.push("two options are the same");
    if (row.question) {
      const key = questionKey(row.question);
      if (existingKeys.has(key)) errors.push("already in this exam");
      else if (seen.has(key)) errors.push(`duplicate of line ${seen.get(key)}`);
      else seen.set(key, line);
    }
    return { line, row, errors };
  });
}

/**
 * Parses pasted questions. Blocks separated by blank lines, e.g.
 *
 *   1. Choose the correct sentence.
 *   A) He go   B) He goes ...   (or a. / (a) / ক) on separate lines)
 *   Answer: B
 *   Explanation: ...   (optional)
 *   Topic: Verb        (optional)
 */
export function parsePastedQuestions(text: string): QuestionRow[] {
  const blocks = text.normalize("NFC").replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const optionRe = /^\(?([A-Da-dকখগঘ])[).:\]]\s*(.+)$/;
  return blocks.map((block) => {
    const row: QuestionRow = { question: "", option_a: "", option_b: "", option_c: "", option_d: "", answer: "", explanation: "", topic: "" };
    const questionLines: string[] = [];
    for (const rawLine of block.split("\n")) {
      const line = rawLine.trim();
      if (!line) continue;
      const ans = line.match(/^(?:answer|ans|correct|উত্তর)\s*[:：-]\s*(.+)$/i);
      const exp = line.match(/^(?:explanation|exp|ব্যাখ্যা)\s*[:：-]\s*(.+)$/i);
      const top = line.match(/^(?:topic|বিষয়)\s*[:：-]\s*(.+)$/i);
      const opt = line.match(optionRe);
      if (ans) row.answer = ans[1].trim();
      else if (exp) row.explanation = exp[1].trim();
      else if (top) row.topic = top[1].trim();
      else if (opt && questionLines.length) {
        const letter = normalizeAnswer(opt[1]);
        const key = `option_${letter.toLowerCase()}` as keyof QuestionRow;
        if (letter) row[key] = opt[2].trim();
      } else if (!row.option_a) questionLines.push(line.replace(/^(?:Q\.?\s*)?\d+\s*[.)]\s*/i, ""));
      else if (row.explanation) row.explanation += ` ${line}`;
    }
    row.question = questionLines.join(" ");
    return row;
  });
}

export const SAMPLE_QUESTIONS_CSV =
  "question,option_a,option_b,option_c,option_d,answer,explanation,topic\n" +
  '"Choose the correct sentence.",He go to school.,He goes to school.,He going to school.,He gone to school.,B,"Third person singular takes -s/-es.",Subject-verb agreement\n' +
  '"\'Abundant\' শব্দের সমার্থক কোনটি?",Scarce,Plentiful,Rare,Empty,B,"Abundant = প্রচুর = Plentiful",Vocabulary\n';
