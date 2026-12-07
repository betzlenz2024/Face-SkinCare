import { redirect } from "next/navigation";
import Link from "next/link";
import { ScanFace } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import { AppNav } from "@/components/app-nav";
import { SignOutButton } from "@/components/sign-out-button";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("username, full_name")
    .eq("id", user.id)
    .maybeSingle();

  const displayName = profile?.full_name || profile?.username || user.email;

  return (
    <div className="min-h-screen lg:flex">
      <aside className="sticky top-0 hidden h-screen w-72 flex-col border-r border-border bg-card/70 p-4 lg:flex">
        <Link href="/dashboard" className="flex items-center gap-2 px-2 py-1">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground">
            <ScanFace className="h-5 w-5" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">
            SkinSight <span className="text-primary">AI</span>
          </span>
        </Link>

        <AppNav />

        <div className="mt-auto rounded-2xl border border-border bg-background/70 p-3">
          <p className="truncate text-sm font-medium">{displayName}</p>
          <p className="truncate text-xs text-muted-foreground">
            @{profile?.username ?? "user"}
          </p>
          <div className="mt-2">
            <SignOutButton />
          </div>
        </div>
      </aside>

      <div className="flex min-h-screen flex-1 flex-col">
        <header className="sticky top-0 z-10 border-b border-border bg-background/90 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between">
            <Link href="/dashboard" className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground">
                <ScanFace className="h-4 w-4" />
              </span>
              <span className="font-display text-base font-semibold">
                SkinSight <span className="text-primary">AI</span>
              </span>
            </Link>
          </div>
          <div className="mt-3">
            <AppNav variant="bar" />
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-10">
          {children}
        </main>
      </div>
    </div>
  );
}
