import Link from "next/link";
import Image from "next/image";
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
import { LinkButton } from "@/components/ui/link-button";
import { HomeInstallGate } from "@/components/home-install-gate";
import { LanguageSelector } from "@/components/language-selector";
import { getLanguage } from "@/lib/language-server";

export default async function LandingPage() {
  const language = await getLanguage();
  const isEnglish = language === "en";
  const features = isEnglish
    ? [
        { icon: ScanFace, title: "Guided 30-second face scan", body: "A calm, guided capture from multiple angles to help ensure the required views are covered." },
        { icon: Sparkles, title: "AI skin observations", body: "Careful visual-only observations with severity and confidence estimates—never a medical diagnosis." },
        { icon: Sun, title: "Personalized routine", body: "Morning and evening routines, ingredient explanations, and patch-testing guidance." },
        { icon: MessageCircle, title: "Skincare assistant", body: "Ask questions and get clear explanations based on your latest analysis." },
        { icon: LineChart, title: "Progress tracker", body: "Scan again periodically and review visible changes with a careful, honest summary." },
        { icon: ShieldCheck, title: "Privacy comes first", body: "You control your data. Clear consent, minimal storage, and easy deletion." },
      ]
    : [
        { icon: ScanFace, title: "May gabay na 30-segundong pagkuha ng larawan", body: "Isang mahinahong proseso ng pagkuha ng larawan mula sa iba't ibang anggulo para matiyak na nakuhanan ang mga kinakailangang bahagi." },
        { icon: Sparkles, title: "Mga obserbasyon ng AI sa balat", body: "Maingat na pagsusuring batay lamang sa nakikita, may pagtataya sa tindi at antas ng katiyakan—hindi kailanman medikal na diyagnosis." },
        { icon: Sun, title: "Personal na rutin", body: "Mga rutin sa umaga at gabi, paliwanag sa bawat sangkap, at gabay sa paunang pagsubok sa balat." },
        { icon: MessageCircle, title: "Katulong sa pangangalaga ng balat", body: "Magtanong at tumanggap ng malinaw na paliwanag batay sa pinakabago mong pagsusuri." },
        { icon: LineChart, title: "Tagasubaybay ng pagbabago", body: "Kumuha muli ng larawan paminsan-minsan at tingnan ang mga nakikitang pagbabago, na may tapat at maingat na buod." },
        { icon: ShieldCheck, title: "Prayoridad ang pagkapribado", body: "Ikaw ang may kontrol sa iyong datos. Malinaw ang pahintulot, kaunti lamang ang iniimbak, at madaling burahin." },
      ];
  const steps = isEnglish
    ? [
        { n: "01", t: "Choose how to sign in", d: "Connect a Celo wallet with WalletConnect, or continue with email." },
        { n: "02", t: "Capture your face", d: "Follow the guided front, left, right, upper, and lower views." },
        { n: "03", t: "Understand your skin", d: "Receive an organized visual report and a personalized routine." },
      ]
    : [
        { n: "01", t: "Piliin kung paano mag-sign in", d: "Kumonekta sa Celo wallet gamit ang WalletConnect, o magpatuloy gamit ang email." },
        { n: "02", t: "Kunan ng larawan ang mukha", d: "Sundin ang mga gabay sa pagkuha ng larawan sa harap, kaliwa, kanan, itaas, at ibaba." },
        { n: "03", t: "Unawain ang iyong balat", d: "Tumanggap ng organisadong biswal na ulat at personal na rutin." },
      ];

  return (
    <HomeInstallGate>
      <div className="min-h-screen">
        <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-6 py-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-primary/10">
              <Image src="/branding/doctor-avatar.png" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
            </span>
            <span className="font-display text-xl font-semibold tracking-tight">SkinSight <span className="text-primary">AI by Bebet</span></span>
          </Link>
          <nav className="flex flex-wrap items-center gap-2">
            <LanguageSelector compact />
            <LinkButton href="/start" variant="ghost" size="sm" pendingLabel={isEnglish ? "Opening…" : "Binubuksan…"}>{isEnglish ? "Log in" : "Mag-log in"}</LinkButton>
            <LinkButton href="/start" size="sm" pendingLabel={isEnglish ? "Starting…" : "Sinisimulan…"}>{isEnglish ? "Get started" : "Magsimula"}</LinkButton>
          </nav>
        </header>

        <section className="gradient-hero">
          <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 py-20 md:grid-cols-2 md:py-28">
            <div className="animate-rise">
              <span className="inline-flex items-center gap-2 rounded-full border border-secondary/60 bg-card/70 px-3 py-1 text-xs font-medium text-primary"><Sparkles className="h-3.5 w-3.5" /> {isEnglish ? "AI-powered skincare" : "Pangangalaga sa balat gamit ang AI"}</span>
              <h1 className="mt-5 font-display text-4xl font-semibold leading-tight text-balance text-foreground sm:text-5xl">{isEnglish ? "See your skin. Understand it. Care for it better." : "Tingnan ang iyong balat. Unawain ito. Alagaan ito nang mas mabuti."}</h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-muted-foreground">{isEnglish ? "SkinSight AI by Bebet guides you through a quick, multi-angle face scan, organizes visible observations into a report, and creates a gentle routine suited to your skin—with clear, non-medical guidance." : "Ginagabayan ka ng SkinSight AI by Bebet sa mabilis na pagkuha ng larawan ng mukha mula sa iba't ibang anggulo, inaayos ang mga nakikitang katangian sa isang ulat, at gumagawa ng banayad na rutin na angkop sa iyong balat—kasama ang malinaw at di-medikal na gabay."}</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <LinkButton href="/start" size="lg" pendingLabel={isEnglish ? "Starting…" : "Sinisimulan…"}>{isEnglish ? "Get started" : "Magsimula"} <ArrowRight className="h-4 w-4" /></LinkButton>
                <LinkButton href="/start" variant="outline" size="lg" pendingLabel={isEnglish ? "Opening…" : "Binubuksan…"}>{isEnglish ? "I already have an account" : "May account na ako"}</LinkButton>
              </div>
              <p className="mt-4 text-xs text-muted-foreground">{isEnglish ? "For adults 18+. Visual estimates only; not a medical diagnosis." : "Para lamang sa mga nasa hustong gulang (18+). Biswal na pagtataya lamang ito, hindi medikal na diyagnosis."}</p>
            </div>

            <div className="animate-rise">
              <div className="card-surface relative mx-auto max-w-md p-8">
                <div className="absolute -right-4 -top-4 rounded-full bg-accent/70 px-4 py-2 text-xs font-medium text-accent-foreground shadow-sm">{isEnglish ? "30-second scan" : "30-segundong pagkuha"}</div>
                <div className="flex flex-col items-center gap-4 text-center">
                  <div className="relative grid h-40 w-40 place-items-center rounded-full border-2 border-dashed border-secondary bg-secondary/10"><ScanFace className="h-16 w-16 text-primary" strokeWidth={1.4} /><span className="absolute -bottom-3 rounded-full bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"><Camera className="mr-1 inline h-3 w-3" /> {isEnglish ? "Front · Left · Right" : "Harap · Kaliwa · Kanan"}</span></div>
                  <div className="mt-4 w-full space-y-2">
                    {(isEnglish ? ["Front", "Left", "Right", "Upper", "Lower"] : ["Harap", "Kaliwa", "Kanan", "Itaas", "Ibaba"]).map((value, index) => (
                      <div key={value} className="flex items-center gap-3 text-left"><span className="grid h-6 w-6 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{index + 1}</span><div className="h-2 flex-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary/60" style={{ width: `${100 - index * 12}%` }} /></div><span className="w-12 text-right text-xs text-muted-foreground">{value}</span></div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-center font-display text-3xl font-semibold">{isEnglish ? "Everything you need to care for your skin better" : "Lahat ng kailangan para maalagaan nang mas mabuti ang iyong balat"}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-muted-foreground">{isEnglish ? "A complete experience—from account setup and guided capture to AI analysis, routines, an assistant, and progress tracking." : "Kumpletong karanasan—mula sa paggawa ng account at pagkuha ng larawang may gabay, hanggang sa pagsusuri ng AI, rutin, katulong, at pagsubaybay sa pagbabago."}</p>
          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => <div key={feature.title} className="card-surface p-6 transition-transform hover:-translate-y-1"><span className="grid h-11 w-11 place-items-center rounded-2xl bg-secondary/30 text-primary"><feature.icon className="h-5 w-5" /></span><h3 className="mt-4 font-display text-lg font-semibold">{feature.title}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{feature.body}</p></div>)}
          </div>
        </section>

        <section className="bg-primary/95 text-primary-foreground">
          <div className="mx-auto max-w-6xl px-6 py-16">
            <h2 className="font-display text-3xl font-semibold">{isEnglish ? "How it works" : "Paano ito gumagana"}</h2>
            <div className="mt-10 grid gap-8 md:grid-cols-3">{steps.map((step) => <div key={step.n}><span className="font-display text-4xl text-highlight">{step.n}</span><h3 className="mt-2 text-lg font-semibold">{step.t}</h3><p className="mt-1 text-sm text-primary-foreground/80">{step.d}</p></div>)}</div>
            <div className="mt-12"><LinkButton href="/start" className="bg-highlight text-primary hover:bg-highlight/90" size="lg" pendingLabel={isEnglish ? "Starting…" : "Sinisimulan…"}>{isEnglish ? "Get started" : "Magsimula"} <ArrowRight className="h-4 w-4" /></LinkButton></div>
          </div>
        </section>

        <footer className="mx-auto max-w-6xl px-6 py-10 text-sm text-muted-foreground"><div className="flex flex-col items-center justify-between gap-3 border-t border-border pt-6 sm:flex-row"><span>© {new Date().getFullYear()} SkinSight AI by Bebet. {isEnglish ? "All rights reserved." : "Nakalaan ang lahat ng karapatan."}</span><span>{isEnglish ? "Visual estimates only. Not a medical diagnosis." : "Biswal na pagtataya lamang ito. Hindi ito medikal na diyagnosis."}</span></div></footer>
      </div>
    </HomeInstallGate>
  );
}
