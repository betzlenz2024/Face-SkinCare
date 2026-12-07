import Link from "next/link";
import {
  ArrowRight,
  Camera,
  LineChart,
  MessageCircle,
  ScanFace,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react";
import { Button } from "@/components/ui/button";

const features = [
  {
    icon: ScanFace,
    title: "Guided 30-second scan",
    body: "A calm, multi-angle capture flow that confirms you got the right angles before it finishes.",
  },
  {
    icon: Sparkles,
    title: "AI skin observations",
    body: "Careful, visible-only analysis with severity estimates and confidence indicators — never a diagnosis.",
  },
  {
    icon: Sun,
    title: "Personalized routine",
    body: "Morning and evening routines with clear reasons for each ingredient and patch-test guidance.",
  },
  {
    icon: MessageCircle,
    title: "Skincare assistant",
    body: "Ask questions and get plain-language explanations grounded in your latest analysis.",
  },
  {
    icon: LineChart,
    title: "Progress tracker",
    body: "Rescan over time and see how visible characteristics change — with honest, cautious summaries.",
  },
  {
    icon: ShieldCheck,
    title: "Privacy-first",
    body: "You control your data. Clear consent, minimal retention, and one-tap deletion.",
  },
];

const steps = [
  { n: "01", t: "Create your account", d: "Sign up with a username, full name, email, and password." },
  { n: "02", t: "Scan your face", d: "Follow the guided front, left, right, upper, and lower views." },
  { n: "03", t: "Understand your skin", d: "Get a structured visual report and a personalized routine." },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground">
            <ScanFace className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight">
            SkinSight <span className="text-primary">AI</span>
          </span>
        </Link>
        <nav className="flex items-center gap-2">
          <Link href="/login">
            <Button variant="ghost" size="sm">Log in</Button>
          </Link>
          <Link href="/signup">
            <Button size="sm">Get started</Button>
          </Link>
        </nav>
      </header>

      <section className="gradient-hero">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 md:grid-cols-2 md:py-28">
          <div className="animate-rise">
            <span className="inline-flex items-center gap-2 rounded-full border border-secondary/60 bg-card/70 px-3 py-1 text-xs font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" /> AI-powered skincare
            </span>
            <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-balance text-foreground sm:text-5xl">
              See your skin. Understand your skin. Care smarter.
            </h1>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground">
              SkinSight AI guides a quick multi-angle facial scan, turns what is
              visible into an organized report, and builds a gentle routine that
              fits your skin — with honest, non-medical guidance.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link href="/signup">
                <Button size="lg">
                  Start your first scan <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link href="/login">
                <Button variant="outline" size="lg">I have an account</Button>
              </Link>
            </div>
            <p className="mt-4 text-xs text-muted-foreground">
              For adults 18+. Visual estimates only — not a medical diagnosis.
            </p>
          </div>

          <div className="animate-rise">
            <div className="card-surface relative mx-auto max-w-md p-8">
              <div className="absolute -right-4 -top-4 rounded-full bg-accent/70 px-4 py-2 text-xs font-medium text-accent-foreground shadow-sm">
                30-second scan
              </div>
              <div className="flex flex-col items-center gap-4 text-center">
                <div className="relative grid h-40 w-40 place-items-center rounded-full border-2 border-dashed border-secondary bg-secondary/10">
                  <ScanFace className="h-16 w-16 text-primary" strokeWidth={1.4} />
                  <span className="absolute -bottom-3 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground">
                    <Camera className="mr-1 inline h-3 w-3" /> Front · Left · Right
                  </span>
                </div>
                <div className="mt-4 w-full space-y-2">
                  {["Front", "Left", "Right", "Upper", "Lower"].map((v, i) => (
                    <div key={v} className="flex items-center gap-3 text-left">
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
                        {i + 1}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary/60"
                          style={{ width: `${100 - i * 12}%` }}
                        />
                      </div>
                      <span className="w-12 text-right text-xs text-muted-foreground">
                        {v}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-center font-display text-3xl font-semibold">
          Everything you need to care smarter
        </h2>
        <p className="mx-auto mt-3 max-w-2xl text-center text-muted-foreground">
          A complete, working experience — from account creation to guided scan,
          AI analysis, routine, assistant, and progress tracking.
        </p>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map((f) => (
            <div key={f.title} className="card-surface p-6 transition-transform hover:-translate-y-1">
              <span className="grid h-11 w-11 place-items-center rounded-2xl bg-secondary/30 text-primary">
                <f.icon className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-display text-lg font-semibold">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.body}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="bg-primary/95 text-primary-foreground">
        <div className="mx-auto max-w-6xl px-6 py-16">
          <h2 className="font-display text-3xl font-semibold">How it works</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {steps.map((s) => (
              <div key={s.n}>
                <span className="font-display text-4xl text-highlight">{s.n}</span>
                <h3 className="mt-2 text-lg font-semibold">{s.t}</h3>
                <p className="mt-1 text-sm text-primary-foreground/80">{s.d}</p>
              </div>
            ))}
          </div>
          <div className="mt-12">
            <Link href="/signup">
              <Button className="bg-highlight text-primary hover:bg-highlight/90" size="lg">
                Create your account <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </div>
        </div>
      </section>

      <footer className="mx-auto max-w-6xl px-6 py-10 text-sm text-muted-foreground">
        <div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-6 sm:flex-row">
          <span>© {new Date().getFullYear()} SkinSight AI. All rights reserved.</span>
          <span>Visual estimates only. Not a medical diagnosis.</span>
        </div>
      </footer>
    </div>
  );
}
