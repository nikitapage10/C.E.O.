/** The longest side a photo goes up at. */
export const UPLOAD_SIDE = 1600;

/** A photo from the phone, shrunk to UPLOAD_SIDE and turned into a JPEG data URL (iPhone HEIC included, where the browser reads it). */
export async function shrinkPhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(async () => {
    // Older Safari: through an <img>.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const w0 = "naturalWidth" in bitmap ? bitmap.naturalWidth : bitmap.width;
  const h0 = "naturalHeight" in bitmap ? bitmap.naturalHeight : bitmap.height;
  const k = Math.min(1, UPLOAD_SIDE / Math.max(w0, h0));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * k));
  canvas.height = Math.max(1, Math.round(h0 * k));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  if ("close" in bitmap) bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86);
}
