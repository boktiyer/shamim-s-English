"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Triggers the browser's native print / Save as PDF dialog. */
export function PrintButton({ label = "Print Invoice" }: { label?: string }) {
  return (
    <Button type="button" size="lg" onClick={() => window.print()} className="h-10 gap-2 px-5 print:hidden">
      <Printer className="size-4" aria-hidden />
      {label}
    </Button>
  );
}
