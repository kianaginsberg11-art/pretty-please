"use server";

import { track } from "@/lib/analytics";
import { revalidatePath } from "next/cache";
import { getViewer } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

/** Save or unsave a technician. Returns the saved state after the change. */
export async function setFavorite(technicianId: string, saved: boolean): Promise<{ saved: boolean; error?: string }> {
  const viewer = await getViewer();
  if (!viewer) return { saved: !saved, error: "Log in to save technicians." };
  const supabase = await createClient();
  const { error } = saved
    ? await supabase.from("favorites").upsert({ user_id: viewer.id, technician_id: technicianId }, { onConflict: "user_id,technician_id", ignoreDuplicates: true })
    : await supabase.from("favorites").delete().eq("user_id", viewer.id).eq("technician_id", technicianId);
  if (error) {
    return { saved: !saved, error: error.code === "22023" ? "You can't save your own profile." : "That didn't save. Try again." };
  }
  if (saved) await track("favorite_added", { technician_id: technicianId }, viewer.id);
  revalidatePath("/saved");
  return { saved };
}
