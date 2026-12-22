import Link from "next/link";
import { ArrowRight, BookOpen, Image as ImageIcon, MessageCircle, ShieldCheck, Sparkles, Wallet } from "lucide-react";
import { LinkButton } from "@/components/ui/link-button";
import { localized } from "@/lib/language";
import { HomeInstallGate } from "@/components/home-install-gate";
import { LanguageSelector } from "@/components/language-selector";
import { getLanguage } from "@/lib/language-server";
import { loadPlanCatalog } from "@/lib/plan-catalog";
import { phpFromCentavos } from "@/lib/money";

export default async function LandingPage() {
  const language = await getLanguage();
  const isEnglish = language === "en";

  const features = isEnglish
    ? [
        { icon: MessageCircle, title: "Ask anything, step by step", body: "Homework, code, essays, and reviewers — explained so you can do the next one alone." },
        { icon: ImageIcon, title: "Make images for your work", body: "Diagrams, posters, and illustrations, charged in credits before the request is sent." },
        { icon: BookOpen, title: "Built for Filipino students", body: "English or Taglish, with answers that fit how we actually study here." },
      ]
    : [
        { icon: MessageCircle, title: "Magtanong, hakbang-hakbang", body: "Homework, code, essay, at reviewer — ipinapaliwanag para kaya mo nang gawin ang susunod." },
        { icon: ImageIcon, title: "Gumawa ng larawan para sa gawain", body: "Diagram, poster, at illustration — bawas agad sa credits bago ipadala ang request." },
        { icon: BookOpen, title: "Para sa estudyanteng Pinoy", body: "English o Taglish, tugma sa paraan ng pag-aaral natin." },
      ];

  const names: Record<string, string> = {
    trial: "Free Trial",
    basic: "Student Basic",
    plus: "Student Plus",
    pro: "Student Pro",
  };

  const plans = (await loadPlanCatalog()).map((plan) => ({
    name: names[plan.code] ?? plan.code,
    price: phpFromCentavos(plan.priceCentavos),
    credits: plan.credits,
    note:
      plan.code === "trial"
        ? localized(language, `${plan.credits} credits, once per account`, `${plan.credits} credits, isang beses kada account`)
        : localized(language, `per ${plan.ttlDays} days`, `kada ${plan.ttlDays} araw`),
  }));

  return (
    <HomeInstallGate>
      <div className="min-h-screen">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
          <span className="font-display text-lg font-semibold">Student AI</span>
          <div className="flex items-center gap-3">
            <LanguageSelector />
            <Link href="/login" className="text-sm font-medium text-muted-foreground hover:text-foreground">
              {isEnglish ? "Sign in" : "Mag-log in"}
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl px-4 pb-20 sm:px-6">
          <section className="py-12 sm:py-20">
            <h1 className="max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">
              {isEnglish
                ? "An AI study partner you can afford."
                : "AI study partner na kayang-kaya ng bulsa."}
            </h1>
            <p className="mt-4 max-w-xl text-base text-muted-foreground">
              {isEnglish
                ? "Chat, explanations, and image generation for Filipino students. Start with 30 free credits, then prepaid plans from ₱49."
                : "Chat, paliwanag, at image generation para sa estudyanteng Pinoy. Magsimula sa 30 libreng credits, tapos prepaid plans mula ₱49."}
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LinkButton href="/start" pendingLabel="…">
                {isEnglish ? "Start with 30 credits" : "Magsimula sa 30 credits"} <ArrowRight className="h-4 w-4" />
              </LinkButton>
              <LinkButton href="/login" variant="outline" pendingLabel="…">
                {isEnglish ? "I already have an account" : "May account na ako"}
              </LinkButton>
            </div>
          </section>

          <section className="grid gap-4 sm:grid-cols-3">
            {features.map(({ icon: Icon, title, body }) => (
              <div key={title} className="rounded-2xl border border-border bg-card p-5">
                <Icon className="h-5 w-5 text-primary" />
                <h2 className="mt-3 font-display text-base font-semibold">{title}</h2>
                <p className="mt-1 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </section>

          <section className="mt-16">
            <h2 className="font-display text-2xl font-semibold">{isEnglish ? "Plans" : "Mga plan"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {isEnglish ? "Pay with GCash or G$. Credits are shared by chat and image generation." : "Magbayad gamit ang GCash o G$. Magkasosyo ang chat at image generation sa credits."}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {plans.map((plan) => (
                <div key={plan.name} className="rounded-2xl border border-border bg-card p-5">
                  <p className="text-xs uppercase tracking-wide text-muted-foreground">{plan.name}</p>
                  <p className="mt-2 font-display text-3xl font-semibold">{plan.price}</p>
                  <p className="mt-1 text-sm">{plan.credits} credits</p>
                  <p className="mt-3 text-xs text-muted-foreground">{plan.note}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="mt-16 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-border bg-card p-5">
              <Wallet className="h-5 w-5 text-primary" />
              <h2 className="mt-3 font-display text-base font-semibold">{isEnglish ? "Prepaid, no surprises" : "Prepaid, walang sorpresa"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isEnglish
                  ? "Every request reserves its cost first. If a request is cheaper than reserved, the difference comes back."
                  : "Bawat request, naka-reserve muna ang gastos. Kapag mas mura ang nangyari, bumabalik ang sobra."}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-card p-5">
              <ShieldCheck className="h-5 w-5 text-primary" />
              <h2 className="mt-3 font-display text-base font-semibold">{isEnglish ? "Study honestly" : "Mag-aral nang tapat"}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {isEnglish
                  ? "It teaches the method and reviews your work. It will not pretend to be you in a graded exam."
                  : "Itinuturo ang paraan at sinusuri ang gawa mo. Hindi ito magpapanggap na ikaw sa graded exam."}
              </p>
            </div>
          </section>

          <p className="mt-16 text-xs text-muted-foreground">
            <Sparkles className="mr-1 inline h-3 w-3" />
            {isEnglish
              ? "Student AI is an independent project. It is not affiliated with OpenAI, GCash, or GoodDollar."
              : "Malayang proyekto ang Student AI. Hindi ito kaugnay ng OpenAI, GCash, o GoodDollar."}
          </p>
        </main>
      </div>
    </HomeInstallGate>
  );
}
