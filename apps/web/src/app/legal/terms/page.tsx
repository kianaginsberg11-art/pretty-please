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
      <h2>Card payments</h2>
      <p>
        Some technicians take card payments in the app. For those bookings you pay a deposit (or the full price) by card
        after the technician accepts, through our payment partner Stripe; Pretty Please never sees or stores your card
        number. The price shown before you book is what you pay, with no booking fee for clients. Refunds follow the
        cancellation policy shown on your booking: cancel before the free-cancellation deadline for a full refund; after
        it, the deposit isn&apos;t refunded. If your technician cancels, you get everything back. Refunds usually reach
        your card in 5 to 10 business days.
      </p>
      <h2>Technician subscriptions</h2>
      <p>
        Approved technicians get a one-month free trial, once. Adding a card starts a monthly subscription that is first
        charged when the trial ends; you can cancel any time before then and pay nothing, and cancelling later stops future
        charges. If a subscription ends, your profile, reviews, history and appointments stay; when subscriptions are
        required, new clients can&apos;t book you until you renew.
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
