import type { PaymentMethod } from "@pp/core";
import { BackLink } from "@/components/pro/back-link";
import { PaymentMethodsForm } from "@/components/pro/payment-methods-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "How clients pay you" };

export default async function PaymentsPage() {
  const viewer = await requireViewer("/pro/profile/payments");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const { data } = await supabase.from("technician_payment_methods").select("kind, handle").eq("technician_id", tech.id);
  return (
    <div className="mx-auto max-w-xl">
      <BackLink href="/pro/profile">Profile</BackLink>
      <PageTitle title="How clients pay you" subtitle="Clients see these on their booking only after you confirm it." />
      <PaymentMethodsForm initial={(data ?? []) as { kind: PaymentMethod; handle: string | null }[]} />
    </div>
  );
}
