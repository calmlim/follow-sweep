interface CleanupPresetThresholds {
  inactiveDays: number;
  followersBelow: number;
  followingAbove: number;
}

interface CleanupPresetOptions {
  removeZeroFollowersAndPosts?: boolean;
}

export type CleanupPreset = CleanupPresetThresholds & CleanupPresetOptions;
export type CleanupPresetDraft = { [Key in keyof CleanupPresetThresholds]: number | null } & CleanupPresetOptions;

export const defaultCleanupPreset: CleanupPreset = {
  inactiveDays: 360,
  followersBelow: 10,
  followingAbove: 2000
};

export const cleanupPresetMinimums: Record<keyof CleanupPresetThresholds, number> = {
  inactiveDays: 1,
  followersBelow: 0,
  followingAbove: 0
};

export const cleanupPresetStorageKey = 'cleanupPreset';

export function isCleanupPreset(value: unknown): value is CleanupPreset {
  if (value === null || typeof value !== 'object') return false;
  const preset = value as Partial<Record<keyof CleanupPreset, unknown>>;
  if (preset.removeZeroFollowersAndPosts !== undefined && typeof preset.removeZeroFollowersAndPosts !== 'boolean') return false;
  return (Object.keys(cleanupPresetMinimums) as (keyof CleanupPresetThresholds)[]).every(key => {
    const threshold = preset[key];
    return typeof threshold === 'number' && Number.isSafeInteger(threshold) && threshold >= cleanupPresetMinimums[key];
  });
}
