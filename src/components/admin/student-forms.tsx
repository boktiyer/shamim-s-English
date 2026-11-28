"use client";

import { useState } from "react";
import { createStudent, importStudents, saveBatch, type AccountState } from "@/app/admin/account-actions";
import { Field, Select, TextInput } from "./fields";
import { AccountForm } from "./account-forms";

type Option = { value: string; label: string };

const err = (s: AccountState, k: string) =>
  s.fieldErrors?.[k]?.[0] ? <span className="text-sm text-destructive">{s.fieldErrors[k]![0]}</span> : null;

export function AddStudentForm({ batches }: { batches: Option[] }) {
  return (
    <AccountForm action={createStudent} submitLabel="Create student">
      {(s) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name">
            <TextInput name="fullName" required defaultValue={s.values?.fullName} aria-invalid={!!s.fieldErrors?.fullName} />
            {err(s, "fullName")}
          </Field>
          <Field label="Mobile number">
            <TextInput name="phone" type="tel" inputMode="tel" placeholder="01712345678" required defaultValue={s.values?.phone} aria-invalid={!!s.fieldErrors?.phone} />
            {err(s, "phone")}
          </Field>
          <Field label="Email (optional, credentials are emailed if set)">
            <TextInput name="email" type="email" defaultValue={s.values?.email} aria-invalid={!!s.fieldErrors?.email} />
            {err(s, "email")}
          </Field>
          <Field label="College (optional)">
            <TextInput name="college" defaultValue={s.values?.college} />
          </Field>
          <Field label="Batch" className="sm:col-span-2">
            <Select name="batchId" required defaultValue={s.values?.batchId ?? ""} options={[{ value: "", label: "Choose a batch" }, ...batches]} aria-invalid={!!s.fieldErrors?.batchId} />
            {err(s, "batchId")}
          </Field>
        </div>
      )}
    </AccountForm>
  );
}

export function ImportStudentsForm() {
  return (
    <AccountForm action={importStudents} submitLabel="Import students" resetOnSuccess={false}>
      {() => (
        <Field label="CSV file (UTF-8)">
          <input
            name="file"
            type="file"
            accept=".csv,text/csv"
            required
            className="block w-full text-sm file:mr-3 file:h-11 file:rounded-lg file:border-0 file:bg-primary file:px-4 file:font-semibold file:text-primary-foreground"
          />
        </Field>
      )}
    </AccountForm>
  );
}

export type BatchFormValues = {
  id?: string;
  name?: string;
  slug?: string;
  category?: string | null;
  id_prefix?: string;
  id_digits?: number;
  next_serial?: number;
  status?: string;
  start_date?: string | null;
  end_date?: string | null;
  course_id?: string | null;
};

const categories = [
  { value: "", label: "—" },
  { value: "hsc_1st", label: "HSC 1st Year" },
  { value: "hsc_2nd", label: "HSC 2nd Year" },
  { value: "admission", label: "Admission" },
];

/** Create/edit a batch with a live preview of the next Student ID. */
export function BatchForm({ batch, courses }: { batch?: BatchFormValues; courses: Option[] }) {
  const [prefix, setPrefix] = useState(batch?.id_prefix ?? "");
  const [digits, setDigits] = useState(batch?.id_digits ?? 3);
  const [serial, setSerial] = useState(batch?.next_serial ?? 1);
  const preview = `${prefix.toUpperCase()}${String(serial).padStart(digits, "0")}`;

  return (
    <AccountForm action={saveBatch} submitLabel={batch?.id ? "Save batch" : "Create batch"} resetOnSuccess={!batch?.id}>
      {(s) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="id" value={batch?.id ?? ""} />
          <Field label="Name">
            <TextInput name="name" required defaultValue={s.values?.name ?? batch?.name} placeholder="HSC 2nd Year (HSC 2027)" />
            {err(s, "name")}
          </Field>
          <Field label="Slug (used in links)">
            <TextInput name="slug" required defaultValue={s.values?.slug ?? batch?.slug} placeholder="hsc-2027" />
            {err(s, "slug")}
          </Field>
          <Field label="ID prefix">
            <TextInput name="idPrefix" required value={prefix} onChange={(e) => setPrefix(e.target.value)} className="font-mono uppercase" />
            {err(s, "idPrefix")}
          </Field>
          <Field label="Digits after prefix">
            <TextInput name="idDigits" type="number" min={2} max={8} required value={digits} onChange={(e) => setDigits(Number(e.target.value) || 3)} />
          </Field>
          <Field label="Next serial number">
            <TextInput name="nextSerial" type="number" min={1} required value={serial} onChange={(e) => setSerial(Math.max(1, Number(e.target.value) || 1))} />
          </Field>
          <div className="flex items-end">
            <p className="w-full rounded-lg bg-muted px-4 py-2.5 text-sm">
              Next Student ID: <strong className="font-mono text-base">{preview}</strong>
            </p>
          </div>
          <Field label="Category">
            <Select name="category" defaultValue={batch?.category ?? ""} options={categories} />
          </Field>
          <Field label="Status">
            <Select name="status" defaultValue={batch?.status ?? "active"} options={[{ value: "active", label: "Active (open)" }, { value: "archived", label: "Archived (closed)" }]} />
          </Field>
          <Field label="Start date">
            <TextInput name="startDate" type="date" defaultValue={batch?.start_date ?? ""} />
          </Field>
          <Field label="End date">
            <TextInput name="endDate" type="date" defaultValue={batch?.end_date ?? ""} />
          </Field>
          <Field label="Linked course (optional)" className="sm:col-span-2">
            <Select name="courseId" defaultValue={batch?.course_id ?? ""} options={[{ value: "", label: "None" }, ...courses]} />
          </Field>
        </div>
      )}
    </AccountForm>
  );
}
