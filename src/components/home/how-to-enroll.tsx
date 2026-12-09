import Link from "next/link";
import { getSiteConfig } from "@/lib/site-settings";
import { Section } from "@/components/layout/section";
import { CopyButton } from "@/components/shared/copy-button";
import { Reveal } from "@/components/shared/scroll-reveal";
import { buttonClass } from "@/lib/button-class";

/** Step-by-step enrollment + manual payment numbers (all from site-config). */
export async function HowToEnroll() {
  const siteConfig = await getSiteConfig();
  const { telHref, whatsappHref } = siteConfig.links;
  const methods = siteConfig.links.activePaymentMethods;
  const steps = [
    { title: "Create a free account", text: "Register with your name and phone number." },
    { title: "Choose your course", text: "Open the course and tap “Enroll Now”." },
    methods.length
      ? {
          title: `Send Money via ${methods.map((m) => m.name).join(" / ")}`,
          text: "Send the course fee to the number shown here using “Send Money”.",
        }
      : { title: "Pay the course fee", text: "Follow the payment options shown on the Enroll page." },
    {
      title: "Submit the Transaction ID",
      text: "Enter the Transaction ID (TrxID) and your sending number on the Enroll page. Your course unlocks after we verify it.",
    },
  ];

  return (
    <Section
      id="enroll"
      eyebrow="How to enroll"
      title="ভর্তি হওয়ার নিয়ম"
      description="Four simple steps. Need help? Call or WhatsApp us any time."
    >
      <div className="grid gap-8 lg:grid-cols-2">
        <ol className="space-y-4">
          {steps.map((step, i) => (
            <li key={step.title}>
              <Reveal variant="left" delay={i * 90}>
                <div className="card-lift flex gap-4 rounded-2xl border bg-card p-5">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-heading text-lg font-bold text-primary-foreground">
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="font-semibold">{step.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.text}</p>
                  </div>
                </div>
              </Reveal>
            </li>
          ))}
        </ol>

        <Reveal variant="right" delay={120} className="flex flex-col gap-4 rounded-2xl border bg-muted/40 p-6">
          <h3 className="text-h3">Payment numbers</h3>
          {methods.length ? (
            <ul className="space-y-3">
              {methods.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-background p-4">
                  <span className={`rounded-md px-2.5 py-1 text-sm font-bold text-white ${m.color}`}>{m.name}</span>
                  <span className="font-heading text-xl font-bold tracking-wide tabular-nums select-all">{m.number}</span>
                  <span className="text-sm text-muted-foreground">
                    {m.accountType} · {m.instruction}
                  </span>
                  <div className="ml-auto">
                    <CopyButton value={m.number} label="Copy" />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground">Payment numbers are shown on each course&apos;s Enroll page.</p>
          )}
          <p className="rounded-xl border border-highlight/40 bg-highlight/15 p-4 text-sm leading-relaxed">
            <strong>Important:</strong> after sending money, keep the <strong>Transaction ID (TrxID)</strong> from the
            SMS and submit it on the Enroll page. Payments without a Transaction ID cannot be verified.
          </p>
          <div className="mt-auto flex flex-col gap-3 sm:flex-row">
            <Link href="/#courses" className={buttonClass({ size: "lg", className: "h-11 px-6" })}>
              Choose a course
            </Link>
            <a
              href={whatsappHref || telHref}
              {...(whatsappHref ? { target: "_blank", rel: "noopener noreferrer" } : {})}
              className={buttonClass({ variant: "outline", size: "lg", className: "h-11 px-6" })}
            >
              {whatsappHref ? "Ask on WhatsApp" : `Call ${siteConfig.contact.phone}`}
            </a>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}
