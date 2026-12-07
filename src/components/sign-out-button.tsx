"use client";

import { LogOut } from "lucide-react";
import { useLanguage } from "@/components/language-provider";

export function SignOutButton() {
  const { language } = useLanguage();
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <LogOut className="h-4 w-4" />
        {language === "en" ? "Sign out" : "Mag-log out"}
      </button>
    </form>
  );
}
