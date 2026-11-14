import { describe, expect, it } from "vitest";
import { isBookable } from "./roles";

const base = {
  approvalStatus: "approved" as const,
  emailVerified: true,
  subscriptionEnforced: false,
  subscriptionStatus: null,
};

describe("isBookable", () => {
  it("requires approval", () => {
    expect(isBookable(base)).toBe(true);
    expect(isBookable({ ...base, approvalStatus: "submitted" })).toBe(false);
    expect(isBookable({ ...base, approvalStatus: "suspended" })).toBe(false);
  });

  it("requires a verified email", () => {
    expect(isBookable({ ...base, emailVerified: false })).toBe(false);
  });

  it("ignores subscriptions while enforcement is off", () => {
    expect(isBookable({ ...base, subscriptionStatus: "expired" })).toBe(true);
  });

  it("checks the subscription when enforcement is on", () => {
    const on = { ...base, subscriptionEnforced: true };
    expect(isBookable({ ...on, subscriptionStatus: "trialing" })).toBe(true);
    expect(isBookable({ ...on, subscriptionStatus: "grace" })).toBe(true);
    expect(isBookable({ ...on, subscriptionStatus: "expired" })).toBe(false);
    expect(isBookable({ ...on, subscriptionStatus: null })).toBe(false);
  });
});
