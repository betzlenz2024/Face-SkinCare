"use client";

import { useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { Card } from "@/components/ui/card";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

export function CreditsWelcomeNotice() {
  const { language } = useLanguage();
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const timeout = window.setTimeout(() => setVisible(false), 10_000);
    return () => window.clearTimeout(timeout);
  }, []);

  if (!visible) return null;

  return (
    <Card
      role="status"
      aria-live="polite"
      className="border-primary/30 bg-primary/10 shadow-sm"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/15 text-primary">
          <Gift className="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <p className="font-display text-lg font-semibold text-foreground">
            {localized(language, "You received 2 free credits", "Nakatanggap ka ng 2 libreng credit")}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {localized(
              language,
              "You can use them for a face scan and to chat with our AI assistant.",
              "Magagamit mo ang mga ito para sa face scan at pakikipag-chat sa aming AI assistant.",
            )}
          </p>
        </div>
      </div>
    </Card>
  );
}
