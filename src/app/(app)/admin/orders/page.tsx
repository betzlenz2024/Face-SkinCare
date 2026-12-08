"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, Loader2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { AdminOrderAlerts } from "@/components/admin-order-alerts";
import { PushTestButton } from "@/components/push-test-button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

type Order = {
  id: number;
  user_id: string;
  pack_id: string;
  price_php: number;
  credits: number;
  gcash_ref: string;
  proof_path: string | null;
  status: "pending" | "approved" | "declined";
  decline_reason: string | null;
  created_at: string;
};

const REASONS = [
  ["Hindi tugma ang reference number", "Reference number does not match"],
  ["Malabo o kulang ang larawan", "The photo is unclear or incomplete"],
  ["Walang natanggap na bayad", "No payment was received"],
] as const;

export default function AdminOrdersPage() {
  const supabase = createClient();
  const { language } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<Order[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [proofs, setProofs] = useState<Record<number, string>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [declining, setDeclining] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data, error: listError } = await supabase
      .from("orders")
      .select("id, user_id, pack_id, price_php, credits, gcash_ref, proof_path, status, decline_reason, created_at")
      .eq("status", "pending")
      .order("created_at", { ascending: true });

    if (listError) {
      setError(listError.message);
      setLoading(false);
      return;
    }

    const rows = (data ?? []) as Order[];
    setOrders(rows);

    const ids = [...new Set(rows.map((row) => row.user_id))];
    if (ids.length) {
      const { data: profiles } = await supabase.from("profiles").select("id, username").in("id", ids);
      const map: Record<string, string> = {};
      for (const profile of profiles ?? []) map[profile.id] = profile.username;
      setNames(map);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    (async () => {
      await load();
    })();
  }, [load]);

  async function showProof(orderId: number) {
    if (proofs[orderId]) return;
    const response = await fetch(`/api/admin/proof?id=${orderId}`);
    const body = await response.json();
    if (body.url) setProofs((prev) => ({ ...prev, [orderId]: body.url }));
    else setError(body.error ?? "proof unavailable");
  }

  /** Best-effort: hindi dapat ma-block ang review kung pumalya ang push. */
  async function notifyBuyer(orderId: number) {
    try {
      await fetch("/api/push/order-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId }),
      });
    } catch {
      /* ignore */
    }
  }

  async function approve(orderId: number) {
    setBusyId(orderId);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("approve_order", { p_order_id: orderId });
    setBusyId(null);
    if (rpcError) return setError(rpcError.message);
    const result = data as { ok: boolean; reason?: string };
    if (!result?.ok) return setError(result?.reason ?? "failed");
    setOrders((prev) => prev.filter((order) => order.id !== orderId));
    void notifyBuyer(orderId);
  }

  async function decline(orderId: number) {
    setBusyId(orderId);
    setError(null);
    const { data, error: rpcError } = await supabase.rpc("decline_order", {
      p_order_id: orderId,
      p_reason: reason.trim(),
    });
    setBusyId(null);
    if (rpcError) return setError(rpcError.message);
    const result = data as { ok: boolean; reason?: string };
    if (!result?.ok) return setError(result?.reason ?? "failed");
    setOrders((prev) => prev.filter((order) => order.id !== orderId));
    void notifyBuyer(orderId);
    setDeclining(null);
    setReason("");
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-semibold">{localized(language, "Orders", "Mga order")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Check the GCash reference before approving.", "I-check ang GCash reference bago aprubahan.")}
        </p>
      </div>

      <Card className="space-y-4">
        <AdminOrderAlerts />
        <PushTestButton />
      </Card>

      {error && <Card className="bg-destructive/10 text-sm text-destructive">{error}</Card>}

      {loading ? (
        <Card className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          {localized(language, "Loading…", "Naglo-load…")}
        </Card>
      ) : orders.length === 0 ? (
        <Card className="text-sm text-muted-foreground">
          {localized(language, "No orders waiting for review.", "Walang pending na order.")}
        </Card>
      ) : (
        orders.map((order) => (
          <Card key={order.id} className="space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="text-sm">
                <p className="font-display text-lg font-semibold">#{order.id}</p>
                <p className="text-muted-foreground">
                  {names[order.user_id] ?? order.user_id.slice(0, 8)} · {new Date(order.created_at).toLocaleString("en-PH")}
                </p>
              </div>
              <div className="text-right text-sm">
                <p className="font-semibold">
                  ₱{order.price_php} → {order.credits} credits
                </p>
                <p className="font-mono text-xs text-muted-foreground">ref {order.gcash_ref}</p>
              </div>
            </div>

            <div>
              {proofs[order.id] ? (
                <a href={proofs[order.id]} target="_blank" rel="noreferrer" className="block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={proofs[order.id]}
                    alt={localized(language, "Proof of payment", "Proof of payment")}
                    className="max-h-80 w-auto rounded-lg border border-border object-contain"
                  />
                </a>
              ) : (
                <Button variant="outline" size="sm" onClick={() => showProof(order.id)}>
                  {localized(language, "Show proof", "Ipakita ang proof")}
                </Button>
              )}
            </div>

            {declining === order.id ? (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-sm font-medium">{localized(language, "Why are you declining?", "Bakit ire-reject?")}</p>
                <div className="space-y-1 text-sm">
                  {REASONS.map(([fil, en]) => (
                    <label key={fil} className="flex items-center gap-2">
                      <input type="radio" name={`reason-${order.id}`} value={fil} checked={reason === fil} onChange={() => setReason(fil)} />
                      {localized(language, en, fil)}
                    </label>
                  ))}
                </div>
                <Label htmlFor={`custom-${order.id}`}>{localized(language, "Other reason", "Ibang reason")}</Label>
                <Input id={`custom-${order.id}`} value={reason} onChange={(event) => setReason(event.target.value)} />
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={() => { setDeclining(null); setReason(""); }}>
                    {localized(language, "Cancel", "Kanselahin")}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    loading={busyId === order.id}
                    disabled={reason.trim().length === 0}
                    onClick={() => decline(order.id)}
                  >
                    {localized(language, "Decline", "I-reject")}
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button size="sm" disabled={busyId === order.id} onClick={() => approve(order.id)}>
                  {busyId === order.id ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Check className="size-4" aria-hidden="true" />}
                  {localized(language, "Approve", "I-approve")}
                </Button>
                <Button size="sm" variant="outline" onClick={() => { setDeclining(order.id); setReason(""); }}>
                  <X className="size-4" aria-hidden="true" />
                  {localized(language, "Decline", "I-reject")}
                </Button>
              </div>
            )}
          </Card>
        ))
      )}
    </div>
  );
}
