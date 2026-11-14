import { Avatar } from "@/components/pro/avatar";
import { BackLink } from "@/components/pro/back-link";
import { PhotoUpload } from "@/components/pro/photo-upload";
import { ProfileForm } from "@/components/pro/profile-form";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";
import { getMyTechnician } from "@/lib/pro";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Edit profile" };

export default async function EditProfilePage() {
  const viewer = await requireViewer("/pro/profile/edit");
  const tech = (await getMyTechnician(viewer.id))!;
  const supabase = await createClient();
  const [{ data: colleges }, { data: links }] = await Promise.all([
    supabase.from("colleges").select("id, name").eq("is_active", true).order("name"),
    supabase.from("social_links").select("kind, url").eq("technician_id", tech.id),
  ]);
  const link = (k: string) => links?.find((l) => l.kind === k)?.url ?? "";
  return (
    <div className="mx-auto max-w-2xl">
      <BackLink href="/pro/profile">Profile</BackLink>
      <PageTitle title="Edit profile" />
      <section aria-labelledby="photo-title" className="mb-8 rounded-card border border-line bg-surface p-5">
        <h2 id="photo-title" className="mb-4 text-lg font-semibold">
          Profile photo
        </h2>
        <PhotoUpload current={<Avatar path={tech.photoPath} name={tech.displayName} size={80} />} />
      </section>
      <ProfileForm
        colleges={colleges ?? []}
        initial={{
          displayName: tech.displayName,
          businessName: tech.businessName ?? "",
          headline: tech.headline ?? "",
          bio: tech.bio ?? "",
          experience: tech.experience ?? "",
          yearsExperience: tech.yearsExperience?.toString() ?? "",
          collegeId: tech.collegeId ?? "",
          gradYear: tech.gradYear?.toString() ?? "",
          major: tech.major ?? "",
          academicYear: tech.academicYear ?? "",
          slug: tech.slug,
          instagram: link("instagram"),
          tiktok: link("tiktok"),
          website: link("website"),
        }}
      />
    </div>
  );
}
