"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Input, Label, FieldError } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

export function SignupForm({ onSwitchToLogin }: { onSwitchToLogin?: () => void } = {}) {
  const { language } = useLanguage();
  const t = (english: string, filipino: string) => localized(language, english, filipino);
  const router = useRouter();
  const supabase = createClient();
  const [form, setForm] = useState({ username: "", fullName: "", email: "", password: "", ageConfirmed: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] = useState(false);
  const [emailCode, setEmailCode] = useState("");

  function update(key: keyof typeof form, value: string | boolean) { setForm((f) => ({ ...f, [key]: value })); }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault(); setErrors({}); setMessage(null);
    const signupSchema = z.object({
      username: z.string().min(3, t("Username must be at least 3 characters", "Dapat hindi bababa sa 3 karakter ang pangalan ng user"))
        .max(24, t("Username must be no more than 24 characters", "Dapat hindi hihigit sa 24 na karakter ang pangalan ng user"))
        .regex(/^[a-zA-Z0-9_]+$/, t("Use only letters, numbers, and underscores", "Gumamit lamang ng mga letra, numero, at salungguhit")),
      fullName: z.string().min(2, t("Enter your full name", "Ilagay ang iyong buong pangalan")),
      email: z.string().email(t("Enter a valid email address", "Maglagay ng wastong email address")),
      password: z.string().min(8, t("Password must be at least 8 characters", "Dapat hindi bababa sa 8 karakter ang password"))
        .regex(/[A-Za-z]/, t("Include at least one letter", "Magsama ng kahit isang letra"))
        .regex(/[0-9]/, t("Include at least one number", "Magsama ng kahit isang numero")),
      ageConfirmed: z.boolean().refine((v) => v === true, { message: t("Confirm that you are at least 18 years old", "Kumpirmahing 18 taong gulang ka pataas") }),
    });
    const result = signupSchema.safeParse(form);
    if (!result.success) { const fieldErrors: Record<string, string> = {}; for (const issue of result.error.issues) fieldErrors[String(issue.path[0])] = issue.message; setErrors(fieldErrors); return; }

    setLoading(true);
    try {
      const { data: available, error: rpcError } = await supabase.rpc("is_username_available", { uname: form.username });
      if (rpcError) throw new Error(t("Could not check username availability. Please try again.", "Hindi masuri kung magagamit ang pangalan. Pakisubukan muli."));
      if (!available) { setErrors({ username: t("That username is already taken", "May gumagamit na ng pangalang iyon") }); return; }
      const { data, error } = await supabase.auth.signUp({ email: form.email, password: form.password, options: { data: { username: form.username, full_name: form.fullName, age_confirmed: true } } });
      if (error) { setErrors({ form: t("Could not create your account. Check your details and try again.", "Hindi nagawang gawin ang account. Tiyaking wasto ang mga inilagay mo at subukan muli.") }); return; }
      if (data.session) { router.push("/dashboard"); router.refresh(); }
      else { setAwaitingEmailConfirmation(true); setMessage(t("A verification code has been sent to your email.", "Naipadala na ang verification code sa email mo.")); }
    } catch (err) {
      const messageText = (err as Error).message;
      setErrors({ form: messageText === t("Could not check username availability. Please try again.", "Hindi masuri kung magagamit ang pangalan. Pakisubukan muli.") ? messageText : t("Something went wrong. Please try again.", "Nagkaroon ng problema. Pakisubukan muli.") });
    } finally { setLoading(false); }
  }

  async function onVerifyEmail(e: React.FormEvent) {
    e.preventDefault(); setErrors({}); setMessage(null);
    const token = emailCode.trim();
    if (!/^\d{6}$/.test(token)) { setErrors({ code: t("Enter the 6-digit code from your email.", "Ilagay ang 6-digit code mula sa email mo.") }); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({ email: form.email, token, type: "email" });
      if (error) { setErrors({ code: t("The code is invalid or expired. Try again or request a new code.", "Hindi wasto o nag-expire na ang code. Subukan muli o humingi ng bagong code.") }); return; }
      router.replace("/dashboard"); router.refresh();
    } catch { setErrors({ code: t("Could not verify your email. Please try again.", "Hindi nakumpleto ang pag-verify. Pakisubukan muli.") }); }
    finally { setLoading(false); }
  }

  async function onResendCode() {
    setErrors({}); setMessage(null); setLoading(true);
    try {
      const { error } = await supabase.auth.resend({ type: "signup", email: form.email });
      if (error) { setErrors({ code: t("Could not send a new code. Wait a moment and try again.", "Hindi naipadala ang bagong code. Maghintay sandali at subukan muli.") }); return; }
      setMessage(t("A new code has been sent. Check your inbox and spam folder.", "Naipadala na ang bagong code. Tingnan ang inbox at spam folder."));
    } catch { setErrors({ code: t("Could not send a new code. Please try again.", "Hindi naipadala ang bagong code. Pakisubukan muli.") }); }
    finally { setLoading(false); }
  }

  if (awaitingEmailConfirmation) return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">{t("Confirm your email", "Kumpirmahin ang email mo")}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{t("We sent a 6-digit code to", "Nagpadala kami ng 6-digit code sa")} <span className="font-medium text-foreground">{form.email}</span>. {t("Enter it below to finish creating your account.", "Ilagay ito sa ibaba para matapos ang paggawa ng account.")}</p>
      <form onSubmit={onVerifyEmail} className="mt-6 space-y-4" noValidate><div>
        <Label htmlFor="email-code">{t("6-digit verification code", "6-digit na verification code")}</Label>
        <Input id="email-code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={emailCode} onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="123456" aria-describedby={errors.code ? "email-code-error" : undefined} aria-invalid={Boolean(errors.code)} className="text-center text-xl tracking-[0.4em]" />
        {errors.code && <p id="email-code-error" className="mt-1 text-xs text-destructive">{errors.code}</p>}
      </div>
      {message && <p role="status" className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">{message}</p>}
      <Button type="submit" className="w-full" loading={loading} disabled={emailCode.length !== 6}>{loading ? t("Verifying…", "Tine-verify…") : t("Confirm email", "Kumpirmahin ang email")}</Button></form>
      <button type="button" onClick={onResendCode} disabled={loading} className="mt-4 w-full text-center text-sm font-medium text-primary hover:underline disabled:opacity-60">{t("Resend code", "Magpadala muli ng code")}</button>
      <p className="mt-3 text-center text-xs text-muted-foreground">{t("Didn't receive it? Check your spam folder before requesting another code.", "Hindi dumating? Tingnan ang spam folder bago humingi ng panibagong code.")}</p>
    </div>
  );

  return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">{t("Create an account", "Gumawa ng account")}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{t("Start understanding your skin in just a few minutes.", "Simulan nang unawain ang iyong balat sa loob lamang ng ilang minuto.")}</p>
      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div><Label htmlFor="username">{t("Username", "Pangalan ng user")}</Label><Input id="username" value={form.username} onChange={(e) => update("username", e.target.value)} placeholder={t("e.g. glow_by_ana", "hal. kintab_ni_ana")} autoComplete="username" /><FieldError>{errors.username}</FieldError></div>
        <div><Label htmlFor="fullName">{t("Full name", "Buong pangalan")}</Label><Input id="fullName" value={form.fullName} onChange={(e) => update("fullName", e.target.value)} placeholder={t("Name shown on your profile", "Pangalang ipapakita sa iyong profile")} autoComplete="name" /><FieldError>{errors.fullName}</FieldError></div>
        <div><Label htmlFor="email">{t("Email address", "Adres ng email")}</Label><Input id="email" type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="you@example.com" autoComplete="email" /><FieldError>{errors.email}</FieldError></div>
        <div><Label htmlFor="password">{t("Password", "Lihim na salita")}</Label><Input id="password" type="password" value={form.password} onChange={(e) => update("password", e.target.value)} placeholder={t("At least 8 characters", "Hindi bababa sa 8 karakter")} autoComplete="new-password" /><FieldError>{errors.password}</FieldError></div>
        <label className="flex items-start gap-2 text-sm text-muted-foreground"><input type="checkbox" checked={form.ageConfirmed} onChange={(e) => update("ageConfirmed", e.target.checked)} className="mt-1 h-4 w-4 rounded border-border accent-primary" /><span>{t("I confirm that I am 18 years old or older.", "Kinukumpirma kong 18 taong gulang ako o pataas.")}</span></label>
        <FieldError>{errors.ageConfirmed}</FieldError>
        {errors.form && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{errors.form}</p>}
        {message && <p className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">{message}</p>}
        <Button type="submit" className="w-full" loading={loading}>{loading ? t("Creating account…", "Ginagawa ang account…") : t("Create an account", "Gumawa ng account")}</Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">{t("Already have an account?", "May account ka na ba?")} {" "}
        {onSwitchToLogin ? (
          <button type="button" onClick={onSwitchToLogin} className="font-medium text-primary hover:underline">{t("Log in", "Mag-log in")}</button>
        ) : (
          <Link href="/login" className="font-medium text-primary hover:underline">{t("Log in", "Mag-log in")}</Link>
        )}
      </p>
    </div>
  );
}

export default function SignupPage() { return <SignupForm />; }
