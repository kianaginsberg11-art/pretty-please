import { describe, expect, it } from "vitest";
import { dollarsToCents, formatDuration, formatTime, normalizeSocial, serviceSchema, validateHours } from "./technician";

describe("money input", () => {
  it("reads common dollar formats", () => {
    expect(dollarsToCents("$40")).toBe(4000);
    expect(dollarsToCents("40.5")).toBe(4050);
    expect(dollarsToCents("1,200")).toBe(120000);
    expect(dollarsToCents("")).toBeNull();
    expect(dollarsToCents("forty")).toBeNaN();
    expect(dollarsToCents("40.555")).toBeNaN();
  });
});

describe("service form", () => {
  const base = {
    categoryId: "c",
    title: "Builder Gel Manicure",
    description: "",
    price: "40",
    priceType: "fixed",
    durationMin: "75",
    bufferMin: "15",
    deposit: "",
    prepNotes: "",
    isActive: true,
    addons: [{ name: "Nail art", price: "10", minutes: "20" }],
  };
  it("parses the spec example", () => {
    const s = serviceSchema.parse(base);
    expect(s.price).toBe(4000);
    expect(s.deposit).toBeNull();
    expect(s.addons[0]).toMatchObject({ name: "Nail art", price: 1000, minutes: 20 });
  });
  it("rejects a deposit above the price", () => {
    const r = serviceSchema.safeParse({ ...base, deposit: "50" });
    expect(r.success).toBe(false);
  });
});

describe("weekly hours", () => {
  it("accepts separate blocks and rejects overlaps", () => {
    expect(validateHours([{ weekday: 1, start: "15:00", end: "18:00" }, { weekday: 1, start: "19:00", end: "21:00" }])).toBeNull();
    expect(validateHours([{ weekday: 1, start: "15:00", end: "18:00" }, { weekday: 1, start: "17:00", end: "19:00" }])).toMatch(/Monday/);
    expect(validateHours([{ weekday: 5, start: "18:00", end: "09:00" }])).toMatch(/Friday/);
  });
});

describe("formatting", () => {
  it("formats times and durations", () => {
    expect(formatTime("15:00")).toBe("3 PM");
    expect(formatTime("09:30")).toBe("9:30 AM");
    expect(formatTime("00:00")).toBe("12 AM");
    expect(formatDuration(75)).toBe("1 hr 15 min");
    expect(formatDuration(45)).toBe("45 min");
  });
  it("turns handles into links", () => {
    expect(normalizeSocial("instagram", "@sofia.nails")).toBe("https://instagram.com/sofia.nails");
    expect(normalizeSocial("tiktok", "sofia")).toBe("https://www.tiktok.com/@sofia");
    expect(normalizeSocial("website", "http://sofia.com")).toBe("https://sofia.com");
    expect(normalizeSocial("website", "")).toBeNull();
  });
});
