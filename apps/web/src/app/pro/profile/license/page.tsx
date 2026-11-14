import { FileText } from "lucide-react";
import { CREDENTIAL_KIND_LABEL } from "@pp/core";
import { deleteCredential } from "@/app/pro/actions";
import { InlineSubmit } from "@/components/forms/fields";
import { BackLink } from "@/components/pro/back-link";
import { CredentialForm } from "@/components/pro/credential-form";
import { VerificationBadgeChip } from "@/components/ui/badges";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "License or certificates" };

const STATUS: Record<string, string> = {
  self_reported: "On file — not yet reviewed",
  verified: "Verified by Pretty Please",
  rejected: "We couldn't verify this. Check the details or add a document.",
  expired: "Expired",
};

export default async function LicensePage() {
  const viewer = await requireViewer("/pro/profile/license");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const { data: creds } = await supabase
    .from("credentials")
    .select("id, kind, title, issuing_authority, license_number, expires_on, status, is_public, document_path")
    .eq("technician_id", tech.id)
    .order("created_at");
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/profile">Profile</BackLink>
      <PageTitle title="License or certificates" subtitle="Optional. You don't need a license to join Pretty Please." />
      <p className="mb-6 text-[15px] leading-relaxed text-ink-muted">
        If you have one, add it. It shows on your profile as “License on file” until we check it, then as License Verified.
      </p>
      {creds?.length ? (
        <ul className="mb-8 divide-y divide-line overflow-hidden rounded-card border border-line bg-surface">
          {creds.map((c) => (
            <li key={c.id} className="flex items-start gap-3 px-4 py-4 md:px-5">
              <FileText aria-hidden className="mt-0.5 size-5 shrink-0 text-blush-strong" />
              <div className="min-w-0 flex-1">
                <p className="font-medium">{c.title}</p>
                <p className="text-sm text-ink-muted">
                  {CREDENTIAL_KIND_LABEL[c.kind as keyof typeof CREDENTIAL_KIND_LABEL]}
                  {c.issuing_authority ? ` · ${c.issuing_authority}` : ""}
                  {c.expires_on ? ` · expires ${c.expires_on}` : ""}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {c.status === "verified" ? (
                    <VerificationBadgeChip kind="license" />
                  ) : c.status === "self_reported" ? (
                    <VerificationBadgeChip kind="license_self_reported" />
                  ) : null}
                  <span className="text-sm text-ink-muted">{STATUS[c.status]}</span>
                  {!c.is_public ? <span className="text-sm text-ink-muted">· Hidden from your profile</span> : null}
                </div>
              </div>
              <form action={deleteCredential.bind(null, c.id)}>
                <InlineSubmit className="text-danger hover:bg-[#FBEDEF]" pendingLabel="Removing…">
                  Remove
                </InlineSubmit>
              </form>
            </li>
          ))}
        </ul>
      ) : null}
      <section aria-labelledby="add-cred" className="rounded-card border border-line bg-surface p-5">
        <h2 id="add-cred" className="mb-4 text-lg font-semibold">
          Add a license or certificate
        </h2>
        <CredentialForm />
      </section>
    </div>
  );
}
