import { LegalPage } from "@/components/legal-page";

export const metadata = { title: "Terms of Service" };

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Service">
      <h2>Pilot payments</h2>
      <p>
        During the Pretty Please pilot, you pay your technician directly using a method you both agree on. Pretty Please
        does not process, hold, guarantee or refund these payments, and charges no booking fee. Confirm the price and
        payment method in your messages before your appointment. Any payment usernames shown are provided by the
        technician and are not verified by Pretty Please. If something goes wrong, use Report an Issue and we&apos;ll
        help where we can.
      </p>
      <h2>Technicians and licensing</h2>
      <p>
        Pretty Please does not require or check professional licenses unless a profile shows a License Verified badge.
        Technicians are responsible for meeting any licensing rules that apply to the services they offer.
      </p>
      <h2>Eligibility</h2>
      <p>You must be 18 or older to create an account.</p>
    </LegalPage>
  );
}
