import { CollegeForm } from "@/components/admin/college-form";
import { BackLink } from "@/components/pro/back-link";
import { PageTitle } from "@/components/ui/states";

export const metadata = { title: "Add college" };

export default function NewCollegePage() {
  return (
    <div className="max-w-2xl">
      <BackLink href="/admin/settings/colleges">Colleges</BackLink>
      <PageTitle title="Add college" subtitle="Add it hidden first if you're still checking the details." />
      <CollegeForm collegeId={null} initial={{ name: "", shortName: "", city: "", state: "CA", domains: "", lat: "", lng: "", isActive: false }} />
    </div>
  );
}
