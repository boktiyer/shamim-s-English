import Link from "next/link";
import { MessageCircle, Phone } from "lucide-react";
import { getSiteConfig } from "@/lib/site-settings";
import { JsonLd } from "@/components/shared/json-ld";
import { faqs as faqTemplates, fillText } from "@/data/home";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { buttonClass } from "@/lib/button-class";
import { Container } from "@/components/layout/container";
import { Reveal } from "@/components/shared/scroll-reveal";

export async function Faq() {
  const cfg = await getSiteConfig();
  const { whatsappHref, telHref } = cfg.links;
  const vars = { gpa5: cfg.stats.gpa5Count, paymentMethods: cfg.links.activePaymentMethods.map((m) => m.name) };
  const faqs = faqTemplates.map((f) => ({ ...f, answer: fillText(f.answer, vars) }));
  return (
    <section id="faq" className="scroll-mt-16 py-16 sm:py-20 lg:py-24">
      <Container className="grid gap-10 lg:grid-cols-12 lg:gap-16">
        <Reveal variant="left" className="lg:col-span-4">
          <p className="mb-3 text-sm font-semibold tracking-wide text-primary uppercase">
            FAQ
          </p>
          <h2 className="text-h1">Frequently asked questions</h2>
          <p className="mt-4 text-lead">
            Can&apos;t find your answer? Our support team is happy to help.
          </p>
          {whatsappHref ? (
            <Link
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonClass({ variant: "outline", size: "lg", className: "mt-6 h-11 px-5" })}
            >
              <MessageCircle data-icon="inline-start" aria-hidden />
              Chat with us
            </Link>
          ) : (
            <a
              href={telHref}
              className={buttonClass({ variant: "outline", size: "lg", className: "mt-6 h-11 px-5" })}
            >
              <Phone data-icon="inline-start" aria-hidden />
              Call {cfg.contact.phone}
            </a>
          )}
        </Reveal>

        <Reveal variant="right" delay={100} className="lg:col-span-8">
          <Accordion keepMounted hiddenUntilFound className="gap-3">
          {faqs.map((faq) => (
            <AccordionItem
              key={faq.question}
              value={faq.question}
              className="rounded-xl border bg-card px-5 not-last:border-b"
            >
              <AccordionTrigger className="py-4 text-base font-semibold hover:no-underline">
                {faq.question}
              </AccordionTrigger>
              <AccordionContent className="pb-4 leading-relaxed text-muted-foreground">
                {faq.answer}
              </AccordionContent>
            </AccordionItem>
          ))}
          </Accordion>
        </Reveal>
      </Container>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "FAQPage",
          mainEntity: faqs.map((f) => ({
            "@type": "Question",
            name: f.question,
            acceptedAnswer: { "@type": "Answer", text: f.answer },
          })),
        }}
      />
    </section>
  );
}
