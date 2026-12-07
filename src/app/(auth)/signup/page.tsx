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
      .min(3, "Dapat hindi bababa sa 3 karakter ang pangalan ng user")
      .max(24, "Dapat hindi hihigit sa 24 na karakter ang pangalan ng user")
      .regex(/^[a-zA-Z0-9_]+$/, "Gumamit lamang ng mga letra, numero, at salungguhit"),
    fullName: z.string().min(2, "Ilagay ang iyong buong pangalan"),
    email: z.string().email("Maglagay ng wastong email address"),
    password: z
      .string()
      .min(8, "Dapat hindi bababa sa 8 karakter ang password")
      .regex(/[A-Za-z]/, "Magsama ng kahit isang letra")
      .regex(/[0-9]/, "Magsama ng kahit isang numero"),
    ageConfirmed: z
      .boolean()
      .refine((v) => v === true, {
        message: "Kumpirmahing 18 taong gulang ka pataas",
      }),
  });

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
  const [awaitingEmailConfirmation, setAwaitingEmailConfirmation] = useState(false);
  const [emailCode, setEmailCode] = useState("");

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
      if (rpcError) throw new Error("Hindi masuri kung magagamit ang pangalan. Pakisubukan muli.");
      if (!available) {
        setErrors({ username: "May gumagamit na ng pangalang iyon" });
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
        },
      });

      if (error) {
        setErrors({ form: "Hindi nagawang gawin ang account. Tiyaking wasto ang mga inilagay mo at subukan muli." });
        return;
      }

      if (data.session) {
        router.push("/dashboard");
        router.refresh();
      } else {
        setAwaitingEmailConfirmation(true);
        setMessage("Naipadala na ang verification code sa email mo.");
      }
    } catch (err) {
      setErrors({ form: (err as Error).message || "Nagkaroon ng problema" });
    } finally {
      setLoading(false);
    }
  }

  async function onVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setMessage(null);
    const token = emailCode.trim();
    if (!/^\d{6}$/.test(token)) {
      setErrors({ code: "Ilagay ang 6-digit code mula sa email mo." });
      return;
    }

    setLoading(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: form.email,
        token,
        type: "email",
      });
      if (error) {
        setErrors({ code: "Hindi wasto o nag-expire na ang code. Subukan muli o humingi ng bagong code." });
        return;
      }
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setErrors({ code: "Hindi nakumpleto ang pag-verify. Pakisubukan muli." });
    } finally {
      setLoading(false);
    }
  }

  async function onResendCode() {
    setErrors({});
    setMessage(null);
    setLoading(true);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: form.email,
      });
      if (error) {
        setErrors({ code: "Hindi naipadala ang bagong code. Maghintay sandali at subukan muli." });
        return;
      }
      setMessage("Naipadala na ang bagong code. Tingnan ang inbox at spam folder.");
    } catch {
      setErrors({ code: "Hindi naipadala ang bagong code. Pakisubukan muli." });
    } finally {
      setLoading(false);
    }
  }

  if (awaitingEmailConfirmation) {
    return (
      <div className="card-surface w-full max-w-md p-8">
        <h1 className="font-display text-2xl font-semibold">Kumpirmahin ang email mo</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Nagpadala kami ng 6-digit code sa <span className="font-medium text-foreground">{form.email}</span>.
          Ilagay ito sa ibaba para matapos ang paggawa ng account.
        </p>

        <form onSubmit={onVerifyEmail} className="mt-6 space-y-4" noValidate>
          <div>
            <Label htmlFor="email-code">6-digit verification code</Label>
            <Input
              id="email-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={emailCode}
              onChange={(e) => setEmailCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="123456"
              aria-describedby={errors.code ? "email-code-error" : undefined}
              aria-invalid={Boolean(errors.code)}
              className="text-center text-xl tracking-[0.4em]"
            />
            {errors.code && <p id="email-code-error" className="mt-1 text-xs text-destructive">{errors.code}</p>}
          </div>

          {message && (
            <p role="status" className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">
              {message}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={loading || emailCode.length !== 6}>
            {loading ? "Tine-verify…" : "Kumpirmahin ang email"}
          </Button>
        </form>

        <button
          type="button"
          onClick={onResendCode}
          disabled={loading}
          className="mt-4 w-full text-center text-sm font-medium text-primary hover:underline disabled:opacity-60"
        >
          Magpadala muli ng code
        </button>
        <p className="mt-3 text-center text-xs text-muted-foreground">
          Hindi dumating? Tingnan ang spam folder bago humingi ng panibagong code.
        </p>
      </div>
    );
  }

  return (
    <div className="card-surface w-full max-w-md p-8">
      <h1 className="font-display text-2xl font-semibold">Gumawa ng account</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Simulan nang unawain ang iyong balat sa loob lamang ng ilang minuto.
      </p>

      <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
        <div>
          <Label htmlFor="username">Pangalan ng user</Label>
          <Input
            id="username"
            value={form.username}
            onChange={(e) => update("username", e.target.value)}
            placeholder="hal. kintab_ni_ana"
            autoComplete="username"
          />
          <FieldError>{errors.username}</FieldError>
        </div>

        <div>
          <Label htmlFor="fullName">Buong pangalan</Label>
          <Input
            id="fullName"
            value={form.fullName}
            onChange={(e) => update("fullName", e.target.value)}
            placeholder="Pangalang ipapakita sa iyong profile"
            autoComplete="name"
          />
          <FieldError>{errors.fullName}</FieldError>
        </div>

        <div>
          <Label htmlFor="email">Adres ng email</Label>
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
          <Label htmlFor="password">Lihim na salita</Label>
          <Input
            id="password"
            type="password"
            value={form.password}
            onChange={(e) => update("password", e.target.value)}
            placeholder="Hindi bababa sa 8 karakter"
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
          <span>Kinukumpirma kong 18 taong gulang ako o pataas.</span>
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
          {loading ? "Ginagawa ang account…" : "Gumawa ng account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-muted-foreground">
        May account ka na ba?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Mag-log in
        </Link>
      </p>
    </div>
  );
}

export default function SignupPage() {
  return <SignupForm />;
}
