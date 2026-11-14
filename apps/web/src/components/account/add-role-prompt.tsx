import { Sparkles, ShoppingBag } from "lucide-react";
import type { ActiveRole } from "@pp/core";
import { addRole } from "@/app/account/actions";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";

/** Shown when someone opens the side of the app they don't have a role for yet. */
export function AddRolePrompt({ role }: { role: ActiveRole }) {
  const pro = role === "technician";
  return (
    <EmptyState
      icon={pro ? Sparkles : ShoppingBag}
      title={pro ? "Offer your services on Pretty Please" : "Book beauty services too"}
      body={
        pro
          ? "Add the Pro role to build your profile, list services and take bookings. You keep your customer account."
          : "Add the customer role to save technicians and book appointments. Your Pro profile stays as it is."
      }
      action={
        <form action={addRole.bind(null, role)}>
          <button type="submit" className={buttonClass("primary")}>
            {pro ? "Become a Pro" : "Start booking"}
          </button>
        </form>
      }
    />
  );
}
