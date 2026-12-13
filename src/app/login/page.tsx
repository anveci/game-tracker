import type { Metadata } from "next";
import { Suspense } from "react";

import { AppMark } from "@/components/app/app-mark";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 py-16">
      <div className="w-full max-w-sm">
        <AppMark />
        <h1 className="mt-10 font-serif text-3xl font-medium tracking-tight">Sign in</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          Pick a username so the others know who made what, and enter the team&apos;s password.
        </p>
        {/* Reads ?next=, which only exists at request time. */}
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
