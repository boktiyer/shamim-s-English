"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";

type Toast = { id: number; type: "success" | "error"; text: string };
const ToastContext = createContext<(type: Toast["type"], text: string) => void>(() => {});

/** Small toast stack (bottom of the screen, announced to screen readers). */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const push = useCallback((type: Toast["type"], text: string) => {
    const id = nextId.current++;
    setToasts((t) => [...t.slice(-2), { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), type === "error" ? 7000 : 4000);
  }, []);

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4 sm:right-4 sm:left-auto sm:items-end"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.type === "error" ? "alert" : "status"}
            className={cn(
              "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border bg-background p-4 text-sm shadow-lg",
              t.type === "error" ? "border-destructive/40" : "border-success/40"
            )}
          >
            {t.type === "error" ? (
              <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
            ) : (
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            )}
            <p className="flex-1">{t.text}</p>
            <button
              type="button"
              onClick={() => setToasts((all) => all.filter((x) => x.id !== t.id))}
              className="-m-2 flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-accent"
              aria-label="Dismiss"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);

/** Shows a toast whenever an action state gets a new success/error message. */
export function useActionToast(state: { error?: string; success?: string }) {
  const toast = useToast();
  useEffect(() => {
    if (state.success) toast("success", state.success);
    else if (state.error) toast("error", state.error);
  }, [state, toast]);
}
