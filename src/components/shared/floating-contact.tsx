import { siWhatsapp, siMessenger } from "simple-icons";
import { getSiteConfig } from "@/lib/site-settings";

/**
 * Floating WhatsApp (+ Messenger) buttons, bottom-right.
 * Sits above the iOS home bar; the footer has extra bottom padding on phones
 * so the last line is never hidden behind it.
 */
export async function FloatingContact() {
  const cfg = await getSiteConfig();
  const messenger = cfg.contact.messengerUrl;
  const { whatsappHref } = cfg.links;
  if (!whatsappHref && !messenger) return null;
  return (
    <div className="floating-contact fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 flex flex-col items-end gap-3 print:hidden">
      {messenger && (
        <a
          href={messenger}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Message us on Facebook Messenger"
          className="flex size-12 items-center justify-center rounded-full bg-[#0866FF] text-white shadow-lg transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="size-6" aria-hidden>
            <path d={siMessenger.path} />
          </svg>
        </a>
      )}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Chat with us on WhatsApp"
          className="flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105 focus-visible:ring-4 focus-visible:ring-ring/60 focus-visible:outline-none"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" className="size-7" aria-hidden>
            <path d={siWhatsapp.path} />
          </svg>
        </a>
      )}
    </div>
  );
}
