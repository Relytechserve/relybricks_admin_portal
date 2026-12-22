export const PHOTO_BATCH_CAP = 20;

export const PHOTO_SECTION_KEYS = [
  "general",
  "exterior",
  "living_room",
  "bedroom_1",
  "kitchen",
  "bathroom_1",
  "meter",
  "defect",
] as const;

export type PhotoSectionKey = (typeof PHOTO_SECTION_KEYS)[number] | string;

export function validatePhotoBatch(count: number): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(count) || count <= 0) {
    return { ok: false, error: "Choose at least one photo." };
  }
  if (count > PHOTO_BATCH_CAP) {
    return { ok: false, error: `You can upload up to ${PHOTO_BATCH_CAP} photos at once.` };
  }
  return { ok: true };
}

export function normalizeSectionKey(value: string | null | undefined): string {
  const key = (value ?? "general").trim().toLowerCase().replace(/[^a-z0-9_]+/g, "_");
  return key || "general";
}
