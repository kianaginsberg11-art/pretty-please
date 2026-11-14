import type { ReactNode } from "react";
import { Wordmark } from "@/components/ui/wordmark";

export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-5 py-6">
      <Wordmark />
      <main className="flex flex-1 flex-col justify-center py-10">
        <h1 className="font-display text-[32px] font-semibold leading-tight tracking-[-0.02em]">{title}</h1>
        {subtitle ? <p className="mt-2 text-ink-muted">{subtitle}</p> : null}
        <div className="mt-8">{children}</div>
      </main>
    </div>
  );
}
