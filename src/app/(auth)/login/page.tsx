"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { safeNextPath } from "@/lib/routes";

export function LoginForm({ onSwitchToSignup }: { onSwitchToSignup?: () => void } = {}) {
  const { language } = useLanguage();
  const t = (english: string, filipino: string) => localized(language, english, filipino);
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = safeNextPath(searchParams.get("next"));
  const reason = searchParams.get("reason");
  const supabase = createClient();

  const [form, setForm] = useState({ email: "", password: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    const loginSchema = z.object({
      email: z.string().email(t("Enter a valid email address", "Ilagay ang tamang email")),
      password: z.string().min(1, t("Enter your password", "Ilagay ang password mo")),
    });
    const result = loginSchema.safeParse(form);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.issues) fieldErrors[String(issue.path[0])] = issue.message;
      setErrors(fieldErrors);
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({ email: form.email, password: form.password });
      if (error) {
        setErrors({ form: t("Unable to log in. Check that your email and password are correct.", "Hindi ka makapag-log in. Check kung tama ang email at password mo.") });
        return;
      }
      router.push(next);
      router.refresh();
    } catch {
      setErrors({ form: t("Something went wrong. Please try again.", "May problema. Subukan ulit.") });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">{t("Welcome back", "Welcome back")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("Log in to continue studying.", "Mag-log in para magpatuloy sa pag-aaral.")}</p>
      {reason && (
        <p className="mt-4 rounded-lg bg-muted px-3 py-2 text-sm text-muted-foreground" role="status">
          {reason === "idle"
            ? t(
                "You were away for over 24 hours, so we signed you out.",
                "Mahigit 24 oras kang walang galaw, kaya nag-sign out ka na.",
              )
            : t("Your session ended. Please log in again.", "Nag-expire ang session mo. Mag-log in ulit.")}
        </p>
      )}
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <Label htmlFor="email">{t("Email address", "Email")}</Label>
          <Input id="email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="you@example.com" autoComplete="email" />
          <FieldError>{errors.email}</FieldError>
        </div>
        <div>
          <Label htmlFor="password">{t("Password", "Password")}</Label>
          <Input id="password" type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder={t("Your password", "Password mo")} autoComplete="current-password" />
          <FieldError>{errors.password}</FieldError>
        </div>
        {errors.form && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
        <Button type="submit" className="w-full" loading={loading}>{loading ? t("Logging in…", "Nagla-log in…") : t("Log in", "Mag-log in")}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        {t("New here?", "Wala pang account?")} {" "}
        {onSwitchToSignup ? (
          <button type="button" onClick={onSwitchToSignup} className="font-medium text-primary hover:underline">
            {t("Create an account", "Gumawa ng account")}
          </button>
        ) : (
          <Link href="/signup" className="font-medium text-primary hover:underline">{t("Create an account", "Gumawa ng account")}</Link>
        )}
      </p>
    </div>
  );
}

export default function LoginPage() {
  const { language } = useLanguage();
  return <Suspense fallback={<div className="card-surface w-full max-w-md p-8">{localized(language, "Loading…", "Naglo-load…")}</div>}><LoginForm /></Suspense>;
}
