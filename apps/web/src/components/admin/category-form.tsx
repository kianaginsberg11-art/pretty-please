"use client";

import { useActionState } from "react";
import { clsx } from "clsx";
import { saveCategory } from "@/app/admin/actions";
import { FormMessage, SubmitButton, TextField, type FormState } from "@/components/forms/fields";

export function CategoryForm({
  categoryId,
  initial,
  usedBy,
}: {
  categoryId: string | null;
  initial: { name: string; sortOrder: string; isActive: boolean };
  usedBy?: number;
}) {
  const [state, action] = useActionState<FormState, FormData>(saveCategory.bind(null, categoryId), {});
  const v = state.values;
  const e = state.fieldErrors ?? {};
  const prefix = categoryId ? `cat-${categoryId}` : "cat-new";
  const isActive = v ? v.isActive === "true" : initial.isActive;
  return (
    <form key={v ? JSON.stringify(v) : "initial"} action={action} className="flex flex-col gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)_88px] items-start gap-3 sm:grid-cols-[minmax(0,1fr)_96px_auto_auto] sm:items-end">
        <TextField id={`${prefix}-name`} label="Name" name="name" defaultValue={v?.name ?? initial.name} error={e.name} />
        <TextField id={`${prefix}-order`} label="Position" name="sortOrder" inputMode="numeric" defaultValue={v?.sortOrder ?? initial.sortOrder} error={e.sortOrder} />
        <label className={clsx("flex min-h-12 cursor-pointer items-center gap-2 text-sm", "col-span-2 sm:col-span-1")}>
          <input type="checkbox" name="isActive" defaultChecked={isActive} className="size-5 accent-[var(--pp-blush-strong)]" />
          Shown
        </label>
        <SubmitButton variant="secondary" pendingLabel="Saving…" className="col-span-2 sm:col-span-1 sm:w-auto">
          {categoryId ? "Save" : "Add category"}
        </SubmitButton>
      </div>
      {usedBy !== undefined ? (
        <p className="text-xs text-ink-muted">
          {usedBy === 1 ? "1 service uses this." : `${usedBy} services use this.`} Hidden categories stay on existing services but can&apos;t be picked for new ones.
        </p>
      ) : null}
      <FormMessage state={state} />
    </form>
  );
}
