import type { OutgoingAttachment } from "@/api/types";
import { listText, pluralForm } from "@/lib/format";

/** The mail API's limits (service.ts MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS). */
export const MAX_TOTAL_BYTES = 4 * 1024 * 1024;
export const MAX_FILES = 10;

export interface PendingAttachment extends OutgoingAttachment {
  id: string;
  size: number;
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const url = String(reader.result ?? "");
      resolve(url.slice(url.indexOf(",") + 1));
    });
    reader.addEventListener("error", () => reject(reader.error ?? new Error("read failed")));
    reader.readAsDataURL(file);
  });
}

/**
 * Reads the chosen files that fit the limits. Returns the added files and one sentence about any
 * that were left out.
 */
export async function addFiles(
  current: PendingAttachment[],
  files: File[],
): Promise<{ added: PendingAttachment[]; problem?: string }> {
  let total = current.reduce((n, a) => n + a.size, 0);
  const added: PendingAttachment[] = [];
  const tooBig: string[] = [];
  let tooMany = false;
  let unreadable = 0;
  for (const file of files) {
    if (current.length + added.length >= MAX_FILES) {
      tooMany = true;
      continue;
    }
    if (total + file.size > MAX_TOTAL_BYTES) {
      tooBig.push(file.name);
      continue;
    }
    try {
      const contentBase64 = await toBase64(file);
      added.push({
        id: crypto.randomUUID(),
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        contentBase64,
        size: file.size,
      });
      total += file.size;
    } catch {
      unreadable += 1;
    }
  }
  const problem = tooBig.length
    ? `${listText(tooBig.map((n) => `“${n}”`))} ${pluralForm(tooBig.length, "wasn’t", "weren’t")} added. Attachments can total 4 MB.`
    : tooMany
      ? `You can attach up to ${MAX_FILES} files. The rest weren’t added.`
      : unreadable
        ? unreadable === 1
          ? "Couldn’t read a file, so it wasn’t added. Try adding it again."
          : `Couldn’t read ${unreadable} files, so they weren’t added. Try adding them again.`
        : undefined;
  return { added, problem };
}
