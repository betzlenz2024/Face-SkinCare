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

export default function SettingsPage() {
  const supabase = createClient();
  const { language } = useLanguage();
  const [userId, setUserId] = useState<string | null>(null);
  const [form, setForm] = useState({ full_name: "" });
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
        .select("full_name")
        .eq("id", user.id)
        .maybeSingle();
      if (data) setForm({ full_name: data.full_name ?? "" });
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
    const { error } = await supabase
      .from("profiles")
      .update({ full_name: form.full_name })
      .eq("id", userId);
    setSaving(false);
    if (error) setError(localized(language, "Changes could not be saved. Please try again.", "Hindi na-save. Subukan ulit."));
    else setMessage(localized(language, "Profile updated.", "Na-update ang profile."));
  }

  async function deleteHistory() {
    if (!userId) return;
    if (
      !window.confirm(
        localized(language, "Delete all your chat messages? This cannot be undone.", "Burahin lahat ng chat mo? Hindi na ito maibabalik."),
      )
    )
      return;
    setDeleting(true);
    setError(null);
    setMessage(null);
    try {
      const { error: chatError } = await supabase.from("chat_messages").delete().eq("user_id", userId);
      // Ang mga usapan mismo ay hiwalay na table; burahin din para wala nang
      // bakanteng thread sa listahan.
      await supabase.from("chat_conversations").delete().eq("user_id", userId);
      if (chatError) throw chatError;
      setMessage(localized(language, "Your chat history has been deleted.", "Nabura na ang chat history mo."));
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
        <h2 className="font-display text-lg font-semibold">{localized(language, "Your profile", "Profile mo")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Only you can see these details.", "Ikaw lang ang makakakita nito.")}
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

            {message && (
              <p className="rounded-lg bg-secondary/30 px-3 py-2 text-sm text-primary">{message}</p>
            )}
            {error && (
              <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}

            <Button type="submit" disabled={saving}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {localized(language, "Save changes", "I-save")}
            </Button>
          </form>
        )}
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Notifications", "Notification")}</h2>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">
          {localized(language, "Get a notification when your payment is confirmed or declined.", "Makatanggap ng notification kapag na-confirm o na-decline ang bayad mo.")}
        </p>
        <NotificationToggle />
        <div className="mt-4 border-t border-border pt-4">
          <PushTestButton />
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Privacy and data", "Privacy at data")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "Your chat messages are yours. You can delete them at any time.", "Sa iyo ang mga chat message mo. Puwede mong burahin anumang oras.")}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Button variant="danger" onClick={deleteHistory} disabled={deleting}>
            {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            {localized(language, "Delete chat history", "Burahin ang chat")}
          </Button>
          <div className="ml-auto">
            <SignOutButton />
          </div>
        </div>
      </Card>

      <p className="rounded-2xl border border-border bg-muted/50 px-4 py-3 text-xs text-muted-foreground">
        {localized(language, "Student AI can be wrong. Check important answers before you submit them.", "Puwedeng magkamali ang Student AI. I-check ang mahahalagang sagot bago mo isumite.")}
      </p>
    </div>
  );
}
