"use server";

import { redirect } from "next/navigation";
import { emailSchema, fieldErrors, logInSchema, passwordSchema, rolesForChoice, signUpSchema } from "@pp/core";
import type { FormState } from "@/components/forms/fields";
import { publicEnv } from "@/lib/env";
import { safeNext } from "@/lib/safe-next";
import { createClient } from "@/lib/supabase/server";

const text = (fd: FormData, key: string) => String(fd.get(key) ?? "");

function callbackUrl(next: string) {
  return `${publicEnv().siteUrl}/auth/callback?next=${encodeURIComponent(next)}`;
}

export async function signUp(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = {
    choice: text(fd, "choice"),
    firstName: text(fd, "firstName"),
    lastName: text(fd, "lastName"),
    email: text(fd, "email"),
  };
  const parsed = signUpSchema.safeParse({
    ...values,
    password: text(fd, "password"),
    adult: fd.get("adult") === "on",
    terms: fd.get("terms") === "on",
  });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const d = parsed.data;
  const supabase = await createClient();
  const { data: created, error } = await supabase.auth.signUp({
    email: d.email,
    password: d.password,
    options: {
      emailRedirectTo: callbackUrl("/onboarding"),
      // Read by the database at account creation (handle_new_auth_user).
      data: {
        first_name: d.firstName,
        last_name: d.lastName,
        roles: rolesForChoice(d.choice),
        adult_confirmed: true,
        terms_accepted: true,
      },
    },
  });
  if (error) {
    if (error.code === "weak_password") return { fieldErrors: { password: error.message }, values };
    if (error.status === 429) return { error: "Too many attempts. Wait a minute and try again.", values };
    return { error: "We couldn't create your account. Check your details and try again.", values };
  }
  // When email confirmation is switched off in Supabase, the new account is signed
  // in straight away, so skip the "check your email" screen.
  if (created.session) redirect("/onboarding");
  // Same screen whether or not the email already had an account, so sign-up
  // can't be used to discover who is registered.
  redirect(`/signup/check-email?email=${encodeURIComponent(d.email)}`);
}

export async function logIn(_prev: FormState, fd: FormData): Promise<FormState> {
  const values = { email: text(fd, "email") };
  const parsed = logInSchema.safeParse({ email: values.email, password: text(fd, "password") });
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    if (error.code === "email_not_confirmed") {
      return {
        error: "Confirm your email first. We sent a link when you signed up — or send a new one below.",
        values: { ...values, unconfirmed: "1" },
      };
    }
    if (error.status === 429) return { error: "Too many attempts. Wait a minute and try again.", values };
    return { error: "That email and password don't match.", values };
  }
  redirect(safeNext(text(fd, "next")) ?? "/onboarding");
}

export async function resendConfirmation(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(text(fd, "email"));
  if (!parsed.success) return { error: "Enter the email you signed up with." };
  const supabase = await createClient();
  await supabase.auth.resend({
    type: "signup",
    email: parsed.data,
    options: { emailRedirectTo: callbackUrl("/onboarding") },
  });
  return { notice: "If that email has an unconfirmed account, a new link is on its way.", values: { email: parsed.data } };
}

export async function signInWithProvider(provider: "google" | "apple") {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: { redirectTo: callbackUrl("/onboarding") },
  });
  if (error || !data.url) {
    redirect(`/login?error=${encodeURIComponent(`${provider === "google" ? "Google" : "Apple"} sign-in isn't available right now. Use email instead.`)}`);
  }
  redirect(data.url);
}

export async function requestPasswordReset(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = emailSchema.safeParse(text(fd, "email"));
  if (!parsed.success) return { fieldErrors: { email: "Enter a valid email address" } };
  const supabase = await createClient();
  await supabase.auth.resetPasswordForEmail(parsed.data, { redirectTo: callbackUrl("/reset-password") });
  return { notice: "If there's an account for that email, we've sent a link to reset your password." };
}

export async function updatePassword(_prev: FormState, fd: FormData): Promise<FormState> {
  const parsed = passwordSchema.safeParse(text(fd, "password"));
  if (!parsed.success) return { fieldErrors: { password: parsed.error.issues[0]?.message ?? "Invalid password" } };
  if (text(fd, "password") !== text(fd, "confirm")) return { fieldErrors: { confirm: "Passwords don't match" } };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data });
  if (error) {
    if (error.code === "same_password") return { fieldErrors: { password: "Choose a password you haven't used here before" } };
    return { error: "Your reset link has expired. Request a new one." };
  }
  redirect("/onboarding");
}

export async function logOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/");
}
