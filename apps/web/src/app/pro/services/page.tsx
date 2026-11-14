import { Images, Sparkles } from "lucide-react";
import { EmptyState, PageTitle } from "@/components/ui/states";

export const metadata = { title: "Services" };

export default function ServicesPage() {
  return (
    <div className="flex flex-col gap-10">
      <section>
        <PageTitle title="Services" subtitle="What you offer and what it costs" />
        <EmptyState
          icon={Sparkles}
          title="Add your first service"
          body="For example: Builder Gel Manicure, $40, 75 minutes, with nail art as a +$10 add-on."
        />
      </section>
      <section id="portfolio" aria-labelledby="portfolio-title">
        <h2 id="portfolio-title" className="mb-3 text-lg font-semibold">Portfolio</h2>
        <EmptyState
          icon={Images}
          title="Show your work"
          body="Upload photos of sets you've done. Add the price you charged so clients know what to expect."
        />
      </section>
    </div>
  );
}
