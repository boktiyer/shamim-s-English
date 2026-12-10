import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard } from "@/components/auth/auth-card";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Login" };

type Notice = { type: "error" | "success" | "info"; text: string };

/** Messages shown after being sent to /login from somewhere else. */
const notices: Record<string, Notice> = {
  logged_out: { type: "success", text: "You have been logged out." },
  session: { type: "info", text: "You were logged out because your account was used to log in on another device. / অন্য ডিভাইসে লগইন হওয়ায় এখান থেকে লগআউট করা হয়েছে।" },
  suspended: { type: "error", text: "Your account is suspended. Please contact us. / তোমার অ্যাকাউন্ট স্থগিত আছে।" },
  password_changed: { type: "success", text: "Password changed. Please log in with your new password." },
  link_invalid: {
    type: "error",
    text: "That verification link is invalid or has expired. Log in to get a new one.",
  },
  reset_link_invalid: {
    type: "error",
    text: "That password reset link is invalid or has expired. Please request a new one.",
  },
};

export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <AuthCard
      title="Welcome back"
      description="Log in with your Student ID (or email) and password."
      footer={
        <>
          New here?{" "}
          <Link href="/register" className="font-semibold text-primary hover:underline">
            Register for a batch
          </Link>
          <span className="mt-2 block text-xs text-muted-foreground">
            Taking a shared batch exam?{" "}
            <Link href="/batch-exam" className="font-semibold text-primary hover:underline">
              Batch Exam Login
            </Link>
          </span>
        </>
      }
    >
      {/* Reading the URL happens at request time, so it sits behind Suspense. */}
      <Suspense fallback={<LoginForm />}>
        <LoginFormWithParams searchParams={searchParams} />
      </Suspense>
    </AuthCard>
  );
}

async function LoginFormWithParams({ searchParams }: Pick<PageProps<"/login">, "searchParams">) {
  const params = await searchParams;
  const key = String(params.error ?? params.message ?? "");
  const next = typeof params.next === "string" ? params.next : undefined;
  return <LoginForm next={next} notice={notices[key]} />;
}
