/*
 * Linkumori — src/pages/linkumori_popup.js
 * Copyright (c) 2025–2026 Subham Mahesh
 * License-Identifier: Apache-2.0
 *
 * Licensed under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 *     licenses/Apache-2.0.txt
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 *
 * Linkumori toolbar interface: settings, pause, consent, counters and navigation.
 */
globalThis.userWhitelist = [];
globalThis.historyApiWhitelist = [];
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const state = Object.create(null);
  const switches = {
    'cleaning-enabled': 'cleaningEnabled',
    logging: 'loggingEnabled',
    tabcounter: 'badgeEnabled',
    statistics: 'statisticsEnabled'
  };
  let activeTab = null;
  let activeHost = '';
  let pauseRefreshTimer = 0;
  let firefoxSignatureHash;
  const msg = (operation, args = []) => globalThis.LinkumoriBackground.call(operation, ...args);
  function t(key, fallback = '', substitutions) {
    const usable = value => typeof value === 'string' && value && value !== key && value !== `[${key}]`;
    try {
      const value = browser.i18n?.getMessage(key, substitutions);
      if (usable(value)) return value;
    } catch (_) {}
    return fallback || key;
  }
  const { domainToPunycode, domainToUnicode, canonicalizeIpEntry, normalizeDomain } = globalThis.LinkumoriPageUtils;
  function getPopupI18nMessage(key, substitutions, fallback = '') {
    try {
      const value = browser.i18n?.getMessage(key, substitutions);
      return value || `[${key}]`;
    } catch (_) {
      return fallback || `[${key}]`;
    }
  }
  async function resolveFirefoxSignatureHash() {
    for (const path of ['META-INF/MOZILLA.SF', 'META-INF/mozilla.sf']) {
      try {
        const response = await fetch(browser.runtime.getURL(path), { cache: 'no-store' });
        if (!response.ok) continue;
        const text = await response.text();
        const match = text.match(/^SHA256-Digest-Manifest:\s*(.*(?:\r?\n[ \t].*)*)/im);
        if (match) return match[1].replace(/\r?\n[ \t]/g, '').trim();
      } catch (_) {}
    }
    return '';
  }
  async function renderFirefoxSignature() {
    const value = $('license-firefox-signature-value');
    if (!value) return;
    if (firefoxSignatureHash === undefined) firefoxSignatureHash = await resolveFirefoxSignatureHash();
    const title = t('popup_html_firefox_signature_title', 'Firefox Add-on Signature');
    value.textContent =
      firefoxSignatureHash ||
      t('popup_html_firefox_signature_unavailable', 'Unavailable since it is unsigned');
    if (firefoxSignatureHash) value.title = `${title} ${firefoxSignatureHash}`;
    else value.removeAttribute('title');
  }
  function getPopupLanguageCode() {
    return globalThis.LinkumoriPageUtils.uiLanguage();
  }
  function applyPopupLanguageLayout() {
    globalThis.LinkumoriPageUtils.applyLanguageLayout();
    // The pause button is left out: it spans the popup and wraps, and its
    // label changes with each click, which must not change the layout.
    const applyLongTextClass = () => {
      const long = [
        ...document.querySelectorAll('.nav-item,.toggle-label,.pause-title,.pause-status,.button-group button')
      ].some(
        node => (node.offsetParent !== null || node.getClientRects().length) && node.textContent.trim().length > 28
      );
      document.body?.classList.toggle('popup-long-text', long);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(applyLongTextClass);
    else applyLongTextClass();
  }
  Object.assign(globalThis, {
    domainToPunycode,
    domainToUnicode,
    canonicalizeIpEntry,
    normalizeDomain,
    getPopupI18nMessage,
    getPopupLanguageCode,
    applyPopupLanguageLayout
  });
  function setStatus(text, error = false) {
    const node = $('popup-whitelist-status');
    if (node) {
      node.textContent = text;
      node.dataset.state = error ? 'error' : 'ok';
    }
  }
  function renderSwitch(id, value) {
    const node = $(id);
    if (!node) return;
    node.classList.toggle('active', value === true);
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', value === true ? 'true' : 'false');
    node.tabIndex = 0;
  }
  async function setValue(key, value) {
    state[key] = value;
    await msg('setSetting', [key, value]);
    render();
  }
  function renderStats() {
    const total = Math.max(0, Number(state.checkedParameterCount) || 0);
    const cleaned = Math.max(0, Number(state.cleanedUrlCount) || 0);
    const percent = total ? Math.min(100, (cleaned * 100) / total) : 0;
    if ($('statistics-total-elements'))
      $('statistics-total-elements').textContent =
        globalThis.LinkumoriPageUtils.localizeDigits(total);
    if ($('statistics-value'))
      $('statistics-value').textContent =
        globalThis.LinkumoriPageUtils.localizeDigits(cleaned);
    if ($('statistics-value-global-percentage'))
      $('statistics-value-global-percentage').textContent = `${percent.toFixed(1).replace(/\.0$/, '')}%`;
    if ($('progress-blocked')) $('progress-blocked').style.width = `${percent}%`;
    if ($('statistic-section')) $('statistic-section').hidden = state.statisticsEnabled === false;
  }
  function renderVisibility() {
    if ($('log-section')) {
      const visible = state.loggingEnabled !== false;
      $('log-section').hidden = !visible;
      $('log-section').style.display = visible ? 'block' : 'none';
    }
    if ($('statistic-section')) {
      const visible = state.statisticsEnabled !== false;
      $('statistic-section').hidden = !visible;
      $('statistic-section').style.display = visible ? 'block' : 'none';
    }
    const tabcounter = $('tabcounter')?.closest('.toggle-row, .toggle-container, .config-row');
    if (tabcounter) tabcounter.hidden = false;
  }
  function render() {
    for (const [id, key] of Object.entries(switches)) renderSwitch(id, state[key] !== false);
    renderVisibility();
    renderStats();
    void renderPause();
    void renderDynamicWhitelist();
  }
  async function load() {
    const saved = await browser.storage.local.get(null);
    Object.assign(state, saved || {});
    const values = await Promise.all(
      [
        'checkedParameterCount',
        'cleanedUrlCount',
        'cleaningEnabled',
        'loggingEnabled',
        'badgeEnabled',
        'statisticsEnabled',
        'temporaryPauseUntil',
        'pauseUntilRestart',
        'userWhitelist'
      ].map(async key => [key, await msg('getSetting', [key])])
    );
    for (const [key, value] of values) state[key] = value;
    activeTab = (await browser.tabs.query({ active: true, currentWindow: true }))[0] || null;
    try {
      activeHost = activeTab?.url ? new URL(activeTab.url).hostname.toLowerCase() : '';
    } catch (_) {
      activeHost = '';
    }
    render();
    applyConsentGate();
    applyLanguage();
  }
  function isListed(host, entries) {
    const ascii = normalizeDomain(host);
    return (
      !!ascii &&
      (Array.isArray(entries) ? entries : []).some(item => {
        const text = typeof item === 'string' ? item : item?.domain || item?.host || '';
        return normalizeDomain(String(text)) === ascii;
      })
    );
  }
  async function readWhitelistScopes(tabId, strict = false) {
    const read = (name, params = []) => (strict ? msg(name, params) : msg(name, params).catch(() => []));
    const [persistent, history, temporary] = await Promise.all([
      read('getSetting', ['userWhitelist']),
      read('getHistoryApiWhitelist'),
      read('getTemporaryTabWhitelistForTab', [tabId])
    ]);
    return { persistent: persistent || [], history: history || [], temporary: temporary || [] };
  }
  function whitelistScope(host, lists) {
    return isListed(host, lists.temporary)
      ? 'tab'
      : isListed(host, lists.persistent)
        ? 'general'
        : isListed(host, lists.history)
          ? 'history'
          : 'none';
  }
  function displayDomain(host) {
    const ascii = normalizeDomain(host),
      unicode = domainToUnicode(ascii);
    return unicode && unicode !== ascii ? `${unicode} (${ascii})` : ascii;
  }
  const scopeClasses = {
    none: 'not-whitelisted',
    general: 'whitelisted',
    history: 'history-api-whitelisted',
    tab: 'tab-whitelisted'
  };
  async function renderDynamicWhitelist() {
    const button = $('singledynamicwhitelistunwhitelistbutton');
    if (!button) return;
    button.hidden = false;
    button.classList.remove('is-hidden', ...Object.values(scopeClasses));
    button.style.display = 'block';
    const usable = !!activeHost && Number.isInteger(activeTab?.id) && /^https?:/i.test(activeTab.url || '');
    if (!usable) {
      button.textContent = t('addcurrentdomain_to_whitelist', 'Add current domain to whitelist');
      button.disabled = true;
      button.title = t('popup_dynamic_whitelist_unavailable_title', 'Cannot detect domain for this page');
      button.setAttribute(
        'aria-label',
        t(
          'popup_dynamic_whitelist_unavailable_aria',
          'Whitelist button disabled because this page has no supported domain'
        )
      );
      button.removeAttribute('aria-pressed');
      delete button.dataset.scope;
      applyPopupLanguageLayout();
      return;
    }
    const scope = whitelistScope(activeHost, await readWhitelistScopes(activeTab.id));
    const shown = displayDomain(activeHost);
    const messages = {
      none: ['popup_whitelist_add_general', `Add ${shown} to general whitelist`],
      general: ['popup_whitelist_cycle_general', `General whitelist: ${shown} - click for History API only`],
      history: [
        'popup_whitelist_cycle_history_api',
        `History API exception: ${shown} - click for this tab only`
      ],
      tab: ['popup_whitelist_remove_tab', `Tab-only: ${shown} - click to remove`]
    };
    const [key, fallback] = messages[scope];
    button.disabled = false;
    button.dataset.scope = scope;
    button.classList.add(scopeClasses[scope]);
    button.setAttribute('aria-pressed', String(scope !== 'none'));
    button.textContent = t(key, fallback, [shown]);
    button.title = button.textContent;
    button.setAttribute('aria-label', button.textContent);
    applyPopupLanguageLayout();
  }
  async function whitelistStep(name, params) {
    try {
      await msg(name, params);
      return true;
    } catch (_) {
      return false;
    }
  }
  async function toggleCurrentWhitelist() {
    if (!activeHost || !Number.isInteger(activeTab?.id)) {
      window.alert(t('error_messages_get_current_domain', 'Unable to get current domain'));
      return;
    }
    const button = $('singledynamicwhitelistunwhitelistbutton');
    if (button) button.disabled = true;
    const host = normalizeDomain(activeHost),
      tabId = activeTab.id;
    let success = false;
    try {
      const lists = await readWhitelistScopes(tabId, true);
      const scope = whitelistScope(host, lists);
      if (scope === 'none') success = await whitelistStep('addToWhitelist', [host]);
      else if (scope === 'general') {
        if (await whitelistStep('removeFromWhitelist', [host])) {
          success = isListed(host, lists.history) || (await whitelistStep('addToHistoryApiWhitelist', [host]));
          if (!success) await whitelistStep('addToWhitelist', [host]);
        }
      } else if (scope === 'history') {
        if (await whitelistStep('removeFromHistoryApiWhitelist', [host])) {
          success = await whitelistStep('addToTemporaryTabWhitelist', [host, tabId]);
          if (!success) await whitelistStep('addToHistoryApiWhitelist', [host]);
        }
      } else success = await whitelistStep('removeFromTemporaryTabWhitelist', [host, tabId]);
    } catch (_) {
      success = false;
    }
    await renderDynamicWhitelist();
    if (!button) return;
    if (success) {
      button.classList.add('whitelist-feedback-success');
      setTimeout(() => button.classList.remove('whitelist-feedback-success'), 800);
    } else
      window.alert(`${t('whitelist_update_failed', 'Failed to update whitelist')}: ${displayDomain(host)}`);
  }
  async function openLoggerWindow() {
    const loggerUrl = browser.runtime.getURL('ui/html/activity-log.html');
    try {
      const tabs = await browser.tabs.query({});
      const open = tabs.find(tab => typeof tab.url === 'string' && tab.url.split(/[?#]/)[0] === loggerUrl);
      if (open) {
        await browser.tabs.update(open.id, { active: true });
        if (Number.isInteger(open.windowId)) await browser.windows?.update?.(open.windowId, { focused: true });
        return;
      }
    } catch (_) {}
    await browser.tabs.create({ url: loggerUrl });
  }
  function formatRemaining(ms) {
    const seconds = Math.max(0, Math.ceil(ms / 1000));
    if (seconds >= 3600)
      return `${Math.floor(seconds / 3600)}${t('popup_pause_unit_hour_short', 'h')} ${Math.ceil((seconds % 3600) / 60)}${t('popup_pause_unit_min_short', 'min')}`;
    if (seconds >= 60) return `${Math.ceil(seconds / 60)}${t('popup_pause_unit_min_short', 'min')}`;
    return t('popup_pause_less_than_minute', 'less than a minute');
  }
  async function renderPause() {
    clearTimeout(pauseRefreshTimer);
    const status = $('temporary-pause-status');
    const untilRestart = state.pauseUntilRestart === true;
    const until = Number(state.temporaryPauseUntil) || 0;
    const paused = untilRestart || until > Date.now();
    if (status)
      status.textContent = paused
        ? untilRestart
          ? t('popup_pause_status_until_restart', 'Paused until browser restart')
          : t('popup_pause_status_timed', 'Paused (%s left)').replace(
              '%s',
              formatRemaining(until - Date.now())
            )
        : t('popup_pause_status_inactive', 'Inactive');
    // One button steps through the pauses, like the whitelist button:
    // 15 minutes, then 1 hour, then until restart, then back to cleaning.
    const stage = pauseStage();
    const toggle = $('pause-toggle-btn');
    if (toggle) {
      const [key, fallback, titleKey, titleFallback] = PAUSE_STAGES[stage];
      toggle.dataset.stage = stage;
      toggle.className = `pause-stage-${stage}`;
      toggle.textContent = t(key, fallback);
      toggle.title = t(titleKey, titleFallback);
      toggle.setAttribute('aria-label', `${status?.textContent || ''}. ${toggle.textContent}`);
    }
    if (paused && !untilRestart)
      pauseRefreshTimer = setTimeout(
        () => {
          void renderPause();
        },
        Math.min(1000, Math.max(200, until - Date.now()))
      );
  }
  const PAUSE_STAGES = {
    none: [
      'popup_pause_cycle_none',
      'Pause for 15 min',
      'popup_pause_15m_title',
      'Temporarily pause cleaning for 15 minutes'
    ],
    short: [
      'popup_pause_cycle_short',
      'Paused 15 min - click for 1 hour',
      'popup_pause_1h_title',
      'Temporarily pause cleaning for 1 hour'
    ],
    long: [
      'popup_pause_cycle_long',
      'Paused 1 hour - click to keep until restart',
      'popup_pause_until_restart_title',
      'Pause cleaning until the browser is restarted'
    ],
    restart: [
      'popup_pause_cycle_restart',
      'Paused until restart - click to resume',
      'popup_pause_resume_now_title',
      'Resume URL cleaning now'
    ]
  };
  // A timed pause with more than 15 minutes left is the 1 hour step.
  function pauseStage() {
    if (state.pauseUntilRestart === true) return 'restart';
    const left = (Number(state.temporaryPauseUntil) || 0) - Date.now();
    if (left <= 0) return 'none';
    return left > 15 * 60000 ? 'long' : 'short';
  }
  async function pause(minutes) {
    try {
      const result =
        minutes === null ? await msg('pauseCleaningUntilRestart') : await msg('pauseCleaningTemporarily', [minutes]);
      state.temporaryPauseUntil = result?.until || 0;
      state.pauseUntilRestart = result?.mode === 'restart';
      await renderPause();
    } catch (error) {
      setStatus(error.message, true);
    }
  }
  async function resume() {
    try {
      await msg('resumeCleaningNow');
      state.temporaryPauseUntil = 0;
      state.pauseUntilRestart = false;
      await renderPause();
    } catch (error) {
      setStatus(error.message, true);
    }
  }
  function setView(target, moveFocus = false) {
    const main = $('main-content-panel'),
      license = $('license-content'),
      troubleshooting = $('troubleshooter-panel');
    if (main) main.style.display = target === 'main-content-panel' ? 'flex' : 'none';
    if (license) license.style.display = target === 'license-content' ? 'block' : 'none';
    if (troubleshooting) troubleshooting.style.display = target === 'troubleshooter-panel' ? 'flex' : 'none';
    if (main) main.hidden = target !== 'main-content-panel';
    if (license) license.hidden = target !== 'license-content';
    if (troubleshooting) troubleshooting.hidden = target !== 'troubleshooter-panel';
    const whitelist = $('whitelist-panel');
    if (whitelist && target !== 'whitelist-panel') whitelist.hidden = true;
    document
      .querySelectorAll('.nav-item')
      .forEach(item => item.classList.toggle('active', item.dataset.target === target));
    if (moveFocus) $('main-content')?.focus({ preventScroll: true });
  }
  // The License tab has its own switch, like the settings page: one panel
  // shows at a time, and the arrow keys move between the choices.
  function setupLicenseTabs() {
    const tabs = [...document.querySelectorAll('.license-subtab')];
    const select = (index, focus) => {
      tabs.forEach((tab, i) => {
        const active = i === index;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
        tab.tabIndex = active ? 0 : -1;
        const panel = $(tab.getAttribute('aria-controls'));
        if (panel) panel.hidden = !active;
      });
      if (focus) tabs[index].focus();
    };
    tabs.forEach((tab, index) => tab.addEventListener('click', () => select(index, false)));
    tabs[0]?.parentElement.addEventListener('keydown', event => {
      const current = tabs.indexOf(document.activeElement);
      if (current < 0) return;
      const rtl = getComputedStyle(tabs[0]).direction === 'rtl';
      const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
      let target = null;
      if (step) target = (current + step + tabs.length) % tabs.length;
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = tabs.length - 1;
      if (target === null) return;
      event.preventDefault();
      select(target, true);
    });
  }
  function applyLanguage() {
    const labels = {
      'popup-page-title': 'app_name',
      'nav-main-label': 'popup_nav_main',
      'nav-license-label': 'settings_tab_legal',
      'configs-switch-filter': 'label_filter',
      'configs-switch-log': 'popup_html_configs_switch_log',
      'configs-switch-badges': 'popup_html_configs_switch_badges',
      'configs-switch-statistics': 'configs_switch_statistics',
      'temporary-pause-title': 'popup_temporary_pause_title',
      'statistics-elements': 'popup_html_statistics_elements',
      'statistics-blocked': 'popup_statistics_blocked',
      'statistics-percentage': 'popup_statistics_percentage',
      'reset-counter-btn': 'button_reset',
      'logging-page': 'popup_html_log_head',
      customrules: 'customrules',
      'whitelist-page': 'whitelist_label',
      'popup-consent-title': 'popup_consent_title',
      'popup-consent-description': 'popup_consent_description',
      'popup-consent-checkbox-label': 'popup_consent_checkbox',
      'popup-consent-legal-link': 'popup_consent_legal_button',
      'popup-consent-accept': 'popup_consent_accept_button',
      'license-title': 'license_title',
      'license-description': 'popup_html_license_description',
      'license-psl-notice': 'popup_html_psl_notice',
      'license-psl-download-link': 'popup_html_psl_download_link',
      'license-links-title': 'license_links_title',
      license_third_party_title: 'license_third_party_title',
      'license-version-label': 'popup_html_version_label',
      'license-firefox-signature-label': 'popup_html_firefox_signature_title',
      'legal-link': 'popup_consent_legal_button',
      'license-guide-link': 'popup_html_guide_link',
      'license-mpl-link': 'popup_html_mpl_link',
      'license-mpl-download-link': 'popup_html_mpl_download_link',
      'license-epl-link': 'popup_html_epl_link',
      'license-source-repo-link': 'popup_html_source_code_repository',
      'license-source-repo-link-direct': 'popup_html_source_code_releases',
      'license-report-issues-link': 'popup_html_report_issues',
      'license-subtab-about': 'popup_license_tab_about',
      'license-subtab-licenses': 'popup_license_tab_licenses'
    };
    for (const [id, key] of Object.entries(labels)) {
      const node = $(id),
        value = t(key, '');
      if (node && value && value !== key) node.textContent = value;
    }
    const firstParty = t('popup_html_first_party_badge', 'First-party');
    document.querySelectorAll('[data-first-party]').forEach(node => {
      node.querySelector('.first-party-badge')?.remove();
      const badge = document.createElement('span');
      badge.className = 'first-party-badge';
      badge.textContent = firstParty;
      node.append(' ', badge);
    });
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const key = node.dataset.i18n;
      const value = t(key);
      if (value !== key) node.textContent = value;
    });
    const version = $('version')?.textContent || browser.runtime.getManifest().version;
    if ($('license-version'))
      $('license-version').textContent = globalThis.LinkumoriPageUtils.localizeDigits(version);
    const manifestVersion = browser.runtime.getManifest().version;
    if ($('license-source-repo-link-direct') && /^[0-9.]+$/.test(manifestVersion || ''))
      $('license-source-repo-link-direct').href =
        `https://github.com/Linkumori/linkumori-firefox/releases/tag/linkumori-v${manifestVersion}`;
    for (const [id, file] of [
      ['license-psl-download-link', 'data/public_suffix_list.dat'],
      ['license-mpl-download-link', 'licenses/MPL-2.0.txt']
    ]) {
      const link = $(id);
      if (!link || link.dataset.bound) continue;
      link.dataset.bound = 'true';
      link.href = browser.runtime.getURL(file);
      link.addEventListener('click', event => {
        if (!browser.downloads?.download) return;
        event.preventDefault();
        browser.downloads
          .download({ url: link.href, filename: file.split('/').pop(), saveAs: true })
          .catch(() => {});
      });
    }
    void renderFirefoxSignature();
    if ($('license-name')) $('license-name').textContent = $('name')?.textContent || 'Linkumori';
    const toolTitle = t('popup_html_tools_button_title', 'Open URL cleaning tool');
    for (const id of ['cleaning-tools-icon'])
      if ($(id)) {
        $(id).title = toolTitle;
        $(id).setAttribute('aria-label', toolTitle);
        $(id).href = browser.runtime.getURL('ui/html/settings.html#cleaner');
      }
    const settingsTitle = t('popup_html_settings_button', 'Settings');
    if ($('settings')) {
      $('settings').title = settingsTitle;
      $('settings').setAttribute('aria-label', settingsTitle);
    }
    const reportTitle = t('popup_report_issue_button_title', 'Report an issue');
    if ($('report-button')) {
      $('report-button').title = reportTitle;
      $('report-button').setAttribute('aria-label', reportTitle);
    }
    const themeTitle = t('theme_toggle_label', 'Toggle theme');
    if ($('theme-toggle')) {
      $('theme-toggle').title = themeTitle;
      $('theme-toggle').setAttribute('aria-label', themeTitle);
    }
    for (const [id, key] of [
      ['license-guide-link', 'popup_html_guide_link_title'],
      ['license-mpl-link', 'popup_html_mpl_link_title'],
      ['license-mpl-download-link', 'popup_html_mpl_download_link_title'],
      ['license-epl-link', 'popup_html_epl_link_title'],
      ['license-source-repo-link', 'popup_html_source_code_repository_title'],
      ['license-source-repo-link-direct', 'popup_html_source_code_releases_title'],
      ['license-psl-download-link', 'popup_html_psl_download_link_title'],
      ['license-report-issues-link', 'popup_html_report_issues_title']
    ]) {
      if ($(id)) $(id).title = t(key, $(id).textContent);
    }
    document.title = t('app_name', 'Linkumori');
    if ($('name')) $('name').textContent = browser.runtime.getManifest().name || 'Linkumori';
  }
  async function applyConsentGate() {
    const gate = $('popup-consent-gate');
    if (!gate) return;
    const keys = globalThis.LinkumoriConsentState?.STORAGE_KEYS || {};
    const saved = await browser.storage.local.get([
      keys.policyVersion || 'popupConsentPolicyVersionAccepted',
      keys.adult || 'popupConsentAdultAccepted'
    ]);
    const current = globalThis.LinkumoriConsentState?.currentVersions?.() || {
      policyVersion: Number(globalThis.Linkumoriversion)
    };
    const accepted =
      globalThis.LinkumoriConsentState?.isCurrentAcceptance?.({
        policyVersion: current.policyVersion,
        acceptedPolicyVersion: saved[keys.policyVersion || 'popupConsentPolicyVersionAccepted'],
        adultAccepted: saved[keys.adult || 'popupConsentAdultAccepted'] === true
      }) || false;
    gate.hidden = accepted;
    gate.classList.toggle('hidden', accepted);
    gate.classList.remove('pending');
    document.body.classList.toggle('consent-locked', !accepted);
    const checkbox = $('popup-consent-checkbox'),
      button = $('popup-consent-accept');
    const allChecked = () => checkbox?.checked === true;
    if (button) button.disabled = !allChecked();
    if (button && button.dataset.linkumoriBound !== 'true') {
      button.dataset.linkumoriBound = 'true';
      button.addEventListener('click', async () => {
        if (!allChecked()) return;
        button.disabled = true;
        try {
          const policyVersion = current.policyVersion || 1;
          const signature =
            globalThis.LinkumoriConsentState?.createTextSignature?.({
              title: $('popup-consent-title')?.textContent,
              description: $('popup-consent-description')?.textContent,
              checkbox: $('popup-consent-checkbox-label')?.textContent
            }) || '';
          await browser.storage.local.set({
            popupConsentAccepted: true,
            popupConsentPolicyVersionAccepted: policyVersion,
            popupConsentAdultAccepted: true,
            popupConsentPolicySignatureAccepted: signature
          });
          gate.hidden = true;
          gate.classList.add('hidden');
          document.body.classList.remove('consent-locked');
        } catch (error) {
          button.disabled = false;
          setStatus(error.message, true);
        }
      });
    }
    for (const id of ['popup-consent-legal-link', 'legal-link'])
      if ($(id)) $(id).href = browser.runtime.getURL('ui/html/settings.html?source=popup#legal');
    if ($('license-guide-link')) $('license-guide-link').href = browser.runtime.getURL('ui/html/rules-guide.html');
    if ($('license-mpl-link')) $('license-mpl-link').href = browser.runtime.getURL('licenses/MPL-2.0.txt');
  }
  function navigate(event) {
    const item = event.target.closest('.nav-item');
    if (!item) return;
    const target = item.dataset.target;
    if (target === 'troubleshooter-panel') {
      $('troubleshooter-panel').hidden = false;
      $('troubleshooter-panel').style.display = 'flex';
      $('main-content-panel').hidden = true;
      $('main-content-panel').style.display = 'none';
      $('license-content').hidden = true;
      $('license-content').style.display = 'none';
      document.querySelectorAll('.nav-item').forEach(node => node.classList.toggle('active', node === item));
    } else setView(target, true);
  }
  document.querySelectorAll('.toggle-switch').forEach(node => {
    node.addEventListener('click', async () => {
      const key = switches[node.id];
      if (!key) return;
      try {
        await setValue(key, state[key] === false);
      } catch (error) {
        setStatus(error.message, true);
      }
    });
    node.addEventListener('keydown', event => {
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        node.click();
      }
    });
  });
  document.querySelectorAll('.nav-item').forEach(node => node.addEventListener('click', navigate));
  setupLicenseTabs();
  $('singledynamicwhitelistunwhitelistbutton')?.addEventListener('click', toggleCurrentWhitelist);
  $('pause-toggle-btn')?.addEventListener('click', () => {
    const stage = pauseStage();
    if (stage === 'none') void pause(15);
    else if (stage === 'short') void pause(60);
    else if (stage === 'long') void pause(null);
    else void resume();
  });
  $('reset-counter-btn')?.addEventListener('click', async () => {
    try {
      await Promise.all([msg('setSetting', ['checkedParameterCount', 0]), msg('setSetting', ['cleanedUrlCount', 0])]);
      state.checkedParameterCount = state.cleanedUrlCount = 0;
      renderStats();
    } catch (error) {
      setStatus(error.message, true);
    }
  });
  $('logging-page')?.addEventListener('click', event => {
    event.preventDefault();
    void openLoggerWindow();
  });
  $('settings')?.addEventListener('click', event => {
    event.preventDefault();
    browser.runtime.openOptionsPage();
  });
  $('customrules')?.addEventListener('click', event => {
    event.preventDefault();
    browser.tabs.create({ url: browser.runtime.getURL('ui/html/settings.html#customrule') });
  });
  $('report-button')?.addEventListener('click', () => {
    const reportUrl = new URL(browser.runtime.getURL('ui/html/report-issue.html'));
    if (/^https?:/i.test(activeTab?.url || '')) reportUrl.searchParams.set('url', activeTab.url);
    browser.tabs.create({ url: reportUrl.toString() });
  });
  $('theme-toggle')?.addEventListener('click', async () => {
    try {
      await globalThis.LinkumoriTheme?.toggleTheme?.();
    } catch (error) {
      setStatus(error.message, true);
    }
  });
  $('popup-consent-checkbox')?.addEventListener('change', () => {
    if ($('popup-consent-accept')) $('popup-consent-accept').disabled = !$('popup-consent-checkbox').checked;
  });
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    for (const [key, change] of Object.entries(changes)) state[key] = change.newValue;
    render();
    if (changes.popupConsentPolicyVersionAccepted || changes.popupConsentAdultAccepted) void applyConsentGate();
    if (changes['linkumori-theme']) {
      globalThis.LinkumoriTheme?.syncBootstrapTheme?.(changes['linkumori-theme'].newValue);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      void load();
    }
  });
  document.addEventListener('DOMContentLoaded', () => setView('main-content-panel'), { once: true });
  void load().catch(error => setStatus(error.message, true));
})();
