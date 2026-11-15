import { describe, expect, it } from "vitest";
import { describeNotification } from "./notifications";

const booking = { booking_id: "b1", service: "Gel-X", starts_at: "2026-11-20T18:00:00Z", technician_name: "Nia Nails", customer_name: "Ola" };

describe("describeNotification", () => {
  it("writes booking notices for the right person, with Pacific times", () => {
    expect(describeNotification({ type: "booking.requested", payload: booking })).toMatchObject({
      title: "New booking request from Ola",
      body: expect.stringContaining("Fri, Nov 20 at 10:00 AM"),
      href: "/go/booking/b1",
    });
    expect(describeNotification({ type: "booking.confirmed", payload: booking }).title).toBe("Nia Nails confirmed your booking");
  });
  it("says who cancelled and whether it was late", () => {
    expect(describeNotification({ type: "booking.cancelled", payload: { ...booking, by: "customer", late: true } }).body).toContain("free-cancellation window");
    expect(describeNotification({ type: "booking.cancelled", payload: { ...booking, by: "technician", reason: "Sick" } }).title).toBe("Nia Nails cancelled your booking");
  });
  it("folds message counts and links to the right inbox", () => {
    const n = describeNotification({ type: "message.new", payload: { conversation_id: "c1", from_name: "Ola", preview: "Hi", count: 3, side: "technician" } });
    expect(n).toMatchObject({ title: "3 new messages from Ola", href: "/pro/inbox/c1" });
  });
  it("explains the trial depending on enforcement", () => {
    expect(describeNotification({ type: "trial.ending", payload: { days: "1", price_cents: 500, enforced: false } }).body).toContain("free during our pilot");
    expect(describeNotification({ type: "trial.ending", payload: { days: "3", price_cents: 500, enforced: true } })).toMatchObject({ title: "Your free trial ends in 3 days", body: expect.stringContaining("$5/month") });
  });
  it("never throws on unknown types", () => {
    expect(describeNotification({ type: "something.new", payload: {} }).href).toBe("/notifications");
  });
});
