import { useQueryClient } from "@tanstack/react-query";
import { afterProfile } from "@/api/cache";
import { api, ApiFailure, NetworkError } from "@/api/client";
import { keys, signaturesQuery } from "@/api/queries";
import type { Profile, ProfileUpdate, Signature } from "@/api/types";
import { preparePhoto, PhotoProblem } from "./photo";
import { blueprintSignature, blueprintSignatureRole, brandOrigin, SIGNATURE_NAME } from "./signature";

export const ROLE_MAX = 60;

/** The role as it will be saved, or a message saying what to fix. */
export function checkRole(value: string): { role: string } | { problem: string } {
  const role = value.replace(/\s+/g, " ").trim();
  if (!role) return { problem: "Add your role, such as VP of Outreach." };
  if ([...role].length > ROLE_MAX) return { problem: `Keep your role to ${ROLE_MAX} characters.` };
  return { role };
}

/** The member's unedited Blueprint signatures that show a role other than `profile.role`. */
export function staleSignatures(list: Signature[], profile: Pick<Profile, "name" | "role">): Signature[] {
  if (!profile.role) return [];
  return list
    .filter((s) => {
      const role = blueprintSignatureRole(s.html, profile.name);
      return role !== undefined && role !== profile.role;
    })
    .toSorted((a, b) => Number(b.isDefault) - Number(a.isDefault));
}

/** A message for a failed profile or photo request. */
export function profileProblem(err: unknown, what: "profile" | "photo"): string {
  if (err instanceof PhotoProblem) return err.message;
  if (err instanceof NetworkError) return err.message;
  if (err instanceof ApiFailure) {
    if (err.status === 401) return "Your session ended. Sign in again to continue.";
    if (what === "photo" && err.status === 422) return "That file isn’t a PNG or JPG of 1 MB or less. Choose another photo.";
    if (what === "photo" && err.status === 404) return "The upload took too long. Try again.";
    if (err.code === "invalid") return err.message;
  }
  return what === "photo" ? "Couldn’t save your photo. Try again." : "Couldn’t save your profile. Try again.";
}

/** Profile saves, the Blueprint signature, and photo upload and removal, each keeping the cache in step. */
export function useProfileActions() {
  const qc = useQueryClient();
  return {
    async save(update: ProfileUpdate): Promise<Profile> {
      const profile = await api.updateProfile(update);
      afterProfile(qc, profile);
      return profile;
    },

    /** Adds the Blueprint signature as the member's default, unless they already have a default. */
    async ensureSignature(profile: Profile & { role: string }): Promise<Signature | undefined> {
      const list = await qc.fetchQuery({ ...signaturesQuery(), staleTime: 0 });
      if (list.some((s) => s.isDefault)) return undefined;
      const created = await api.createSignature({
        name: SIGNATURE_NAME,
        html: blueprintSignature({ name: profile.name, role: profile.role }, brandOrigin()),
        isDefault: true,
      });
      qc.setQueryData<Signature[]>(keys.signatures, (cur) => [...(cur ?? []).filter((s) => s.id !== created.id), created]);
      void qc.invalidateQueries({ queryKey: keys.signatures });
      return created;
    },

    /**
     * Rewrites each of the member's unedited Blueprint signatures that shows a different role, so the
     * signature follows the role. Signatures written or changed by hand are left alone. Returns how
     * many were rewritten.
     */
    async syncSignatureRole(profile: Profile & { role: string }): Promise<number> {
      const list = await qc.fetchQuery({ ...signaturesQuery(), staleTime: 0 });
      const stale = staleSignatures(list, profile);
      if (!stale.length) return 0;
      const html = blueprintSignature({ name: profile.name, role: profile.role }, brandOrigin());
      const results = await Promise.allSettled(stale.map((s) => api.updateSignature(s.id, { name: s.name, html, isDefault: s.isDefault })));
      const updated = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
      // Keeps the ones that were updated even when another failed.
      qc.setQueryData<Signature[]>(keys.signatures, (cur) => (cur ?? list).map((s) => updated.find((u) => u.id === s.id) ?? s));
      void qc.invalidateQueries({ queryKey: keys.signatures });
      const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
      if (failed) throw failed.reason;
      return updated.length;
    },

    /** Checks, redraws and uploads a photo, then makes it the member's photo. */
    async upload(file: File): Promise<Profile> {
      const { blob, type } = await preparePhoto(file);
      const ticket = await api.photoUpload({ contentType: type, size: blob.size });
      if (blob.size > ticket.maxBytes) throw new PhotoProblem("That photo is over 1 MB. Choose a smaller one.");
      await api.uploadPhoto(ticket, new File([blob], type === "image/png" ? "photo.png" : "photo.jpg", { type }));
      const profile = await api.confirmPhoto(ticket.uploadId);
      afterProfile(qc, profile);
      return profile;
    },

    async remove(): Promise<Profile> {
      const profile = await api.deletePhoto();
      afterProfile(qc, profile);
      return profile;
    },
  };
}
