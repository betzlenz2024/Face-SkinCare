"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";

const loginSchema = z.object({
  email: z.string().email("Maglagay ng wastong email address"),
  password: z.string().min(1, "Ilagay ang iyong password"),
});

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") || "/dashboard";
  const supabase = createClient();

  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    const result = loginSchema.safeParse(form);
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
      const { error } = await supabase.auth.signInWithPassword({
        email: form.email,
        password: form.password,
      });
      if (error) {
        setErrors({ form: "Hindi makapag-log in. Tiyaking tama ang email at password mo." });
        return;
      }
      router.push(next);
      router.refresh();
    } catch (err) {
      setErrors({ form: (err as Error).message || "Nagkaroon ng problema" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">Maligayang pagbabalik</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Mag-log in to continue your skin journey.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <Label htmlFor="email">Adres ng email</Label>
          <Input
            id="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
            placeholder="you@example.com"
            autoComplete="email"
          />
          <FieldError>{errors.email}</FieldError>
        </div>

        <div>
          <Label htmlFor="password">Lihim na salita</Label>
          <Input
            id="password"
            type="password"
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="Ang iyong password"
            autoComplete="current-password"
          />
          <FieldError>{errors.password}</FieldError>
        </div>

        {errors.form && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {errors.form}
          </p>
        )}

        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Nagla-log in…" : "Mag-log in"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        Bago ka rito?{" "}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Gumawa ng account
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="card-surface w-full max-w-md p-8">Naglo-load…</div>}>
      <LoginForm />
    </Suspense>
  );
}
