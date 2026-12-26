"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, ErrorNotice, TextField } from "@/components/form";
import { send } from "@/lib/browser-api";
import { forgetDrafts } from "@/lib/draft";
import { googleProblem, safeNext, useRefreshSession } from "./api";
import { CustomerSignIn } from "./customer-sign-in";

export function CustomerLogin() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const problem = googleProblem(params.get("google"));
  return (
    <div className="space-y-5">
      {problem && <p role="alert" className="font-medium text-terracotta">{problem}</p>}
      <CustomerSignIn inSteps next={next ?? "/my-bookings"} onSignedIn={() => router.replace(safeNext(next, "/my-bookings"))} />
    </div>
  );
}

export function StaffLogin() {
  const router = useRouter();
  const refreshSession = useRefreshSession();
  const next = useSearchParams().get("next");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const login = useMutation({
    mutationFn: () => send("POST", "/auth/staff/login", { email, password }),
    onSuccess: async () => {
      await refreshSession();
      router.replace(safeNext(next, "/admin/dashboard"));
    },
  });
  return (
    <form
      className="max-w-md space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        login.mutate();
      }}
    >
      <TextField label="Email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
      <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <ErrorNotice error={login.error} />
      <Button type="submit" busy={login.isPending}>
        Sign in
      </Button>
    </form>
  );
}

export function SignOutButton({ to }: { to: "/" | "/admin/login" }) {
  const logout = useMutation({
    mutationFn: () => send("POST", "/auth/logout"),
    // A full page load, so that nothing personal stays in memory on a shared phone.
    onSuccess: () => {
      forgetDrafts();
      window.location.replace(to);
    },
  });
  return (
    <>
      <Button variant="secondary" busy={logout.isPending} onClick={() => logout.mutate()}>
        Sign out
      </Button>
      <ErrorNotice error={logout.error} />
    </>
  );
}
