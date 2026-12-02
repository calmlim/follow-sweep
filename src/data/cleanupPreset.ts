export interface CleanupPreset {
  inactiveDays: number;
  followersBelow: number;
  followingAbove: number;
}

export type CleanupPresetDraft = { [Key in keyof CleanupPreset]: number | null };

export const defaultCleanupPreset: CleanupPreset = {
  inactiveDays: 360,
  followersBelow: 10,
  followingAbove: 2000
};

export const cleanupPresetMinimums: Record<keyof CleanupPreset, number> = {
  inactiveDays: 1,
  followersBelow: 0,
  followingAbove: 0
};

export const cleanupPresetStorageKey = 'cleanupPreset';

export function isCleanupPreset(value: unknown): value is CleanupPreset {
  if (value === null || typeof value !== 'object') return false;
  const preset = value as Partial<Record<keyof CleanupPreset, unknown>>;
  return (Object.keys(cleanupPresetMinimums) as (keyof CleanupPreset)[]).every(key => {
    const threshold = preset[key];
    return typeof threshold === 'number' && Number.isSafeInteger(threshold) && threshold >= cleanupPresetMinimums[key];
  });
}
