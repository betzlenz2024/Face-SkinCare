"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";

const signupSchema = z
  .object({
    username: z
      .string()
      .min(3, "Username must be at least 3 characters")
      .max(24, "Username must be at most 24 characters")
      .regex(/^[a-zA-Z0-9_]+$/, "Use letters, numbers, and underscores only"),
    fullName: z.string().min(2, "Please enter your full name"),
    email: z.string().email("Enter a valid email address"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .regex(/[A-Za-z]/, "Include at least one letter")
      .regex(/[0-9]/, "Include at least one number"),
    ageConfirmed: z
      .boolean()
      .refine((v) => v === true, {
        message: "You must confirm you are 18 or older",
      }),
  });

// Supabase only honours a `redirect_to` that is on the project's Redirect
// URLs allow-list. Anything else is silently replaced by the project's Site
// URL, so an unlisted host sends the confirmation link somewhere else entirely.
// On Vercel the browser origin is a per-deploy host, so pin the canonical one
// when it is configured.
function confirmUrl(): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  return `${configured || window.location.origin}/auth/callback`;
}

export function SignupForm() {
  const router = useRouter();
  const supabase = createClient();
  const [form, setForm] = useState({
    username: "",
    fullName: "",
    email: "",
    password: "",
    ageConfirmed: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  function update(key: keyof typeof form, value: string | boolean) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setMessage(null);

    const result = signupSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.issues) {
        fieldErrors[String(issue.path[0])] = issue.message;
      }
      setErrors(fieldErrors);
      return;
    }

    setLoading(true);
    try {
      const { data: available, error: rpcError } = await supabase.rpc(
        "is_username_available",
        { uname: form.username },
      );
      if (rpcError) throw new Error(rpcError.message);
      if (!available) {
        setErrors({ username: "That username is already taken" });
        return;
      }

      const { data, error } = await supabase.auth.signUp({
        email: form.email,
        password: form.password,
        options: {
          data: {
            username: form.username,
            full_name: form.fullName,
            age_confirmed: true,
          },
          emailRedirectTo: confirmUrl(),
        },
      });

      if (error) {
        setErrors({ form: error.message });
        return;
      }

      if (data.session) {
        router.push("/dashboard");
        router.refresh();
      } else {
        setMessage(
          "Almost there! Check your email to confirm your account, then log in.",
        );
      }
    } catch (err) {
      setErrors({ form: (err as Error).message || "Something went wrong" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">Create your account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Start understanding your skin in minutes.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <Label htmlFor="username">Username</Label>
          <Input
            id="username"
            value={form.username}
            onChange={(e) => update("username", e.target.value)}
            placeholder="e.g. glow_with_ana"
            autoComplete="username"
          />
          <FieldError>{errors.username}</FieldError>
        </div>

        <div>
          <Label htmlFor="fullName">Full name</Label>
          <Input
            id="fullName"
            value={form.fullName}
            onChange={(e) => update("fullName", e.target.value)}
            placeholder="Your display name"
            autoComplete="name"
          />
          <FieldError>{errors.fullName}</FieldError>
        </div>

        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => update("email", e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
          />
          <FieldError>{errors.email}</FieldError>
        </div>

        <div>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            value={form.password}
            onChange={(e) => update("password", e.target.value)}
            placeholder="At least 8 characters"
            autoComplete="new-password"
          />
          <FieldError>{errors.password}</FieldError>
        </div>

        <label className="flex items-start gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={form.ageConfirmed}
            onChange={(e) => update("ageConfirmed", e.target.checked)}
            className="mt-1 h-4 w-4 rounded border-border accent-primary"
          />
          <span>I confirm I am 18 years old or older.</span>
        </label>
        <FieldError>{errors.ageConfirmed}</FieldError>

        {errors.form && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errors.form}
          </p>
        )}
        {message && (
          <p className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">
            {message}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Creating account…" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return <SignupForm />;
}

