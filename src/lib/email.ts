import "server-only";

/**
 * Optional transactional email. Uses Resend (RESEND_API_KEY) or Brevo
 * (BREVO_API_KEY), whichever is set, with EMAIL_FROM as the sender.
 * Without a provider, sendEmail() returns false and callers fall back to
 * copy / WhatsApp sharing.
 */
export function isEmailConfigured() {
  return Boolean(process.env.EMAIL_FROM && (process.env.RESEND_API_KEY || process.env.BREVO_API_KEY));
}

export async function sendEmail({ to, subject, text }: { to: string; subject: string; text: string }): Promise<boolean> {
  const from = process.env.EMAIL_FROM;
  if (!from) return false;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.6;white-space:pre-line">${escapeHtml(text)}</div>`;
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [to], subject, text, html }),
      });
      if (!res.ok) console.error("[email] resend", res.status, await res.text());
      return res.ok;
    }
    if (process.env.BREVO_API_KEY) {
      const match = from.match(/^(.*)<(.+)>$/);
      const sender = match ? { name: match[1].trim(), email: match[2].trim() } : { email: from };
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ sender, to: [{ email: to }], subject, textContent: text, htmlContent: html }),
      });
      if (!res.ok) console.error("[email] brevo", res.status, await res.text());
      return res.ok;
    }
  } catch (e) {
    console.error("[email]", e);
  }
  return false;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
