"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { SignOutButton } from "@/components/sign-out-button";

const skinTypes = ["", "Normal", "Tuyo", "Mamantika", "Halo-halo", "Sensitibo", "Hindi sigurado"];

export default function SettingsPage() {
  const supabase = createClient();
  const [userId, setUserId] = useState<string | null>(null);
  const [form, setForm] = useState({
    full_name: "",
    skin_type: "",
    allergies: "",
    concerns: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      const { data } = await supabase
        .from("profiles")
        .select("full_name, skin_type, allergies, concerns")
        .eq("id", user.id)
        .maybeSingle();
      if (data) {
        setForm({
          full_name: data.full_name ?? "",
          skin_type: data.skin_type ?? "",
          allergies: data.allergies ?? "",
          concerns: (data.concerns ?? []).join(", "),
        });
      }
      setLoading(false);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setSaving(true);
    setMessage(null);
    setError(null);
    const concerns = form.concerns
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const { error } = await supabase
      .from("profiles")
      .update({
        full_name: form.full_name,
        skin_type: form.skin_type || null,
        allergies: form.allergies || null,
        concerns: concerns.length ? concerns : null,
      })
      .eq("id", userId);
    setSaving(false);
    if (error) setError("Hindi nai-save ang mga pagbabago. Pakisubukan muli.");
    else setMessage("Na-update ang profile.");
  }

  async function deleteHistory() {
    if (!userId) return;
    if (
      !window.confirm(
        "Burahin ang lahat ng tala ng mga kuha, ulat, at mensahe sa katulong? Hindi na ito maibabalik.",
      )
    )
      return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      await supabase.from("chat_messages").delete().eq("user_id", userId);
      await supabase.from("reports").delete().eq("user_id", userId);
      await supabase.from("scans").delete().eq("user_id", userId);
      setMessage("Nabura na ang mga tala ng mga kuha mo.");
    } catch (err) {
      setError("Hindi nabura ang mga tala. Pakisubukan muli.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-semibold">Mga Setting</h1>

      <Card>
        <h2 className="font-display text-lg font-semibold">Profile ng balat</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Nakakatulong ang mga detalyeng ito para iangkop ang rutin mo. Ikaw lamang ang makakakita nito.
        </p>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Naglo-load…
          </div>
        ) : (
          <form onSubmit={save} className="mt-4 space-y-4">
            <div>
              <Label htmlFor="full_name">Buong pangalan</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="skin_type">Uri ng balat</Label>
              <select
                id="skin_type"
                value={form.skin_type}
                onChange={(e) => setForm({ ...form, skin_type: e.target.value })}
                className="h-11 w-full rounded-xl border border-border bg-card px-4 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
              >
                {skinTypes.map((t) => (
                  <option key={t} value={t}>
                    {t || "Pumili…"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="allergies">Mga allergy / sangkap na dapat iwasan</Label>
              <Input
                id="allergies"
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder="hal. pabango, mani"
              />
            </div>
            <div>
              <Label htmlFor="concerns">Mga alalahanin (paghiwalayin ng kuwit)</Label>
              <Input
                id="concerns"
                value={form.concerns}
                onChange={(e) => setForm({ ...form, concerns: e.target.value })}
                placeholder="hal. tigyawat, pamumula, maiitim na batik"
              />
            </div>

            {message && (
              <p className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">
                {message}
              </p>
            )}
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Save className="h-4 w-4" />
              )}
              I-save ang mga pagbabago
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">Pagkapribado at datos</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          SkinSight AI by Bebet treats your facial images and reports as sensitive personal
          data. Scan images are processed for analysis and are not sold. You can
          delete your history at any time.
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="danger" onClick={deleteHistory} disabled={deleting}>
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            Burahin ang mga tala ng kuha
          </Button>
          <div className="ml-auto">
            <SignOutButton />
          </div>
        </div>
      </Card>

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        SkinSight AI by Bebet provides visual estimates only — not a medical diagnosis. For
        persistent or severe concerns, please consult a dermatologist.
      </p>
    </div>
  );
}
