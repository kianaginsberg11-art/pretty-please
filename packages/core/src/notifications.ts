import { formatCents } from "./money";

export interface NotificationLike {
  type: string;
  payload: Record<string, unknown>;
}

export interface NotificationCopy {
  title: string;
  body: string;
  /** App path to open. Booking links go through /go/booking/<id>, which picks the right side. */
  href: string;
  /** Short label for the email button. */
  action: string;
}

const TZ = "America/Los_Angeles";

export function formatWhenShort(iso: unknown, tz = TZ): string {
  if (typeof iso !== "string") return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: tz });
  const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: tz });
  return `${day} at ${time}`;
}

const s = (v: unknown, fallback = "") => (typeof v === "string" && v.trim() ? v : fallback);

/** Words for one notification, used in the app and in emails so they always match. */
export function describeNotification(n: NotificationLike): NotificationCopy {
  const p = n.payload ?? {};
  const service = s(p.service, "your appointment");
  const when = formatWhenShort(p.starts_at);
  const tech = s(p.technician_name, "Your technician");
  const client = s(p.customer_name, "A client");
  const booking = `/go/booking/${s(p.booking_id)}`;
  const reason = s(p.reason);
  switch (n.type) {
    case "booking.requested":
      return { title: `New booking request from ${client}`, body: `${service} · ${when}. Accept or decline within 24 hours.`, href: booking, action: "Review request" };
    case "booking.respond_soon":
      return { title: `${client}'s request expires soon`, body: `${service} · ${when}. Answer before it expires and the time is released.`, href: booking, action: "Review request" };
    case "booking.confirmed":
      return { title: `${tech} confirmed your booking`, body: `${service} · ${when}. The address and payment details are on your booking.`, href: booking, action: "View booking" };
    case "booking.declined":
      return { title: `${tech} couldn't take your request`, body: `${service} · ${when}.${reason ? ` “${reason}”` : ""} Try another time or technician.`, href: booking, action: "View booking" };
    case "booking.expired":
      return { title: "Your request expired", body: `${tech} didn't respond in time for ${service} · ${when}. You weren't charged.`, href: booking, action: "Find another time" };
    case "booking.cancelled":
      return p.by === "customer"
        ? { title: `${client} cancelled`, body: `${service} · ${when}.${p.late ? " Cancelled inside your free-cancellation window." : ""}${reason ? ` “${reason}”` : ""}`, href: booking, action: "View booking" }
        : { title: `${tech} cancelled your booking`, body: `${service} · ${when}.${reason ? ` “${reason}”` : ""}`, href: booking, action: "View booking" };
    case "booking.reschedule_proposed":
      return { title: "New time suggested", body: `${service}: move to ${formatWhenShort(p.proposed_starts_at)}? Your booking keeps its time until you agree.`, href: booking, action: "Answer" };
    case "booking.rescheduled":
      return { title: "Your new time is confirmed", body: `${service} is now ${when}.`, href: booking, action: "View booking" };
    case "booking.reschedule_declined":
      return { title: "Your booking keeps its original time", body: `${service} · ${when}.`, href: booking, action: "View booking" };
    case "booking.reminder":
      return p.side === "technician"
        ? { title: `Tomorrow: ${client}`, body: `${service} · ${when}.`, href: booking, action: "View booking" }
        : { title: `Reminder: ${service} with ${tech}`, body: `${when}. Need to change something? Message them or reschedule from your booking.`, href: booking, action: "View booking" };
    case "booking.mark_outcome":
      return { title: `How did ${client}'s appointment go?`, body: `Mark ${service} as completed or a no-show.`, href: booking, action: "Mark outcome" };
    case "booking.review_invite":
      return { title: `How was ${service}?`, body: `Leave a review for ${tech}. Reviews come only from completed bookings.`, href: `/bookings/${s(p.booking_id)}/review`, action: "Leave a review" };
    case "booking.no_show":
      return { title: "Marked as a no-show", body: `${tech} marked ${service} · ${when} as a no-show. If that's wrong, report an issue on the booking.`, href: booking, action: "View booking" };
    case "booking.disputed":
      return { title: "An issue was reported", body: `About ${service} · ${when}. A Pretty Please admin will look into it.`, href: booking, action: "View booking" };
    case "booking.dispute_resolved":
      return { title: "Your booking issue was settled", body: `${service}: ${p.outcome === "no_show" ? "recorded as a no-show" : p.outcome === "cancelled" ? "treated as cancelled" : "recorded as completed"}.${reason ? ` “${reason}”` : ""}`, href: booking, action: "View booking" };
    case "message.new": {
      const count = Number(p.count ?? 1);
      const base = p.side === "technician" ? "/pro/inbox" : "/inbox";
      return { title: count > 1 ? `${count} new messages from ${s(p.from_name, "someone")}` : `New message from ${s(p.from_name, "someone")}`, body: s(p.preview), href: `${base}/${s(p.conversation_id)}`, action: "Reply" };
    }
    case "review.new":
      return { title: `You got a ${Number(p.rating)}-star review`, body: "It's on your profile now.", href: `/t/${s(p.slug)}`, action: "See your profile" };
    case "application.approved":
      return { title: "You're approved!", body: `Your profile is live and clients can book you.${reason ? ` “${reason}”` : ""}`, href: "/pro", action: "Open your dashboard" };
    case "application.rejected":
      return { title: "Your application needs changes", body: reason || "See your dashboard for what to update, then submit again.", href: "/pro", action: "See what to change" };
    case "application.suspended":
      return { title: "Your Pro profile was suspended", body: reason || "Contact Pretty Please support for details.", href: "/pro", action: "Open Pretty Please" };
    case "trial.ending": {
      const days = Number(p.days ?? 0);
      const price = typeof p.price_cents === "number" ? formatCents(p.price_cents) : "$5";
      return {
        title: `Your free trial ends in ${days} ${days === 1 ? "day" : "days"}`,
        body: p.enforced === true ? `After that it's ${price}/month to keep taking bookings.` : `Pro is free during our pilot. Later it will be ${price}/month; we'll tell you before anything changes.`,
        href: "/pro",
        action: "Open your dashboard",
      };
    }
    default:
      return { title: "Update from Pretty Please", body: "", href: "/notifications", action: "Open Pretty Please" };
  }
}
