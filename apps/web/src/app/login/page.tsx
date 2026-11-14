import Link from "next/link";
import { AuthFrame } from "@/components/auth/auth-frame";
import { LoginForm } from "@/components/auth/login-form";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import { safeNext } from "@/lib/safe-next";

export const metadata = { title: "Log in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; notice?: string }>;
}) {
  const { next, error, notice } = await searchParams;
  const initial =
    notice === "confirmed"
      ? { notice: "Your email is confirmed. Log in to continue." }
      : error
        ? { error: error.slice(0, 200) }
        : {};
  return (
    <AuthFrame
      title="Welcome back"
      subtitle={
        <>
          New here?{" "}
          <Link href="/onboarding/role" className="font-medium text-blush-strong underline-offset-4 hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ProviderButtons />
        <LoginForm next={safeNext(next) ?? "/onboarding"} initial={initial} />
      </div>
    </AuthFrame>
  );
}
