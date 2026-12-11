import { Suspense } from "react";
import type { Metadata, Viewport } from "next";
import { siteConfig } from "@/lib/site-config";
import { getSiteConfig } from "@/lib/site-settings";
import { Analytics } from "@/components/shared/analytics";
import { FloatingContact } from "@/components/shared/floating-contact";
import { HideOnPaths } from "@/components/shared/hide-on-paths";
import { JsonLd } from "@/components/shared/json-ld";
import { PwaInstallDesktopFloat, PwaInstallProvider } from "@/components/shared/pwa-install";
import { ServiceWorkerRegister } from "@/components/shared/service-worker";
import { ScrollProgress } from "@/components/shared/scroll-reveal";
import { StickyEnrollBar } from "@/components/shared/sticky-enroll-bar";
import { fontBangla, fontBody } from "@/lib/fonts";
import { cn } from "@/lib/utils";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: {
    default: "Shamim's English | Shamim Sir – Best HSC English Teacher in Chawkbazar, Chittagong",
    template: `%s | ${siteConfig.name}`,
  },
  description:
    "Shamim Sir (CU) – HSC English teacher in Chawkbazar, Chittagong. Shamim's English offers HSC 1st & 2nd year English, Medical & Varsity admission English courses, books and model tests.",
  keywords: [
    "Shamim",
    "Shamim Sir",
    "Shamim's English",
    "Shamims English",
    "English teacher",
    "English teacher Chawkbazar",
    "Chawkbazar English teacher",
    "Chwakbazar English teacher",
    "best English teacher Chawkbazar",
    "best English teacher Chittagong",
    "Shamim Sir HSC English",
    "HSC English",
    "HSC English teacher Chittagong",
    "admission English",
  ],
  authors: [{ name: "Shamim Sir" }],
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_US",
    siteName: siteConfig.name,
    url: "/",
    title: "Shamim's English | Shamim Sir – HSC English Teacher, Chawkbazar",
    description:
      "HSC English and Medical & Varsity admission English with Shamim Sir in Chawkbazar, Chittagong.",
    images: [{ url: "/images/og-image.jpg", width: 1200, height: 630, alt: "Shamim Sir – Shamim's English, HSC & Admission English Coaching" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Shamim's English | Shamim Sir – HSC English Teacher, Chawkbazar",
    description: "HSC English and Medical & Varsity admission English with Shamim Sir in Chawkbazar, Chittagong.",
    images: ["/images/og-image.jpg"],
  },
  robots: { index: true, follow: true },
  applicationName: siteConfig.name,
  appleWebApp: { capable: true, title: siteConfig.name, statusBarStyle: "default" },
  formatDetection: { telephone: false },
};

/** Organization / LocalBusiness JSON-LD from the current site settings. */
async function OrgJsonLd() {
  const { contact, address, social } = await getSiteConfig();
  const jsonLd = {
  "@context": "https://schema.org",
  "@type": ["EducationalOrganization", "LocalBusiness"],
  "@id": `${siteConfig.url}/#organization`,
  name: siteConfig.name,
  alternateName: ["Shamim Sir", "Shamims English"],
  url: siteConfig.url,
  logo: `${siteConfig.url}/images/logo.png`,
  image: `${siteConfig.url}/images/shamim-sir.jpg`,
  description: "HSC English and admission English coaching by Shamim Sir in Chawkbazar, Chattogram.",
  telephone: `+88${contact.phone.replace(/\D/g, "")}`,
  ...(contact.email ? { email: contact.email } : {}),
  ...(contact.openingHours.length ? { openingHours: contact.openingHours } : {}),
  address: {
    "@type": "PostalAddress",
    streetAddress: address.street,
    addressLocality: address.locality,
    addressRegion: address.region,
    addressCountry: address.country,
  },
  areaServed: "Chattogram",
  sameAs: [social.facebook, social.youtube, social.instagram].filter(Boolean),
  founder: {
    "@type": "Person",
    "@id": `${siteConfig.url}/#teacher`,
    name: "Shamim Sir",
    jobTitle: "English Teacher",
    image: `${siteConfig.url}/images/shamim-sir.jpg`,
    alumniOf: { "@type": "CollegeOrUniversity", name: "University of Chittagong" },
    knowsAbout: ["HSC English", "English Grammar", "University Admission English"],
  },
  };
  return <JsonLd data={jsonLd} />;
}

export const viewport: Viewport = {
  themeColor: "#8c062c",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={cn(
        fontBody.variable,
        fontBangla.variable,
        "h-full"
      )}
    >
      <body className="flex min-h-full flex-col">
        <OrgJsonLd />
        <PwaInstallProvider>
          <ScrollProgress />
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
          <Suspense fallback={null}>
            <HideOnPaths prefixes={["/admin", "/exam", "/batch-exam/attempt"]}>
              <PwaInstallDesktopFloat />
              <FloatingContact />
            </HideOnPaths>
            <StickyEnrollBar />
          </Suspense>
        </PwaInstallProvider>
        <Analytics />
        <ServiceWorkerRegister />
      </body>
    </html>
  );
}
