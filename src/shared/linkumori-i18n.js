/*
 * Linkumori — src/shared/linkumori-i18n.js
 * Copyright (c) 2025 Subham Mahesh
 * License-Identifier: Open-Permissive-1.0
 *
 * Licensed under the Open Permissive License, Version 1.0
 * (the "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License in the
 * license file accompanying this work.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 *
 * Next-Gen Extension & Web Internationalization Engine
 *
 * JavaScript implementation of the WebExtension i18n.getMessage
 * API. Version 3.1 (Production Ready with Date Formatting).
 *
 * Features:
 * - Promise-based initialization with bulletproof timing
 * - Dynamic language switching without page reloads
 * - Silent by default, optional debug mode
 * - Drop-in replacement for browser.i18n.getMessage
 * - Automatic error handling and graceful fallbacks
 * - 60+ languages with native names and regional variants
 * - Localized date and time formatting via messages.json
 *
 * Usage:
 * LinkumoriI18n.ready(() => {
 *     const text = translate('my_message', ['substitution']);
 *     const formattedDate = LinkumoriI18n.formatDate(
 *         new Date(), 'YYYY-MM-DD HH:mm:ss'
 *     );
 * });
 */
const LinkumoriI18n = (() => {
  const LANGUAGE_MAPPINGS = {
    ar: { name: 'Arabic', region: '', native: 'العربية' },
    am: { name: 'Amharic', region: '', native: 'አማርኛ' },
    bg: { name: 'Bulgarian', region: '', native: 'български' },
    bn: { name: 'Bengali', region: '', native: 'বাংলা' },
    ca: { name: 'Catalan', region: '', native: 'Català' },
    cs: { name: 'Czech', region: '', native: 'Čeština' },
    da: { name: 'Danish', region: '', native: 'Dansk' },
    de: { name: 'German', region: '', native: 'Deutsch' },
    el: { name: 'Greek', region: '', native: 'Ελληνικά' },
    en: { name: 'English', region: '', native: 'English' },
    en_AU: { name: 'English', region: 'Australia', native: 'English (Australia)' },
    en_GB: { name: 'English', region: 'Great Britain', native: 'English (UK)' },
    en_US: { name: 'English', region: 'USA', native: 'English (US)' },
    es: { name: 'Spanish', region: '', native: 'Español' },
    es_419: { name: 'Spanish', region: 'Latin America', native: 'Español (Latinoamérica)' },
    et: { name: 'Estonian', region: '', native: 'Eesti' },
    fa: { name: 'Persian', region: '', native: 'فارسی' },
    fi: { name: 'Finnish', region: '', native: 'Suomi' },
    fil: { name: 'Filipino', region: '', native: 'Filipino' },
    fr: { name: 'French', region: '', native: 'Français' },
    gu: { name: 'Gujarati', region: '', native: 'ગુજરાતી' },
    he: { name: 'Hebrew', region: '', native: 'עברית' },
    hi: { name: 'Hindi', region: '', native: 'हिन्दी' },
    hr: { name: 'Croatian', region: '', native: 'Hrvatski' },
    hu: { name: 'Hungarian', region: '', native: 'Magyar' },
    id: { name: 'Indonesian', region: '', native: 'Bahasa Indonesia' },
    it: { name: 'Italian', region: '', native: 'Italiano' },
    ja: { name: 'Japanese', region: '', native: '日本語' },
    kn: { name: 'Kannada', region: '', native: 'ಕನ್ನಡ' },
    ko: { name: 'Korean', region: '', native: '한국어' },
    lt: { name: 'Lithuanian', region: '', native: 'Lietuvių' },
    lv: { name: 'Latvian', region: '', native: 'Latviešu' },
    ml: { name: 'Malayalam', region: '', native: 'മലയാളം' },
    mr: { name: 'Marathi', region: '', native: 'मराठी' },
    ms: { name: 'Malay', region: '', native: 'Bahasa Melayu' },
    nl: { name: 'Dutch', region: '', native: 'Nederlands' },
    no: { name: 'Norwegian', region: '', native: 'Norsk' },
    pl: { name: 'Polish', region: '', native: 'Polski' },
    pt_BR: { name: 'Portuguese', region: 'Brazil', native: 'Português (Brasil)' },
    pt_PT: { name: 'Portuguese', region: 'Portugal', native: 'Português (Portugal)' },
    ro: { name: 'Romanian', region: '', native: 'Română' },
    ru: { name: 'Russian', region: '', native: 'Русский' },
    sk: { name: 'Slovak', region: '', native: 'Slovenčina' },
    sl: { name: 'Slovenian', region: '', native: 'Slovenščina' },
    sr: { name: 'Serbian', region: '', native: 'Српски' },
    sv: { name: 'Swedish', region: '', native: 'Svenska' },
    sw: { name: 'Swahili', region: '', native: 'Kiswahili' },
    ta: { name: 'Tamil', region: '', native: 'தமிழ்' },
    te: { name: 'Telugu', region: '', native: 'తెలుగు' },
    th: { name: 'Thai', region: '', native: 'ไทย' },
    tr: { name: 'Turkish', region: '', native: 'Türkçe' },
    uk: { name: 'Ukrainian', region: '', native: 'Українська' },
    vi: { name: 'Vietnamese', region: '', native: 'Tiếng Việt' },
    zh_CN: { name: 'Chinese', region: 'Mainland China', native: '中文 (简体)' },
    zh_TW: { name: 'Chinese', region: 'Taiwan and Mainland china', native: '中文 (繁體)' }
  };

  let currentLanguage = 'en';
  let currentMessages = {};
  let availableLanguages = [];
  let observers = [];

  let initializationState = 'pending';
  let initializationPromise = null;
  let initializationError = null;
  const readyCallbacks = [];

  let browserAPI = null;

  const detectBrowserAPI = () => {
    return new Promise((resolve, reject) => {
      let attempts = 0;
      const maxAttempts = 50;

      const checkAPI = () => {
        attempts++;

        if (typeof browser !== 'undefined' && browser.runtime) {
          browserAPI = browser;
          resolve(browser);
          return;
        }

        if (typeof chrome !== 'undefined' && chrome.runtime) {
          browserAPI = chrome;
          resolve(chrome);
          return;
        }

        if (attempts < maxAttempts) {
          setTimeout(checkAPI, 100);
        } else {
          reject(new Error('Browser extension APIs not available'));
        }
      };

      checkAPI();
    });
  };

  const init = async (options = {}) => {
    if (initializationPromise) {
      return initializationPromise;
    }

    if (initializationState === 'ready') {
      return Promise.resolve();
    }

    if (initializationState === 'failed' && !options.forceRetry) {
      return Promise.reject(initializationError);
    }

    initializationState = 'initializing';

    initializationPromise = (async () => {
      try {
        await detectBrowserAPI();

        await detectAvailableLanguages();

        const detectedLang = await getPreferredLanguage();

        await loadLanguage(detectedLang);

        await setupLanguageSelector();

        initializationState = 'ready';
        initializationError = null;

        readyCallbacks.forEach(callback => {
          try {
            callback();
          } catch (error) {
          }
        });
        readyCallbacks.length = 0;
      } catch (error) {
        initializationState = 'failed';
        initializationError = error;

        currentLanguage = 'en';
        await loadFallbackMessages();

        throw error;
      }
    })();

    return initializationPromise;
  };

  const ready = callback => {
    if (typeof callback !== 'function') {
      return new Promise(resolve => {
        ready(resolve);
      });
    }

    if (initializationState === 'ready') {
      setTimeout(callback, 0);
    } else {
      readyCallbacks.push(callback);

      if (initializationState === 'pending') {
        init().catch(error => {
        });
      }
    }
  };

  const isReady = () => {
    return initializationState === 'ready';
  };

  const detectAvailableLanguages = async () => {
    const languages = [];

    const checkLanguage = async langCode => {
      try {
        const url = browserAPI.runtime.getURL(`_locales/${langCode}/messages.json`);
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 5000);

        const response = await fetch(url, {
          signal: controller.signal
        });

        clearTimeout(timeoutId);

        if (!response.ok) {
          return false;
        }

        try {
          const text = await response.text();

          if (!text || text.trim().length === 0) {
            return false;
          }

          const json = JSON.parse(text);

          if (!json || typeof json !== 'object' || Object.keys(json).length === 0) {
            return false;
          }

          const hasValidMessage = Object.values(json).some(
            msg => msg && typeof msg === 'object' && typeof msg.message === 'string'
          );

          return hasValidMessage;
        } catch (parseError) {
          return false;
        }
      } catch (error) {
        return false;
      }
    };

    const languageCodes = Object.keys(LANGUAGE_MAPPINGS);
    const concurrency = 5;

    for (let i = 0; i < languageCodes.length; i += concurrency) {
      const batch = languageCodes.slice(i, i + concurrency);
      const results = await Promise.all(
        batch.map(async langCode => ({
          langCode,
          available: await checkLanguage(langCode)
        }))
      );

      results.forEach(({ langCode, available }) => {
        if (available) {
          languages.push(langCode);
        }
      });
    }

    if (languages.length === 0) {
      languages.push('en');
    }

    availableLanguages = languages.sort();
  };

  const getPreferredLanguage = async () => {
    try {
      let savedLang = null;
      try {
        const result = await browserAPI.storage.local.get('linkumori_language');
        savedLang = result.linkumori_language;
      } catch (storageError) {
      }

      if (savedLang && availableLanguages.includes(savedLang)) {
        return savedLang;
      }

      const browserLang = browserAPI.i18n.getUILanguage();

      const localeKey = browserLang.replace(/-/g, '_').toLowerCase();
      const exactLanguage = availableLanguages.find(lang => lang.toLowerCase() === localeKey);
      if (exactLanguage) {
        return exactLanguage;
      }

      const baseLang = localeKey.split('_')[0];
      if (availableLanguages.includes(baseLang)) {
        return baseLang;
      }

      const regionalVariants = availableLanguages.filter(lang => lang.startsWith(baseLang + '_'));
      if (regionalVariants.length > 0) {
        return regionalVariants[0];
      }

      return availableLanguages.includes('en') ? 'en' : availableLanguages[0];
    } catch (error) {
      return 'en';
    }
  };

  const loadLanguage = async langCode => {
    if (!availableLanguages.includes(langCode)) {
      langCode = 'en';
    }

    try {
      const url = browserAPI.runtime.getURL(`_locales/${langCode}/messages.json`);
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(url, {
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        throw new Error(`Failed to load ${langCode}: ${response.status}`);
      }

      const messages = await response.json();
      const baseMessages = langCode === 'en' ? null : await loadEnglishBaseMessages();
      currentMessages = baseMessages ? { ...baseMessages, ...messages } : messages;
      currentLanguage = langCode;

      try {
        await browserAPI.storage.local.set({ linkumori_language: langCode });
      } catch (storageError) {
      }

      notifyObservers();
    } catch (error) {
      if (langCode !== 'en') {
        await loadLanguage('en');
      } else {
        await loadFallbackMessages();
      }
    }
  };

  let englishBaseMessages = null;
  const loadEnglishBaseMessages = async () => {
    if (englishBaseMessages) return englishBaseMessages;
    try {
      const response = await fetch(browserAPI.runtime.getURL('_locales/en/messages.json'));
      if (!response.ok) return null;
      englishBaseMessages = await response.json();
      return englishBaseMessages;
    } catch (error) {
      return null;
    }
  };

  const loadFallbackMessages = async () => {
    currentMessages = {};
    currentLanguage = 'en';
  };

  const setupLanguageSelector = async () => {
    const selector = document.getElementById('language-selector');
    if (!selector) return;

    selector.innerHTML = '';

    for (const langCode of availableLanguages) {
      const option = document.createElement('option');
      option.value = langCode;

      const langInfo = LANGUAGE_MAPPINGS[langCode];
      let displayName = langInfo.native;

      if (langInfo.region) {
        displayName = `${langInfo.native} - ${langInfo.region}`;
      }

      option.textContent = displayName;
      option.selected = langCode === currentLanguage;

      selector.appendChild(option);
    }

    selector.addEventListener('change', async e => {
      const newLang = e.target.value;
      if (newLang && newLang !== currentLanguage) {
        await changeLanguage(newLang);
      }
    });

    selector.disabled = false;
    selector.classList.remove('language-loading');
  };

  const changeLanguage = async langCode => {
    if (!availableLanguages.includes(langCode)) {
      return;
    }

    const selector = document.getElementById('language-selector');

    try {
      if (selector) {
        selector.disabled = true;
        selector.classList.add('language-loading');
      }

      await loadLanguage(langCode);

      if (selector) {
        selector.value = langCode;
        selector.classList.remove('language-error');
        selector.classList.add('language-success');

        setTimeout(() => {
          selector.classList.remove('language-success');
        }, 2000);
      }

      showLanguageChangeStatus(langCode, 'success');
    } catch (error) {
      if (selector) {
        selector.classList.add('language-error');
        selector.value = currentLanguage;
      }

      showLanguageChangeStatus(langCode, 'error');
    } finally {
      if (selector) {
        selector.disabled = false;
        selector.classList.remove('language-loading');
      }
    }
  };

  const showLanguageChangeStatus = (langCode, type) => {
    const statusElement = document.getElementById('status-message');
    if (!statusElement) return;

    const langInfo = LANGUAGE_MAPPINGS[langCode];
    let message;

    if (type === 'success') {
      message = getMessage('status_language_changed_success', langInfo.native);
      statusElement.className = 'status-message status-success';
    } else {
      message = getMessage('status_language_change_failed', langInfo.native);
      statusElement.className = 'status-message status-error';
    }

    statusElement.textContent = message;
    statusElement.style.display = 'block';

    setTimeout(() => {
      statusElement.style.display = 'none';
    }, 3000);
  };

  const getMessage = (messageName, substitutions, options = {}) => {
    if (initializationState !== 'ready') {
      return messageName;
    }

    const messageData = currentMessages[messageName];
    if (!messageData || !messageData.message) {
      return messageName;
    }

    let message = messageData.message;

    let subsArray = [];
    if (substitutions !== undefined && substitutions !== null) {
      if (Array.isArray(substitutions)) {
        subsArray = substitutions;
      } else {
        subsArray = [substitutions];
      }
    }

    if (messageData.placeholders) {
      for (const [placeholderName, placeholderData] of Object.entries(messageData.placeholders)) {
        if (placeholderData.content) {
          let content = placeholderData.content;

          content = content.replace(/\$(\d+)/g, (match, n) => {
            const index = parseInt(n) - 1;
            return index >= 0 && index < subsArray.length ? String(subsArray[index]) : '';
          });

          const placeholderRegex = new RegExp(`\\$${placeholderName}\\$`, 'gi');
          message = message.replace(placeholderRegex, content);
        }
      }
    }

    message = message.replace(/\$(\d+)/g, (match, n) => {
      const index = parseInt(n) - 1;
      return index >= 0 && index < subsArray.length ? String(subsArray[index]) : '';
    });

    message = message.replace(/\$\$/g, '$');

    if (options.escapeLt) {
      message = message.replace(/</g, '&lt;');
    }

    return message;
  };

  const getLocalizedMonth = monthIndex => {
    const monthKey = `month_${monthIndex + 1}`;
    return getMessage(monthKey) || `Month ${monthIndex + 1}`;
  };

  const getLocalizedDay = dayIndex => {
    const dayKey = `day_${dayIndex}`;
    return getMessage(dayKey) || `Day ${dayIndex}`;
  };

  const getLocalizedNumber = digit => {
    const numberKey = `number_${digit}`;
    const localized = getMessage(numberKey);
    return localized !== numberKey ? localized : digit.toString();
  };

  const localizeNumbers = str => {
    return String(str).replace(/[0-9]/g, digit => {
      return getLocalizedNumber(digit);
    });
  };

  const intlFormatterCache = new Map();

  const getIntlLocale = () => {
    return (currentLanguage || 'en').replace('_', '-');
  };

  const getIntlFormatter = (type, options = {}) => {
    const locale = getIntlLocale();
    const cacheKey = `${type}:${locale}:${JSON.stringify(options)}`;
    if (intlFormatterCache.has(cacheKey)) {
      return intlFormatterCache.get(cacheKey);
    }

    let formatter = null;
    try {
      switch (type) {
        case 'number':
          formatter = new Intl.NumberFormat(locale, options);
          break;
        case 'date':
          formatter = new Intl.DateTimeFormat(locale, options);
          break;
        case 'relative':
          formatter = new Intl.RelativeTimeFormat(locale, options);
          break;
        default:
          formatter = null;
          break;
      }
    } catch (_) {
      formatter = null;
    }

    if (formatter) {
      intlFormatterCache.set(cacheKey, formatter);
    }
    return formatter;
  };

  const formatNumber = (value, options = {}) => {
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
      return localizeNumbers(String(value));
    }

    const formatter = getIntlFormatter('number', options);
    if (formatter) {
      return formatter.format(numericValue);
    }
    return localizeNumbers(String(numericValue));
  };

  const formatTime = (date = new Date(), options = { hour: '2-digit', minute: '2-digit' }) => {
    const targetDate = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(targetDate.getTime())) {
      return getMessage('invalid_date_label') || localizeNumbers('Invalid Date');
    }
    const formatter = getIntlFormatter('date', options);
    if (formatter) {
      return formatter.format(targetDate);
    }
    return formatDate(targetDate, 'HH:mm');
  };

  const formatDateTime = (date = new Date(), options = { dateStyle: 'medium', timeStyle: 'short' }) => {
    const targetDate = date instanceof Date ? date : new Date(date);
    if (Number.isNaN(targetDate.getTime())) {
      return getMessage('invalid_date_label') || localizeNumbers('Invalid Date');
    }
    const formatter = getIntlFormatter('date', options);
    if (formatter) {
      return formatter.format(targetDate);
    }
    return formatDate(targetDate, 'YYYY-MM-DD HH:mm:ss');
  };

  const formatDate = (date, format = 'YYYY-MM-DD HH:mm:ss') => {
    if (!(date instanceof Date)) {
      date = new Date(date);
    }

    if (isNaN(date.getTime())) {
      return getMessage('invalid_date_label') || localizeNumbers('Invalid Date');
    }

    const pad = (num, length = 2) => String(num).padStart(length, '0');

    const year = date.getFullYear();
    const month = date.getMonth();
    const day = date.getDate();
    const hours = date.getHours();
    const minutes = date.getMinutes();
    const seconds = date.getSeconds();
    const dayOfWeek = date.getDay();

    const replacements = {
      YYYY: year,
      YY: String(year).slice(-2),

      MMMM: getLocalizedMonth(month),
      MM: pad(month + 1),
      M: month + 1,

      DDDD: getLocalizedDay(dayOfWeek),
      DD: pad(day),
      D: day,

      HH: pad(hours),
      H: hours,

      hh: pad(hours === 0 ? 12 : hours > 12 ? hours - 12 : hours),
      h: hours === 0 ? 12 : hours > 12 ? hours - 12 : hours,

      mm: pad(minutes),
      m: minutes,

      ss: pad(seconds),
      s: seconds,

      A: hours >= 12 ? getMessage('time_pm') : getMessage('time_am'),
      a: hours >= 12 ? getMessage('time_pm_lower') : getMessage('time_am_lower')
    };

    let result = format;
    for (const [token, value] of Object.entries(replacements)) {
      result = result.replace(new RegExp(token, 'g'), value);
    }

    return localizeNumbers(result);
  };

  const formatTimestamp = (timestamp = null, format = 'YYYY-MM-DD HH:mm:ss') => {
    const date = timestamp ? new Date(timestamp) : new Date();
    return formatDate(date, format);
  };

  const addObserver = callback => {
    observers.push(callback);
  };

  const notifyObservers = () => {
    observers.forEach(callback => {
      try {
        callback(currentLanguage, currentMessages);
      } catch (error) {
      }
    });
  };

  const getCurrentLanguage = () => ({
    code: currentLanguage,
    info: LANGUAGE_MAPPINGS[currentLanguage],
    available: availableLanguages
  });

  const getLanguageMappings = () => {
    return { ...LANGUAGE_MAPPINGS };
  };

  const getUILanguage = () => {
    return currentLanguage;
  };

  return {
    init,
    ready,
    isReady,

    getMessage,
    translate: getMessage,

    formatDate,
    formatTimestamp,
    formatDateTime,
    formatTime,
    formatNumber,
    localizeNumbers,

    changeLanguage,
    getCurrentLanguage,
    getUILanguage,
    addObserver,

    getLanguageMappings
  };
})();

(function () {
  let autoInitAttempts = 0;
  const maxAutoInitAttempts = 100;

  function attemptAutoInit() {
    autoInitAttempts++;

    if (document.readyState === 'loading') {
      if (autoInitAttempts < maxAutoInitAttempts) {
        setTimeout(attemptAutoInit, 100);
      }
      return;
    }

    LinkumoriI18n.init().catch(error => {
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attemptAutoInit);
  } else {
    attemptAutoInit();
  }
})();

if (typeof window !== 'undefined') {
  window.LinkumoriI18n = LinkumoriI18n;

  if (typeof translate === 'undefined') {
    window.translate = function (messageName, substitutions, options) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.getMessage(messageName, substitutions, options);
      } else {
        return messageName;
      }
    };

    window.translateAsync = async function (messageName, substitutions, options) {
      await LinkumoriI18n.ready();
      return LinkumoriI18n.getMessage(messageName, substitutions, options);
    };

    window.formatDate = function (date, format) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.formatDate(date, format);
      } else {
        return new Date(date).toLocaleString();
      }
    };

    window.formatTimestamp = function (timestamp, format) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.formatTimestamp(timestamp, format);
      } else {
        return new Date(timestamp || Date.now()).toLocaleString();
      }
    };

    window.localizeNumbers = function (str) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.localizeNumbers(str);
      } else {
        return str;
      }
    };

    window.formatNumber = function (value, options) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.formatNumber(value, options);
      }
      return String(value);
    };

    window.formatTime = function (date, options) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.formatTime(date, options);
      }
      return new Date(date || Date.now()).toLocaleTimeString();
    };

    window.formatDateTime = function (date, options) {
      if (LinkumoriI18n.isReady()) {
        return LinkumoriI18n.formatDateTime(date, options);
      }
      return new Date(date || Date.now()).toLocaleString();
    };
  }
}
