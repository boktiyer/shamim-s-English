import { Suspense } from "react";
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/dal";
import { getSiteConfig, toEditable } from "@/lib/site-settings";
import { DashboardSkeleton, PageHeader, Panel } from "@/components/dashboard/ui";
import { AdminForm } from "@/components/admin/forms";
import { Field, TextArea, TextInput } from "@/components/admin/fields";
import { saveSiteSettings } from "./actions";

export const metadata: Metadata = { title: "Site Settings" };

export default function SettingsPage() {
  return (
    <Suspense fallback={<DashboardSkeleton />}>
      <Settings />
    </Suspense>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
      <legend className="px-1 font-semibold">{title}</legend>
      {hint && <p className="-mt-2 text-sm text-muted-foreground">{hint}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

async function Settings() {
  await requireAdmin("/admin/settings");
  const s = toEditable(await getSiteConfig());

  return (
    <div className="space-y-6">
      <PageHeader title="Site Settings" description="Contact details, payment numbers, links and numbers shown on the website. Leave a field empty to hide it." />
      <Panel>
        <AdminForm action={saveSiteSettings} submitLabel="Save settings">
          <div className="space-y-6">
            <Group title="General">
              <Field label="Tagline (hero badge)" className="sm:col-span-2">
                <TextInput name="tagline" defaultValue={s.tagline} maxLength={160} />
              </Field>
            </Group>

            <Group title="Contact">
              <Field label="Phone"><TextInput name="contact.phone" defaultValue={s.contact.phone} /></Field>
              <Field label="Contact email"><TextInput name="contact.email" type="email" defaultValue={s.contact.email} /></Field>
              <Field label="WhatsApp number (with 880, digits only)"><TextInput name="contact.whatsappNumber" inputMode="numeric" defaultValue={s.contact.whatsappNumber} placeholder="8801713620014" /></Field>
              <Field label="Messenger link"><TextInput name="contact.messengerUrl" type="url" defaultValue={s.contact.messengerUrl} placeholder="https://m.me/yourpage" /></Field>
              <Field label="WhatsApp pre-filled message" className="sm:col-span-2"><TextInput name="contact.whatsappMessage" defaultValue={s.contact.whatsappMessage} /></Field>
              <Field label="Opening hours (shown to visitors)"><TextInput name="contact.hours" defaultValue={s.contact.hours} placeholder="Sat–Thu, 3 PM – 9 PM" /></Field>
              <Field label="Opening hours for Google (one per line)"><TextArea name="contact.openingHours" defaultValue={s.contact.openingHours.join("\n")} placeholder="Sa-Th 15:00-21:00" className="min-h-11" /></Field>
            </Group>

            <Group title="Address & map">
              <Field label="Full address" className="sm:col-span-2"><TextInput name="address.full" defaultValue={s.address.full} /></Field>
              <Field label="Street"><TextInput name="address.street" defaultValue={s.address.street} /></Field>
              <Field label="City"><TextInput name="address.locality" defaultValue={s.address.locality} /></Field>
              <Field label="Region"><TextInput name="address.region" defaultValue={s.address.region} /></Field>
              <Field label="Country code"><TextInput name="address.country" defaultValue={s.address.country} maxLength={2} /></Field>
              <Field label="Google Maps embed link (optional; otherwise built from the address)" className="sm:col-span-2"><TextInput name="address.mapEmbedUrl" type="url" defaultValue={s.address.mapEmbedUrl} /></Field>
            </Group>

            <Group title="Payment numbers" hint="Shown on the Enroll, Book and How-to-enroll sections. Empty = method hidden.">
              <Field label="bKash"><TextInput name="payments.bkash" inputMode="numeric" defaultValue={s.payments.bkash} /></Field>
              <Field label="Nagad"><TextInput name="payments.nagad" inputMode="numeric" defaultValue={s.payments.nagad} /></Field>
              <Field label="Rocket"><TextInput name="payments.rocket" inputMode="numeric" defaultValue={s.payments.rocket} /></Field>
            </Group>

            <Group title="Social links">
              <Field label="Facebook page"><TextInput name="social.facebook" type="url" defaultValue={s.social.facebook} /></Field>
              <Field label="Facebook group"><TextInput name="social.facebookGroup" type="url" defaultValue={s.social.facebookGroup} /></Field>
              <Field label="YouTube"><TextInput name="social.youtube" type="url" defaultValue={s.social.youtube} /></Field>
              <Field label="Instagram"><TextInput name="social.instagram" type="url" defaultValue={s.social.instagram} /></Field>
              <Field label="Telegram"><TextInput name="social.telegram" type="url" defaultValue={s.social.telegram} /></Field>
              <Field label="Free sample class (YouTube link)"><TextInput name="sampleClassYoutubeUrl" type="url" defaultValue={s.sampleClassYoutubeUrl} /></Field>
            </Group>

            <Group title="Numbers on the homepage" hint="Only real, verifiable numbers. The rating is hidden unless both a value and its source are set.">
              <Field label="Students (before online enrollments)"><TextInput name="stats.studentBase" type="number" min={0} defaultValue={s.stats.studentBase} /></Field>
              <Field label="Years teaching"><TextInput name="stats.yearsTeaching" type="number" min={0} defaultValue={s.stats.yearsTeaching} /></Field>
              <Field label="GPA 5 in English (count)"><TextInput name="stats.gpa5Count" type="number" min={0} defaultValue={s.stats.gpa5Count} /></Field>
              <Field label="Average rating (1–5)"><TextInput name="stats.ratingValue" type="number" step="0.1" min={1} max={5} defaultValue={s.stats.ratingValue} /></Field>
              <Field label="Rating source (e.g. Facebook page reviews)" className="sm:col-span-2"><TextInput name="stats.ratingSource" defaultValue={s.stats.ratingSource} /></Field>
            </Group>
          </div>
        </AdminForm>
      </Panel>
    </div>
  );
}
