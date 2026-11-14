import { signInWithProvider } from "@/app/auth/actions";
import { buttonClass } from "@/components/ui/button";

/** Providers switch on with NEXT_PUBLIC_AUTH_PROVIDERS="google,apple" once enabled in Supabase. */
export function enabledProviders(): ("google" | "apple")[] {
  return (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((p) => p.trim())
    .filter((p): p is "google" | "apple" => p === "google" || p === "apple");
}

const LABEL = { google: "Continue with Google", apple: "Continue with Apple" } as const;

export function ProviderButtons() {
  const providers = enabledProviders();
  if (providers.length === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      {providers.map((p) => (
        <form key={p} action={signInWithProvider.bind(null, p)}>
          <button type="submit" className={buttonClass("secondary", "lg", "w-full")}>
            {LABEL[p]}
          </button>
        </form>
      ))}
      <div className="my-2 flex items-center gap-3 text-xs text-ink-muted">
        <span className="h-px flex-1 bg-line" />
        or with email
        <span className="h-px flex-1 bg-line" />
      </div>
    </div>
  );
}
