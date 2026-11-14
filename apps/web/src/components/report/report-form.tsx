"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { REPORT_CATEGORY_LABEL, type ReportCategory } from "@pp/core";
import { fileReport } from "@/app/(customer)/report/actions";
import { FormMessage, keepChoice, SubmitButton, TextAreaField, type FormState } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/button";

export function ReportForm({
  subjectType,
  subjectId,
  choices,
  backHref,
  backLabel,
}: {
  subjectType: string;
  subjectId: string;
  choices: readonly ReportCategory[];
  backHref: string;
  backLabel: string;
}) {
  const [state, action] = useActionState<FormState, FormData>(fileReport.bind(null, subjectType, subjectId), {});
  const [choice, setChoice] = useState<string>(state.values?.category ?? "");
  if (state.notice) {
    return (
      <div className="flex flex-col gap-5">
        <FormMessage state={state} />
        <Link href={backHref} className={buttonClass("secondary", "md", "self-start")}>
          {backLabel}
        </Link>
      </div>
    );
  }
  const needsDetails = choice === "safety" || choice === "other";
  return (
    <form action={action} onReset={keepChoice} className="flex flex-col gap-5">
      <FormMessage state={state} />
      <fieldset aria-describedby={state.fieldErrors?.category ? "category-error" : undefined}>
        <legend className="mb-2 font-medium">What&apos;s wrong?</legend>
        <div className="flex flex-col gap-2">
          {choices.map((c) => (
            <label
              key={c}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border border-line bg-surface px-4 has-[:checked]:border-blush-strong has-[:checked]:bg-blush-tint/50"
            >
              <input type="radio" name="category" value={c} checked={choice === c} onChange={() => setChoice(c)} className="size-4 accent-[var(--pp-blush-strong)]" />
              {REPORT_CATEGORY_LABEL[c]}
            </label>
          ))}
        </div>
        {state.fieldErrors?.category ? (
          <p id="category-error" className="mt-1.5 text-sm text-danger">
            {state.fieldErrors.category}
          </p>
        ) : null}
      </fieldset>
      <TextAreaField
        label={needsDetails ? "What happened?" : "Anything else we should know? (optional)"}
        name="details"
        rows={4}
        maxLength={2000}
        defaultValue={state.values?.details}
        error={state.fieldErrors?.details}
        hint="Only Pretty Please admins see this."
      />
      {choice === "safety" ? (
        <p className="rounded-xl border border-warning/40 bg-[#FBF0DC] px-4 py-3 text-sm text-[#7A4F12]">
          If you&apos;re in danger right now, call 911 first.
        </p>
      ) : null}
      <SubmitButton pendingLabel="Sending…" className="sm:w-auto sm:self-start">
        Send report
      </SubmitButton>
    </form>
  );
}
