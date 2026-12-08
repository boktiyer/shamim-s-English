"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/** Small "Copy" button for payment numbers / IDs (big tap target for phones). */
export function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      // Older browsers: fall back to a hidden textarea.
      const ta = Object.assign(document.createElement("textarea"), { value });
      document.body.append(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="inline-flex h-9 min-w-9 items-center gap-1.5 rounded-lg border border-primary/20 bg-background px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/5 focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:outline-none"
      aria-label={copied ? "Copied" : `${label} ${value}`}
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span aria-live="polite">{copied ? "Copied!" : label}</span>
    </button>
  );
}
