import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/admin-shell";
import { LogoutButton } from "@/components/auth/logout-button";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

/**
 * Admin shell. Every admin page and server action checks the admin role on
 * the server (requireAdmin / getAdmin); the shell itself shows no data.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <AdminShell footer={<LogoutButton fullWidth />}>{children}</AdminShell>;
}
