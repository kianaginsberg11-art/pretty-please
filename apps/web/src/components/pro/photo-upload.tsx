"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { Camera } from "lucide-react";
import { uploadProfilePhoto } from "@/app/pro/actions";
import { FormMessage, type FormState } from "@/components/forms/fields";
import { resizeImage } from "@/components/uploads/resize-image";

export function PhotoUpload({ current }: { current: React.ReactNode }) {
  const [state, action] = useActionState<FormState, FormData>(uploadProfilePhoto, {});
  const [pending, startTransition] = useTransition();
  const [localError, setLocalError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  async function onPick(file: File | undefined) {
    if (!file) return;
    setLocalError(null);
    try {
      const small = await resizeImage(file, 800);
      const fd = new FormData();
      fd.set("photo", small);
      startTransition(() => action(fd));
    } catch (e) {
      setLocalError((e as Error).message);
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        {current}
        <div>
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:bg-surface-muted has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-strong">
            <Camera aria-hidden className="size-4" />
            {pending ? "Uploading…" : "Choose a photo"}
            <input
              ref={input}
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={pending}
              onChange={(e) => onPick(e.target.files?.[0])}
            />
          </label>
          <p className="mt-1.5 text-xs text-ink-muted">A clear, friendly photo of you. Square works best.</p>
        </div>
      </div>
      {localError ? <FormMessage state={{ error: localError }} /> : <FormMessage state={state} />}
    </div>
  );
}
