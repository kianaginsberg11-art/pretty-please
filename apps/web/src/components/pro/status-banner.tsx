import Link from "next/link";
import { clsx } from "clsx";
import type { TechnicianApprovalStatus } from "@pp/core";

const COPY: Record<TechnicianApprovalStatus, { title: string; body: string; tone: "info" | "success" | "warning" | "danger" }> = {
  draft: { title: "Draft", body: "Finish the steps below and submit. Clients can't see your profile yet.", tone: "info" },
  submitted: { title: "Submitted for review", body: "We're reviewing your profile. You can keep editing while you wait.", tone: "info" },
  under_review: { title: "In review", body: "We're looking at your profile now. You can keep editing while you wait.", tone: "info" },
  approved: { title: "You're live", body: "Clients can find your profile and request appointments.", tone: "success" },
  rejected: { title: "Changes needed", body: "Update your profile using the note below, then submit again.", tone: "warning" },
  suspended: { title: "Profile paused", body: "Your profile is hidden from clients. Contact support to find out why.", tone: "danger" },
};

const TONE = {
  info: "border-info/30 bg-[#E3ECF3] text-[#2D4F69]",
  success: "border-success/30 bg-[#E4F0E8] text-[#2C5A40]",
  warning: "border-warning/40 bg-[#FBF0DC] text-[#7A4F12]",
  danger: "border-danger/30 bg-[#FBEDEF] text-[#8A2635]",
};

export function StatusBanner({ status, reason, slug }: { status: TechnicianApprovalStatus; reason: string | null; slug: string }) {
  const c = COPY[status];
  return (
    <div role="status" className={clsx("rounded-card border px-4 py-3 md:px-5", TONE[c.tone])}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{c.title}</p>
        <Link href={`/t/${slug}`} className="py-1 text-sm font-medium underline underline-offset-4">
          {status === "approved" ? "View your profile" : "Preview your profile"}
        </Link>
      </div>
      <p className="mt-0.5 text-sm">{c.body}</p>
      {reason && (status === "rejected" || status === "suspended") ? (
        <p className="mt-2 rounded-lg bg-white/60 px-3 py-2 text-sm">
          <span className="font-medium">Note from Pretty Please:</span> {reason}
        </p>
      ) : null}
    </div>
  );
}
