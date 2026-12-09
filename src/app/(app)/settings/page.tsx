"use client";

import { useEffect, useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";
import { SignOutButton } from "@/components/sign-out-button";
import { NotificationToggle } from "@/components/notification-toggle";
import { PushTestButton } from "@/components/push-test-button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";

const skinTypes = ["", "Normal", "Tuyo", "Mamantika", "Halo-halo", "Sensitibo", "Hindi sigurado"];
const skinTypeLabels: Record<string, string> = { Normal: "Normal", Tuyo: "Dry", Mamantika: "Oily", "Halo-halo": "Combination", Sensitibo: "Sensitive", "Hindi sigurado": "Not sure" };

export default function SettingsPage() {
  const supabase = createClient();
  const { language } = useLanguage();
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
    if (error) setError(localized(language, "Changes could not be saved. Please try again.", "Hindi na-save. Subukan ulit."));
    else setMessage(localized(language, "Profile updated.", "Na-update ang profile."));
  }

  async function deleteHistory() {
    if (!userId) return;
    if (
      !window.confirm(
        localized(language, "Delete all scan records, reports, and assistant messages? This cannot be undone.", "Burahin lahat ng scan, report, at chat history mo? Hindi na ito maibabalik."),
      )
    )
      return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      const { data: reports, error: reportsError } = await supabase
        .from("reports")
        .select("data")
        .eq("user_id", userId);
      if (reportsError) throw reportsError;

      const referencePaths = (reports ?? []).flatMap((report) => {
        const scoring = (report.data as { skin_scoring?: { reference_image_path?: unknown } } | null)?.skin_scoring;
        const path = scoring?.reference_image_path;
        return typeof path === "string" && path.startsWith(`${userId}/`) ? [path] : [];
      });
      if (referencePaths.length) {
        const { error: storageError } = await supabase.storage.from("scan-images").remove(referencePaths);
        if (storageError) throw storageError;
      }

      const { error: chatError } = await supabase.from("chat_messages").delete().eq("user_id", userId);
      if (chatError) throw chatError;
      const { error: reportError } = await supabase.from("reports").delete().eq("user_id", userId);
      if (reportError) throw reportError;
      const { error: scanError } = await supabase.from("scans").delete().eq("user_id", userId);
      if (scanError) throw scanError;
      setMessage(localized(language, "Your scan records have been deleted.", "Nabura na ang mga scan mo."));
    } catch {
      setError(localized(language, "Records could not be deleted. Please try again.", "Hindi nabura. Subukan ulit."));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="font-display text-3xl font-semibold">{localized(language, "Settings", "Settings")}</h1>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Skin profile", "Skin profile")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "These details help personalize your routine. Only you can see them.", "Tinutulungan nito ang AI na iangkop ang routine mo. Ikaw lang ang makakakita nito.")}
        </p>

        {loading ? (
          <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> {localized(language, "Loading…", "Naglo-load…")}
          </div>
        ) : (
          <form onSubmit={save} className="mt-4 space-y-4">
            <div>
              <Label htmlFor="full_name">{localized(language, "Full name", "Full name")}</Label>
              <Input
                id="full_name"
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor="skin_type">{localized(language, "Skin type", "Skin type")}</Label>
              <select
                id="skin_type"
                value={form.skin_type}
                onChange={(e) => setForm({ ...form, skin_type: e.target.value })}
                className="h-11 w-full rounded-xl border border-border bg-card px-4 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
              >
                {skinTypes.map((t) => (
                  <option key={t} value={t}>
                    {t ? (language === "en" ? (skinTypeLabels[t] ?? t) : t) : localized(language, "Select…", "Pumili…")}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label htmlFor="allergies">{localized(language, "Allergies / ingredients to avoid", "Allergies / sangkap na dapat iwasan")}</Label>
              <Input
                id="allergies"
                value={form.allergies}
                onChange={(e) => setForm({ ...form, allergies: e.target.value })}
                placeholder={localized(language, "e.g. fragrance, peanuts", "hal. pabango, mani")}
              />
            </div>
            <div>
              <Label htmlFor="concerns">{localized(language, "Concerns (separate with commas)", "Mga concern (hiwalayin ng kuwit)")}</Label>
              <Input
                id="concerns"
                value={form.concerns}
                onChange={(e) => setForm({ ...form, concerns: e.target.value })}
                placeholder={localized(language, "e.g. acne, redness, dark spots", "hal. tigyawat, pamumula, dark spots")}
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
              {localized(language, "Save changes", "I-save")}
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Routine reminders", "Routine reminder")}</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          {localized(language, "Get a gentle nudge around 7:00 AM and 7:00 PM if you have not checked off your routine yet. Only sent when there is something left to do.", "Makatanggap ng reminder bandang 7:00 AM at 7:00 PM kung hindi mo pa na-tick ang routine mo. Ipapadala lang kung may natitira pang gagawin.")}
        </p>
        <NotificationToggle />
        <div className="mt-4 border-t border-border pt-4">
          <PushTestButton />
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Privacy and data", "Privacy at data")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "SkinSight AI by Bebet treats your facial images and reports as sensitive personal data. OpenAI-scored reports keep the original front photo privately with the report until you delete scan history. Photos are not sold.", "Sensitive na personal data ang mga larawan ng mukha at report mo. Sa OpenAI-scored na report, pribadong naka-save ang original front photo kasama ng report hanggang burahin mo ang scan history. Hindi ipinagbibili ang mga larawan.")}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="danger" onClick={deleteHistory} disabled={deleting}>
            {deleting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {localized(language, "Delete scan records", "Burahin ang mga scan")}
          </Button>
          <div className="ml-auto">
            <SignOutButton />
          </div>
        </div>
      </Card>

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        {localized(language, "SkinSight AI by Bebet provides visual estimates only—not a medical diagnosis. For persistent or severe concerns, please consult a dermatologist.", "Estimate lang ito ng SkinSight AI by Bebet base sa nakita sa larawan — hindi medical na diagnosis. Pumunta sa dermatologist kung tuloy-tuloy o malala ang problema.")}
      </p>
    </div>
  );
}
