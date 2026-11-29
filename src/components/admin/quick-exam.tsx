"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileUp, LoaderCircle } from "lucide-react";
import { createExamFromRows } from "@/app/admin/exams/actions";
import { parseCsv } from "@/lib/csv";
import { checkRows, rowsFromTable, SAMPLE_QUESTIONS_CSV, type CheckedRow } from "@/lib/questions";
import { Button } from "@/components/ui/button";
import { FormAlert } from "@/components/auth/form-parts";
import { Field, TextInput } from "./fields";
import { useToast } from "./toast";

type Option = { value: string; label: string };

/** Upload a CSV/Excel file -> preview -> one click creates (and publishes) the exam. */
export function QuickExamFromFile({ batches }: { batches: Option[] }) {
  const router = useRouter();
  const toast = useToast();
  const [checked, setChecked] = useState<CheckedRow[] | null>(null);
  const [error, setError] = useState<string>();
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState("30");
  const [negative, setNegative] = useState("0");
  const [batchIds, setBatchIds] = useState<string[]>([]);
  const [publish, setPublish] = useState(true);
  const [pending, start] = useTransition();

  const valid = checked?.filter((c) => c.errors.length === 0) ?? [];
  const invalid = checked ? checked.length - valid.length : 0;

  async function onFile(file?: File) {
    setError(undefined);
    setChecked(null);
    if (!file) return;
    try {
      const table = /\.xlsx$/i.test(file.name)
        ? ((await (await import("read-excel-file/browser")).readSheet(file)) as unknown[][])
        : parseCsv(await file.text());
      const { rows, error: e } = rowsFromTable(table);
      if (e) return setError(e);
      if (!rows.length) return setError("No questions found in the file.");
      setChecked(checkRows(rows));
      if (!title) setTitle(file.name.replace(/\.(csv|xlsx)$/i, "").replace(/[_-]+/g, " ").trim());
    } catch {
      setError("Could not read the file. Save it as CSV UTF-8 or .xlsx.");
    }
  }

  function create() {
    if (!title.trim()) return setError("Enter the exam title.");
    if (!batchIds.length) return setError("Tick at least one batch: only students of those batches will see the exam.");
    setError(undefined);
    start(async () => {
      const res = await createExamFromRows(
        { title, durationMinutes: Number(duration), negativeMarking: Number(negative), batchIds, publish },
        valid.map((c) => c.row)
      );
      if (res.error) setError(res.error);
      else {
        toast("success", res.success ?? "Exam created.");
        router.push(`/admin/exams/${res.examId}?created=1`);
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Columns: <code>question, option_a, option_b, option_c, option_d, answer, explanation, topic</code> (answer = A/B/C/D).{" "}
        <a
          href={`data:text/csv;charset=utf-8,${encodeURIComponent("﻿" + SAMPLE_QUESTIONS_CSV)}`}
          download="questions-sample.csv"
          className="font-semibold text-primary hover:underline"
        >
          Download sample file
        </a>
      </p>
      <label className="flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-sm font-medium hover:border-primary/50">
        <FileUp className="size-5 text-primary" aria-hidden />
        Choose CSV or Excel file
        <input type="file" accept=".csv,.xlsx" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} />
      </label>

      {checked && (
        <>
          <p className="text-sm">
            <strong className="text-success">{valid.length} questions ready</strong>
            {invalid > 0 && (
              <span className="ml-2 text-destructive">
                · {invalid} skipped ({checked.filter((c) => c.errors.length).slice(0, 3).map((c) => `line ${c.line}: ${c.errors[0]}`).join("; ")})
              </span>
            )}
          </p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Exam title" className="sm:col-span-3">
              <TextInput value={title} onChange={(e) => setTitle(e.target.value)} />
            </Field>
            <Field label="Time (minutes)">
              <TextInput type="number" min={1} value={duration} onChange={(e) => setDuration(e.target.value)} />
            </Field>
            <Field label="Negative mark per wrong (0 = off)">
              <TextInput type="number" step="0.05" min={0} value={negative} onChange={(e) => setNegative(e.target.value)} />
            </Field>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Which batches can take it?</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              {batches.map((b) => (
                <label key={b.value} className="flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm">
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    checked={batchIds.includes(b.value)}
                    onChange={(e) => setBatchIds((ids) => (e.target.checked ? [...ids, b.value] : ids.filter((x) => x !== b.value)))}
                  />
                  {b.label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <input type="checkbox" className="size-5 accent-primary" checked={publish} onChange={(e) => setPublish(e.target.checked)} />
            Publish now (students can start it immediately)
          </label>
          <Button type="button" onClick={create} disabled={pending || !valid.length} className="h-12 px-6">
            {pending && <LoaderCircle className="animate-spin" aria-hidden />}
            Create exam with {valid.length} questions
          </Button>
        </>
      )}
      {error && <FormAlert type="error">{error}</FormAlert>}
    </div>
  );
}
