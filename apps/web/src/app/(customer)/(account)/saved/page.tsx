import { Heart } from "lucide-react";
import { CardGrid, TechnicianCard } from "@/components/discovery/technician-card";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import type { TechnicianCardData } from "@/lib/discovery";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Saved" };

export default async function SavedPage() {
  await requireViewer("/saved");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_saved_technicians");
  const rows = (data ?? []) as TechnicianCardData[];
  return (
    <>
      <PageTitle title="Saved" subtitle={rows.length ? `${rows.length} ${rows.length === 1 ? "technician" : "technicians"}` : undefined} />
      {error ? (
        <p role="alert" className="text-sm text-danger">Couldn&apos;t load your saved technicians. Refresh to try again.</p>
      ) : rows.length ? (
        <CardGrid>
          {rows.map((t) => (
            <li key={t.id}>
              <TechnicianCard t={t} saved signedIn next="/saved" />
            </li>
          ))}
        </CardGrid>
      ) : (
        <EmptyState
          icon={Heart}
          title="Nothing saved yet"
          body="Tap the heart on a technician to keep them here for quick booking."
          action={<ButtonLink href="/explore">Explore technicians</ButtonLink>}
        />
      )}
    </>
  );
}
