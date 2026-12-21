"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { ImageIcon, Loader2, Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

export type HistoryItem = { id: string; url: string; createdAt: string };

const SIZES = [
  ["1024x1024", "Square", "Parisukat"],
  ["1024x1536", "Portrait", "Patayo"],
  ["1536x1024", "Landscape", "Pahiga"],
] as const;

export function ImageStudio({
  initialCredits,
  costCredits,
  history,
}: {
  initialCredits: number;
  costCredits: number | null;
  history: HistoryItem[];
}) {
  const { language } = useLanguage();
  const [prompt, setPrompt] = useState("");
  const [size, setSize] = useState<(typeof SIZES)[number][0]>("1024x1024");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credits, setCredits] = useState(initialCredits);
  const [items, setItems] = useState<HistoryItem[]>(history);
  const [needCredits, setNeedCredits] = useState(false);

  async function generate() {
    if (prompt.trim().length < 3) return;
    setBusy(true);
    setError(null);
    setNeedCredits(false);
    try {
      const res = await fetch("/api/images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: prompt.trim(), size }),
      });
      const json = await res.json();
      if (res.status === 402) {
        setNeedCredits(true);
        throw new Error(json?.error ?? "not enough credits");
      }
      if (!res.ok || !json?.url) {
        throw new Error(json?.error ?? "failed");
      }
      setItems((prev) => [
        { id: crypto.randomUUID(), url: json.url as string, createdAt: new Date().toISOString() },
        ...prev,
      ]);
      if (typeof json?.credits?.available === "number") setCredits(json.credits.available);
      setPrompt("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <Card className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {localized(language, "Credits left", "Natitirang credits")}:{" "}
            <span className="font-medium text-foreground">{credits}</span>
          </p>
          {costCredits !== null && (
            <p className="text-xs text-muted-foreground">
              {localized(language, "1 image", "1 larawan")} ≈ {costCredits}{" "}
              {localized(language, "credits", "credits")}
            </p>
          )}
        </div>

        <textarea
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          rows={4}
          maxLength={1000}
          placeholder={localized(
            language,
            "A labeled diagram of the water cycle for Grade 8 science",
            "Isang diagram ng water cycle na may label para sa Grade 8 science",
          )}
          className="w-full resize-none rounded-xl border border-border bg-card px-4 py-3 text-sm outline-none focus:border-primary"
        />

        <div className="flex flex-wrap items-center gap-2">
          {SIZES.map(([value, en, fil]) => (
            <button
              key={value}
              type="button"
              onClick={() => setSize(value)}
              className={`rounded-full border px-3 py-1 text-xs ${
                size === value ? "border-primary bg-primary/5 text-foreground" : "border-border text-muted-foreground"
              }`}
            >
              {localized(language, en, fil)}
            </button>
          ))}
        </div>

        <Button onClick={generate} disabled={busy || prompt.trim().length < 3}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
          {localized(language, "Generate", "Gumawa")}
        </Button>

        {error && (
          <p className="text-sm text-destructive">
            {error}
            {needCredits && (
              <>
                {" "}
                <Link href="/buy" className="underline underline-offset-2">
                  {localized(language, "Buy credits", "Bumili ng credits")}
                </Link>
              </>
            )}
          </p>
        )}
      </Card>

      {items.length > 0 ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {items.map((item) => (
            <div key={item.id} className="overflow-hidden rounded-xl border border-border bg-muted">
              <Image
                src={item.url}
                alt={localized(language, "Generated image", "Nalikhang larawan")}
                width={1024}
                height={1024}
                unoptimized
                className="h-auto w-full"
              />
            </div>
          ))}
        </div>
      ) : (
        <Card>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <ImageIcon className="h-4 w-4" />
            {localized(language, "Your images will appear here.", "Lalabas dito ang mga larawan mo.")}
          </p>
        </Card>
      )}
    </div>
  );
}
