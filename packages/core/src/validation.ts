import { z } from "zod";

const name = z
  .string()
  .trim()
  .min(1, "Required")
  .max(60, "Use 60 characters or fewer");

export const passwordSchema = z
  .string()
  .min(8, "Use at least 8 characters")
  .max(72, "Use 72 characters or fewer");

export const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address");

export const SIGNUP_CHOICES = ["customer", "technician", "both"] as const;
export type SignupChoice = (typeof SIGNUP_CHOICES)[number];

export function rolesForChoice(choice: SignupChoice): ("customer" | "technician")[] {
  if (choice === "both") return ["customer", "technician"];
  return [choice];
}

export const signUpSchema = z.object({
  choice: z.enum(SIGNUP_CHOICES, { message: "Choose how you'll use Pretty Please" }),
  firstName: name,
  lastName: name,
  email: emailSchema,
  password: passwordSchema,
  adult: z.literal(true, { message: "You must be 18 or older to use Pretty Please" }),
  terms: z.literal(true, { message: "Please accept the Terms and Privacy Policy" }),
});

export const logInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
});

export const accountStartSchema = z.object({
  choice: z.enum(SIGNUP_CHOICES, { message: "Choose how you'll use Pretty Please" }),
  firstName: name,
  lastName: name,
  adult: z.literal(true, { message: "You must be 18 or older to use Pretty Please" }),
  terms: z.literal(true, { message: "Please accept the Terms and Privacy Policy" }),
});

export const technicianStartSchema = z.object({
  displayName: z.string().trim().min(2, "Use at least 2 characters").max(60, "Use 60 characters or fewer"),
  businessName: z.string().trim().max(80, "Use 80 characters or fewer").optional().default(""),
});

/** Flattens zod issues to { field: firstMessage } for forms. */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}
