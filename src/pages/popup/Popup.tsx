import React, { useState, useEffect } from 'react';
import type { CleaningSettings, CleaningState, BackgroundMessage, MessageResponse } from '../../types/extension';
import { t, type MessageKey } from '../../i18n';
import './popup.css';

const checkpointLabels: Partial<Record<CleaningState['checkpoints'][number]['status'], MessageKey>> = {
  paused: 'checkpointPaused',
  complete: 'cleaningComplete',
  failed: 'checkpointFailed',
  skipMissing: 'checkpointSkipMissing',
  retryRemaining: 'checkpointRetryRemaining'
};

export default function Popup() {
  const [cleaningState, setCleaningState] = useState<CleaningState | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const [settings, setSettings] = useState<CleaningSettings>({
    maxFollowers: 50,
    minFollowing: 1000,
    maxPosts: 1,
    skipUntilUsername: null,
    usernameDigits: 7,
    minPostAgeDays: 180,
    bioMatchesText: null,
    isDryRun: false,
    removeBlacklistedCountries: false
  });

  const [enabledSettings, setEnabledSettings] = useState({
    enableMaxFollowers: false,
    enableMinFollowing: false,
    enableMaxPosts: false,
    enableSkipUntilUsername: false,
    enableUsernameDigits: false,
    enableInactivityDays: false,
    enableBioMatches: false,
    enableDryRun: true,
    enableRemoveBlacklistedCountries: false
  });

  const list = cleaningState?.list;
  const pageType = list?.pageType;
  const active = cleaningState?.active;
  const checkpoints = cleaningState?.checkpoints ?? [];
  const hasCheckpoint = checkpoints.some(job => job.isDryRun === enabledSettings.enableDryRun);

  let statusMessage = errorMessage;
  if (!statusMessage && cleaningState && !list && !active) {
    statusMessage = t('navigateToPageWithExamples',
      'https://x.com/{your_username}/followers',
      'https://x.com/{your_username}/following'
    );
  }

  useEffect(() => {
    let closed = false;
    let fetching = false;

    const fetchState = async () => {
      if (fetching) return;
      fetching = true;
      try {
        const response: CleaningState | MessageResponse = await chrome.runtime.sendMessage({ action: 'getCleaningState' });
        if (!closed) {
          if ('list' in response) setCleaningState(response);
          else setErrorMessage(response.error ?? t('checkpointStorageError'));
        }
      } catch {
        if (!closed) setErrorMessage(t('checkpointStorageError'));
      } finally {
        fetching = false;
      }
    };

    void fetchState();
    const intervalId = setInterval(fetchState, 1000);
    return () => {
      closed = true;
      clearInterval(intervalId);
    };
  }, []);

  const validateForm = () => {
    return enabledSettings.enableMaxFollowers || 
    enabledSettings.enableMinFollowing || 
    enabledSettings.enableMaxPosts || 
    enabledSettings.enableUsernameDigits || 
    enabledSettings.enableInactivityDays || 
    enabledSettings.enableBioMatches ||
    enabledSettings.enableRemoveBlacklistedCountries;
  };

  const submit = async (message: BackgroundMessage) => {
    setErrorMessage('');
    setIsSubmitting(true);
    try {
      const result: MessageResponse = await chrome.runtime.sendMessage(message);
      if (!result.success) {
        setErrorMessage(result.error ?? t('checkpointStorageError'));
        return;
      }
      const state: CleaningState | MessageResponse = await chrome.runtime.sendMessage({ action: 'getCleaningState' });
      if ('list' in state) setCleaningState(state);
      else setErrorMessage(state.error ?? t('checkpointStorageError'));
    } catch {
      setErrorMessage(t('checkpointStorageError'));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStart = () => {
    if (!list) return;

    void submit({
      action: 'startCleaning',
      list,
      settings: {
        maxFollowers: enabledSettings.enableMaxFollowers ? settings.maxFollowers : null,
        minFollowing: enabledSettings.enableMinFollowing ? settings.minFollowing : null,
        maxPosts: enabledSettings.enableMaxPosts ? settings.maxPosts : null,
        skipUntilUsername: enabledSettings.enableSkipUntilUsername ? settings.skipUntilUsername : null,
        usernameDigits: enabledSettings.enableUsernameDigits ? settings.usernameDigits : null,
        minPostAgeDays: enabledSettings.enableInactivityDays ? settings.minPostAgeDays : null,
        bioMatchesText: enabledSettings.enableBioMatches ? settings.bioMatchesText : null,
        isDryRun: enabledSettings.enableDryRun,
        removeBlacklistedCountries: enabledSettings.enableRemoveBlacklistedCountries
      }
    });
  };

  const handleSettingsClick = () => {
    chrome.runtime.openOptionsPage();
  };

  const handleSettingChange = (key: keyof CleaningSettings, value: number | boolean | string) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const handleEnabledChange = (key: keyof typeof enabledSettings, value: boolean) => {
    setEnabledSettings(prev => ({ ...prev, [key]: value }));
  };

  const isFormValid = validateForm();
  const canStart = !!list && isFormValid && !active && !isSubmitting;

  return (
    <div id="popup-content" className="popup-container">
      <div className="header">
        <img src="/images/icon128.png" alt="" />
        <div className="header-text">
          <h1>{t('popupHeading')}</h1>
          <h2>{t('popupTagline')}</h2>
        </div>
      </div>

      {list && !active && (
        <div className="header-with-settings">
          <h4>{t(pageType === 'followers' ? 'removeFollowersMatchingRules' : 'unfollowAccountsMatchingRules')}</h4>
          <div id="settings-icon" title={t('optionsLink')} onClick={handleSettingsClick}>⚙️</div>
        </div>
      )}

      {list && !active && checkpoints.length > 0 && (
        <div>
          <p>{t('activeAccount', '@' + list.owner)}</p>
          {checkpoints.map(job => {
            const stateLabel = checkpointLabels[job.status];
            return (
              <div className="checkpoint" key={String(job.isDryRun)}>
                <p>
                  {job.lastUsername ? t('checkpointSummary', String(job.kept + job.removed), '@' + job.lastUsername)
                    : t('checkpointNoAccounts')}
                </p>
                {stateLabel && <p>{t(stateLabel)}</p>}
                <button
                  type="button"
                  disabled={isSubmitting}
                  onClick={() => void submit({ action: 'resumeCleaning', list, isDryRun: job.isDryRun })}
                >
                  {t(job.isDryRun ? 'resumeDryRun' : 'resumeLive')}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {list && !active && (
        <div id="input-container">
          <div className="input-row">
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-min-following"
                  checked={enabledSettings.enableMinFollowing}
                  onChange={(e) => handleEnabledChange('enableMinFollowing', e.target.checked)}
                />
                <label htmlFor="min-following">{t('minFollowingLabel')}</label>
              </div>
              {enabledSettings.enableMinFollowing && (
                <input
                  type="number"
                  id="min-following"
                  value={settings.minFollowing || ''}
                  onChange={(e) => handleSettingChange('minFollowing', parseInt(e.target.value))}
                  min="0"
                  step="100"
                />
              )}
            </div>

            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-max-followers"
                  checked={enabledSettings.enableMaxFollowers}
                  onChange={(e) => handleEnabledChange('enableMaxFollowers', e.target.checked)}
                />
                <label htmlFor="max-followers">{t('maxFollowersLabel')}</label>
              </div>
              {enabledSettings.enableMaxFollowers && (
                <input
                  type="number"
                  id="max-followers"
                  value={settings.maxFollowers || ''}
                  onChange={(e) => handleSettingChange('maxFollowers', parseInt(e.target.value))}
                  min="0"
                  step="1"
                />
              )}
            </div>
          </div>

          <div className="input-row">
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-max-posts"
                  checked={enabledSettings.enableMaxPosts}
                  onChange={(e) => handleEnabledChange('enableMaxPosts', e.target.checked)}
                />
                <label htmlFor="max-posts">{t('maxPostsLabel')}</label>
              </div>
              {enabledSettings.enableMaxPosts && (
                <input
                  type="number"
                  id="max-posts"
                  value={settings.maxPosts || 1}
                  onChange={(e) => handleSettingChange('maxPosts', parseInt(e.target.value))}
                  min="0"
                  step="1"
                />
              )}
            </div>

            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-username-digits"
                  checked={enabledSettings.enableUsernameDigits}
                  onChange={(e) => handleEnabledChange('enableUsernameDigits', e.target.checked)}
                />
                <label htmlFor="username-digits">{t('usernameDigitsLabel')}</label>
              </div>
              {enabledSettings.enableUsernameDigits && (
                <input
                  type="number"
                  id="username-digits"
                  value={settings.usernameDigits || ''}
                  onChange={(e) => handleSettingChange('usernameDigits', parseInt(e.target.value))}
                  min="1"
                  step="1"
                />
              )}
            </div>
          </div>

          <div className="input-row">
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-bio-matches"
                  checked={enabledSettings.enableBioMatches}
                  onChange={(e) => handleEnabledChange('enableBioMatches', e.target.checked)}
                />
                <label htmlFor="bio-matches">{t('bioMatchesLabel')}</label>
              </div>
              {enabledSettings.enableBioMatches && (
                <input
                  type="text"
                  id="bio-matches"
                  value={settings.bioMatchesText || ''}
                  onChange={(e) => handleSettingChange('bioMatchesText', e.target.value)}
                  placeholder={t('bioMatchesPlaceholder')}
                />
              )}
            </div>
          </div>

          <div className="input-row">
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-remove-blacklisted-countries"
                  checked={enabledSettings.enableRemoveBlacklistedCountries}
                  onChange={(e) => handleEnabledChange('enableRemoveBlacklistedCountries', e.target.checked)}
                />
                <label htmlFor="enable-remove-blacklisted-countries">{t('removeBlacklistedCountriesLabel')}</label>
              </div>
            </div>
          </div>

          <div className="input-row">
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-inactivity-days"
                  checked={enabledSettings.enableInactivityDays}
                  onChange={(e) => handleEnabledChange('enableInactivityDays', e.target.checked)}
                />
                <label htmlFor="inactivity-days">{t('inactivityDaysLabel')}</label>
              </div>
              {enabledSettings.enableInactivityDays && (
                <input
                  type="number"
                  id="inactivity-days"
                  value={settings.minPostAgeDays || ''}
                  onChange={(e) => handleSettingChange('minPostAgeDays', parseInt(e.target.value))}
                  min="1"
                  step="1"
                />
              )}
            </div>
            <div className="input-group">
              <div className="checkbox-input">
                <input
                  type="checkbox"
                  id="enable-skip-until-username"
                  checked={enabledSettings.enableSkipUntilUsername}
                  onChange={(e) => handleEnabledChange('enableSkipUntilUsername', e.target.checked)}
                />
                <label htmlFor="skip-until-username">{t('skipUntilUsernameLabel')}</label>
              </div>
              {enabledSettings.enableSkipUntilUsername && (
                <input
                  type="text"
                  id="skip-until-username"
                  value={settings.skipUntilUsername || ''}
                  onChange={(e) => {
                    let value = e.target.value;
                    // Remove @ sign if user types it
                    if (value.startsWith('@')) {
                      value = value.slice(1);
                    }
                    handleSettingChange('skipUntilUsername', value)
                  }}
                  placeholder={t('skipUntilUsernamePlaceholder')}
                />
              )}
            </div>
          </div>

          <div className="warning-section">
            <div id="warning-text">
              {t(pageType === 'followers' ? 'removeFollowersWarning' : 'unfollowAccountsWarning')}
            </div>
            {!isFormValid && (
              <div id="validation-warning">
                {t('enableRuleWarning')}
              </div>
            )}
          </div>

          <div className="controls">
            <div className="dry-run-control">
              <input
                type="checkbox"
                id="enable-dry-run"
                checked={enabledSettings.enableDryRun}
                onChange={(e) => handleEnabledChange('enableDryRun', e.target.checked)}
              />
              <label
                htmlFor="enable-dry-run"
                style={{ minWidth: '85px', display: 'inline-block' }}
              >
                {t('dryRun')}
              </label>
            </div>
            <button
              id="start-btn"
              onClick={handleStart}
              disabled={!canStart}
            >
              {t(hasCheckpoint ? 'startOver' : pageType === 'followers' ? 'startCleaning' : 'start')}
            </button>
          </div>
        </div>
      )}

      {active && (
        <>
          <div id="keep-open-text">
            {t('activeAccount', '@' + active.owner)}
            {' '}
            {t(active.isDryRun ? 'dryRun' : 'liveRun')}
            <br />
            {t('keepTabOpen')}
          </div>
          <button
            id="stop-btn"
            onClick={() => void submit({ action: 'pauseCleaning', runId: active.runId })}
            disabled={isSubmitting || active.isPausing}
          >
            {t(active.isPausing ? 'pausingCleaning' : 'pauseCleaning')}
          </button>
        </>
      )}

      {statusMessage && (
        <p id="status-message" style={{ fontSize: '14px' }}>{statusMessage}</p>
      )}

      {active && (
        <div id="metrics-container">
          <div className="metric">
            <span className="metric-label">{t('processed')}</span>
            <span className="metric-value">{active.kept + active.removed}</span>
            {active.lastUsername && <span>{t('lastProcessedAccount', '@' + active.lastUsername)}</span>}
          </div>
          <div className="metric-row">
            <div className="metric">
              <span className="metric-label">{t('kept')}</span>
              <span className="metric-value">{active.kept}</span>
            </div>
            <div className="metric">
              <span className="metric-label">{t(active.pageType === 'followers' ? 'removed' : 'unfollowed')}</span>
              <span className="metric-value">{active.removed}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
