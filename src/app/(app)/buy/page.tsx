"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { Check, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CHAT_PURCHASE_WINDOW_DAYS } from "@/lib/chat-limit";
import { Input, Label } from "@/components/ui/input";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { compressImage } from "@/lib/compress-image";
import { GoodDollarCheckout } from "@/components/gooddollar-checkout";

type Pack = { id: string; label: string; price_php: number; credits: number };
type Order = {
  id: number;
  pack_id: string;
  price_php: number;
  credits: number;
  gcash_ref: string;
  status: "pending" | "approved" | "declined";
  decline_reason: string | null;
  created_at: string;
};

const MAX_BYTES = 5 * 1024 * 1024;
const ORDER_COLUMNS = "id, pack_id, price_php, credits, gcash_ref, status, decline_reason, created_at";

export default function BuyPage() {
  const supabase = createClient();
  const { language } = useLanguage();
  const fileInput = useRef<HTMLInputElement>(null);

  const [userId, setUserId] = useState<string | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [packs, setPacks] = useState<Pack[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [selected, setSelected] = useState<Pack | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"gcash" | "gooddollar">("gcash");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [refNo, setRefNo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const { data: profile } = await supabase
        .from("profiles")
        .select("scan_credits")
        .eq("id", user.id)
        .maybeSingle();
      if (profile) setBalance(profile.scan_credits);

      const { data: packRows } = await supabase
        .from("scan_packs")
        .select("id, label, price_php, credits")
        .order("sort_order");
      setPacks((packRows ?? []) as Pack[]);

      const { data: orderRows } = await supabase
        .from("orders")
        .select(ORDER_COLUMNS)
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(5);
      setOrders((orderRows ?? []) as Order[]);
    })();
  }, [supabase]);

  function pickFile(next: File | null) {
    setError(null);
    if (!next) {
      setFile(null);
      setPreview(null);
      return;
    }
    if (!next.type.startsWith("image/")) {
      setError(localized(language, "Please upload a photo or screenshot.", "Mag-upload ng larawan o screenshot."));
      return;
    }
    if (next.size > MAX_BYTES) {
      setError(localized(language, "The file is too large. Maximum is 5 MB.", "Masyadong malaki ang file. Hanggang 5 MB lang."));
      return;
    }
    setFile(next);
    setPreview(URL.createObjectURL(next));
  }

  async function submit() {
    if (!userId || !selected || !file) return;
    setError(null);
    setBusy(true);

    // Paliitin muna — ang litrato ng phone ay puwedeng 8 MB, at 5 MB ang limit.
    const upload = await compressImage(file);
    const ext = upload.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("payment-proofs")
      .upload(path, upload, { contentType: upload.type, upsert: false });

    if (uploadError) {
      setBusy(false);
      console.error("proof upload failed:", uploadError);
      const reason = uploadError.message ?? "";
      if (/bucket not found/i.test(reason)) {
        setError(localized(language, "Payment storage is not set up yet. Please contact support.", "Hindi pa naka-set up ang storage para sa payments. I-message ang support."));
      } else if (/row-level security|permission denied|not authorized|invalid signature/i.test(reason)) {
        setError(localized(language, "The upload was blocked. Please sign out, sign in again, and retry.", "Na-block ang upload. Mag-sign out, mag-sign in ulit, tapos subukan ulit."));
      } else if (/maximum allowed size|too large|exceeded/i.test(reason)) {
        setError(localized(language, "The file is too large. Maximum is 5 MB.", "Masyadong malaki ang file. Hanggang 5 MB lang."));
      } else {
        setError(localized(language, `The proof could not be uploaded (${reason || "unknown error"}).`, `Hindi na-upload ang proof (${reason || "hindi alam na error"}).`));
      }
      return;
    }

    const { error: orderError } = await supabase.from("orders").insert({
      user_id: userId,
      pack_id: selected.id,
      gcash_ref: refNo.trim(),
      proof_path: path,
    });

    setBusy(false);

    if (orderError) {
      if (orderError.message.includes("too_many_pending")) {
        setError(localized(language, "You already have 3 orders waiting. Please wait for those to be reviewed.", "May 3 pending na order ka pa. Hintayin munang ma-review iyon."));
      } else if (orderError.message.includes("duplicate key")) {
        setError(localized(language, "That GCash reference number was already submitted.", "Na-submit na ang GCash reference number na iyon."));
      } else {
        console.error("order insert failed:", orderError);
        setError(localized(language, `The order could not be sent (${orderError.message || "unknown error"}).`, `Hindi naipadala ang order (${orderError.message || "hindi alam na error"}).`));
      }
      return;
    }

    setDone(true);
    setSelected(null);
    setFile(null);
    setPreview(null);
    setRefNo("");
    if (fileInput.current) fileInput.current.value = "";

    const { data: orderRows } = await supabase
      .from("orders")
      .select(ORDER_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(5);
    setOrders((orderRows ?? []) as Order[]);
  }

  const statusLabel: Record<Order["status"], [string, string]> = {
    pending: ["Waiting for review", "Hinihintay ang review"],
    approved: ["Approved", "Naaprubahan"],
    declined: ["Declined", "Tinanggihan"],
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">{localized(language, "Buy credits", "Bumili ng credits")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "One credit is one skin analysis. Credits never expire.", "Isang credit = isang scan ng balat. Hindi nag-e-expire ang credits.")}
        </p>
        <p className="mt-2 rounded-xl bg-primary/10 px-3 py-2 text-sm text-foreground">
          {localized(
            language,
            `Buying credits also raises your daily AI chat limit: each credit adds 1 more question a day, for ${CHAT_PURCHASE_WINDOW_DAYS} days.`,
            `Kapag bumili ka ng credits, tumataas din ang daily chat limit mo: bawat credit ay nagdadagdag ng 1 tanong kada araw, sa loob ng ${CHAT_PURCHASE_WINDOW_DAYS} araw.`,
          )}
        </p>
      </div>

      <Card className="flex items-center justify-between">
        <span className="text-sm text-muted-foreground">{localized(language, "Your balance", "Balanse mo")}</span>
        <span className="font-display text-2xl font-semibold">{balance === null ? "—" : `${balance} credits`}</span>
      </Card>

      {done && (
        <Card className="border-success/40 bg-success/10">
          <p className="flex items-center gap-2 text-sm font-medium">
            <Check className="size-4" aria-hidden="true" />
            {localized(language, "Order sent. You will get your credits once the payment is verified.", "Na-submit ang order. Makukuha mo ang credits kapag na-verify ang bayad.")}
          </p>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        {packs.map((pack) => {
          const active = selected?.id === pack.id;
          return (
            <button
              key={pack.id}
              type="button"
              onClick={() => {
                setSelected(pack);
                setDone(false);
                setError(null);
              }}
              className={`rounded-xl border p-4 text-left transition ${
                active ? "border-primary bg-primary/10" : "border-border bg-background/80 hover:border-primary/50"
              }`}
            >
              <p className="font-display text-xl font-semibold">₱{pack.price_php}</p>
              <p className="text-sm text-muted-foreground">{pack.label}</p>
              <p className="mt-1 text-xs text-muted-foreground">₱{(pack.price_php / pack.credits).toFixed(2)} / credit</p>
            </button>
          );
        })}
      </div>

      {selected && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2" role="group" aria-label={localized(language, "Payment method", "Paraan ng bayad")}>
            <Button type="button" variant={paymentMethod === "gcash" ? "primary" : "outline"} onClick={() => setPaymentMethod("gcash")}>
              GCash
            </Button>
            <Button type="button" variant={paymentMethod === "gooddollar" ? "primary" : "outline"} onClick={() => setPaymentMethod("gooddollar")}>
              GoodDollar (G$)
            </Button>
          </div>
          {paymentMethod === "gooddollar" ? (
            <GoodDollarCheckout
              key={selected.id}
              packId={selected.id}
              pricePhp={selected.price_php}
              credits={selected.credits}
              onPaid={(creditsAdded) => {
                void supabase
                  .from("profiles")
                  .select("scan_credits")
                  .eq("id", userId ?? "")
                  .maybeSingle()
                  .then(({ data }) => {
                    if (data) setBalance(data.scan_credits);
                    else setBalance((current) => (current ?? 0) + creditsAdded);
                  });
              }}
            />
          ) : (
        <Card className="space-y-4">
          <div>
            <h2 className="font-display text-lg font-semibold">
              {localized(language, `Pay ₱${selected.price_php} via GCash`, `Magbayad ng ₱${selected.price_php} sa GCash`)}
            </h2>
            <div className="mt-3 rounded-xl border border-border bg-muted/60 p-4 text-sm">
              <p className="font-medium">{process.env.NEXT_PUBLIC_GCASH_NAME || "—"}</p>
              <p className="font-mono text-lg">{process.env.NEXT_PUBLIC_GCASH_NUMBER || "—"}</p>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {localized(language, "Send the exact amount, then upload your GCash receipt below.", "Ipadala ang eksaktong halaga, tapos i-upload ang GCash receipt sa ibaba.")}
            </p>
          </div>

          <div>
            <Label htmlFor="proof">{localized(language, "Proof of payment", "Proof of payment")}</Label>
            <input
              id="proof"
              ref={fileInput}
              type="file"
              accept="image/*"
              onChange={(event) => pickFile(event.target.files?.[0] ?? null)}
              className="mt-1 block w-full text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-primary-foreground"
            />
            {preview && (
              <Image
                src={preview}
                alt={localized(language, "Proof preview", "Preview ng proof")}
                width={320}
                height={320}
                unoptimized
                className="mt-3 max-h-64 w-auto rounded-lg border border-border object-contain"
              />
            )}
          </div>

          <div>
            <Label htmlFor="ref">{localized(language, "GCash reference number", "GCash reference number")}</Label>
            <Input
              id="ref"
              value={refNo}
              onChange={(event) => setRefNo(event.target.value)}
              placeholder="1234567890"
              inputMode="numeric"
              className="mt-1"
            />
          </div>

          {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}

          <Button onClick={submit} loading={busy} disabled={!file || refNo.trim().length < 6} className="w-full">
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Upload className="size-4" aria-hidden="true" />}
            {localized(language, "Send order", "I-submit ang order")}
          </Button>
        </Card>
          )}
        </div>
      )}

      {orders.length > 0 && (
        <Card>
          <h2 className="mb-3 font-display text-lg font-semibold">{localized(language, "Recent orders", "Mga dating order")}</h2>
          <ul className="space-y-2 text-sm">
            {orders.map((order) => (
              <li key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2">
                <span>
                  #{order.id} · ₱{order.price_php} · {order.credits} credits
                </span>
                <span className="text-xs text-muted-foreground">
                  {localized(language, statusLabel[order.status][0], statusLabel[order.status][1])}
                  {order.status === "declined" && order.decline_reason ? ` — ${order.decline_reason}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
