export type KeyDraft = {
  holder_type: string;
  holder_name: string;
  copies_count: number;
};

export function keysAreDirty(initial: KeyDraft | null, current: KeyDraft): boolean {
  if (!initial) {
    return current.holder_type !== "office" || current.holder_name.trim() !== "" || current.copies_count !== 1;
  }
  return (
    initial.holder_type !== current.holder_type ||
    (initial.holder_name ?? "") !== current.holder_name ||
    Number(initial.copies_count) !== Number(current.copies_count)
  );
}
