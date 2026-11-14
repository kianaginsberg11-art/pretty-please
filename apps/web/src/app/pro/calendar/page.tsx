import { CalendarRange } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Calendar" };

export default function CalendarPage() {
  return (
    <>
      <PageTitle title="Calendar" subtitle="Day, week and month views of your appointments" />
      <EmptyState
        icon={CalendarRange}
        title="Set your weekly hours"
        body="Add the times you're available. Clients can only request slots inside them, with your buffer between appointments."
      />
    </>
  );
}
