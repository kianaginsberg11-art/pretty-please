import "server-only";
import { createClient } from "@/lib/supabase/server";

export interface TechnicianCardData {
  id: string;
  slug: string;
  display_name: string;
  headline: string | null;
  photo_path: string | null;
  cover_path: string | null;
  college_short_name: string | null;
  area_label: string | null;
  from_price_cents: number | null;
  review_count: number;
  avg_rating: number | null;
  student_verified: boolean;
  license_verified: boolean;
  distance_miles?: number | null;
  matched_service?: string | null;
  total?: number;
}

export const SORTS = [
  { value: "recommended", label: "Recommended" },
  { value: "rating", label: "Highest rated" },
  { value: "price_low", label: "Price: low to high" },
  { value: "price_high", label: "Price: high to low" },
  { value: "distance", label: "Closest to campus" },
  { value: "newest", label: "Newest" },
] as const;
export type Sort = (typeof SORTS)[number]["value"];

export interface SearchParams {
  q?: string;
  category?: string | null;
  collegeId?: string | null;
  nearCollege?: string | null;
  radiusMiles?: number | null;
  maxPriceCents?: number | null;
  minRating?: number | null;
  locationKind?: string | null;
  verifiedOnly?: boolean;
  availableDays?: number | null;
  sort?: Sort;
  limit?: number;
  offset?: number;
}

export async function searchTechnicians(p: SearchParams): Promise<{ rows: TechnicianCardData[]; total: number; error: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("search_technicians", {
    p_query: p.q ?? "",
    p_category: p.category ?? null,
    p_college_id: p.collegeId ?? null,
    p_near_college: p.nearCollege ?? null,
    p_radius_miles: p.radiusMiles ?? null,
    p_max_price_cents: p.maxPriceCents ?? null,
    p_min_rating: p.minRating ?? null,
    p_location_kind: p.locationKind ?? null,
    p_verified_only: p.verifiedOnly ?? false,
    p_available_days: p.availableDays ?? null,
    p_sort: p.sort ?? "recommended",
    p_limit: p.limit ?? 24,
    p_offset: p.offset ?? 0,
  });
  if (error) console.error("search_technicians", error.message);
  const rows = (data ?? []) as TechnicianCardData[];
  return { rows, total: Number(rows[0]?.total ?? 0), error: Boolean(error) };
}

export async function getFavoriteIds(userId: string | undefined): Promise<Set<string>> {
  if (!userId) return new Set();
  const supabase = await createClient();
  const { data } = await supabase.from("favorites").select("technician_id").eq("user_id", userId);
  return new Set((data ?? []).map((f) => f.technician_id as string));
}

export async function getCategories(): Promise<{ slug: string; name: string; icon: string; listings: number }[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("category_listing_counts");
  return ((data ?? []) as { slug: string; name: string; icon: string; listings: number }[]).map((c) => ({ ...c, listings: Number(c.listings) }));
}

/** The default campus for distance: the viewer's, else the first active college. */
export async function getHomeCollege(collegeId: string | null | undefined): Promise<{ id: string; name: string } | null> {
  const supabase = await createClient();
  const q = supabase.from("colleges").select("id, name, short_name").eq("is_active", true);
  const { data } = collegeId ? await q.eq("id", collegeId).maybeSingle() : await q.order("created_at").limit(1).maybeSingle();
  return data ? { id: data.id, name: data.short_name ?? data.name } : null;
}
