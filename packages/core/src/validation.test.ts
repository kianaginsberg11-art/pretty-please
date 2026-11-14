import { describe, expect, it } from "vitest";
import { fieldErrors, rolesForChoice, signUpSchema } from "./validation";

const good = {
  choice: "both",
  firstName: " Ana ",
  lastName: "Lopez",
  email: "Ana@CalPoly.edu",
  password: "correct-horse",
  adult: true,
  terms: true,
};

describe("sign-up validation", () => {
  it("normalizes names and email", () => {
    const r = signUpSchema.parse(good);
    expect(r.firstName).toBe("Ana");
    expect(r.email).toBe("ana@calpoly.edu");
  });

  it("requires the age confirmation and terms", () => {
    const r = signUpSchema.safeParse({ ...good, adult: false, terms: undefined });
    expect(r.success).toBe(false);
    if (!r.success) {
      const e = fieldErrors(r.error);
      expect(e.adult).toMatch(/18/);
      expect(e.terms).toMatch(/Terms/);
    }
  });

  it("rejects short passwords", () => {
    const r = signUpSchema.safeParse({ ...good, password: "short" });
    expect(r.success).toBe(false);
  });

  it("maps the three choices to roles", () => {
    expect(rolesForChoice("both")).toEqual(["customer", "technician"]);
    expect(rolesForChoice("technician")).toEqual(["technician"]);
  });
});
