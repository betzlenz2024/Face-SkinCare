"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { compressImage } from "@/lib/compress-image";

export type Plan = { code: string; priceCentavos: number; credits: number; days: number };
export type OrderRow = { id: string; amountCentavos: number; status: string; createdAt: string };

export type CurrentPlan = {
  code: string;
  credits: number;
  priceCentavos: number;
  expiresAt: string | null;
  isTrial: boolean;
};

type CreatedOrder = {
  ok?: boolean;
  order_id: string;
  amount_php_centavos: number;
  receiver: { name?: string; number?: string; note?: string } | null;
};

const MAX_BYTES = 5 * 1024 * 1024;

const STATUS_COPY: Record<string, [string, string]> = {
  created: ["Not paid yet", "Hindi pa bayad"],
  pending_review: ["Waiting for review", "Naghihintay ng review"],
  activated: ["Active", "Aktibo"],
  declined: ["Declined", "Tinanggihan"],
  expired: ["Expired", "Nag-expire"],
};

const PLAN_NAMES: Record<string, [string, string]> = {
  trial: ["Free Trial", "Free Trial"],
  basic: ["Student Basic", "Student Basic"],
  plus: ["Student Plus", "Student Plus"],
  pro: ["Student Pro", "Student Pro"],
};

export function GcashCheckout({
  plans,
  orders,
  current,
  catalogSource,
  drift,
  isAdmin,
}: {
  plans: Plan[];
  orders: OrderRow[];
  current: CurrentPlan;
  catalogSource: "db" | "fallback";
  /** Mga plan code na hindi tugma ang presyo sa code at sa database. */
  drift: string[];
  isAdmin: boolean;
}) {
  const supabase = createClient();
  const router = useRouter();
  const { language } = useLanguage();
  const fileInput = useRef<HTMLInputElement>(null);

  const [plan, setPlan] = useState<Plan | null>(plans[0] ?? null);
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState(false);

  const pesos = (centavos: number) => `₱${(centavos / 100).toLocaleString("en-PH")}`;

  async function startOrder() {
    if (!plan) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planCode: plan.code }),
      });
      const json = await res.json();
      if (!res.ok || !json?.order_id) {
        // Ang 503 ay nangangahulugang walang GCash number na naka-set.
        throw new Error(json?.message ?? json?.error ?? "order failed");
      }
      setOrder(json as CreatedOrder);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function pickFile(next: File | null) {
    setError(null);
    if (!next) return setFile(null);
    if (!next.type.startsWith("image/")) {
      return setError(localized(language, "Please upload a photo or screenshot.", "Mag-upload ng larawan o screenshot."));
    }
    if (next.size > MAX_BYTES) {
      return setError(localized(language, "The file is too large. Maximum is 5 MB.", "Masyadong malaki ang file. Hanggang 5 MB lang."));
    }
    setFile(next);
  }

  async function submitReceipt() {
    if (!order || !file) return;
    setBusy(true);
    setError(null);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("unauthenticated");

      const upload = await compressImage(file);
      const ext = upload.name.split(".").pop()?.toLowerCase() || "jpg";
      const objectKey = `${user.id}/${order.order_id}/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from("payment-proofs")
        .upload(objectKey, upload, { contentType: upload.type, upsert: false });

      if (uploadError) throw new Error(uploadError.message);

      const res = await fetch(`/api/orders/${order.order_id}/receipt`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference, objectKey }),
      });
      const json = await res.json();
      if (!res.ok || json?.ok === false) {
        const reason = json?.reason ?? json?.error ?? "receipt failed";
        throw new Error(
          reason === "duplicate_receipt"
            ? localized(language, "This receipt was already submitted.", "Naipasa na ang resibong ito.")
            : reason === "invalid_reference"
              ? localized(language, "Enter the GCash reference number (at least 4 characters).", "Ilagay ang GCash reference number (4 na character o higit pa).")
              : reason,
        );
      }

      setDone(true);
      setFile(null);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const currentName = PLAN_NAMES[current.code] ?? [current.code, current.code];

  return (
    <div className="space-y-6">
      {/* Ang nabiling plan ay may sariling presyo at credits. Ipinapakita ito
          nang hiwalay, kung hindi ay mukhang "hindi pa na-apply" ang bagong
          presyo kahit tama naman ang billing. */}
      <Card className="space-y-2">
        <h2 className="font-display text-lg font-semibold">
          {localized(language, "Your current plan", "Kasalukuyang plan mo")}
        </h2>
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-medium">
            {localized(language, currentName[0], currentName[1])}
          </span>
          <span className="text-sm text-muted-foreground">
            {current.isTrial ? localized(language, "free", "libre") : pesos(current.priceCentavos)}
            {current.credits > 0 ? ` · ${current.credits} credits` : ""}
          </span>
        </div>
        {current.expiresAt && (
          <p className="text-xs text-muted-foreground">
            {localized(language, "Valid until", "Valid hanggang")}{" "}
            {new Date(current.expiresAt).toLocaleDateString(language === "en" ? "en-US" : "fil-PH")}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {localized(
            language,
            "The price and credits you already paid for do not change. The prices below apply to your next purchase.",
            "Hindi nagbabago ang presyo at credits na binayaran mo na. Ang mga presyo sa ibaba ay para sa susunod na bili.",
          )}
        </p>
      </Card>

      {catalogSource === "fallback" && (
        <p className="rounded-lg bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
          {localized(
            language,
            "The price list could not be loaded from the server. Refresh before paying — the amount charged always comes from the server.",
            "Hindi mabasa ang presyo mula sa server. I-refresh bago magbayad — ang sisingilin ay laging galing sa server.",
          )}
        </p>
      )}

      {isAdmin && drift.length > 0 && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {localized(
            language,
            `Admin: the database price differs from the code for ${drift.join(", ")}. Run the pending migration — /api/orders charges the database price.`,
            `Admin: iba ang presyo sa database kaysa sa code para sa ${drift.join(", ")}. Patakbuhin ang pending migration — ang sisingilin ng /api/orders ay presyo sa database.`,
          )}
        </p>
      )}

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Choose a plan", "Pumili ng plan")}</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {plans.map((p) => (
            <button
              key={p.code}
              type="button"
              onClick={() => {
                setPlan(p);
                setOrder(null);
                setDone(false);
              }}
              className={`rounded-xl border p-4 text-left transition ${
                plan?.code === p.code ? "border-primary bg-primary/5" : "border-border hover:bg-muted"
              }`}
            >
              <p className="text-sm font-medium capitalize">{p.code}</p>
              <p className="mt-1 font-display text-xl font-semibold">{pesos(p.priceCentavos)}</p>
              <p className="text-xs text-muted-foreground">
                {p.credits} credits · {p.days} days
              </p>
            </button>
          ))}
        </div>

        {!order && (
          <Button className="mt-4 w-full sm:w-auto" onClick={startOrder} disabled={busy || !plan}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {localized(language, "Pay with GCash", "Magbayad sa GCash")}
          </Button>
        )}
      </Card>

      {order && !done && (
        <Card className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">{localized(language, "Send the payment", "Ipadala ang bayad")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {localized(language, "Send exactly", "Ipadala ang eksaktong")}{" "}
              <span className="font-medium text-foreground">{pesos(order.amount_php_centavos)}</span>.
            </p>
          </div>

          {order.receiver?.number ? (
            <div className="rounded-xl border border-border bg-muted/60 p-3">
              <p className="text-xs text-muted-foreground">
                {localized(language, "GCash number to send to", "GCash number na padadalhan")}
              </p>
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-display text-xl font-semibold tracking-tight">
                    {order.receiver.number}
                  </p>
                  {order.receiver.name && (
                    <p className="text-xs text-muted-foreground">{order.receiver.name}</p>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(order.receiver?.number ?? "");
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    } catch {
                      // Walang clipboard: nakikita naman ang numero sa itaas.
                    }
                  }}
                >
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied
                    ? localized(language, "Copied", "Nakopya")
                    : localized(language, "Copy number", "Kopyahin")}
                </Button>
              </div>
              {order.receiver.note && (
                <p className="mt-2 text-xs text-muted-foreground">{order.receiver.note}</p>
              )}
            </div>
          ) : (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {localized(
                language,
                "The GCash number is not set up yet. Do not send money — contact the admin.",
                "Wala pang naka-set na GCash number. Huwag munang magpadala ng pera — kontakin ang admin.",
              )}
            </p>
          )}

          <div className="space-y-2">
            <Label htmlFor="gcash-ref">{localized(language, "GCash reference number", "GCash reference number")}</Label>
            <Input
              id="gcash-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              placeholder="1234567890123"
              inputMode="numeric"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="gcash-receipt">{localized(language, "Receipt screenshot", "Screenshot ng resibo")}</Label>
            <input
              id="gcash-receipt"
              ref={fileInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
            />
            <Button variant="outline" onClick={() => fileInput.current?.click()}>
              <Upload className="h-4 w-4" /> {file ? file.name : localized(language, "Upload receipt", "I-upload ang resibo")}
            </Button>
          </div>

          <Button
            onClick={submitReceipt}
            disabled={busy || !file || reference.trim().length < 4 || !order.receiver?.number}
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
            {localized(language, "Submit for review", "Ipasa para sa review")}
          </Button>
        </Card>
      )}

      {done && (
        <Card>
          <p className="flex items-center gap-2 text-sm font-medium text-primary">
            <Check className="h-4 w-4" /> {localized(language, "Receipt submitted. We will review it shortly.", "Naipasa ang resibo. I-re-review namin ito sa lalong madaling panahon.")}
          </p>
        </Card>
      )}

      {error && <p className="text-sm text-destructive">{error}</p>}

      {orders.length > 0 && (
        <Card>
          <h2 className="font-display text-lg font-semibold">{localized(language, "Recent orders", "Mga nakaraang order")}</h2>
          <ul className="mt-3 divide-y divide-border text-sm">
            {orders.map((o, index) => {
              const copy = STATUS_COPY[o.status] ?? [o.status, o.status];
              const isCurrent = index === 0 && o.status === "activated";
              return (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="text-muted-foreground">
                    {new Date(o.createdAt).toLocaleDateString(language === "en" ? "en-US" : "fil-PH")}
                  </span>
                  <span className="font-medium">{pesos(o.amountCentavos)}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs ${
                      isCurrent ? "bg-primary/10 font-medium text-foreground" : "bg-muted"
                    }`}
                  >
                    {isCurrent
                      ? localized(language, "Current plan", "Kasalukuyang plan")
                      : localized(language, copy[0], copy[1])}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
