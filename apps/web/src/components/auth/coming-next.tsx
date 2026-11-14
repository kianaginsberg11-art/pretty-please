import { KeyRound } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Wordmark } from "@/components/ui/wordmark";

/** Temporary stand-in until sign-in is built in milestone 2. */
export function ComingNext({ title }: { title: string }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 py-6">
      <Wordmark />
      <main className="flex flex-1 flex-col justify-center py-10">
        <EmptyState
          icon={KeyRound}
          title={title}
          body="Accounts open in the next build. You can already look around the app."
          action={<ButtonLink href="/explore">Browse technicians</ButtonLink>}
        />
      </main>
    </div>
  );
}
