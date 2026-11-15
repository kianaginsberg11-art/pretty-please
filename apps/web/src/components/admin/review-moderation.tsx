"use client";

import { useActionState, useState } from "react";
import { moderateReview } from "@/app/review-actions";
import { FormMessage, SubmitButton, type FormState } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";

export function ReviewModeration({ id, status }: { id: string; status: "published" | "hidden" | "removed" }) {
  const [target, setTarget] = useState<"hidden" | "removed" | "published" | null>(null);
  const [hide, hideAction] = useActionState<FormState, FormData>(moderateReview.bind(null, id, "hidden"), {});
  const [remove, removeAction] = useActionState<FormState, FormData>(moderateReview.bind(null, id, "removed"), {});
  const [restore, restoreAction] = useActionState<FormState, FormData>(moderateReview.bind(null, id, "published"), {});
  const states = [hide, remove, restore];
  const notice = states.find((s) => s.notice);
  if (notice) return <FormMessage state={notice} />;
  const action = target === "hidden" ? hideAction : target === "removed" ? removeAction : restoreAction;
  return (
    <div className="flex flex-col gap-2">
      {states.map((s, i) => (s.error ? <FormMessage key={i} state={s} /> : null))}
      {target ? (
        <form action={action} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <label className="flex flex-1 flex-col gap-1 text-sm font-medium">
            {target === "published" ? "Note (optional)" : "Why? (shown in the audit log)"}
            <input name="note" maxLength={500} required={target !== "published"} className="h-11 rounded-xl border border-line bg-surface px-3 text-[16px]" />
          </label>
          <SubmitButton variant={target === "published" ? "secondary" : "danger"} className="sm:w-auto">
            {target === "hidden" ? "Hide review" : target === "removed" ? "Remove review" : "Restore review"}
          </SubmitButton>
          <Button type="button" variant="ghost" onClick={() => setTarget(null)}>Back</Button>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {status !== "hidden" ? <Button variant="secondary" onClick={() => setTarget("hidden")}>Hide</Button> : null}
          {status !== "removed" ? <Button variant="secondary" onClick={() => setTarget("removed")}>Remove</Button> : null}
          {status !== "published" ? <Button variant="secondary" onClick={() => setTarget("published")}>Restore</Button> : null}
        </div>
      )}
    </div>
  );
}
