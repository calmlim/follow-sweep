import { useState, useEffect } from 'react';
import { TechnicalSettings } from '../../types/extension';
import { COUNTRY_REGION_CODES, PREDEFINED_SETS } from '../../data/countries';
import { DEFAULT_TECHNICAL_SETTINGS } from '../../data/technicalSettings';
import { t, type MessageKey } from '../../i18n';
import './Options.css';

const technicalSettingGroups = [
  {
    title: 'timingDelays',
    fields: [
      { key: 'scrollDelay', min: 100, max: 2000 },
      { key: 'actionDelay', min: 300, max: 2000 },
      { key: 'hoverDelay', min: 200, max: 1000 },
      { key: 'profileLoadDelay', min: 1000, max: 5000 }
    ]
  },
  {
    title: 'retrySettings',
    fields: [
      { key: 'maxFollowerAttempts', min: 1, max: 10 },
      { key: 'maxHoverAttempts', min: 1, max: 10 },
      { key: 'maxScrollAttempts', min: 1, max: 10 }
    ]
  }
] as const;

type PresetName = keyof typeof PREDEFINED_SETS;

const presetLabels: Record<PresetName, MessageKey> = {
  Africa: 'regionAfrica',
  Asia: 'regionAsia',
  Europe: 'regionEurope',
  'North America': 'regionNorthAmerica',
  'South America': 'regionSouthAmerica',
  Oceania: 'regionOceania',
  'Southeast Asia': 'regionSoutheastAsia',
  'Middle East': 'regionMiddleEast',
  'Central America': 'regionCentralAmerica',
  Caribbean: 'regionCaribbean',
  Balkans: 'regionBalkans',
  Scandinavia: 'regionScandinavia',
  'Gulf States': 'regionGulfStates'
};

const language = t('uiLanguage');
const regionNames = language === 'en' ? null : new Intl.DisplayNames(language, { type: 'region', fallback: 'none' });
const countryOptions = Object.entries(COUNTRY_REGION_CODES).map(([country, regionCode]) => ({
  country,
  label: regionCode ? regionNames?.of(regionCode) ?? country : t('regionEastAsiaPacific')
}));

export default function Options() {
  const [settings, setSettings] = useState<TechnicalSettings>(DEFAULT_TECHNICAL_SETTINGS);
  const [usernames, setUsernames] = useState('');
  const [blacklistedCountries, setBlacklistedCountries] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let closed = false;
    Promise.all([
      chrome.storage.sync.get(DEFAULT_TECHNICAL_SETTINGS),
      chrome.storage.local.get(['usernamesToRemove', 'blacklistedCountries'])
    ]).then(([technical, local]) => {
      if (closed) return;
      setSettings(technical as TechnicalSettings);
      setUsernames(local.usernamesToRemove ?? '');
      setBlacklistedCountries(local.blacklistedCountries ?? []);
    }).catch(() => {
      if (!closed) {
        setLoadFailed(true);
        setFeedback({ message: t('settingsLoadError'), error: true });
      }
    }).finally(() => {
      if (!closed) setLoading(false);
    });

    return () => { closed = true; };
  }, []);

  useEffect(() => {
    if (!feedback || feedback.error) return;
    const timer = setTimeout(() => setFeedback(null), 2750);
    return () => clearTimeout(timer);
  }, [feedback]);

  async function storeLocally(values: Record<string, unknown>, message: string) {
    try {
      await chrome.storage.local.set(values);
      setFeedback({ message });
    } catch {
      setFeedback({ message: t('settingsWriteError'), error: true });
    }
  }

  async function saveTechnical(next: TechnicalSettings, reset: boolean) {
    setSaving(true);
    try {
      await chrome.storage.sync.set(next);
      if (reset) setSettings(next);
      setFeedback({ message: t(reset ? 'settingsReset' : 'settingsSaved') });
    } catch {
      setFeedback({ message: t('settingsWriteError'), error: true });
    } finally {
      setSaving(false);
    }
  }

  function changeUsernames(value: string) {
    setUsernames(value);
    const normalized = value.split(/[\s,]+/).filter(Boolean).join(', ');
    void storeLocally({ usernamesToRemove: normalized }, t('usernamesSaved'));
  }

  function saveCountries(countries: string[], message: string) {
    setBlacklistedCountries(countries);
    void storeLocally({ blacklistedCountries: countries }, message);
  }

  function toggleCountry(country: string) {
    const selected = blacklistedCountries.includes(country)
      ? blacklistedCountries.filter(item => item !== country)
      : [...blacklistedCountries, country];
    saveCountries(selected, t('countriesUpdated'));
  }

  function addPreset(preset: PresetName) {
    const selected = [...new Set([...blacklistedCountries, ...PREDEFINED_SETS[preset]])];
    saveCountries(selected, t('presetSelected', t(presetLabels[preset])));
  }

  const readOnly = loading || loadFailed;
  const query = search.trim().toLocaleLowerCase(language);
  const filteredCountries = countryOptions.filter(({ country, label }) =>
    label.toLocaleLowerCase(language).includes(query) || country.toLowerCase().includes(query)
  );

  return (
    <main className="settings">
      <header className="settings-hero">
        <img className="settings-art" src="/images/followsweep-sweep.webp" alt="" width="1800" height="600" />
        <div className="settings-intro">
          <div className="settings-brand">
            <img className="brand-mark" src="/images/icon128.png" alt="" width="32" height="32" />
            <span>{t('popupHeading')}</span>
          </div>
          <h1>{t('optionsLink')}</h1>
          <p>{t('settingsIntro')}</p>
        </div>
      </header>

      <nav className="settings-nav" aria-label={t('settingsSections')}>
        <a href="#automation">{t('automationSettings')}</a>
        <a href="#accounts">{t('accountsSection')}</a>
        <a href="#locations">{t('blacklistedCountriesLabel')}</a>
      </nav>

      <section className="settings-section" id="automation">
        <div className="section-heading">
          <h2>{t('automationSettings')}</h2>
          <p>{t('settingsWarning')}</p>
        </div>
        <form onSubmit={event => { event.preventDefault(); void saveTechnical(settings, false); }}>
          <div className="technical-grid">
            {technicalSettingGroups.map(({ title, fields }) => (
              <fieldset className="settings-group" key={title} disabled={readOnly || saving}>
                <legend>{t(title)}</legend>
                {fields.map(({ key, min, max }) => (
                  <div className="technical-field" key={key}>
                    <label htmlFor={key}>{t(`${key}Label`)}</label>
                    <input
                      className="field"
                      id={key}
                      type="number"
                      min={min}
                      max={max}
                      required
                      value={Number.isFinite(settings[key]) ? settings[key] : ''}
                      onChange={event => setSettings({ ...settings, [key]: event.target.valueAsNumber })}
                      aria-describedby={`${key}-help`}
                    />
                    <small id={`${key}-help`} className="help-text">
                      {t(`${key}Help`, String(DEFAULT_TECHNICAL_SETTINGS[key]))}
                    </small>
                  </div>
                ))}
              </fieldset>
            ))}
          </div>
          <div className="settings-actions">
            <button className="button button-primary" id="save" disabled={readOnly || saving}>
              {t('saveSettings')}
            </button>
            <button
              type="button"
              className="button"
              id="reset"
              onClick={() => void saveTechnical(DEFAULT_TECHNICAL_SETTINGS, true)}
              disabled={readOnly || saving}
            >
              {t('resetSettings')}
            </button>
          </div>
        </form>
      </section>

      <section className="settings-section" id="accounts">
        <div className="section-heading">
          <h2><label htmlFor="usernamesToRemove">{t('accountsSection')}</label></h2>
          <p id="usernames-help">{t('usernamesHelp')}</p>
        </div>
        <textarea
          className="field usernames"
          id="usernamesToRemove"
          rows={3}
          placeholder={t('usernamesPlaceholder')}
          value={usernames}
          onChange={event => changeUsernames(event.target.value)}
          aria-describedby="usernames-help"
          disabled={readOnly}
        />
      </section>

      <section className="settings-section" id="locations">
        <div className="section-heading locations-heading">
          <div>
            <h2>{t('blacklistedCountriesLabel')}</h2>
            <p>{t('blacklistedCountriesHelp', String(blacklistedCountries.length), t('removeBlacklistedCountriesLabel'))}</p>
          </div>
          <button
            type="button"
            className="button"
            disabled={readOnly || !blacklistedCountries.length}
            onClick={() => saveCountries([], t('countriesCleared'))}
          >
            {t('clearAll')}
          </button>
        </div>

        <label className="search-field">
          <span>{t('countrySearch')}</span>
          <input
            className="field"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder={t('countrySearchPlaceholder')}
          />
        </label>

        <div className="region-presets">
          <p>{t('predefinedSets')}</p>
          <div>
            {(Object.keys(PREDEFINED_SETS) as PresetName[]).map(preset => (
              <button
                className="button"
                key={preset}
                type="button"
                disabled={readOnly}
                onClick={() => addPreset(preset)}
              >
                {t(presetLabels[preset])}
              </button>
            ))}
          </div>
        </div>
        {filteredCountries.length ? (
          <div className="country-list" tabIndex={0} role="group" aria-label={t('blacklistedCountriesLabel')}>
            {filteredCountries.map(({ country, label }) => (
              <label className="country" key={country}>
                <input
                  type="checkbox"
                  checked={blacklistedCountries.includes(country)}
                  onChange={() => toggleCountry(country)}
                  disabled={readOnly}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        ) : (
          <p className="country-empty" role="status">{t('countrySearchEmpty')}</p>
        )}
      </section>

      {feedback && (
        <p className={`settings-feedback notice${feedback.error ? ' notice-error' : ''}`} role={feedback.error ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}
    </main>
  );
}
