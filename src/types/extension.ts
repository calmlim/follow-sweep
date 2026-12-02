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
export type CleaningStatus = 'inProgress' | 'paused' | 'complete' | 'failed' | 'skipMissing' | 'retryRemaining';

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

export interface CleaningRun extends CleaningList {
  runId: string;
  jobId: string;
  tabId: number;
  isDryRun: boolean;
  isPausing: boolean;
}

export interface CleaningState {
  list: CleaningList | null;
  active: (CleaningRun & CleaningCheckpoint) | null;
  checkpoints: (CleaningCheckpoint & { isDryRun: boolean })[];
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
  | { action: 'startCleaning'; list: CleaningList; settings: CleaningSettings }
  | { action: 'resumeCleaning'; list: CleaningList; isDryRun: boolean }
  | { action: 'pauseCleaning'; runId: string }
  | { action: 'getCleaningState' }
  | { action: 'confirmCleaning'; runId: string }
  | { action: 'updateProgress'; runId: string; username: string; outcome: CleaningOutcome }
  | { action: 'finishCleaning'; runId: string; status: Exclude<CleaningStatus, 'inProgress'> };

export type StartCleaning = {
  action: 'start';
  list: CleaningList;
  runId: string;
  rules: CleaningRules;
  processed: string[];
};

export type ContentMessage =
  | StartCleaning
  | { action: 'pause' | 'probe'; runId: string; pageType: CleaningPageType };

export interface MessageResponse {
  success?: boolean;
  error?: string;
}
