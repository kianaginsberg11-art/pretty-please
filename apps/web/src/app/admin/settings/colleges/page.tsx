import Link from "next/link";
import { Plus } from "lucide-react";
import { FormMessage } from "@/components/forms/fields";
import { SettingsTabs } from "@/components/admin/settings-tabs";
import { Pill } from "@/components/admin/tabs";
import { buttonClass } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/states";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Colleges" };

export default async function AdminCollegesPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const { saved } = await searchParams;
  const supabase = await createClient();
  const [{ data: colleges }] = await Promise.all([
    supabase.from("colleges").select("id, name, short_name, city, state, email_domains, is_active").order("is_active", { ascending: false }).order("name"),
  ]);
  return (
    <>
      <PageTitle
        title="Settings"
        action={
          <Link href="/admin/settings/colleges/new" className={buttonClass("primary", "md", "shrink-0")}>
            <Plus aria-hidden className="size-4" />
            Add college
          </Link>
        }
      />
      <SettingsTabs current="/admin/settings/colleges" />
      {saved ? (
        <div className="mb-4">
          <FormMessage state={{ notice: `Saved ${saved}.` }} />
        </div>
      ) : null}
      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
        {(colleges ?? []).map((c) => (
          <li key={c.id}>
            <Link href={`/admin/settings/colleges/${c.id}`} className="flex flex-col gap-1 px-4 py-3 hover:bg-surface-muted sm:flex-row sm:items-center sm:gap-4 md:px-5">
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-2 font-medium">
                  {c.name}
                  {c.is_active ? <Pill tone="success">Open</Pill> : <Pill>Hidden</Pill>}
                </span>
                <span className="block truncate text-sm text-ink-muted">
                  {c.short_name ? `${c.short_name} · ` : ""}
                  {c.city}, {c.state}
                </span>
              </span>
              <span className="truncate text-sm text-ink-muted">{(c.email_domains as string[]).join(", ") || "No email domains"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
