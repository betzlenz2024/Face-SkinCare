import Link from "next/link";
import Image from "next/image";
import { LanguageSelector } from "@/components/language-selector";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="gradient-hero flex min-h-screen flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-6">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid h-9 w-9 place-items-center overflow-hidden rounded-full bg-primary/10">
            <Image src="/branding/doctor-avatar.png" alt="" width={36} height={36} className="h-9 w-9 object-contain" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight">Student AI <span className="text-primary">AI by Bebet</span></span>
        </Link>
        <LanguageSelector compact />
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-16">{children}</main>
    </div>
  );
}
