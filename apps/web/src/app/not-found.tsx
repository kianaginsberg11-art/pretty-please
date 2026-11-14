import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { Wordmark } from "@/components/ui/wordmark";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col px-5 py-6">
      <Wordmark />
      <main className="flex flex-1 flex-col justify-center py-10">
        <EmptyState
          icon={Compass}
          title="This page isn't here"
          body="The link may be old, or the page is still being built."
          action={<ButtonLink href="/explore">Go to Explore</ButtonLink>}
        />
      </main>
    </div>
  );
}
