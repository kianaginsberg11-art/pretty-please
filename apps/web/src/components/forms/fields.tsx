"use client";

import { useFormStatus } from "react-dom";
import { clsx } from "clsx";
import type { ComponentProps, ReactNode } from "react";
import { buttonClass } from "@/components/ui/button";

/** Result shape every form server action returns. */
export interface FormState {
  error?: string;
  fieldErrors?: Record<string, string>;
  notice?: string;
  values?: Record<string, string>;
}

export function TextField({
  label,
  name,
  error,
  hint,
  className,
  ...input
}: ComponentProps<"input"> & { label: string; name: string; error?: string; hint?: string }) {
  const id = input.id ?? name;
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={clsx(
          "h-12 rounded-xl border bg-surface px-4 text-[16px] text-ink placeholder:text-ink-muted/70 focus:outline-none",
          error ? "border-danger focus:border-danger" : "border-line focus:border-blush-strong",
        )}
        {...input}
      />
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-xs text-ink-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function CheckboxField({
  name,
  children,
  error,
  ...input
}: ComponentProps<"input"> & { name: string; children: ReactNode; error?: string }) {
  const id = input.id ?? name;
  return (
    <div>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-3 py-1 text-sm text-ink">
        <input
          id={id}
          name={name}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          className="mt-0.5 size-5 shrink-0 cursor-pointer rounded accent-[var(--pp-blush-strong)]"
          {...input}
        />
        <span className="leading-relaxed">{children}</span>
      </label>
      {error ? <p className="ml-8 text-sm text-danger">{error}</p> : null}
    </div>
  );
}

export function SubmitButton({
  children,
  pendingLabel,
  variant = "primary",
  className,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass(variant, "lg", clsx("w-full", className))}>
      {pending ? (pendingLabel ?? "Working…") : children}
    </button>
  );
}

export function FormMessage({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="rounded-xl border border-danger/30 bg-[#FBEDEF] px-4 py-3 text-sm text-[#8A2635]">
        {state.error}
      </p>
    );
  }
  if (state.notice) {
    return (
      <p role="status" className="rounded-xl border border-success/30 bg-[#E4F0E8] px-4 py-3 text-sm text-[#2C5A40]">
        {state.notice}
      </p>
    );
  }
  return null;
}
