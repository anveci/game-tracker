"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { usePreference } from "@/hooks/use-preference";
import { api, errorMessage } from "@/lib/api-client";
import { LIMITS, USERNAME_PATTERN } from "@/lib/model";

/** Where to go after signing in: a path on this site, never another site. */
function safeNext(value: string | null): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  return value;
}

const LAST_USERNAME = "game-tracker:last-username";

export function LoginForm() {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  // Remembered on this device, so coming back only needs the password.
  const [username, setUsername] = usePreference<string>(LAST_USERNAME, "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const usernameValid = USERNAME_PATTERN.test(username.trim());

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !usernameValid || !password) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/auth/login", { method: "POST", body: { username: username.trim(), password } });
      router.replace(next);
      router.refresh();
    } catch (failure) {
      setError(errorMessage(failure));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-8 grid gap-5">
      <div className="grid gap-2">
        <Label htmlFor="username">Username</Label>
        <Input
          id="username"
          autoComplete="username"
          autoFocus={!username}
          value={username}
          maxLength={LIMITS.username}
          placeholder="alice"
          aria-invalid={username.trim() !== "" && !usernameValid}
          onChange={(event) => setUsername(event.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          New usernames are made the first time they sign in. Letters, digits, <code>.</code> <code>-</code>{" "}
          <code>_</code>.
        </p>
      </div>
      <div className="grid gap-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          autoFocus={Boolean(username)}
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={busy || !usernameValid || !password}>
        {busy && <Spinner />}
        Sign in
      </Button>
    </form>
  );
}
