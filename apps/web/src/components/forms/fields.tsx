"use client";

import { useFormStatus } from "react-dom";
import { clsx } from "clsx";
import type { ComponentProps, FormEvent, ReactNode } from "react";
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
    <div className={clsx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <input
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className={clsx(
          "h-12 w-full min-w-0 rounded-xl border bg-surface px-4 text-[16px] text-ink placeholder:text-ink-muted/70 focus:outline-none",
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
  disabled = false,
}: {
  children: ReactNode;
  pendingLabel?: string;
  variant?: "primary" | "secondary" | "danger";
  className?: string;
  disabled?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || disabled} aria-busy={pending} className={buttonClass(variant, "lg", clsx("w-full", className))}>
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

export function TextAreaField({
  label,
  name,
  error,
  hint,
  className,
  ...input
}: ComponentProps<"textarea"> & { label: string; name: string; error?: string; hint?: string }) {
  const id = input.id ?? name;
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <textarea
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={clsx(
          "min-h-28 w-full min-w-0 rounded-xl border bg-surface px-4 py-3 text-[16px] leading-relaxed text-ink placeholder:text-ink-muted/70 focus:outline-none",
          error ? "border-danger" : "border-line focus:border-blush-strong",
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

export function SelectField({
  label,
  name,
  error,
  hint,
  options,
  className,
  ...select
}: ComponentProps<"select"> & {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  options: readonly { value: string; label: string }[];
}) {
  const id = select.id ?? name;
  return (
    <div className={clsx("flex min-w-0 flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <select
        // React 19 resets a form after its action runs; a <select> would snap back to
        // the option it first rendered with. Remounting when the default changes keeps
        // what the person picked after a validation error.
        key={select.defaultValue === undefined ? undefined : String(select.defaultValue)}
        id={id}
        name={name}
        aria-invalid={error ? true : undefined}
        className={clsx(
          "h-12 w-full min-w-0 rounded-xl border bg-surface px-3 text-[16px] text-ink focus:outline-none",
          error ? "border-danger" : "border-line focus:border-blush-strong",
        )}
        {...select}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      {hint && !error ? <p className="text-xs text-ink-muted">{hint}</p> : null}
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}

/**
 * React resets a form after its action runs. Radio groups whose choice lives in
 * state would visually lose the choice after a validation error; cancelling the
 * reset keeps what the person picked. Use with onReset on such forms.
 */
export function keepChoice(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
}

/** Inline submit for small row actions (Pause, Remove…). */
export function InlineSubmit({ children, pendingLabel, className }: { children: ReactNode; pendingLabel?: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={clsx("min-h-11 rounded-none px-3 text-sm font-medium disabled:opacity-50", className)}>
      {pending ? (pendingLabel ?? "…") : children}
    </button>
  );
}
