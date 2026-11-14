import { CalendarDays } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Bookings" };

export default function BookingsPage() {
  return (
    <>
      <PageTitle title="Bookings" subtitle="Upcoming and past appointments" />
      <EmptyState
        icon={CalendarDays}
        title="No appointments yet"
        body="When you request a booking, you'll follow it here from pending to confirmed."
        action={<ButtonLink href="/explore">Find a technician</ButtonLink>}
      />
    </>
  );
}
