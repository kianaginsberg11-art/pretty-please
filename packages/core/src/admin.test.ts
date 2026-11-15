import { describe, expect, it } from "vitest";
import {
  auditChanges,
  collegeSchema,
  parseDomains,
  parseReminderDays,
  platformSettingsSchema,
  reportDecisionSchema,
  reportSchema,
  slugify,
  suspensionSchema,
} from "./admin";
import { fieldErrors } from "./validation";

const id = "6f1d2c1e-8b1a-4c1e-9a77-0d6b3c0f2a11";

describe("reports", () => {
  it("accepts a choice that fits what is reported", () => {
    expect(reportSchema.safeParse({ subjectType: "technician", subjectId: id, category: "spam", details: "" }).success).toBe(true);
  });
  it("refuses a choice meant for something else", () => {
    const r = reportSchema.safeParse({ subjectType: "technician", subjectId: id, category: "customer_no_show", details: "" });
    expect(r.success).toBe(false);
  });
  it("asks for details on safety and other", () => {
    const r = reportSchema.safeParse({ subjectType: "user", subjectId: id, category: "safety", details: "bad" });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).details).toMatch(/what happened/);
  });
  it("closing needs a note, investigating doesn't", () => {
    expect(reportDecisionSchema.safeParse({ status: "investigating", note: "" }).success).toBe(true);
    expect(reportDecisionSchema.safeParse({ status: "dismissed", note: "" }).success).toBe(false);
    expect(reportDecisionSchema.safeParse({ status: "resolved", note: "Refunded." }).success).toBe(true);
  });
});

describe("suspension", () => {
  it("needs a reason the person can understand", () => {
    expect(suspensionSchema.safeParse({ reason: "spam" }).success).toBe(false);
    expect(suspensionSchema.safeParse({ reason: "Repeated no-shows reported." }).success).toBe(true);
  });
});

describe("platform settings", () => {
  const good = {
    subscriptionEnforced: false,
    subscriptionPrice: "$5",
    trialMonths: "1",
    reminderDays: "1, 7 3, 7",
    requestTtlHours: "24",
    paymentTtlHours: "12",
    minNoticeMinutes: "120",
    cardPaymentsEnabled: true,
    platformFeePercent: "0",
    processingFeePercent: "2.9%",
    processingFeeFixed: "0.30",
    graceDays: "7",
  };
  it("converts the form to stored values", () => {
    const s = platformSettingsSchema.parse(good);
    expect(s.subscriptionPrice).toBe(500);
    expect(s.reminderDays).toEqual([7, 3, 1]);
    expect(s.trialMonths).toBe(1);
    expect(s.processingFeePercent).toBe(290);
    expect(s.processingFeeFixed).toBe(30);
  });
  it("rejects values outside the allowed range", () => {
    const r = platformSettingsSchema.safeParse({ ...good, paymentTtlHours: "100", trialMonths: "1.5", subscriptionPrice: "five" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.paymentTtlHours).toMatch(/1 to 72/);
      expect(e.trialMonths).toMatch(/whole number/);
      expect(e.subscriptionPrice).toMatch(/monthly price/);
    }
  });
  it("parses reminder days strictly", () => {
    expect(parseReminderDays("")).toEqual([]);
    expect(parseReminderDays("0, 3")).toBeNull();
    expect(parseReminderDays("2.5")).toBeNull();
  });
});

describe("colleges", () => {
  const good = { name: "Cuesta College", shortName: "", city: "San Luis Obispo", state: "ca", domains: "@Cuesta.edu, my.cuesta.edu", lat: "", lng: "", isActive: true };
  it("normalizes state and domains", () => {
    const c = collegeSchema.parse(good);
    expect(c.state).toBe("CA");
    expect(c.domains).toEqual(["cuesta.edu", "my.cuesta.edu"]);
    expect(c.shortName).toBeNull();
  });
  it("needs a domain before a college is turned on, and both coordinates or neither", () => {
    const r = collegeSchema.safeParse({ ...good, domains: "", lat: "35.3" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.domains).toBeTruthy();
      expect(e.lng).toMatch(/both/);
    }
  });
  it("rejects things that aren't domains", () => {
    expect(parseDomains("calpoly")).toBeNull();
    expect(parseDomains("calpoly.edu/x")).toBeNull();
  });
  it("makes slugs", () => {
    expect(slugify("Université de Montréal!")).toBe("universite-de-montreal");
  });
});

describe("audit changes", () => {
  it("lists only fields that changed, ignoring timestamps", () => {
    expect(
      auditChanges({ name: "A", is_active: true, updated_at: "x" }, { name: "A", is_active: false, updated_at: "y" }),
    ).toEqual([{ key: "is_active", from: true, to: false }]);
  });
  it("handles inserts", () => {
    expect(auditChanges(null, { name: "B" })).toEqual([{ key: "name", from: null, to: "B" }]);
  });
});
