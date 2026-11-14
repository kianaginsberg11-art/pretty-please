"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { ImagePlus } from "lucide-react";
import { uploadPortfolio } from "@/app/pro/actions";
import { FormMessage, SelectField, TextField, type FormState } from "@/components/forms/fields";
import { buttonClass } from "@/components/ui/button";
import { resizeImage } from "@/components/uploads/resize-image";

export function PortfolioUpload({
  categories,
  services,
}: {
  categories: { id: string; name: string }[];
  services: { id: string; title: string }[];
}) {
  const [state, action] = useActionState<FormState, FormData>(uploadPortfolio, {});
  const [pending, startTransition] = useTransition();
  const [files, setFiles] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);
  const [formKey, setFormKey] = useState(0);
  const e = state.fieldErrors ?? {};

  // Clear the picker only after a successful upload, so nothing is lost on an error.
  useEffect(() => {
    if (!state.notice) return;
    setFiles([]);
    setPreviews([]);
    setFormKey((k) => k + 1);
  }, [state]);

  function pick(list: FileList | null) {
    const chosen = Array.from(list ?? []).slice(0, 6);
    previews.forEach(URL.revokeObjectURL);
    setFiles(chosen);
    setPreviews(chosen.map((f) => URL.createObjectURL(f)));
    setLocalError(list && list.length > 6 ? "Up to 6 photos per post — we kept the first 6." : null);
  }

  async function submit(form: HTMLFormElement) {
    if (files.length === 0) {
      setLocalError("Choose at least one photo.");
      return;
    }
    setLocalError(null);
    try {
      const fd = new FormData(form);
      fd.delete("photos");
      for (const f of files) fd.append("photos", await resizeImage(f));
      startTransition(() => action(fd));
    } catch (err) {
      setLocalError((err as Error).message);
    }
  }

  return (
    <form
      key={formKey}
      noValidate
      onSubmit={(ev) => {
        ev.preventDefault();
        void submit(ev.currentTarget);
      }}
      className="flex flex-col gap-4"
    >
      {localError ? <FormMessage state={{ error: localError }} /> : <FormMessage state={state} />}
      <label className="flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-card border border-dashed border-line bg-surface px-4 py-6 text-center hover:border-blush has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-blush-strong">
        {previews.length ? (
          <span className="grid w-full grid-cols-3 gap-2 sm:grid-cols-6">
            {previews.map((src) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={src} src={src} alt="" className="aspect-square w-full rounded-lg object-cover" />
            ))}
          </span>
        ) : (
          <>
            <ImagePlus aria-hidden className="size-7 text-blush-strong" strokeWidth={1.75} />
            <span className="font-medium">Choose photos of your work</span>
            <span className="text-sm text-ink-muted">Up to 6 at a time. One look per post works best.</span>
          </>
        )}
        <input type="file" name="photos" accept="image/*" multiple className="sr-only" onChange={(ev) => pick(ev.target.files)} />
      </label>
      {e.photos ? <p className="text-sm text-danger">{e.photos}</p> : null}
      <TextField label="Caption (optional)" name="title" placeholder="Chrome french tips" error={e.title} />
      <div className="grid gap-3 sm:grid-cols-3">
        <SelectField label="Category" name="categoryId" options={[{ value: "", label: "None" }, ...categories.map((c) => ({ value: c.id, label: c.name }))]} />
        <SelectField label="Matching service" name="serviceId" options={[{ value: "", label: "None" }, ...services.map((s) => ({ value: s.id, label: s.title }))]} />
        <TextField label="Price for this set ($)" name="price" inputMode="decimal" error={e.price} hint="What you charged. Optional." />
      </div>
      <button type="submit" disabled={pending} className={buttonClass("primary", "lg", "w-full")}>
        {pending ? "Uploading…" : files.length > 1 ? `Add ${files.length} photos` : "Add to portfolio"}
      </button>
    </form>
  );
}
