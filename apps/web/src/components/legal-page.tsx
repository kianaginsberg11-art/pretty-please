import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/wordmark";

export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-6">
      <Wordmark />
      <main className="py-10">
        <p className="mb-6 rounded-card border border-warning/40 bg-[#FBF0DC] px-4 py-3 text-sm text-[#7A4F12]">
          Draft for the pilot. This text needs legal review before launch.
        </p>
        <h1 className="font-display text-[32px] font-semibold tracking-[-0.02em]">{title}</h1>
        <div className="mt-6 space-y-4 text-[15px] leading-relaxed text-ink [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold">
          {children}
        </div>
      </main>
    </div>
  );
}
