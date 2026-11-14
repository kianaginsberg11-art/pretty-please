import { CategoryForm } from "@/components/admin/category-form";
import { SettingsTabs } from "@/components/admin/settings-tabs";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Categories" };

export default async function AdminCategoriesPage() {
  const supabase = await createClient();
  const [{ data: categories }, { data: services }] = await Promise.all([
    supabase.from("service_categories").select("id, name, sort_order, is_active").order("sort_order").order("name"),
    supabase.from("services").select("category_id").is("archived_at", null),
  ]);
  const used = new Map<string, number>();
  for (const s of services ?? []) used.set(s.category_id, (used.get(s.category_id) ?? 0) + 1);
  const next = Math.max(0, ...(categories ?? []).map((c) => c.sort_order)) + 10;
  return (
    <>
      <PageTitle title="Settings" />
      <SettingsTabs current="/admin/settings/categories" />
      <p className="mb-4 max-w-2xl text-sm text-ink-muted">
        Categories organize services and Explore. Lower positions show first. No category requires a license.
      </p>
      <ul className="flex max-w-3xl flex-col gap-3">
        {(categories ?? []).map((c) => (
          <li key={c.id} className="rounded-card border border-line bg-surface p-4">
            <CategoryForm categoryId={c.id} initial={{ name: c.name, sortOrder: String(c.sort_order), isActive: c.is_active }} usedBy={used.get(c.id) ?? 0} />
          </li>
        ))}
      </ul>
      <section className="mt-8 max-w-3xl">
        <h2 className="mb-3 font-semibold">Add a category</h2>
        <div className="rounded-card border border-dashed border-line bg-surface p-4">
          <CategoryForm categoryId={null} initial={{ name: "", sortOrder: String(next), isActive: true }} />
        </div>
      </section>
    </>
  );
}
