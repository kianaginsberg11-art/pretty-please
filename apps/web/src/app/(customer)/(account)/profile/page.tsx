import { AccountSettings } from "@/components/account/account-settings";
import { FormMessage } from "@/components/forms/fields";
import { PageTitle } from "@/components/ui/states";
import { requireViewer } from "@/lib/auth";

export const metadata = { title: "Profile" };

const SAVED: Record<string, string> = { community: "Community saved.", preferences: "Preferences saved." };

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const viewer = await requireViewer("/profile");
  const { saved } = await searchParams;
  return (
    <div className="mx-auto max-w-2xl">
      <PageTitle title="Profile" />
      {saved && SAVED[saved] ? (
        <div className="mb-4">
          <FormMessage state={{ notice: SAVED[saved] }} />
        </div>
      ) : null}
      <AccountSettings viewer={viewer} />
    </div>
  );
}
