/**
 * Booking state machine.
 *
 * This mirrors the authoritative rules in the database function
 * `public.transition_booking` (supabase/migrations). The client uses it to
 * decide which actions to show; the database decides what is allowed.
 * Keep the two in sync — the core tests and supabase/tests/booking_rules.sql
 * check the same table.
 */

export const BOOKING_STATUSES = [
  "pending",
  "accepted_awaiting_payment",
  "confirmed",
  "declined",
  "expired",
  "cancellation_requested",
  "cancelled",
  "completed",
  "no_show",
  "disputed",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type BookingActor = "customer" | "technician" | "system" | "admin";

/** Statuses that occupy the technician's calendar. */
export const SLOT_HOLDING_STATUSES: readonly BookingStatus[] = [
  "pending",
  "accepted_awaiting_payment",
  "confirmed",
  "cancellation_requested",
];

/** Statuses with no outgoing transitions. */
export const FINAL_STATUSES: readonly BookingStatus[] = ["declined", "expired", "cancelled"];

export interface Transition {
  from: BookingStatus;
  to: BookingStatus;
  actors: readonly BookingActor[];
}

export const TRANSITIONS: readonly Transition[] = [
  { from: "pending", to: "confirmed", actors: ["technician", "system"] },
  { from: "pending", to: "accepted_awaiting_payment", actors: ["technician", "system"] },
  { from: "pending", to: "declined", actors: ["technician"] },
  { from: "pending", to: "expired", actors: ["system"] },
  { from: "pending", to: "cancelled", actors: ["customer"] },
  { from: "accepted_awaiting_payment", to: "confirmed", actors: ["system"] },
  { from: "accepted_awaiting_payment", to: "expired", actors: ["system"] },
  { from: "accepted_awaiting_payment", to: "cancelled", actors: ["customer"] },
  { from: "confirmed", to: "cancellation_requested", actors: ["customer", "technician"] },
  { from: "cancellation_requested", to: "cancelled", actors: ["system", "admin"] },
  { from: "confirmed", to: "completed", actors: ["technician", "system"] },
  { from: "confirmed", to: "no_show", actors: ["technician"] },
  { from: "completed", to: "disputed", actors: ["customer", "technician"] },
  { from: "no_show", to: "disputed", actors: ["customer", "technician"] },
  { from: "disputed", to: "completed", actors: ["admin"] },
  { from: "disputed", to: "no_show", actors: ["admin"] },
  { from: "disputed", to: "cancelled", actors: ["admin"] },
];

export function canTransition(from: BookingStatus, to: BookingStatus, actor: BookingActor): boolean {
  return TRANSITIONS.some((t) => t.from === from && t.to === to && t.actors.includes(actor));
}

export function nextStatuses(from: BookingStatus, actor: BookingActor): BookingStatus[] {
  return TRANSITIONS.filter((t) => t.from === from && t.actors.includes(actor)).map((t) => t.to);
}

export function holdsSlot(status: BookingStatus): boolean {
  return SLOT_HOLDING_STATUSES.includes(status);
}

export function isFinal(status: BookingStatus): boolean {
  return FINAL_STATUSES.includes(status);
}

export const BOOKING_STATUS_LABEL: Record<BookingStatus, string> = {
  pending: "Pending",
  accepted_awaiting_payment: "Accepted — Awaiting Payment",
  confirmed: "Confirmed",
  declined: "Declined",
  expired: "Expired",
  cancellation_requested: "Cancellation Requested",
  cancelled: "Cancelled",
  completed: "Completed",
  no_show: "No-Show",
  disputed: "Disputed",
};

export type StatusTone = "warning" | "success" | "neutral" | "danger" | "info";

export const BOOKING_STATUS_TONE: Record<BookingStatus, StatusTone> = {
  pending: "warning",
  accepted_awaiting_payment: "info",
  confirmed: "success",
  declined: "neutral",
  expired: "neutral",
  cancellation_requested: "warning",
  cancelled: "neutral",
  completed: "success",
  no_show: "danger",
  disputed: "danger",
};
