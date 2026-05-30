"use client";

import { Suspense, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/client";
import { fetchWithAuth } from "@/lib/api/client";
import type { WhoAmIResponse } from "@/lib/types";

function AdminLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? "/admin/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function fillDemoCredentials() {
    setEmail("test2@example.com");
    setPassword("test1234");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      });

      if (authError) {
        setError(authError.message);
        return;
      }

      try {
        const identity = await fetchWithAuth<WhoAmIResponse>("/auth/whoami");
        if (identity.type === "admin") {
          const dest = next.startsWith("/admin") ? next : "/admin/dashboard";
          window.location.href = dest;
        } else {
          await supabase.auth.signOut();
          setError("This account does not have admin access. Sign in at the customer login page.");
        }
      } catch {
        await supabase.auth.signOut();
        setError("No admin profile found for this account.");
      }
    });
  }

  return (
    <div className="admin-theme min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold tracking-tight">Admin Login</h1>
          <p className="text-sm text-muted-foreground mt-1">
            MultiMart Admin Dashboard
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="admin@example.com"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="password" className="text-sm font-medium">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={isPending}>
            {isPending ? "Signing in…" : "Sign in"}
          </Button>
        </form>

        {/* DEMO ONLY — remove before production */}
        <div className="rounded-md border border-border bg-muted/40 px-4 py-3 space-y-2 text-sm">
          <p className="font-medium">Demo Admin Login</p>
          <p className="text-muted-foreground">Email: test2@example.com</p>
          <p className="text-muted-foreground">Password: test1234</p>
          <p className="text-xs text-muted-foreground">
            These credentials are temporary and for demonstration purposes only.
          </p>
          <Button type="button" variant="outline" className="w-full" onClick={fillDemoCredentials}>
            Use Demo Admin Login
          </Button>
        </div>

        <p className="text-center text-sm text-muted-foreground">
          <Link href="/" className="underline underline-offset-2 hover:text-foreground">
            ← Back to store
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function AdminLoginPage() {
  return (
    <Suspense fallback={null}>
      <AdminLoginForm />
    </Suspense>
  );
}
