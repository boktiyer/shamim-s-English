"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Download, Laptop, Share, Smartphone, X } from "lucide-react";
import { detectPwaPlatform, type PwaPlatform } from "@/lib/pwa-platform";
import { cn } from "@/lib/utils";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

type GuideTab = "android" | "ios" | "desktop";

type PwaContextValue = {
  installed: boolean;
  platform: PwaPlatform;
  canNativeInstall: boolean;
  triggerInstall: () => void;
};

const PwaContext = createContext<PwaContextValue | null>(null);

const DISMISS_KEY = "se-pwa-float-dismissed";
const DISMISS_EVENT = "se-pwa-float-dismiss-change";
const noopSubscribe = () => () => {};

function subscribeStandalone(cb: () => void) {
  const mql = window.matchMedia("(display-mode: standalone)");
  mql.addEventListener("change", cb);
  window.addEventListener("appinstalled", cb);
  return () => {
    mql.removeEventListener("change", cb);
    window.removeEventListener("appinstalled", cb);
  };
}

function getStandaloneSnapshot() {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

function getPlatformSnapshot(): PwaPlatform {
  if (typeof navigator === "undefined") return "windows";
  return detectPwaPlatform(navigator.userAgent, navigator.maxTouchPoints ?? 0);
}

function subscribeDismissed(cb: () => void) {
  window.addEventListener(DISMISS_EVENT, cb);
  return () => window.removeEventListener(DISMISS_EVENT, cb);
}

function getDismissedSnapshot() {
  try {
    return sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function platformToTab(platform: PwaPlatform): GuideTab {
  if (platform === "ios") return "ios";
  if (platform === "android") return "android";
  return "desktop";
}

export function PwaInstallProvider({ children }: { children: React.ReactNode }) {
  const standalone = useSyncExternalStore(subscribeStandalone, getStandaloneSnapshot, () => false);
  const platform = useSyncExternalStore(noopSubscribe, getPlatformSnapshot, () => "windows" as PwaPlatform);

  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installedNow, setInstalledNow] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [selectedTab, setSelectedTab] = useState<GuideTab | null>(null);

  const installed = standalone || installedNow;
  const activeTab: GuideTab = selectedTab ?? platformToTab(platform);

  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setDeferredPrompt(null);
      setInstalledNow(true);
      setGuideOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGuideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideOpen]);

  const triggerInstall = useCallback(async () => {
    if (installed) return;
    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === "accepted") {
          setDeferredPrompt(null);
          setInstalledNow(true);
          return;
        }
      } catch {
        /* fallback to instructions modal if native prompt fails */
      }
    }
    setSelectedTab(platformToTab(platform));
    setGuideOpen(true);
  }, [deferredPrompt, installed, platform]);

  return (
    <PwaContext.Provider
      value={{
        installed,
        platform,
        canNativeInstall: Boolean(deferredPrompt),
        triggerInstall,
      }}
    >
      {children}

      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border bg-background p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                  <Download className="size-5" aria-hidden />
                </span>
                <div>
                  <h2 id="pwa-install-title" className="text-base font-bold text-foreground sm:text-lg">
                    Install Shamim&apos;s English App
                  </h2>
                  <p className="text-xs text-muted-foreground" lang="bn">
                    মোবাইল বা কম্পিউটারে অ্যাপ হিসেবে সেভ করুন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close install guide"
                className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            {/* Platform switcher */}
            <div className="mt-4 grid grid-cols-3 gap-1.5 rounded-xl bg-muted p-1" role="tablist">
              {(
                [
                  { id: "android", label: "Android", icon: Smartphone },
                  { id: "ios", label: "iPhone / iPad", icon: Share },
                  { id: "desktop", label: "Windows / Mac", icon: Laptop },
                ] as const
              ).map(({ id, label, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === id}
                  onClick={() => setSelectedTab(id)}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-colors",
                    activeTab === id ? "bg-background text-primary shadow-xs" : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Icon className="size-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{label}</span>
                </button>
              ))}
            </div>

            {activeTab === "ios" && (
              <ol className="mt-4 space-y-2.5 text-sm leading-relaxed text-foreground" lang="bn">
                <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                  <strong className="text-primary">১.</strong> সাইটটি <strong>Safari</strong> ব্রাউজারে ওপেন করুন।
                </li>
                <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                  <strong className="text-primary">২.</strong> নিচের <strong>Share (↑)</strong> আইকনে ট্যাপ করুন।
                </li>
                <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                  <strong className="text-primary">৩.</strong> নিচে স্ক্রল করে <strong>Add to Home Screen</strong> → <strong>Add</strong> চাপুন।
                </li>
              </ol>
            )}

            {activeTab === "android" && (
              <div className="mt-4 space-y-3">
                {deferredPrompt && (
                  <button
                    type="button"
                    onClick={() => void triggerInstall()}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <Download className="size-4" aria-hidden /> Install Now (One Click)
                  </button>
                )}
                <ol className="space-y-2.5 text-sm leading-relaxed text-foreground" lang="bn">
                  <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                    <strong className="text-primary">১.</strong> Chrome-এর উপরের ডান কোণার <strong>⋮ (Menu)</strong> আইকনে ট্যাপ করুন।
                  </li>
                  <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                    <strong className="text-primary">২.</strong> <strong>Install app</strong> বা <strong>Add to Home screen</strong> সিলেক্ট করুন।
                  </li>
                  <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                    <strong className="text-primary">৩.</strong> <strong>Install</strong> চাপলেই ফোনের হোম স্ক্রিনে অ্যাপ সেভ হয়ে যাবে।
                  </li>
                </ol>
              </div>
            )}

            {activeTab === "desktop" && (
              <div className="mt-4 space-y-3">
                {deferredPrompt && (
                  <button
                    type="button"
                    onClick={() => void triggerInstall()}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                  >
                    <Download className="size-4" aria-hidden /> Install Desktop App
                  </button>
                )}
                <ol className="space-y-2.5 text-sm leading-relaxed text-foreground" lang="bn">
                  <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                    <strong className="text-primary">Windows / Mac (Chrome বা Edge):</strong> অ্যাড্রেস বারের ডান পাশে <strong>Install (⊕)</strong> আইকন অথবা মেনু (<strong>⋮ → Cast, save, and share → Install Shamim&apos;s English</strong>) ক্লিক করুন।
                  </li>
                  <li className="rounded-xl bg-muted/50 px-3.5 py-2.5">
                    <strong className="text-primary">Mac (Safari):</strong> উপরে মেনু থেকে <strong>File → Add to Dock</strong> (বা Share → Add to Dock) ক্লিক করুন।
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setGuideOpen(false)}
              className="mt-5 h-10 w-full rounded-xl border text-sm font-medium text-foreground hover:bg-accent"
            >
              Close / বন্ধ করুন
            </button>
          </div>
        </div>
      )}
    </PwaContext.Provider>
  );
}

/** Footer download/install CTA visible on Android, iPhone, Windows, and Mac. */
export function PwaInstallFooterButton({ className }: { className?: string }) {
  const ctx = useContext(PwaContext);
  if (!ctx) return null;

  if (ctx.installed) {
    return (
      <span
        className={cn(
          "inline-flex min-h-11 items-center gap-2 rounded-full border border-success/30 bg-success/10 px-4 py-2 text-xs font-semibold text-success",
          className
        )}
      >
        <CheckCircle2 className="size-4 shrink-0" aria-hidden />
        App Installed ✓
      </span>
    );
  }

  return (
    <button
      type="button"
      onClick={() => ctx.triggerInstall()}
      className={cn(
        "group inline-flex min-h-11 items-center gap-3 rounded-xl border border-primary/25 bg-primary px-4 py-2.5 text-left text-primary-foreground shadow-sm transition-all hover:bg-primary/90 hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
        className
      )}
    >
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/15">
        <Download className="size-4 transition-transform group-hover:translate-y-0.5" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-sm font-semibold">Download App / অ্যাপ ডাউনলোড</span>
        <span className="block text-[11px] opacity-85">Android · iPhone · Windows · Mac</span>
      </span>
    </button>
  );
}

/** Desktop-only floating side download pill (bottom-left, opposite FloatingContact). */
export function PwaInstallDesktopFloat() {
  const ctx = useContext(PwaContext);
  const dismissed = useSyncExternalStore(subscribeDismissed, getDismissedSnapshot, () => false);

  if (!ctx || ctx.installed || dismissed) return null;

  const dismiss = () => {
    try {
      sessionStorage.setItem(DISMISS_KEY, "1");
      window.dispatchEvent(new Event(DISMISS_EVENT));
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="fixed bottom-5 left-5 z-40 hidden items-center rounded-2xl border border-primary/20 bg-background/95 p-1.5 shadow-xl backdrop-blur lg:flex print:hidden">
      <button
        type="button"
        onClick={() => ctx.triggerInstall()}
        className="flex items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-primary/5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-xs">
          <Download className="size-4" aria-hidden />
        </span>
        <span className="pr-1 leading-tight">
          <span className="block text-xs font-bold text-foreground">Download App</span>
          <span className="block text-[11px] text-muted-foreground">PC · Mac · Mobile</span>
        </span>
      </button>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Hide app download button"
        className="ml-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
      >
        <X className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}
