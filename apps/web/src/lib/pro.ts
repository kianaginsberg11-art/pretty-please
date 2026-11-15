import "server-only";
import { cache } from "react";
import { CHECKLIST_KEYS, type Checklist, type TechnicianApprovalStatus } from "@pp/core";
import { createClient } from "@/lib/supabase/server";

export interface MyTechnician {
  id: string;
  displayName: string;
  businessName: string | null;
  headline: string | null;
  bio: string | null;
  experience: string | null;
  yearsExperience: number | null;
  collegeId: string | null;
  gradYear: number | null;
  major: string | null;
  academicYear: string | null;
  slug: string;
  photoPath: string | null;
  status: TechnicianApprovalStatus;
  statusReason: string | null;
  checklist: Checklist;
  minNoticeMinutes: number;
  maxAdvanceDays: number;
  bufferMinutes: number;
  timezone: string;
  cancellationPolicyId: string | null;
  bookingMode: "request" | "instant";
  cardPayments: boolean;
}

/** The signed-in technician's own profile, including drafts. Null if they haven't started one. */
export const getMyTechnician = cache(async (userId: string): Promise<MyTechnician | null> => {
  const supabase = await createClient();
  const { data: tp, error } = await supabase
    .from("technician_profiles")
    .select("id, display_name, business_name, headline, bio, experience, years_experience, college_id, grad_year, major, academic_year, slug, photo_path, approval_status, min_notice_minutes, max_advance_days, buffer_minutes, timezone, cancellation_policy_id, booking_mode, card_payments")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw new Error(`Couldn't load your Pro profile: ${error.message}`);
  if (!tp) return null;
  const [{ data: checklist }, { data: status }] = await Promise.all([
    supabase.rpc("application_checklist", { p_technician_id: tp.id }),
    supabase.rpc("my_application_status").maybeSingle(),
  ]);
  const raw = (checklist ?? {}) as Partial<Checklist>;
  return {
    id: tp.id,
    displayName: tp.display_name,
    businessName: tp.business_name,
    headline: tp.headline,
    bio: tp.bio,
    experience: tp.experience,
    yearsExperience: tp.years_experience,
    collegeId: tp.college_id,
    gradYear: tp.grad_year,
    major: tp.major,
    academicYear: tp.academic_year,
    slug: tp.slug,
    photoPath: tp.photo_path,
    status: tp.approval_status as TechnicianApprovalStatus,
    statusReason: (status as { reason?: string } | null)?.reason ?? null,
    checklist: Object.fromEntries(CHECKLIST_KEYS.map((k) => [k, Boolean(raw[k])])) as Checklist,
    minNoticeMinutes: tp.min_notice_minutes,
    maxAdvanceDays: tp.max_advance_days,
    bufferMinutes: tp.buffer_minutes,
    timezone: tp.timezone,
    cancellationPolicyId: tp.cancellation_policy_id,
    bookingMode: tp.booking_mode as "request" | "instant",
    cardPayments: tp.card_payments,
  };
});
