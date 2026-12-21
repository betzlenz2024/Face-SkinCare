import Link from "next/link";
import { BadgeCheck, Settings } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import { getLanguage } from "@/lib/language-server";
import { localized } from "@/lib/language";
import { planLabel, readCreditSummary } from "@/lib/credits";

export default async function ProfilePage() {
  const language = await getLanguage();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, full_name, age_confirmed, created_at")
    .eq("id", user!.id)
    .maybeSingle();

  const credits = await readCreditSummary(supabase);

  const initials = (profile?.full_name || profile?.username || user?.email || "?")
    .split(" ")
    .map((s: string) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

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
            <p className="font-display text-xl font-semibold">{profile?.full_name || "—"}</p>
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
        <h2 className="font-display text-lg font-semibold">{localized(language, "Credits and plan", "Credits at plan")}</h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Plan", "Plan")}
            </dt>
            <dd className="mt-1 text-sm font-medium">
              {planLabel(credits?.plan_code ?? null)}
              {credits?.is_trial && (
                <span className="ml-2 rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                  {localized(language, "Trial", "Trial")}
                </span>
              )}
            </dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Credits left", "Natitirang credits")}
            </dt>
            <dd className="mt-1 text-sm font-medium">{credits?.available ?? 0}</dd>
          </div>
          <div>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">
              {localized(language, "Expires", "Mag-e-expire")}
            </dt>
            <dd className="mt-1 text-sm">{formatDate(credits?.expires_at, language)}</dd>
          </div>
        </dl>
        {credits && credits.available === 0 && (
          <p className="mt-4 text-sm text-muted-foreground">
            {localized(
              language,
              "You are out of credits. Buy a plan to keep chatting.",
              "Wala nang credits. Bumili ng plan para makapagpatuloy.",
            )}
          </p>
        )}
      </Card>
    </div>
  );
}
