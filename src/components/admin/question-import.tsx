"use client";

import { useState, useTransition } from "react";
import { FileUp, LoaderCircle, ClipboardPaste } from "lucide-react";
import { importQuestions } from "@/app/admin/exams/actions";
import { parseCsv } from "@/lib/csv";
import { checkRows, parsePastedQuestions, rowsFromTable, SAMPLE_QUESTIONS_CSV, type CheckedRow } from "@/lib/questions";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { TextArea } from "./fields";
import { useToast } from "./toast";
import { cn } from "@/lib/utils";

/**
 * Bulk question import: CSV/XLSX upload or pasted text -> preview with
 * row-level errors -> import only the valid rows after confirmation.
 * The server validates every row again.
 */
export function QuestionImport({ examId, existing }: { examId: string; existing: string[] }) {
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [checked, setChecked] = useState<CheckedRow[] | null>(null);
  const [error, setError] = useState<string>();
  const [pasted, setPasted] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();

  const valid = checked?.filter((c) => c.errors.length === 0) ?? [];
  const invalid = (checked?.length ?? 0) - valid.length;

  async function onFile(file: File | undefined) {
    setError(undefined);
    setChecked(null);
    if (!file) return;
    if (file.size > 5_000_000) return setError("File is too large (max 5 MB).");
    try {
      let table: unknown[][];
      if (/\.xlsx$/i.test(file.name)) {
        const { readSheet } = await import("read-excel-file/browser");
        table = (await readSheet(file)) as unknown[][];
      } else if (/\.csv$/i.test(file.name) || file.type.includes("csv")) {
        table = parseCsv(await file.text());
      } else {
        return setError("Choose a .csv or .xlsx file.");
      }
      const { rows, error: tableError } = rowsFromTable(table);
      if (tableError) return setError(tableError);
      if (!rows.length) return setError("No questions found in the file.");
      setChecked(checkRows(rows, existing));
    } catch (e) {
      console.error(e);
      setError("Could not read this file. Save it as CSV UTF-8 or .xlsx and try again.");
    }
  }

  function onPreviewPaste() {
    setError(undefined);
    const rows = parsePastedQuestions(pasted);
    if (!rows.length) return setError("Nothing to import. Separate questions with a blank line.");
    setChecked(checkRows(rows, existing, 1));
  }

  function onImport() {
    if (!valid.length) return;
    if (!window.confirm(`Import ${valid.length} valid question(s)${invalid ? ` and skip ${invalid} with errors` : ""}?`)) return;
    start(async () => {
      const res = await importQuestions(examId, valid.map((c) => c.row));
      if (res.error) toast("error", res.error);
      else {
        toast("success", res.success ?? "Imported.");
        setChecked(null);
        setPasted("");
      }
    });
  }

  const tab = (m: "file" | "paste", label: string, Icon: typeof FileUp) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === m}
      onClick={() => {
        setMode(m);
        setChecked(null);
        setError(undefined);
      }}
      className={cn("flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-medium", mode === m ? "bg-primary text-primary-foreground" : "border bg-background hover:bg-accent")}
    >
      <Icon className="size-4" aria-hidden /> {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Import method" className="flex flex-wrap gap-2">
        {tab("file", "Upload CSV / Excel", FileUp)}
        {tab("paste", "Paste text", ClipboardPaste)}
      </div>

      {mode === "file" ? (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Columns (first row): <code>question, option_a, option_b, option_c, option_d, answer, explanation, topic</code>. Answer = A/B/C/D.
          </p>
          <input
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block w-full text-sm file:mr-3 file:h-11 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:font-semibold file:text-primary-foreground"
            aria-label="Question file"
          />
          <a
            href={`data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + SAMPLE_QUESTIONS_CSV)}`}
            download="questions-sample.csv"
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
          >
            Download sample file
          </a>
        </div>
      ) : (
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            One question per block, blank line between questions. Options as <code>A)</code>, <code>a.</code>, <code>(a)</code> or <code>ক)</code>; then <code>Answer: B</code>, optional <code>Explanation:</code> and <code>Topic:</code>.
          </p>
          <TextArea
            value={pasted}
            onChange={(e) => setPasted(e.target.value)}
            lang="bn"
            className="min-h-48 font-mono text-sm"
            placeholder={"1. Choose the correct sentence.\nA) He go to school.\nB) He goes to school.\nC) He going to school.\nD) He gone to school.\nAnswer: B\nExplanation: Third person singular takes -s.\nTopic: Verb"}
            aria-label="Pasted questions"
          />
          <Button type="button" variant="outline" onClick={onPreviewPaste} className="h-11 px-5">
            Preview
          </Button>
        </div>
      )}

      {error && <FormAlert type="error">{error}</FormAlert>}

      {checked && (
        <div className="space-y-3">
          <p className="text-sm">
            <strong className="text-success">{valid.length} valid</strong>
            {invalid > 0 && <strong className="ml-3 text-destructive">{invalid} with errors (will be skipped)</strong>}
          </p>
          <div className="max-h-[28rem] overflow-auto rounded-xl border">
            <table className="w-full text-sm" lang="bn">
              <thead className="sticky top-0 bg-muted text-left text-xs uppercase">
                <tr>
                  <th className="px-3 py-2">Line</th>
                  <th className="px-3 py-2">Question</th>
                  <th className="px-3 py-2">Ans</th>
                  <th className="px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {checked.map((c) => (
                  <tr key={c.line} className={c.errors.length ? "bg-destructive/5" : undefined}>
                    <td className="px-3 py-2 align-top tabular-nums">{c.line}</td>
                    <td className="max-w-md px-3 py-2 align-top">
                      <p className="line-clamp-2">{c.row.question || <em className="text-muted-foreground">empty</em>}</p>
                      <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">
                        A) {c.row.option_a} · B) {c.row.option_b} · C) {c.row.option_c} · D) {c.row.option_d}
                      </p>
                    </td>
                    <td className="px-3 py-2 align-top font-semibold">{c.row.answer || "?"}</td>
                    <td className="px-3 py-2 align-top text-xs">
                      {c.errors.length ? <span className="text-destructive">{c.errors.join("; ")}</span> : <span className="text-success">OK</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button type="button" onClick={onImport} disabled={!valid.length || pending} className="h-11 px-5">
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            Import {valid.length} question{valid.length === 1 ? "" : "s"}
          </Button>
        </div>
      )}
    </div>
  );
}
