import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { RegistrationForm } from "@/components/auth/registration-form";
import { getActiveBatches } from "@/lib/batches";
import { getSiteConfig } from "@/lib/site-settings";

export const metadata: Metadata = {
  title: "Register for a batch",
  description: "Request admission to Shamim's English HSC 1st Year, HSC 2nd Year or Admission batch.",
  alternates: { canonical: "/register" },
};

export default function RegisterPage() {
  return (
    <AuthCard
      title="Register for a batch"
      description="ভর্তির আবেদন করো। After approval you'll get your Student ID and password."
      footer={
        <>
          Already have a Student ID?{" "}
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
        <Form />
      </Suspense>
    </AuthCard>
  );
}

async function Form() {
  const [batches, cfg] = await Promise.all([getActiveBatches(), getSiteConfig()]);
  const activePaymentMethods = cfg.links.activePaymentMethods;
  return (
    <RegistrationForm
      batches={batches.map((b) => ({ value: b.id, label: b.name }))}
      paymentMethods={activePaymentMethods.map((m) => ({ value: m.id, label: `${m.name} (${m.number})` }))}
    />
  );
}
