import { MailCheck } from "lucide-react";
import { AuthFrame } from "@/components/auth/auth-frame";
import { ResendForm } from "@/components/auth/resend-form";

export const metadata = { title: "Check your email" };

export default async function CheckEmailPage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email = "" } = await searchParams;
  return (
    <AuthFrame title="Check your email">
      <div className="flex flex-col gap-6">
        <div className="flex items-start gap-4 rounded-card border border-line bg-surface p-5">
          <span className="grid size-11 shrink-0 place-items-center rounded-full bg-blush-tint text-blush-strong">
            <MailCheck aria-hidden className="size-5" />
          </span>
          <p className="text-[15px] leading-relaxed text-ink">
            We sent a confirmation link to <span className="font-semibold">{email || "your email"}</span>. Open it on this
            device to finish setting up your account.
          </p>
        </div>
        <p className="text-sm text-ink-muted">Nothing after a few minutes? Check spam, or send it again.</p>
        <ResendForm email={email} />
      </div>
    </AuthFrame>
  );
}
