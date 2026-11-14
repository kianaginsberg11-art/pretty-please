import Link from "next/link";
import { SIGNUP_CHOICES, type SignupChoice } from "@pp/core";
import { AuthFrame } from "@/components/auth/auth-frame";
import { ProviderButtons } from "@/components/auth/provider-buttons";
import { SignupForm } from "@/components/auth/signup-form";

export const metadata = { title: "Create your account" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const { role } = await searchParams;
  const choice = (SIGNUP_CHOICES as readonly string[]).includes(role ?? "") ? (role as SignupChoice) : null;
  return (
    <AuthFrame
      title="Create your account"
      subtitle={
        <>
          Already have one?{" "}
          <Link href="/login" className="font-medium text-blush-strong underline-offset-4 hover:underline">
            Log in
          </Link>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <ProviderButtons />
        <SignupForm choice={choice} />
      </div>
    </AuthFrame>
  );
}
