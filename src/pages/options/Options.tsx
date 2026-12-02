import React, { useState, useEffect } from 'react';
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
  const [usernamesToRemove, setUsernamesToRemove] = useState<string>('');
  const [blacklistedCountries, setBlacklistedCountries] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [statusType, setStatusType] = useState<'success' | 'error' | ''>('');

  useEffect(() => {
    loadSettings();
    loadUsernames();
    loadBlacklistedCountries();
  }, []);

  const loadSettings = () => {
    chrome.storage.sync.get(DEFAULT_TECHNICAL_SETTINGS, (items) => {
      setSettings(items as TechnicalSettings);
    });
  };

  const loadUsernames = () => {
    chrome.storage.local.get(['usernamesToRemove'], (result) => {
      if (result.usernamesToRemove) {
        setUsernamesToRemove(result.usernamesToRemove);
      }
    });
  };

  const loadBlacklistedCountries = () => {
    chrome.storage.local.get(['blacklistedCountries'], (result) => {
      if (result.blacklistedCountries) {
        setBlacklistedCountries(result.blacklistedCountries);
      }
    });
  };

  const saveSettings = () => {
    chrome.storage.sync.set(settings, () => {
      showMessage(t('settingsSaved'), 'success');
    });
  };

  const resetSettings = () => {
    chrome.storage.sync.set(DEFAULT_TECHNICAL_SETTINGS, () => {
      setSettings(DEFAULT_TECHNICAL_SETTINGS);
      showMessage(t('settingsReset'), 'success');
    });
  };

  const handleUsernamesChange = (value: string) => {
    setUsernamesToRemove(value);
    
    const usernames = value.split(/[\s,]+/)
      .map(u => u.trim())
      .filter(u => u)
      .join(', ');
    
    chrome.storage.local.set({
      usernamesToRemove: usernames
    }, () => {
      showMessage(t('usernamesSaved'), 'success');
    });
  };

  const showMessage = (message: string, type: 'success' | 'error') => {
    setStatusMessage(message);
    setStatusType(type);
    setTimeout(() => {
      setStatusMessage('');
      setStatusType('');
    }, 3000);
  };

  const handleSettingChange = (key: keyof TechnicalSettings, value: number) => {
    setSettings(prev => ({ ...prev, [key]: value }));
  };

  const saveBlacklistedCountries = (countries: string[], message: string) => {
    setBlacklistedCountries(countries);
    chrome.storage.local.set({ blacklistedCountries: countries }, () => {
      showMessage(message, 'success');
    });
  };

  const handleCountryToggle = (country: string) => {
    const countries = blacklistedCountries.includes(country)
      ? blacklistedCountries.filter(selected => selected !== country)
      : [...blacklistedCountries, country];
    saveBlacklistedCountries(countries, t('countriesUpdated'));
  };

  const handlePredefinedSetSelect = (setName: PresetName) => {
    const countries = [...new Set([...blacklistedCountries, ...PREDEFINED_SETS[setName]])];
    saveBlacklistedCountries(countries, t('presetSelected', t(presetLabels[setName])));
  };

  return (
    <div className="container">
      <h1>{t('optionsTitle')}</h1>
      <p className="warning">
        {t('settingsWarning')}
      </p>

      {technicalSettingGroups.map(({ title, fields }) => (
        <div className="settings-group" key={title}>
          <h2>{t(title)}</h2>
          {fields.map(({ key, min, max }) => (
            <div className="setting" key={key}>
              <label htmlFor={key}>{t(`${key}Label`)}</label>
              <input
                type="number"
                id={key}
                min={min}
                max={max}
                value={settings[key]}
                onChange={(e) => handleSettingChange(key, parseInt(e.target.value))}
              />
              <span className="help-text">{t(`${key}Help`, String(DEFAULT_TECHNICAL_SETTINGS[key]))}</span>
            </div>
          ))}
        </div>
      ))}

      <div className="form-group">
        <label htmlFor="usernamesToRemove">{t('usernamesLabel')}</label>
        <textarea
          id="usernamesToRemove"
          rows={4}
          placeholder={t('usernamesPlaceholder')}
          value={usernamesToRemove}
          onChange={(e) => handleUsernamesChange(e.target.value)}
        />
        <small className="help-text">
          {t('usernamesHelp')}
        </small>
      </div>

      <div className="form-group">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
          <label htmlFor="blacklistedCountries">{t('blacklistedCountriesLabel')}</label>
          <div style={{ display: 'flex', gap: '10px' }}>
            <button
              type="button"
              onClick={() => saveBlacklistedCountries([], t('countriesCleared'))}
              style={{ padding: '5px 10px', fontSize: '0.9em', background: '#E76F51' }}
            >
              {t('clearAll')}
            </button>
          </div>
        </div>
        
        <div style={{ marginBottom: '15px' }}>
          <label style={{ display: 'block', marginBottom: '8px', fontWeight: 'bold' }}>{t('predefinedSets')}</label>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {(Object.keys(PREDEFINED_SETS) as PresetName[]).map(setName => (
              <button
                key={setName}
                type="button"
                onClick={() => handlePredefinedSetSelect(setName)}
                style={{
                  padding: '6px 12px',
                  fontSize: '0.85em',
                  background: '#2A9D8F',
                  color: 'white',
                  border: 'none',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                {t(presetLabels[setName])}
              </button>
            ))}
          </div>
          <small className="help-text" style={{ display: 'block', marginTop: '8px' }}>
            {t('predefinedSetsHelp')}
          </small>
        </div>

        <div style={{
          maxHeight: '400px',
          overflowY: 'auto',
          border: '1px solid #2A9D8F',
          borderRadius: '4px',
          padding: '10px',
          background: '#264653'
        }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '8px' }}>
            {countryOptions.map(({ country, label }) => (
              <label
                key={country}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  cursor: 'pointer',
                  padding: '4px',
                  borderRadius: '4px',
                  background: blacklistedCountries.includes(country) ? '#2A9D8F33' : 'transparent'
                }}
              >
                <input
                  type="checkbox"
                  checked={blacklistedCountries.includes(country)}
                  onChange={() => handleCountryToggle(country)}
                  style={{ cursor: 'pointer' }}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>
        <small className="help-text" style={{ display: 'block', marginTop: '8px' }}>
          {t('blacklistedCountriesHelp', String(blacklistedCountries.length), t('removeBlacklistedCountriesLabel'))}
        </small>
      </div>

      <div className="button-container">
        <button id="save" onClick={saveSettings}>{t('saveSettings')}</button>
        <button id="reset" onClick={resetSettings}>{t('resetSettings')}</button>
      </div>

      {statusMessage && (
        <div id="status" className={statusType}>
          {statusMessage}
        </div>
      )}
    </div>
  );
}
