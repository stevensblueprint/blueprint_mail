import type { PhotoContentType } from "@/api/types";

/** The mail service's limit, checked here first so a large file fails before it uploads. */
export const PHOTO_MAX_BYTES = 1024 * 1024;
/** Photos are stored as a square this many pixels wide. */
export const PHOTO_SIZE = 512;
export const PHOTO_ACCEPT = "image/png,image/jpeg";

export class PhotoProblem extends Error {}

/** The type a file really is, from its first bytes; the name and the browser's guess don't count. */
export async function sniffPhotoType(file: Blob): Promise<PhotoContentType | undefined> {
  const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const at = (i: number, ...bytes: number[]) => bytes.every((v, k) => b[i + k] === v);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return undefined;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Checks a chosen file and redraws it as a centred square at most 512 px wide. Redrawing through
 * a canvas keeps only the pixels, so location and other camera details in the file never leave
 * the device. Throws PhotoProblem with a message to show.
 */
export async function preparePhoto(file: File): Promise<{ blob: Blob; type: PhotoContentType }> {
  const type = await sniffPhotoType(file);
  if (!type) throw new PhotoProblem("That file isn’t a PNG or JPG. Choose a photo saved as PNG or JPG.");
  if (file.size > PHOTO_MAX_BYTES) throw new PhotoProblem("That photo is over 1 MB. Choose a smaller one.");

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoProblem("Couldn’t open that photo. Choose another PNG or JPG.");
  }
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(side, PHOTO_SIZE);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new PhotoProblem("Couldn’t prepare that photo in this browser. Try another browser.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();

  // A JPG stays a JPG; anything else becomes a PNG, and a PNG too large for the limit a JPG.
  const out: PhotoContentType = type === "image/jpeg" ? "image/jpeg" : "image/png";
  let blob = await toBlob(canvas, out, 0.9);
  if (blob && blob.size > PHOTO_MAX_BYTES && out === "image/png") blob = await toBlob(canvas, "image/jpeg", 0.88);
  if (!blob) throw new PhotoProblem("Couldn’t prepare that photo in this browser. Try another browser.");
  if (blob.size > PHOTO_MAX_BYTES) throw new PhotoProblem("That photo is over 1 MB. Choose a smaller one.");
  return { blob, type: blob.type === "image/jpeg" ? "image/jpeg" : "image/png" };
}
