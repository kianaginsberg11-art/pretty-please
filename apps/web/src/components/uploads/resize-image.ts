/**
 * Shrinks a photo in the browser before upload: long edge ≤ maxEdge, WebP
 * (JPEG where WebP encoding isn't supported). Phone photos go from ~4 MB to
 * ~300 KB, uploads are fast on campus Wi-Fi, and location data in the
 * original file's metadata is dropped.
 */
export async function resizeImage(file: File, maxEdge = 1600, quality = 0.85): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error(`We couldn't read ${file.name}. Try a JPEG or PNG photo.`);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  const toBlob = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, quality));
  let blob = await toBlob("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await toBlob("image/jpeg");
  if (!blob) throw new Error(`We couldn't process ${file.name}.`);
  const ext = blob.type === "image/webp" ? "webp" : "jpg";
  return new File([blob], file.name.replace(/\.[^.]+$/, "") + `.${ext}`, { type: blob.type });
}
