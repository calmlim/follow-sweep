import type { CleanupPreset, CleanupPresetDraft } from '../data/cleanupPreset';
import type { DisplayMode } from '../displayMode';

export interface CleaningSettings {
  maxFollowers: number | null;
  minFollowing: number | null;
  maxPosts: number | null;
  skipUntilUsername: string | null;
  usernameDigits: number | null;
  minPostAgeDays: number | null;
  bioMatchesText: string | null;
  isDryRun: boolean;
  removeBlacklistedCountries: boolean;
  useCleanupPreset?: boolean;
  cleanupPreset?: CleanupPreset;
}

export type RuleValues = Omit<CleaningSettings, 'isDryRun' | 'removeBlacklistedCountries' | 'useCleanupPreset' | 'cleanupPreset'>;

export type CleaningStart = 'top' | 'viewport';

export interface CleaningDraft {
  values: RuleValues;
  enabled: Partial<Record<keyof Omit<CleaningSettings, 'isDryRun' | 'useCleanupPreset' | 'cleanupPreset'>, boolean>>;
  isDryRun: boolean;
  useCleanupPreset?: boolean;
  cleanupPreset?: CleanupPresetDraft;
  startFrom?: CleaningStart;
}

export interface DisplayDraft {
  list: CleaningList;
  draft: CleaningDraft;
}

export type CleaningPageType = 'followers' | 'following';

export interface CleaningList {
  owner: string;
  pageType: CleaningPageType;
}

export interface CleaningRules extends CleaningSettings {
  blacklistedCountries: string[];
  usernamesToRemove: string[];
}

export type CleaningOutcome = 'kept' | 'removed';
export type CleaningStatus = 'inProgress' | 'paused' | 'complete' | 'failed' | 'skipMissing' | 'retryRemaining' | 'viewportEmpty' | 'viewportLost';

export interface CleaningCheckpoint {
  kept: number;
  removed: number;
  lastUsername: string | null;
  status: CleaningStatus;
}

export interface CleaningJob extends CleaningCheckpoint {
  key: string;
  id: string;
  rules: CleaningRules;
}

interface ActiveCleaningRun extends CleaningList {
  runId: string;
  tabId: number;
  isDryRun: boolean;
  isPausing: boolean;
}

export type CleaningRun = ActiveCleaningRun & (
  | { jobId: string; progress?: never }
  | { jobId?: never; progress: CleaningCheckpoint }
);

export interface ViewportResult extends CleaningList {
  tabId: number;
  isDryRun: boolean;
  kept: number;
  removed: number;
  status: Exclude<CleaningStatus, 'inProgress'>;
}

export interface CleaningState {
  draft?: CleaningDraft;
  list: CleaningList | null;
  active: (CleaningRun & CleaningCheckpoint) | null;
  checkpoints: (CleaningCheckpoint & { isDryRun: boolean })[];
  viewportResult?: ViewportResult;
}

export interface FollowerStats {
  username: string;
  followers: number;
  following: number;
  bio?: string;
}

export interface ProfileData extends FollowerStats {
  posts: number | null;
  ratio: string;
  latestPostAgeDays: number | null;
}

export interface AccountRow {
  element: Element;
  username: string;
}

export interface TechnicalSettings {
  scrollDelay: number;
  actionDelay: number;
  hoverDelay: number;
  profileLoadDelay: number;
  maxFollowerAttempts: number;
  maxHoverAttempts: number;
  maxScrollAttempts: number;
}

export type BackgroundMessage =
  | { action: 'startCleaning'; list: CleaningList; settings: CleaningSettings; windowId?: number; startFrom?: CleaningStart }
  | { action: 'resumeCleaning'; list: CleaningList; isDryRun: boolean; windowId?: number }
  | { action: 'pauseCleaning'; runId: string }
  | { action: 'getCleaningState'; windowId?: number; displayMode?: DisplayMode }
  | { action: 'setDisplayMode'; mode: DisplayMode; windowId: number; draft?: DisplayDraft }
  | { action: 'confirmCleaning'; runId: string }
  | { action: 'updateProgress'; runId: string; username: string; outcome: CleaningOutcome }
  | { action: 'finishCleaning'; runId: string; status: Exclude<CleaningStatus, 'inProgress'> };

export type StartCleaning = {
  action: 'start';
  list: CleaningList;
  runId: string;
  rules: CleaningRules;
  processed: string[];
  startFrom: CleaningStart;
};

export type ContentMessage =
  | StartCleaning
  | { action: 'getCleaningList' }
  | { action: 'pause' | 'probe'; runId: string; pageType: CleaningPageType };

export interface MessageResponse {
  success?: boolean;
  opened?: boolean;
  error?: string;
}
