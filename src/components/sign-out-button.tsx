"use client";

import { LogOut, Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";
import { useLanguage } from "@/components/language-provider";
import { forgetDrafts } from "@/lib/chat-drafts";

function SubmitButton() {
  const { pending } = useFormStatus();
  const { language } = useLanguage();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending || undefined}
      className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-60"
    >
      {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <LogOut className="h-4 w-4" aria-hidden="true" />}
      {pending
        ? language === "en" ? "Signing out…" : "Nag-log out…"
        : language === "en" ? "Sign out" : "Mag-log out"}
    </button>
  );
}

export function SignOutButton() {
  return (
    <form action="/auth/signout" method="post" onSubmit={() => forgetDrafts()}>
      <SubmitButton />
    </form>
  );
}
