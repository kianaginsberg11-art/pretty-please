import { BadgeCheck, CalendarCheck, FileText, GraduationCap, ShieldCheck } from "lucide-react";
import { clsx } from "clsx";
import {
  BOOKING_STATUS_LABEL,
  BOOKING_STATUS_TONE,
  VERIFICATION_BADGES,
  type BookingStatus,
  type StatusTone,
  type VerificationBadge,
} from "@pp/core";

const badgeIcon: Record<VerificationBadge, typeof BadgeCheck> = {
  identity: ShieldCheck,
  license: BadgeCheck,
  license_self_reported: FileText,
  student: GraduationCap,
  booking: CalendarCheck,
};

/**
 * Each verification has its own icon and words, so one checkmark never
 * implies another check was done. The meaning is exposed as a tooltip and to
 * screen readers.
 */
export function VerificationBadgeChip({ kind }: { kind: VerificationBadge }) {
  const { label, meaning } = VERIFICATION_BADGES[kind];
  const Icon = badgeIcon[kind];
  const muted = kind === "license_self_reported";
  return (
    <span
      title={meaning}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
        muted ? "border-line text-ink-muted" : "border-blush/60 bg-blush-tint text-ink",
      )}
    >
      <Icon aria-hidden className="size-3.5" strokeWidth={2} />
      {label}
      <span className="sr-only">: {meaning}</span>
    </span>
  );
}

const toneClass: Record<StatusTone, string> = {
  warning: "bg-[#FBF0DC] text-[#7A4F12]",
  success: "bg-[#E4F0E8] text-[#2C5A40]",
  neutral: "bg-surface-muted text-ink-muted",
  danger: "bg-[#F7E1E4] text-[#8A2635]",
  info: "bg-[#E3ECF3] text-[#2D4F69]",
};

export function StatusPill({ status }: { status: BookingStatus }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium",
        toneClass[BOOKING_STATUS_TONE[status]],
      )}
    >
      {BOOKING_STATUS_LABEL[status]}
    </span>
  );
}
