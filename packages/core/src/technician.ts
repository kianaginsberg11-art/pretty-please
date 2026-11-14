import { z } from "zod";

/** "$40", "40", "40.50" → 4000 / 4050 cents. Empty → null. */
export function dollarsToCents(input: string): number | null {
  const s = input.replace(/[$,\s]/g, "");
  if (s === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return Number.NaN;
  return Math.round(Number(s) * 100);
}

const money = (label: string, { required }: { required: boolean }) =>
  z
    .string()
    .transform((v, ctx) => {
      const c = dollarsToCents(v);
      if (c === null) {
        if (required) ctx.addIssue({ code: "custom", message: `Enter ${label}` });
        return null;
      }
      if (Number.isNaN(c)) {
        ctx.addIssue({ code: "custom", message: "Use a dollar amount like 40 or 40.50" });
        return null;
      }
      if (c > 100000) ctx.addIssue({ code: "custom", message: "That's more than $1,000 — check the amount" });
      return c;
    });

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use ${max} characters or fewer`)
    .transform((v) => (v === "" ? null : v));

const optionalInt = (min: number, max: number, message: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message });
        return null;
      }
      return n;
    });

/** Accepts a handle ("@sofia.nails") or a full link; always returns an https URL. */
export function normalizeSocial(kind: "instagram" | "tiktok" | "website", input: string): string | null {
  const v = input.trim();
  if (!v) return null;
  if (/^https?:\/\//i.test(v)) return v.replace(/^http:\/\//i, "https://");
  const handle = v.replace(/^@/, "");
  if (kind === "instagram") return `https://instagram.com/${handle}`;
  if (kind === "tiktok") return `https://www.tiktok.com/@${handle}`;
  return `https://${v}`;
}

export const technicianProfileSchema = z.object({
  displayName: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use 60 characters or fewer"),
  businessName: optionalText(80),
  headline: z.string().trim().min(2, "Add your main specialty, like Gel-X Nail Specialist").max(60, "Use 60 characters or fewer"),
  bio: z.string().trim().min(30, "Write at least a couple of sentences (30+ characters)").max(2000, "Use 2,000 characters or fewer"),
  experience: optionalText(1000),
  yearsExperience: optionalInt(0, 80, "Enter a number of years"),
  collegeId: z.string().trim().transform((v) => (v === "" || v === "none" ? null : v)),
  gradYear: optionalInt(1950, 2100, "Enter a year like 2027"),
  major: optionalText(80),
  academicYear: optionalText(40),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{3,60}$/, "Use 3–60 lowercase letters, numbers or dashes"),
  instagram: z.string().trim().max(200),
  tiktok: z.string().trim().max(200),
  website: z.string().trim().max(200),
});

export const PRICE_TYPES = ["fixed", "starting_at", "consult"] as const;

export const addonSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(1, "Name the add-on").max(60),
  price: money("a price", { required: true }),
  minutes: z.coerce.number().int().min(0).max(240),
});

export const serviceSchema = z
  .object({
    categoryId: z.string().min(1, "Choose a category"),
    title: z.string().trim().min(2, "Name the service").max(80, "Use 80 characters or fewer"),
    description: optionalText(1500),
    price: money("a price", { required: true }),
    priceType: z.enum(PRICE_TYPES),
    durationMin: z.coerce.number({ message: "Choose a length" }).int().min(5).max(720),
    bufferMin: z.coerce.number().int().min(0).max(240),
    deposit: money("a deposit", { required: false }),
    prepNotes: optionalText(1000),
    isActive: z.boolean(),
    addons: z.array(addonSchema).max(12, "Up to 12 add-ons"),
  })
  .superRefine((s, ctx) => {
    if (s.deposit !== null && s.price !== null && s.deposit > s.price) {
      ctx.addIssue({ code: "custom", path: ["deposit"], message: "The deposit can't be more than the price" });
    }
  });

export const LOCATION_KINDS = ["establishment", "home_studio", "mobile", "other"] as const;
export const LOCATION_KIND_LABEL: Record<(typeof LOCATION_KINDS)[number], string> = {
  establishment: "Salon or studio",
  home_studio: "Home studio",
  mobile: "I travel to clients",
  other: "Somewhere else",
};

export const locationSchema = z
  .object({
    kind: z.enum(LOCATION_KINDS, { message: "Choose where you work" }),
    publicLabel: z.string().trim().min(2, "Describe the area, like Near Cal Poly").max(80),
    collegeId: z.string().trim().transform((v) => (v === "" || v === "none" ? null : v)),
    line1: z.string().trim().max(120),
    line2: z.string().trim().max(120),
    city: z.string().trim().max(80),
    postalCode: z.string().trim().max(10),
    accessNotes: z.string().trim().max(500),
  })
  .superRefine((l, ctx) => {
    const any = l.line1 || l.city || l.postalCode;
    if (!any) return;
    if (!l.line1) ctx.addIssue({ code: "custom", path: ["line1"], message: "Add the street address, or leave all address fields empty" });
    if (!l.city) ctx.addIssue({ code: "custom", path: ["city"], message: "Add the city" });
    if (!/^\d{5}(-\d{4})?$/.test(l.postalCode)) ctx.addIssue({ code: "custom", path: ["postalCode"], message: "Use a 5-digit ZIP code" });
  });

export const CREDENTIAL_KINDS = ["gov_license", "training_cert", "other"] as const;
export const CREDENTIAL_KIND_LABEL: Record<(typeof CREDENTIAL_KINDS)[number], string> = {
  gov_license: "Government-issued license",
  training_cert: "Training certificate",
  other: "Other credential",
};

export const credentialSchema = z.object({
  kind: z.enum(CREDENTIAL_KINDS),
  title: z.string().trim().min(2, "Name the credential, like Manicurist License").max(120),
  licenseType: optionalText(80),
  issuingAuthority: optionalText(120),
  licenseNumber: optionalText(40),
  expiresOn: z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (!v) return null;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) ctx.addIssue({ code: "custom", message: "Use a date" });
      return v;
    }),
  isPublic: z.boolean(),
});

export const portfolioItemSchema = z.object({
  title: optionalText(80),
  categoryId: z.string().trim().transform((v) => (v === "" ? null : v)),
  serviceId: z.string().trim().transform((v) => (v === "" ? null : v)),
  price: money("a price", { required: false }),
});

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export interface HoursBlock {
  weekday: number;
  start: string; // "15:00"
  end: string;
}

/** Same rules as the database, checked first so people see a clear message. */
export function validateHours(blocks: readonly HoursBlock[]): string | null {
  for (const b of blocks) {
    if (b.end <= b.start) return `${WEEKDAYS[b.weekday]}: each block must end after it starts.`;
  }
  for (let d = 0; d < 7; d++) {
    const day = blocks.filter((b) => b.weekday === d).sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < day.length; i++) {
      if (day[i]!.start < day[i - 1]!.end) return `${WEEKDAYS[d]}: two blocks overlap.`;
    }
  }
  return null;
}

/** "15:00" → "3 PM", "15:30" → "3:30 PM". */
export function formatTime(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m ? `${hour}:${String(m).padStart(2, "0")} ${suffix}` : `${hour} ${suffix}`;
}

export function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

export const CHECKLIST_KEYS = ["photo", "about", "services", "portfolio", "areas", "hours"] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type Checklist = Record<ChecklistKey, boolean>;
