/*
 * Linkumori — src/pages/linkumori_report.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * Report page (ui/html/report.html): gathers the details of a problem with a
 * cleaned link into an issue report.
 */

function $(selector) {
  return document.querySelector(selector);
}

function getReportI18n() {
  return typeof globalThis !== 'undefined' && globalThis.LinkumoriI18n ? globalThis.LinkumoriI18n : null;
}

async function waitForReportI18n() {
  const i18n = getReportI18n();
  if (!i18n || typeof i18n.ready !== 'function') {
    return null;
  }

  try {
    await i18n.ready();
    return i18n;
  } catch (error) {
    return null;
  }
}

function t(key, substitutions, fallback = '') {
  const i18n = getReportI18n();
  if (i18n && typeof i18n.getMessage === 'function' && (!i18n.isReady || i18n.isReady())) {
    const value = i18n.getMessage(key, substitutions);
    if (value && value !== key) {
      return value;
    }
  }

  try {
    if (typeof browser !== 'undefined' && browser.i18n) {
      const value = browser.i18n.getMessage(key, substitutions);
      if (value) {
        return value;
      }
    }
  } catch (error) {}

  return fallback || key;
}

function tHtml(key, substitutions, fallback = '') {
  return t(key, substitutions, fallback);
}

function createElement(tag, attributes = {}, textContent = '') {
  const element = document.createElement(tag);

  for (const [key, value] of Object.entries(attributes)) {
    element.setAttribute(key, value);
  }

  if (textContent) {
    element.textContent = textContent;
  }

  return element;
}

const CONFIG_SECTION_DEFINITIONS = [
  {
    id: 'extension',
    labelKey: 'report_share_extension_info'
  },
  {
    id: 'settings',
    labelKey: 'report_share_settings_info'
  },
  {
    id: 'whitelist',
    labelKey: 'report_share_whitelist_info'
  },
  {
    id: 'customRules',
    labelKey: 'report_share_custom_rules_info'
  },
  {
    id: 'disabledRules',
    labelKey: 'report_share_disabled_rules_info'
  }
];

const DEFAULT_CONFIG_SECTION_SELECTION = CONFIG_SECTION_DEFINITIONS.reduce((selection, section) => {
  selection[section.id] = true;
  return selection;
}, {});

let reportConfigSections = null;

function getConfigSectionLabel(sectionId) {
  const definition = CONFIG_SECTION_DEFINITIONS.find(section => section.id === sectionId);
  return definition ? t(definition.labelKey) : sectionId;
}

function getConfigShareSelection() {
  return CONFIG_SECTION_DEFINITIONS.reduce((selection, section) => {
    const input = document.querySelector(`[data-config-section="${section.id}"]`);
    selection[section.id] = input ? input.checked : DEFAULT_CONFIG_SECTION_SELECTION[section.id];
    return selection;
  }, {});
}

function filterConfigSections(configSections, selection = DEFAULT_CONFIG_SECTION_SELECTION) {
  return Object.entries(configSections).reduce((selected, [sectionId, value]) => {
    if (selection[sectionId]) {
      selected[getConfigSectionLabel(sectionId)] = value;
    }

    return selected;
  }, {});
}

function renderConfigData(configSections, selection = DEFAULT_CONFIG_SECTION_SELECTION) {
  const selectedConfig = filterConfigSections(configSections, selection);

  if (Object.keys(selectedConfig).length === 0) {
    return t('report_no_config_shared');
  }

  return renderData(selectedConfig);
}

function updateConfigPreview() {
  if (!reportConfigSections) {
    return;
  }

  const configData = $('#config-data');
  if (configData) {
    configData.textContent = renderConfigData(reportConfigSections, getConfigShareSelection());
  }
}

const reportedPage = (function () {
  const url = new URL(window.location.href);
  try {
    const pageURL = url.searchParams.get('url');
    if (pageURL === null) {
      return null;
    }

    const parsedURL = new URL(pageURL);
    parsedURL.username = '';
    parsedURL.password = '';
    parsedURL.hash = '';

    const originalUrl = parsedURL.href;

    const baseUrl = new URL(parsedURL.href);
    baseUrl.pathname = '/';
    baseUrl.search = '';

    return {
      hostname: parsedURL.hostname.replace(/^(m|mobile|www)\./, ''),
      cleanedUrl: url.searchParams.get('cleanedUrl'),
      originalUrl: pageURL,
      baseUrl: baseUrl.href,
      affectedUrl: url.searchParams.get('affectedUrl') || '',
      affectedRule: url.searchParams.get('affectedRule') || '',
      affectedProvider: url.searchParams.get('affectedProvider') || '',
      troubleshooterContext: (url.searchParams.get('troubleshooterContext') || '').slice(0, 1500)
    };
  } catch (error) {
    console.error('Error processing URL parameters:', error);
    const errorMsg = createElement(
      'p',
      { class: 'error' },
      t('report_error_processing_url', [error.message], 'Error processing URL: ' + error.message)
    );
    document.querySelector('section').prepend(errorMsg);
  }
  return null;
})();

function populateUrlDropdown() {
  const urlSelect = $('#url-select');

  urlSelect.innerHTML = '';

  if (reportedPage) {
    const originalOption = createElement('option');
    originalOption.value = 'original';
    originalOption.textContent = reportedPage.originalUrl;
    urlSelect.appendChild(originalOption);

    const domainOption = createElement('option');
    domainOption.value = 'domain';
    domainOption.textContent = reportedPage.baseUrl;
    urlSelect.appendChild(domainOption);
  }

  const customOption = createElement('option');
  customOption.value = 'custom';
  customOption.textContent = t('enter_custom_url', undefined, 'Enter custom URL');
  urlSelect.appendChild(customOption);
}

function getIssueType() {
  return $('#issue-type-select').value;
}

function handleUrlDropdownChange() {
  const urlSelect = $('#url-select');
  const customUrlContainer = $('#custom-url-container');

  if (urlSelect.value === 'custom') {
    customUrlContainer.style.display = 'block';
    $('#custom-url-input').focus();
  } else {
    customUrlContainer.style.display = 'none';
  }
}

function getSelectedUrl() {
  const urlSelect = $('#url-select');

  if (!reportedPage) {
    return $('#custom-url-input').value.trim();
  }

  switch (urlSelect.value) {
    case 'original':
      return reportedPage.originalUrl;
    case 'domain':
      return reportedPage.baseUrl;
    case 'custom':
      return $('#custom-url-input').value.trim();
    default:
      return reportedPage.originalUrl;
  }
}

function updateURLSelectVisibility() {
  const issueType = getIssueType();
  const urlRelatedTypes = ['tracking-not-removed', 'url-broken', 'false-positive'];

  const nonUrlTypes = ['performance', 'ui-issue', 'feature-request', 'rule-suggestion'];

  const urlContainer = document.querySelector('.url-input-container');
  const nsfwContainer = document.querySelector('.nsfw-container');

  if (urlRelatedTypes.includes(issueType)) {
    urlContainer.style.display = 'block';
    nsfwContainer.style.display = 'block';
  } else if (nonUrlTypes.includes(issueType)) {
    urlContainer.style.display = 'none';
    nsfwContainer.style.display = 'none';
    if (document.getElementById('is-nsfw')) {
      document.getElementById('is-nsfw').checked = false;
    }
  }
}

function renderData(data, depth = 0) {
  const indent = ' '.repeat(depth * 2);

  if (Array.isArray(data)) {
    if (data.length === 0) return `${indent}[]`;

    const out = [];
    for (let i = 0; i < data.length; i++) {
      out.push(`${indent}- ${renderData(data[i], depth + 1).trim()}`);
    }
    return out.join('\n');
  }

  if (typeof data !== 'object' || data === null) {
    return `${indent}${data}`;
  }

  if (Object.keys(data).length === 0) return `${indent}{}`;

  const out = [];
  for (const [name, value] of Object.entries(data)) {
    if (typeof value === 'object' && value !== null) {
      out.push(`${indent}${name}:`);
      out.push(renderData(value, depth + 1));
      continue;
    }
    out.push(`${indent}${name}: ${value}`);
  }

  return out.join('\n');
}

async function getConfigDataSections() {
  try {
    if (typeof browser === 'undefined' || !browser.runtime) {
      return {
        extension: {
          error: t('report_browser_api_unavailable')
        }
      };
    }

    const manifest = browser.runtime.getManifest();

    const storage = await browser.storage.local.get([
      'cleaningEnabled',
      'loggingEnabled',
      'badgeEnabled',
      'statisticsEnabled',
      'historyApiProtection',
      'updateHyperlinkAuditing',
      'updateBadgeOnOff',
      'PreventGoogleandyandexscript',
      'remoteRulesEnabled',
      'builtInRulesEnabled',
      'overloadModeEnabled',
      'overloadModeStrategy',
      'overloadModeStripRuleOrder',
      'unboundedCyclesEnabled',
      'rulesLoadState',
      'hashValidationStatus',
      'userWhitelist',
      'custom_rules',
      'disabledExceptionRules',
      'disabledRules',
      'disabledProviders'
    ]);

    return {
      extension: {
        name: manifest.name,
        version: manifest.version,
        browser: getBrowserInfo()
      },
      settings: {
        enabled: storage.cleaningEnabled !== false,
        loggingEnabled: storage.loggingEnabled === true,
        badgeEnabled: storage.badgeEnabled !== false,
        statisticsEnabled: storage.statisticsEnabled !== false,
        historyApiProtection: storage.historyApiProtection !== false,
        hyperlinkAuditingProtection: storage.updateHyperlinkAuditing !== false,
        badgeUpdates: storage.updateBadgeOnOff !== false,
        searchRewriteProtection: storage.PreventGoogleandyandexscript !== false,
        remoteRulesEnabled: storage.remoteRulesEnabled === true,
        builtInRulesEnabled: storage.builtInRulesEnabled !== false,
        overloadModeEnabled: storage.overloadModeEnabled === true,
        overloadModeStrategy: storage.overloadModeStrategy || 'patch-and-merge',
        overloadModeStripRuleOrder: storage.overloadModeStripRuleOrder === true,
        unboundedCyclesEnabled: storage.unboundedCyclesEnabled === true,
        rulesLoadState: storage.rulesLoadState || 'unknown',
        hashValidationStatus: storage.hashValidationStatus || 'unknown'
      },
      whitelist: {
        whitelistedDomains: storage.userWhitelist || []
      },
      customRules: {
        customRules: storage.custom_rules || {}
      },
      disabledRules: {
        disabledExceptionRules: storage.disabledExceptionRules || [],
        disabledRules: storage.disabledRules || {},
        disabledProviders: storage.disabledProviders || {}
      }
    };
  } catch (error) {
    console.error('Error getting configuration data:', error);
    return {
      extension: {
        error: t('report_config_error') + error.message
      }
    };
  }
}

async function openURL(url) {
  let target;
  try {
    target = new URL(url);
    if (target.protocol !== 'https:' || target.hostname !== 'github.com') {
      throw new Error('Only HTTPS GitHub destinations can be opened from this page');
    }
  } catch (error) {
    console.error('Refusing to open an invalid report destination:', error);
    return false;
  }

  try {
    await browser.tabs.create({ url: target.href });
    return true;
  } catch (error) {
    console.error('Could not open the GitHub report in a new tab:', error);
    window.open(target.href, '_blank', 'noopener,noreferrer');
    return false;
  }
}

function getBrowserInfo() {
  const ua = navigator.userAgent;
  let browser = '';
  let version = '';
  let variant = '';

  if (/edg/i.test(ua)) {
    browser = 'Edge';
    version = ua.match(/edg\/([\d.]+)/i)?.[1] || '';
    variant = 'Chromium';
  }
  else if (navigator.brave?.isBrave?.()) {
    browser = 'Brave';
    version = ua.match(/browser\/([\d.]+)/i)?.[1] || '';
    variant = 'Chromium';
  }
  else if (/opr|opera/i.test(ua)) {
    browser = 'Opera';
    version = ua.match(/(opr|opera)\/([\d.]+)/i)?.[2] || '';
    variant = 'Chromium';
  }
  else if (/vivaldi/i.test(ua)) {
    browser = 'Vivaldi';
    version = ua.match(/vivaldi\/([\d.]+)/i)?.[1] || '';
    variant = 'Chromium';
  }
  else if (/browser|chromium|crios/i.test(ua)) {
    browser = /chromium/i.test(ua) ? 'Chromium' : 'browser';
    version = ua.match(/(browser|chromium|crios)\/([\d.]+)/i)?.[2] || '';
    if (/chromium/i.test(ua) && !navigator.googlebot) {
      variant = 'Ungoogled';
    }
  }
  else if (/firefox|fxios/i.test(ua)) {
    browser = 'Firefox';
    version = ua.match(/(firefox|fxios)\/([\d.]+)/i)?.[2] || '';
    if (/librewolf/i.test(ua)) {
      variant = 'LibreWolf';
    } else if (/waterfox/i.test(ua)) {
      variant = 'Waterfox';
    } else if (/palemoon/i.test(ua)) {
      variant = 'Pale Moon';
    }
  }
  else if (/safari/i.test(ua) && !/browser|chromium|crios/i.test(ua)) {
    browser = 'Safari';
    version = ua.match(/version\/([\d.]+)/i)?.[1] || '';
    if (/webkit/i.test(ua)) {
      variant = 'WebKit';
    }
  }
  else {
    browser = 'Unknown';
  }

  let browserString = browser;
  if (version) browserString += ` ${version}`;
  if (variant) browserString += ` (${variant})`;

  return browserString;
}

function getHostnameFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^(m\.|mobile\.|www\.)/, '');
  } catch (e) {
    console.error('Error parsing URL:', e);
    return 'unknown-domain';
  }
}

function safeDecodeUrl(url) {
  try {
    const parsedUrl = new URL(url);

    let decodedUrl = `${parsedUrl.protocol}//${parsedUrl.host}`;

    try {
      decodedUrl += decodeURIComponent(parsedUrl.pathname);
    } catch (e) {
      decodedUrl += parsedUrl.pathname;
    }

    if (parsedUrl.search) {
      const searchParams = [];
      for (const [key, value] of parsedUrl.searchParams) {
        try {
          const decodedKey = decodeURIComponent(key);
          const decodedValue = decodeURIComponent(value);
          searchParams.push(`${decodedKey}=${decodedValue}`);
        } catch (e) {
          searchParams.push(`${key}=${value}`);
        }
      }

      if (searchParams.length > 0) {
        decodedUrl += '?' + searchParams.join('&');
      }
    }

    if (parsedUrl.hash) {
      try {
        decodedUrl += decodeURIComponent(parsedUrl.hash);
      } catch (e) {
        decodedUrl += parsedUrl.hash;
      }
    }

    return decodedUrl;
  } catch (error) {
    console.warn('Error decoding URL:', error);
    try {
      return decodeURIComponent(url);
    } catch (fallbackError) {
      console.warn('Fallback decoding also failed:', fallbackError);
      return url;
    }
  }
}

function showUrlPreview(url, purpose = 'github') {
  return new Promise(resolve => {
    let settled = false;
    const previouslyFocused = document.activeElement;
    const backgroundElements = Array.from(document.body.children);
    const previousInertStates = new Map(backgroundElements.map(element => [element, element.inert === true]));
    const finish = result => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', handleKeydown);
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      for (const [element, wasInert] of previousInertStates) element.inert = wasInert;
      if (previouslyFocused && previouslyFocused.isConnected && typeof previouslyFocused.focus === 'function') {
        previouslyFocused.focus();
      }
      resolve(result);
    };

    const overlay = createElement('div', {
      class: 'url-preview-modal',
      style: `
                position: fixed;
                top: 0;
                left: 0;
                width: 100%;
                height: 100%;
                background: rgba(0, 0, 0, 0.7);
                z-index: 10000;
                display: flex;
                align-items: center;
                justify-content: center;
                padding: 20px;
                box-sizing: border-box;
            `
    });

    const modal = createElement('div', {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': 'url-preview-title',
      'aria-describedby': 'url-preview-warning',
      tabindex: '-1',
      style: `
                background: var(--bg-secondary);
                border-radius: 8px;
                padding: 24px;
                max-width: 700px;
                width: 100%;
                max-height: 85vh;
                overflow-y: auto;
                box-shadow: 0 10px 25px var(--shadow-color);
                color: var(--text-secondary);
                border: 1px solid var(--border-color);
            `
    });

    const header = createElement('h3', {
      id: 'url-preview-title',
      style: 'margin-top: 0; margin-bottom: 16px; color: var(--text-secondary); font-size: 18px;'
    });

    const warning = createElement('p', {
      id: 'url-preview-warning',
      style: 'margin-bottom: 16px; font-size: 14px; line-height: 1.5; color: var(--text-secondary);'
    });

    const privacyNotice = createElement('div', {
      class: 'url-preview-privacy-notice'
    });
    const privacyNoticeTitle = createElement('h4');
    const privacyNoticeList = createElement('ul');
    const privacyNoticeItems = [
      t(
        'url_preview_privacy_notice_local_only',
        undefined,
        'Linkumori creates this URL locally in your browser. Linkumori does not directly transfer data from you or your browser to GitHub or to any other server while creating this URL.'
      ),
      t(
        'url_preview_privacy_notice_browser_navigation',
        undefined,
        'If you choose "Open GitHub", you are choosing to let your browser open the displayed URL. That browser navigation may send the URL and its query parameters to GitHub.'
      ),
      purpose === 'search'
        ? t(
            'url_preview_privacy_notice_search_contents',
            undefined,
            'For issue search, the URL may include the selected hostname, domain, issue type, and NSFW search term if selected.'
          )
        : t(
            'url_preview_privacy_notice_issue_contents',
            undefined,
            'For issue creation, the URL may include the issue type, selected issue URL, cleaned URL, NSFW marker, comments, and selected configuration sections.'
          ),
      t(
        'url_preview_privacy_notice_no_endorsement',
        undefined,
        'Linkumori does not endorse GitHub. Linkumori does not know, verify, or guarantee whether GitHub complies with your local privacy, data protection, or other applicable laws.'
      ),
      t(
        'url_preview_privacy_notice_review',
        undefined,
        'Review the full URL before continuing. Cancel if you do not want your browser to open GitHub.'
      )
    ];

    const urlSection = createElement('div', {
      style: 'margin-bottom: 16px;'
    });

    const encodedUrlLabel = createElement('div', {
      id: 'url-preview-encoded-label',
      style: 'display: block; margin-bottom: 8px; font-weight: 500; color: var(--text-secondary);'
    });

    const encodedUrlDisplay = createElement('div', {
      id: 'url-preview-encoded-url',
      role: 'textbox',
      'aria-readonly': 'true',
      'aria-labelledby': 'url-preview-encoded-label',
      tabindex: '0',
      style: `
                background: var(--bg-primary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                padding: 12px;
                font-family: monospace;
                font-size: 11px;
                word-break: break-all;
                max-height: 200px;
                overflow-y: auto;
                user-select: all;
                cursor: text;
                color: var(--text-secondary);
                white-space: pre-wrap;
                margin-bottom: 16px;
            `
    });

    encodedUrlDisplay.textContent = url;

    const showDecodedSection = createElement('details', {
      style: 'margin-bottom: 16px;'
    });

    const decodedSummary = createElement('summary', {
      id: 'url-preview-decoded-label',
      style: 'cursor: pointer; color: var(--text-muted); font-size: 12px; margin-bottom: 8px;'
    });

    const decodedUrlDisplay = createElement('div', {
      role: 'textbox',
      'aria-readonly': 'true',
      'aria-labelledby': 'url-preview-decoded-label',
      tabindex: '0',
      style: `
                background: var(--bg-primary);
                border: 1px solid var(--border-color);
                border-radius: 4px;
                padding: 12px;
                font-family: monospace;
                font-size: 10px;
                word-break: break-all;
                max-height: 120px;
                overflow-y: auto;
                user-select: all;
                cursor: text;
                color: var(--text-muted);
                white-space: pre-wrap;
                margin-top: 8px;
            `
    });

    const decodedUrl = safeDecodeUrl(url);
    decodedUrlDisplay.textContent = decodedUrl;

    const securityNotice = createElement('div', {
      style: `
                background: rgba(59, 130, 246, 0.1);
                border: 1px solid var(--button-primary);
                border-radius: 4px;
                padding: 12px;
                margin-bottom: 16px;
                font-size: 13px;
                color: var(--text-secondary);
                display: flex;
                align-items: flex-start;
                gap: 8px;
            `
    });

    const securityIcon = createElement(
      'span',
      {
        'aria-hidden': 'true',
        style: 'flex-shrink: 0;'
      },
      '🔒'
    );

    const securityText = createElement('span');

    securityNotice.appendChild(securityIcon);
    securityNotice.appendChild(securityText);

    const buttonContainer = createElement('div', {
      style: 'display: flex; gap: 12px; justify-content: flex-end; flex-wrap: wrap;'
    });

    const copyButton = createElement('button', {
      type: 'button',
      style: `
                padding: 8px 16px;
                background: var(--bg-tertiary);
                color: var(--text-primary);
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 13px;
                font-family: "Liberation Serif";
                transition: all 0.2s ease;
            `
    });

    const cancelButton = createElement('button', {
      type: 'button',
      style: `
                padding: 8px 16px;
                background: var(--button-danger);
                color: var(--text-primary);
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 13px;
                font-family: "Liberation Serif";
                transition: all 0.2s ease;
            `
    });

    const proceedButton = createElement('button', {
      type: 'button',
      style: `
                padding: 8px 16px;
                background: var(--button-primary);
                color: var(--text-primary);
                border: none;
                border-radius: 4px;
                cursor: pointer;
                font-size: 13px;
                font-family: "Liberation Serif";
                transition: all 0.2s ease;
                font-weight: 500;
            `
    });

    header.textContent = t('url_preview_title', undefined, 'URL Preview');
    warning.textContent = t(
      'url_preview_warning',
      undefined,
      'Please review the URL that will be opened. This URL contains the information you entered and will redirect you to GitHub.'
    );
    privacyNoticeTitle.textContent = t('url_preview_privacy_notice_title', undefined, 'Privacy policy notice');
    privacyNoticeItems.forEach(item => {
      const li = createElement('li');
      li.textContent = item;
      privacyNoticeList.appendChild(li);
    });
    privacyNotice.appendChild(privacyNoticeTitle);
    privacyNotice.appendChild(privacyNoticeList);
    encodedUrlLabel.textContent = t(
      'url_preview_encoded_url',
      undefined,
      'URL to be opened (technical format):'
    );
    decodedSummary.textContent = t('url_preview_show_decoded', undefined, 'Show readable format (decoded URL)');
    copyButton.textContent = t('url_preview_copy', undefined, 'Copy URL');
    cancelButton.textContent = t('button_cancel', undefined, 'Cancel');
    proceedButton.textContent = t('url_preview_proceed_button', undefined, 'Open GitHub');
    const span = createElement('span');
    globalThis.LinkumoriPageUtils.setHTML(
      span,
      tHtml(
        'url_preview_security_notice',
        undefined,
        'This URL will redirect you to GitHub. Your data will be subject to GitHub privacy policy once redirected.'
      )
    );
    securityText.appendChild(span);

    const addHoverEffect = button => {
      button.addEventListener('mouseenter', () => {
        button.style.transform = 'translateY(-1px)';
      });
      button.addEventListener('mouseleave', () => {
        button.style.transform = 'translateY(0)';
      });
    };

    [copyButton, cancelButton, proceedButton].forEach(addHoverEffect);

    copyButton.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(url);
        const originalText = copyButton.textContent;
        copyButton.textContent = t('url_preview_copied', undefined, 'Copied!');
        setTimeout(() => {
          copyButton.textContent = originalText;
        }, 2000);
      } catch (err) {
        console.error('Failed to copy URL:', err);
        encodedUrlDisplay.focus();
        const selection = window.getSelection();
        const range = document.createRange();
        range.selectNodeContents(encodedUrlDisplay);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });

    cancelButton.addEventListener('click', () => {
      finish(false);
    });

    proceedButton.addEventListener('click', () => {
      finish(true);
    });

    const handleKeydown = event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(false);
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        modal.querySelectorAll(
          'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex="0"]'
        )
      ).filter(element => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
      if (focusable.length === 0) {
        event.preventDefault();
        modal.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeydown);

    overlay.addEventListener('click', e => {
      if (e.target === overlay) {
        finish(false);
      }
    });

    showDecodedSection.appendChild(decodedSummary);
    showDecodedSection.appendChild(decodedUrlDisplay);

    urlSection.appendChild(encodedUrlLabel);
    urlSection.appendChild(encodedUrlDisplay);
    urlSection.appendChild(showDecodedSection);

    buttonContainer.appendChild(copyButton);
    buttonContainer.appendChild(cancelButton);
    buttonContainer.appendChild(proceedButton);

    modal.appendChild(header);
    modal.appendChild(warning);
    modal.appendChild(privacyNotice);
    modal.appendChild(urlSection);
    modal.appendChild(securityNotice);
    modal.appendChild(buttonContainer);

    overlay.appendChild(modal);
    document.body.appendChild(overlay);
    backgroundElements.forEach(element => {
      element.inert = true;
    });

    cancelButton.focus();
  });
}

async function reportIssue() {
  const consentCheckbox = $('#consent-checkbox');
  if (!consentCheckbox?.checked) {
    alert(t('consent_required', undefined, 'Please check the consent checkbox to proceed.'));
    return;
  }

  const issueType = getIssueType();
  if (issueType === '[unknown]') {
    alert(t('issue_type_required', undefined, 'Please select an issue type.'));
    return;
  }

  try {
    const githubURL = new URL('https://github.com/Linkumori/linkumori-firefox/issues/new');
    githubURL.searchParams.set('template', 'Issue.yaml');

    const urlRelatedTypes = ['tracking-not-removed', 'url-broken', 'false-positive'];
    const isUrlRelatedIssue = urlRelatedTypes.includes(issueType);

    let finalUrl = '';
    if (isUrlRelatedIssue) {
      finalUrl = getSelectedUrl();

      if (!finalUrl) {
        alert(t('url_required', undefined, 'Please provide a URL.'));
        return;
      }

      if (!validateUrl(finalUrl)) {
        alert(t('url_invalid', undefined, 'Please enter a valid URL.'));
        return;
      }
    }

    const additionalInfo = $('#additional-info').value.trim();

    if (!reportConfigSections) {
      reportConfigSections = await getConfigDataSections();
    }
    const configData = renderConfigData(reportConfigSections, getConfigShareSelection());

    let title;

    if (isUrlRelatedIssue) {
      let hostname;
      const urlSelect = $('#url-select');

      if (urlSelect.value === 'custom') {
        const customUrl = $('#custom-url-input').value.trim();
        hostname = getHostnameFromUrl(customUrl);
      } else if (reportedPage) {
        hostname =
          urlSelect.value === 'domain'
            ? getHostnameFromUrl(reportedPage.baseUrl)
            : getHostnameFromUrl(reportedPage.originalUrl);
      } else {
        hostname = 'unknown-domain';
      }

      title = `${hostname}: ${issueType}`;
    } else {
      title = issueType
        .split('-')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');
    }

    if ($('#is-nsfw')?.checked) {
      title = `[nsfw] ${title}`;
    }

    githubURL.searchParams.set('title', title);

    let labels = [];
    let type = [];
    switch (issueType) {
      case 'tracking-not-removed':
        labels.push('Url parameter not removed');
        type.push('bug');
        break;
      case 'url-broken':
        labels.push('URL Broken');
        type.push('bug');
        break;
      case 'false-positive':
        labels.push('False Positive');
        type.push('bug');
        break;
      case 'ui-issue':
        labels.push('UI Issue');
        type.push('bug');
        break;
      case 'performance':
        labels.push('Performance');
        type.push('bug');
        break;
      case 'feature-request':
        labels.push('Feature Request');
        type.push('Feature');
        break;
      case 'rule-suggestion':
        labels.push('Rule Suggestion');
        type.push('Feature');
        break;
      default:
        labels.push('Needs triage');
        type.push('bug');
    }

    githubURL.searchParams.set('labels', labels.join(','));
    githubURL.searchParams.set('type', type.join(','));

    let descriptionText = `Issue Type: ${issueType}\n`;

    if (isUrlRelatedIssue && finalUrl) {
      descriptionText += `URL: ${finalUrl}\n`;

      if (reportedPage?.cleanedUrl) {
        descriptionText += `Cleaned URL: ${reportedPage.cleanedUrl}\n`;
      }
    }

    if ($('#is-nsfw')?.checked) {
      descriptionText += `Content Warning: This issue contains NSFW content.\n`;
    }

    if (additionalInfo) {
      descriptionText += `\nAdditional Comments:\n${additionalInfo}\n`;
    }

    descriptionText += `\nShared Configuration:\n${configData}`;

    githubURL.searchParams.set('description', descriptionText);

    const shouldProceed = await showUrlPreview(githubURL.href, 'issue');

    if (shouldProceed) {
      await openURL(githubURL.href);
    } else {
      console.log('User cancelled URL redirection');
    }
  } catch (error) {
    console.error('Error creating GitHub issue:', error);
    alert(t('error_creating_issue', undefined, 'Error creating GitHub issue: ') + error.message);
  }
}

async function findExistingIssues() {
  if (!$('#find-existing-consent-checkbox').checked) {
    alert(
      t(
        'find_existing_consent_required',
        undefined,
        'Please confirm that you understand how your data will be used by checking the consent box.'
      )
    );
    return;
  }

  const issueType = getIssueType();
  let searchQuery = [];

  let finalUrl = '';
  let hostname = '';
  const urlSelect = $('#url-select');

  if (urlSelect.value === 'custom') {
    finalUrl = $('#custom-url-input').value.trim();
    if (finalUrl && validateUrl(finalUrl)) {
      hostname = getHostnameFromUrl(finalUrl);
    }
  } else if (reportedPage) {
    finalUrl = urlSelect.value === 'domain' ? reportedPage.baseUrl : reportedPage.originalUrl;
    hostname = getHostnameFromUrl(finalUrl);
  }

  if (hostname && hostname !== 'unknown-domain') {
    searchQuery.push(hostname);

    const domainParts = hostname.split('.');
    if (domainParts.length > 2) {
      const mainDomain = domainParts.slice(-2).join('.');
      if (mainDomain !== hostname) {
        searchQuery.push(mainDomain);
      }
    }
  }

  if (issueType && issueType !== '[unknown]') {
    searchQuery.push(issueType);
  }

  if ($('#is-nsfw')?.checked) {
    searchQuery.push('nsfw');
  }

  try {
    const url = new URL('https://github.com/Linkumori/linkumori-firefox/issues');
    let queryString = 'is:issue';

    if (searchQuery.length > 0) {
      queryString += ` "${searchQuery[0]}"`;

      const remainingTerms = searchQuery
        .slice(1)
        .filter(Boolean)
        .map(term => (term.includes('.') ? `"${term}"` : term))
        .join(' ');

      if (remainingTerms) {
        queryString += ' ' + remainingTerms;
      }
    }

    queryString += ' sort:updated-desc';
    url.searchParams.set('q', queryString);

    const shouldProceed = await showUrlPreview(url.href, 'search');

    if (shouldProceed) {
      await openURL(url.href);
    }
  } catch (error) {
    console.error('Error finding existing issues:', error);
    alert(t('error_finding_issues', undefined, 'Error finding existing issues: ') + error.message);
  }
}

function validateUrl(value) {
  try {
    const parsed = new URL(String(value || '').trim());
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

async function initReportPage() {
  try {
    reportConfigSections = await getConfigDataSections();
    updateConfigPreview();

    CONFIG_SECTION_DEFINITIONS.forEach(section => {
      const input = document.querySelector(`[data-config-section="${section.id}"]`);
      if (input) {
        input.addEventListener('change', updateConfigPreview);
      }
    });

    populateUrlDropdown();

    if (
      reportedPage?.affectedUrl ||
      reportedPage?.affectedRule ||
      reportedPage?.affectedProvider ||
      reportedPage?.troubleshooterContext
    ) {
      const contextLines = [];
      if (reportedPage.affectedUrl) contextLines.push(`Affected resource URL: ${reportedPage.affectedUrl}`);
      if (reportedPage.affectedRule) contextLines.push(`Applied rule: ${reportedPage.affectedRule}`);
      if (reportedPage.affectedProvider) contextLines.push(`Provider: ${reportedPage.affectedProvider}`);
      if (reportedPage.troubleshooterContext) contextLines.push(reportedPage.troubleshooterContext);
      const additionalInfo = $('#additional-info');
      if (additionalInfo) {
        additionalInfo.value = `${contextLines.join('\n')}\n\n`;
      }
    }

    $('#issue-type-select').addEventListener('change', updateURLSelectVisibility);

    $('#url-select').addEventListener('change', handleUrlDropdownChange);

    $('#report-issue-button').addEventListener('click', reportIssue);

    if ($('#find-existing-button')) {
      $('#find-existing-button').addEventListener('click', findExistingIssues);
    }

    updateURLSelectVisibility();
  } catch (error) {
    console.error('Error initializing report page:', error);
    const errorMsg = createElement(
      'p',
      { class: 'error' },
      t('report_error_initializing_page', [error.message], 'Error initializing page: ' + error.message)
    );
    document.querySelector('section').prepend(errorMsg);
  }
}

document.addEventListener('DOMContentLoaded', async function () {
  await waitForReportI18n();

  const i18n = getReportI18n();
  const languageCode = i18n && typeof i18n.getUILanguage === 'function' ? i18n.getUILanguage() : 'en';
  const normalizedLanguage = String(languageCode || 'en').replace('_', '-');
  const baseLanguage = normalizedLanguage.split('-')[0].toLowerCase();
  document.documentElement.lang = normalizedLanguage;
  document.documentElement.dir = ['ar', 'fa', 'he', 'ur'].includes(baseLanguage) ? 'rtl' : 'ltr';

  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.addEventListener('click', async function () {
      const theme = globalThis.LinkumoriTheme || {};
      const {
        THEME_STORAGE_KEY = 'linkumori-theme',
        LIGHT_THEME_STORAGE_KEY = 'linkumori-light-mode-theme',
        DARK_THEME_STORAGE_KEY = 'linkumori-dark-mode-theme',
        LAST_DARK_THEME_STORAGE_KEY = 'linkumori-last-dark-theme',
        DEFAULT_THEME = 'dark',
        buildThemeTogglePayload,
        normalizeTheme,
        syncBootstrapTheme
      } = theme;
      const currentTheme =
        typeof normalizeTheme === 'function'
          ? normalizeTheme(document.documentElement.getAttribute('data-theme') || DEFAULT_THEME)
          : document.documentElement.getAttribute('data-theme') || DEFAULT_THEME;

      if (typeof buildThemeTogglePayload === 'function') {
        const result = await browser.storage.local.get([
          LAST_DARK_THEME_STORAGE_KEY,
          LIGHT_THEME_STORAGE_KEY,
          DARK_THEME_STORAGE_KEY
        ]);
        const { nextTheme, payload } = buildThemeTogglePayload(currentTheme, result);
        const normalizedNextTheme = typeof normalizeTheme === 'function' ? normalizeTheme(nextTheme) : nextTheme;

        if (typeof syncBootstrapTheme === 'function') {
          syncBootstrapTheme(normalizedNextTheme);
        } else {
          document.documentElement.setAttribute('data-theme', normalizedNextTheme);
        }
        await browser.storage.local.set(payload);
      } else {
        const nextTheme = currentTheme === 'light' ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', nextTheme);
        localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
        await browser.storage.local.set({ [THEME_STORAGE_KEY]: nextTheme });
      }
    });

    browser.storage.onChanged.addListener((changes, namespace) => {
      if (namespace === 'local' && changes['linkumori-theme']) {
        const nextTheme = changes['linkumori-theme'].newValue;
        if (globalThis.LinkumoriTheme && typeof globalThis.LinkumoriTheme.syncBootstrapTheme === 'function') {
          globalThis.LinkumoriTheme.syncBootstrapTheme(nextTheme);
        } else {
          document.documentElement.setAttribute('data-theme', nextTheme);
        }
      }
    });
  }

  function translateElement(element) {
    const messageKey = element.getAttribute('data-i18n');
    if (messageKey) {
      const translated = t(messageKey);
      if (translated) {
        if (messageKey === 'consent_message' || messageKey === 'find_existing_consent_message') {
          globalThis.LinkumoriPageUtils.setHTML(element, tHtml(messageKey));
        } else {
          element.textContent = translated;
        }
      }
    }

    const placeholderKey = element.getAttribute('data-i18n-placeholder');
    if (placeholderKey) {
      element.setAttribute('placeholder', t(placeholderKey));
    }

    const titleKey = element.getAttribute('data-i18n-title');
    if (titleKey) {
      element.setAttribute('title', t(titleKey));
    }

    const ariaKey = element.getAttribute('data-i18n-aria');
    if (ariaKey) {
      element.setAttribute('aria-label', t(ariaKey));
    }
  }

  function initTranslations() {
    document
      .querySelectorAll('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria]')
      .forEach(translateElement);
    document.title = t('report_issue_title', undefined, document.title || 'Report Issue');

    const urlSelect = $('#url-select');
    if (urlSelect) {
      const customOption = urlSelect.querySelector('option[value="custom"]');
      if (customOption) {
        customOption.textContent = t('enter_custom_url', undefined, 'Enter custom URL');
      }
    }

    document.querySelectorAll('.consent-checkbox').forEach((checkbox, index) => {
      const messageKey = `consent${index + 1}`;
      const label = checkbox.nextElementSibling;
      if (label && t(messageKey)) {
        label.textContent = t(messageKey);
      }
    });
  }

  initTranslations();

  const nsfwCheckbox = document.getElementById('is-nsfw');
  if (nsfwCheckbox) {
    const checkboxWrap = nsfwCheckbox.closest('.checkbox');
    if (checkboxWrap) {
      nsfwCheckbox.addEventListener('change', function () {
        if (nsfwCheckbox.checked) {
          checkboxWrap.classList.add('checked');
        } else {
          checkboxWrap.classList.remove('checked');
        }
      });
    }
  }

  initReportPage();
});
