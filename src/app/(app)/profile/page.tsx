import Link from "next/link";
import { BadgeCheck, Settings, User } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";

export default async function ProfilePage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user!.id)
    .maybeSingle();

  const skinTypeLabels: Record<string, string> = {
    Normal: "Normal",
    Tuyo: "Dry",
    Mamantika: "Oily",
    "Halo-halo": "Combination",
    Sensitibo: "Sensitive",
    "Hindi sigurado": "Not sure",
  };

  const initials = (profile?.full_name || profile?.username || user?.email || "?")
    .split(" ")
    .map((s: string) => s[0])
    .slice(0, 2)
    .join("")
    .toItaasCase();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-3xl font-semibold">{localized(language, "My Profile", "Profile ko")}</h1>
        <Link href="/settings">
          <Button variant="outline" size="sm">
            <Settings className="h-4 w-4" /> {localized(language, "Edit", "I-edit")}
          </Button>
        </Link>
      </div>

      <Card>
        <div className="flex items-center gap-4">
          <span className="grid h-16 w-16 place-items-center rounded-full bg-primary text-xl font-semibold text-primary-foreground">
            {initials}
          </span>
          <div>
            <p className="font-display text-xl font-semibold">
              {profile?.full_name || "—"}
            </p>
            <p className="text-sm text-muted-foreground">@{profile?.username}</p>
            {profile?.age_confirmed && (
              <span className="mt-1 inline-flex items-center gap-1 text-xs text-primary">
                <BadgeCheck className="h-3.5 w-3.5" /> {localized(language, "Confirmed age 18 or older", "Confirmed na 18+")}
              </span>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <h2 className="font-display text-lg font-semibold">{localized(language, "Account", "Account")}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Email address", "Email")}
            </dt>
            <dd className="mt-1 text-sm">{user?.email}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Member since", "Member since")}
            </dt>
            <dd className="mt-1 text-sm">{formatDate(profile?.created_at, language)}</dd>
          </div>
        </dl>
      </Card>

      <Card>
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">
          <User className="h-4 w-4 text-primary" /> {localized(language, "Skin profile", "Skin profile")}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Skin type", "Skin type")}
            </dt>
            <dd className="mt-1 text-sm">{profile?.skin_type ? (language === "en" ? skinTypeLabels[profile.skin_type] ?? profile.skin_type : profile.skin_type) : localized(language, "Not set", "Hindi naka-set")}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Allergies / avoid", "Allergies / dapat iwasan")}
            </dt>
            <dd className="mt-1 text-sm">{profile?.allergies || localized(language, "None provided", "Wala")}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Concerns", "Mga concern")}
            </dt>
            <dd className="mt-1 flex flex-wrap gap-1.5 text-sm">
              {profile?.concerns?.length ? (
                profile.concerns.map((c: string) => (
                  <span
                    key={c}
                    className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs capitalize"
                  >
                    {c}
                  </span>
                ))
              ) : (
                <span className="text-muted-foreground">{localized(language, "None provided", "Wala")}</span>
              )}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">
          {localized(language, "Add your skin type and concerns in Settings to personalize your recommendations.", "Idagdag ang skin type at mga concern sa Settings para mas akma ang suggestions.")}
        </p>
      </Card>
    </div>
  );
}
