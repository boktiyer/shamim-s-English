import { MapPin, Navigation, Phone } from "lucide-react";
import { getSiteConfig } from "@/lib/site-settings";
import { Section } from "@/components/layout/section";
import { Reveal } from "@/components/shared/scroll-reveal";
import { buttonClass } from "@/lib/button-class";

/** Coaching centre address, Google Map and "Get directions". */
export async function Location() {
  const siteConfig = await getSiteConfig();
  const { address, contact } = siteConfig;
  const { directionsHref, mapEmbedSrc, telHref } = siteConfig.links;
  return (
    <Section id="location" eyebrow="Visit us" title="Our coaching centre" description="Offline classes in Chawkbazar, Chattogram.">
      <div className="grid gap-6 lg:grid-cols-5">
        <Reveal variant="left" className="flex flex-col gap-4 rounded-2xl border bg-card p-6 lg:col-span-2">
          <p className="flex items-start gap-3">
            <MapPin className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <span>{address.full}</span>
          </p>
          <p className="flex items-center gap-3">
            <Phone className="size-5 shrink-0 text-primary" aria-hidden />
            <a href={telHref} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
              {contact.phone}
            </a>
          </p>
          {contact.hours && <p className="text-sm text-muted-foreground">{contact.hours}</p>}
          <a
            href={directionsHref}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ size: "lg", className: "mt-auto h-11 px-6" })}
          >
            <Navigation data-icon="inline-start" aria-hidden />
            Get directions
          </a>
        </Reveal>
        <Reveal variant="right" delay={120} className="overflow-hidden rounded-2xl border bg-muted lg:col-span-3">
          <iframe
            src={mapEmbedSrc}
            title={`Map: ${siteConfig.name}, ${address.full}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="block aspect-[4/3] w-full border-0 sm:aspect-video"
          />
        </Reveal>
      </div>
    </Section>
  );
}
