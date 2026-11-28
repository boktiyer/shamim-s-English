"use client";

import { usePathname } from "next/navigation";

/** Renders children except on pages whose path starts with one of `prefixes`. */
export function HideOnPaths({ prefixes, children }: { prefixes: string[]; children: React.ReactNode }) {
  const pathname = usePathname();
  if (prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return <>{children}</>;
}
