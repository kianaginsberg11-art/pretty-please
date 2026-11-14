import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActiveRole, AppRole } from "@pp/core";
import { isSupabaseConfigured } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export interface Viewer {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  activeRole: ActiveRole;
  roles: AppRole[];
  collegeId: string | null;
  collegeName: string | null;
  adultConfirmed: boolean;
  termsAccepted: boolean;
  onboardingDone: boolean;
  studentVerified: boolean;
  /** Set when an admin has suspended the account. */
  suspended: { at: string; reason: string | null } | null;
}

/** The signed-in person for this request, or null. Cached per request. */
export const getViewer = cache(async (): Promise<Viewer | null> => {
  // Reading cookies marks every page that asks "who is this?" as per-request,
  // even in builds made without Supabase keys.
  await cookies();
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const [{ data: profile, error: profileError }, { data: roles, error: rolesError }, { data: student }] = await Promise.all([
    supabase
      .from("users")
      .select("first_name, last_name, active_role, college_id, adult_confirmed_at, terms_accepted_at, onboarding_done_at, deleted_at, suspended_at, suspended_reason, colleges!users_college_id_fkey(short_name, name)")
      .eq("id", user.id)
      .maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", user.id),
    supabase.from("student_verifications").select("college_id").eq("user_id", user.id),
  ]);
  // A failed lookup is an error, not "signed out" — treating it as signed out
  // sends people round in a loop between the app and the log-in page.
  if (profileError || rolesError) {
    throw new Error(`Couldn't load the account: ${(profileError ?? rolesError)?.message}`);
  }
  if (!profile || profile.deleted_at) return null;

  const college = profile.colleges as unknown as { short_name: string | null; name: string } | null;
  return {
    id: user.id,
    email: user.email ?? "",
    firstName: profile.first_name,
    lastName: profile.last_name,
    activeRole: profile.active_role as ActiveRole,
    roles: (roles ?? []).map((r) => r.role as AppRole),
    collegeId: profile.college_id,
    collegeName: college ? (college.short_name ?? college.name) : null,
    adultConfirmed: Boolean(profile.adult_confirmed_at),
    termsAccepted: Boolean(profile.terms_accepted_at),
    onboardingDone: Boolean(profile.onboarding_done_at),
    studentVerified: (student ?? []).some((s) => s.college_id === profile.college_id),
    suspended: profile.suspended_at ? { at: profile.suspended_at, reason: profile.suspended_reason } : null,
  };
});

export function hasRole(viewer: Viewer | null, role: AppRole): boolean {
  return Boolean(viewer?.roles.includes(role));
}

/** For pages that need an account. The proxy already redirects; this is the backstop. */
export async function requireViewer(next: string): Promise<Viewer> {
  const viewer = await getViewer();
  if (!viewer) redirect(`/login?next=${encodeURIComponent(next)}`);
  if (!viewer.onboardingDone) redirect("/onboarding");
  return viewer;
}
