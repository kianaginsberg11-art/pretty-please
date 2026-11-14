"use server";

import { fieldErrors, reportSchema } from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { requireViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export async function fileReport(subjectType: string, subjectId: string, _prev: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireViewer("/report");
  const values = { category: String(fd.get("category") ?? ""), details: String(fd.get("details") ?? "") };
  const parsed = reportSchema.safeParse({ subjectType, subjectId, ...values });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };
  if (viewer.suspended) return { error: "Suspended accounts can't send reports.", values };
  const supabase = await createClient();
  const { error } = await supabase.from("reports").insert({
    reporter_id: viewer.id,
    subject_type: parsed.data.subjectType,
    subject_id: parsed.data.subjectId,
    category: parsed.data.category,
    details: parsed.data.details || null,
  });
  if (error?.code === "23505") return { notice: "You've already reported this, and we're looking into it. We'll take it from here." };
  if (error?.code === "22023") return { error: "You can't report your own profile.", values };
  if (error?.code === "42501") return { error: "Confirm your email address before sending a report.", values };
  if (error) return { error: "That didn't send. Try again.", values };
  return { notice: "Thanks for telling us. A Pretty Please admin will review it. We don't tell the person who reported them." };
}
