import { LegalPage } from "@/components/legal-page";

export const metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy">
      <h2>What we collect</h2>
      <p>
        Your name, email, college community and the details you add to bookings, messages and reviews. We only ask for
        what the app needs to work.
      </p>
      <h2>Your location</h2>
      <p>
        Technicians&apos; exact addresses are shown only to a client with a confirmed booking. Public listings show an
        approximate area.
      </p>
      <h2>Anonymous reviews</h2>
      <p>
        You can post a review as an Anonymous Verified Customer. We keep the link to your booking privately for safety
        and moderation. A technician may still be able to guess who wrote a review from the appointment details.
      </p>
      <h2>Deleting your account</h2>
      <p>You can delete your account from Profile settings.</p>
    </LegalPage>
  );
}
