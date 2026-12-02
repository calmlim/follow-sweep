import { useEffect, useState } from 'react';
import type { BackgroundMessage, CleaningDraft, CleaningState, MessageResponse, RuleValues } from '../../types/extension';
import { firefoxSidebar, openSidebar, supportsSidebar, type DisplayMode } from '../../displayMode';
import { t, type MessageKey } from '../../i18n';
import './popup.css';

const checkpointLabels: Partial<Record<CleaningState['checkpoints'][number]['status'], MessageKey>> = {
  paused: 'checkpointPaused',
  complete: 'cleaningComplete',
  failed: 'checkpointFailed',
  skipMissing: 'checkpointSkipMissing',
  retryRemaining: 'checkpointRetryRemaining'
};

type NumericRule = Exclude<keyof RuleValues, 'bioMatchesText' | 'skipUntilUsername'>;

type Rule = { id: string; label: MessageKey } & (
  | { input: 'number'; key: NumericRule; min: number }
  | { input: 'text'; key: 'bioMatchesText' | 'skipUntilUsername'; placeholder: MessageKey }
  | { input: 'checkbox'; key: 'removeBlacklistedCountries' }
);

const rules: Rule[] = [
  { id: 'max-followers', key: 'maxFollowers', label: 'maxFollowersLabel', input: 'number', min: 0 },
  { id: 'min-following', key: 'minFollowing', label: 'minFollowingLabel', input: 'number', min: 0 },
  { id: 'max-posts', key: 'maxPosts', label: 'maxPostsLabel', input: 'number', min: 0 },
  { id: 'inactivity-days', key: 'minPostAgeDays', label: 'inactivityDaysLabel', input: 'number', min: 1 },
  { id: 'username-digits', key: 'usernameDigits', label: 'usernameDigitsLabel', input: 'number', min: 1 },
  { id: 'remove-blacklisted-countries', key: 'removeBlacklistedCountries', label: 'removeBlacklistedCountriesLabel', input: 'checkbox' },
  { id: 'bio-matches', key: 'bioMatchesText', label: 'bioMatchesLabel', input: 'text', placeholder: 'bioMatchesPlaceholder' },
  { id: 'skip-until-username', key: 'skipUntilUsername', label: 'skipUntilUsernameLabel', input: 'text', placeholder: 'skipUntilUsernamePlaceholder' }
];

const defaultValues: RuleValues = {
  maxFollowers: 50,
  minFollowing: 1000,
  maxPosts: 1,
  minPostAgeDays: 180,
  usernameDigits: 7,
  bioMatchesText: null,
  skipUntilUsername: null
};

export default function Popup({ displayMode }: { displayMode: DisplayMode }) {
  const [cleaningState, setCleaningState] = useState<CleaningState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [values, setValues] = useState(defaultValues);
  const [enabled, setEnabled] = useState<CleaningDraft['enabled']>({});
  const [isDryRun, setIsDryRun] = useState(true);
  const [windowId, setWindowId] = useState<number | null>();
  const [switchingMode, setSwitchingMode] = useState(false);
  const [displayNotice, setDisplayNotice] = useState('');
  const nextMode = displayMode === 'popup' ? 'sidebar' : 'popup';
  const displayLabel = t(nextMode === 'sidebar' ? 'switchToSidebar' : 'switchToPopup');

  const list = cleaningState?.list;
  const active = cleaningState?.active;
  const checkpoints = cleaningState?.checkpoints ?? [];
  const hasCheckpoint = checkpoints.some(job => job.isDryRun === isDryRun);
  const isFollowers = list?.pageType === 'followers';
  const hasRules = rules.some(rule => rule.key !== 'skipUntilUsername' && enabled[rule.key]);

  useEffect(() => {
    let closed = false;
    void chrome.windows.getCurrent().then(
      window => { if (!closed) setWindowId(window.id ?? null); },
      () => { if (!closed) setWindowId(null); }
    );
    return () => { closed = true; };
  }, []);

  useEffect(() => {
    if (windowId === undefined) return;
    let closed = false;
    let fetching = false;

    const fetchState = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response: CleaningState | MessageResponse = await chrome.runtime.sendMessage({
          action: 'getCleaningState',
          windowId: windowId ?? undefined,
          displayMode
        });
        if (closed) return;
        if (!('list' in response)) {
          setErrorMessage(response.error ?? t('checkpointStorageError'));
          return;
        }
        if (response.draft) {
          setValues(response.draft.values);
          setEnabled(response.draft.enabled);
          setIsDryRun(response.draft.isDryRun);
        }
        setCleaningState(response);
      } catch {
        if (!closed) setErrorMessage(t('checkpointStorageError'));
      } finally {
        fetching = false;
      }
    };

    void fetchState();
    const interval = setInterval(fetchState, 1000);
    return () => {
      closed = true;
      clearInterval(interval);
    };
  }, [displayMode, windowId]);

  async function submit(message: BackgroundMessage) {
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const result: MessageResponse = await chrome.runtime.sendMessage(message);
      if (!result.success) {
        setErrorMessage(result.error ?? t('checkpointStorageError'));
        return;
      }
      const response: CleaningState | MessageResponse = await chrome.runtime.sendMessage({ action: 'getCleaningState', windowId: windowId ?? undefined });
      if ('list' in response) setCleaningState(response);
      else setErrorMessage(response.error ?? t('checkpointStorageError'));
    } catch {
      setErrorMessage(t('checkpointStorageError'));
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleStart() {
    if (!list || !hasRules || isSubmitting) return;

    const selected = <Key extends keyof RuleValues>(key: Key) => enabled[key] ? values[key] : null;
    const bio = selected('bioMatchesText');
    if (enabled.bioMatchesText && !bio?.trim()) return;
    void submit({
      action: 'startCleaning',
      list,
      windowId: windowId ?? undefined,
      settings: {
        maxFollowers: selected('maxFollowers'),
        minFollowing: selected('minFollowing'),
        maxPosts: selected('maxPosts'),
        minPostAgeDays: selected('minPostAgeDays'),
        usernameDigits: selected('usernameDigits'),
        bioMatchesText: bio,
        skipUntilUsername: selected('skipUntilUsername')?.trim() || null,
        removeBlacklistedCountries: !!enabled.removeBlacklistedCountries,
        isDryRun
      }
    });
  }

  async function switchDisplay() {
    if (windowId == null || switchingMode) return;

    setSwitchingMode(true);
    setErrorMessage('');
    setDisplayNotice('');
    try {
      // Open the sidebar in the click handler while user activation is still available.
      const preference: Promise<MessageResponse> = chrome.runtime.sendMessage({
        action: 'setDisplayMode', mode: nextMode, windowId,
        draft: list && !active ? { list, draft: { values, enabled, isDryRun } } : undefined
      });
      const openedSidebar = nextMode === 'sidebar'
        ? openSidebar(windowId).then(() => true, () => false)
        : null;
      if (nextMode === 'popup' && firefoxSidebar) void firefoxSidebar.close().catch(() => {});

      const result = await preference;
      if (!result.success) {
        setErrorMessage(result.error ?? t('displayModeError'));
        return;
      }

      const opened = openedSidebar ? await openedSidebar : result.opened;
      if (!opened) {
        setDisplayNotice(t(nextMode === 'sidebar' ? 'sidebarModeReady' : 'popupModeReady'));
      } else if (nextMode === 'sidebar') {
        window.close();
      }
    } catch {
      setErrorMessage(t('displayModeError'));
    } finally {
      setSwitchingMode(false);
    }
  }

  return (
    <main className="popup">
      <header className="popup-header">
        <img className="brand-mark" src="/images/icon128.png" alt="" width="40" height="40" />
        <div className="popup-brand">
          <h1>{t('popupHeading')}</h1>
          <p>{t('popupTagline')}</p>
        </div>
        {supportsSidebar() && (
          <button
            type="button"
            className="button display-mode-button"
            disabled={windowId == null || switchingMode}
            onClick={() => void switchDisplay()}
          >
            {displayLabel}
          </button>
        )}
        <button
          type="button"
          className="button settings-button"
          aria-label={t('optionsLink')}
          title={t('optionsLink')}
          onClick={() => void chrome.runtime.openOptionsPage()}
        >
          <span aria-hidden="true">⚙</span>
        </button>
      </header>

      {displayNotice && <p className="notice popup-alert" role="status">{displayNotice}</p>}
      {errorMessage && <p className="notice notice-error popup-alert" role="alert">{errorMessage}</p>}

      {!cleaningState && !errorMessage && (
        <div className="popup-loading" role="status">
          <span className="loading-line" aria-hidden="true" />
          <span>{t('popupCheckingList')}</span>
        </div>
      )}

      {cleaningState && !list && !active && (
        <section className="popup-empty">
          <h2>{t('popupOpenList')}</h2>
          <p>{t('popupListHint')}</p>
          <div className="list-examples">
            <code>x.com/&#123;your_username&#125;/followers</code>
            <code>x.com/&#123;your_username&#125;/following</code>
          </div>
        </section>
      )}

      {list && !active && (
        <>
          <section className="popup-context">
            <div className="context-header">
              <h2>@{list.owner}</h2>
              <span className="context-label">{t(isFollowers ? 'followersList' : 'followingList')}</span>
            </div>
            <p>{t(isFollowers ? 'removeFollowersMatchingRules' : 'unfollowAccountsMatchingRules')}</p>
          </section>

          {checkpoints.length > 0 && (
            <section className="checkpoints" aria-label={t('popupSavedTasks')}>
              <h2>{t('popupSavedTasks')}</h2>
              {checkpoints.map(job => {
                const label = checkpointLabels[job.status];
                return (
                  <div className="checkpoint" key={String(job.isDryRun)}>
                    <div>
                      <strong>{t(job.isDryRun ? 'dryRun' : 'liveRun')}</strong>
                      <p>{job.lastUsername ? t('checkpointSummary', String(job.kept + job.removed), '@' + job.lastUsername)
                        : t('checkpointNoAccounts')}</p>
                      {label && <p>{t(label)}</p>}
                    </div>
                    <button
                      type="button"
                      className="button"
                      disabled={isSubmitting}
                      onClick={() => void submit({ action: 'resumeCleaning', list, isDryRun: job.isDryRun, windowId: windowId ?? undefined })}
                    >
                      {t(job.isDryRun ? 'resumeDryRun' : 'resumeLive')}
                    </button>
                  </div>
                );
              })}
            </section>
          )}

          <form className="rules-form" onSubmit={event => { event.preventDefault(); handleStart(); }}>
            <div className="rules-grid">
              {rules.map(rule => {
                const checked = !!enabled[rule.key];
                return (
                  <div className="rule" key={rule.key}>
                    <label className="rule-toggle">
                      <input
                        type="checkbox"
                        id={`enable-${rule.id}`}
                        checked={checked}
                        onChange={event => setEnabled({ ...enabled, [rule.key]: event.target.checked })}
                      />
                      <span>{t(rule.label)}</span>
                    </label>
                    {checked && rule.input === 'number' && (
                      <input
                        className="field"
                        id={rule.id}
                        type="number"
                        aria-label={t(rule.label)}
                        value={values[rule.key] ?? ''}
                        onChange={event => {
                          const value = event.target.valueAsNumber;
                          setValues({ ...values, [rule.key]: Number.isFinite(value) ? value : null });
                        }}
                        min={rule.min}
                        required
                      />
                    )}
                    {checked && rule.input === 'text' && (
                      <input
                        className="field"
                        id={rule.id}
                        type="text"
                        aria-label={t(rule.label)}
                        placeholder={t(rule.placeholder)}
                        value={values[rule.key] ?? ''}
                        onChange={event => {
                          const value = event.target.value;
                          setValues({ ...values, [rule.key]: rule.key === 'skipUntilUsername' ? value.replace(/^@/, '') : value });
                        }}
                        required
                      />
                    )}
                  </div>
                );
              })}
            </div>

            <footer className="popup-actions">
              {!hasRules && <p className="action-hint">{t('enableRuleWarning')}</p>}
              {!isDryRun && <p className="notice notice-warning">{t(isFollowers ? 'removeFollowersWarning' : 'unfollowAccountsWarning')}</p>}
              <label className="run-mode">
                <input type="checkbox" id="enable-dry-run" checked={isDryRun} onChange={event => setIsDryRun(event.target.checked)} />
                <span className="mode-text">
                  <strong>{t('dryRun')}</strong>
                  <span>{t('popupTestRunHelp')}</span>
                </span>
              </label>
              <button className="button button-primary" id="start-btn" disabled={!hasRules || isSubmitting || (!!enabled.bioMatchesText && !values.bioMatchesText?.trim())}>
                {t(hasCheckpoint ? 'startOver' : 'startCleaning')}
              </button>
            </footer>
          </form>
        </>
      )}

      {active && (
        <section className="run" aria-label={t('processed')}>
          <div className="run-summary">
            <div className="context-header">
              <h2>@{active.owner}</h2>
              <span className="context-label">{t(active.isDryRun ? 'dryRun' : 'liveRun')}</span>
            </div>
            <div className="run-metrics">
              <div><strong>{active.kept + active.removed}</strong><span>{t('processed')}</span></div>
              <div><strong>{active.kept}</strong><span>{t('kept')}</span></div>
              <div><strong>{active.removed}</strong><span>{t(active.pageType === 'followers' ? 'removed' : 'unfollowed')}</span></div>
            </div>
            {active.lastUsername && <p className="run-checkpoint">{t('lastProcessedAccount', '@' + active.lastUsername)}</p>}
          </div>
          <p className="run-hint">{t('keepTabOpen')}</p>
          <button
            type="button"
            className="button button-primary"
            id="stop-btn"
            onClick={() => void submit({ action: 'pauseCleaning', runId: active.runId })}
            disabled={isSubmitting || active.isPausing}
          >
            {t(active.isPausing ? 'pausingCleaning' : 'pauseCleaning')}
          </button>
        </section>
      )}
    </main>
  );
}
