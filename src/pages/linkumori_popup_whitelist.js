/*
 * Linkumori — src/pages/linkumori_popup_whitelist.js
 * Copyright (c) 2025–2026 Subham Mahesh
 * SPDX-License-Identifier: MPL-2.0 OR LicenseRef-21st-Century-Liberation-License-1.0
 *
 * Licensed under The 21st Century Liberation License, Version 1.0 (the
 * "License"), with Contributor Variations "MPL-2.0 Grant". You may copy
 * and distribute this work, with or without changes, only in compliance
 * with the License. You may obtain a copy of the License in the license
 * file accompanying this work.
 * Unless required by applicable law or agreed to in writing, this work
 * is distributed under the License on an "AS IS" BASIS, WITHOUT
 * WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See
 * the License for the specific language governing permissions and
 * limitations under the License.
 *
 * The "MPL-2.0 Grant" Contributor Variation is set out in
 * CONTRIBUTOR_VARIATIONS.txt at the root of this distribution.
 * If You use this work under the License alone, without this
 * Contributor Variation and its MPL-2.0 grant, remove these two reference
 * lines and this instruction. Also remove 'with Contributor Variations
 * "MPL-2.0 Grant"' above and change any SPDX line to match.
 *
 * Linkumori popup whitelist manager.
 * Uses the popup's shared Punycode and IP helpers and stores domain names in
 * their ASCII form, while showing Unicode domains for readability.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  let searchTerm = '';
  let statusTimer = null;

  function localized(key, fallback, substitutions = []) {
    let value = '';
    try {
      if (typeof getPopupI18nMessage === 'function') {
        value = getPopupI18nMessage(key, substitutions);
      }
    } catch (_) {}

    if (!value || value === key || value === `[${key}]`) value = fallback;
    substitutions.forEach((replacement, index) => {
      value = value.replaceAll(`$${index + 1}`, String(replacement)).replace('%s', String(replacement));
    });
    return value;
  }

  function cleanDomainInput(value) {
    const input = String(value || '')
      .trim()
      .toLowerCase();
    if (!input) return null;

    const wildcard = input.startsWith('*.');
    if (input.includes('*') && !wildcard) return null;
    const base = wildcard ? input.slice(2) : input;
    if (!base) return null;

    if (typeof canonicalizeIpEntry === 'function') {
      const canonicalIp = canonicalizeIpEntry(base);
      if (canonicalIp !== null) return wildcard ? null : canonicalIp;
    }

    let ascii;
    try {
      if (typeof punycode === 'undefined' || typeof punycode.toASCII !== 'function') return null;
      ascii = punycode.toASCII(base).toLowerCase();
    } catch (_) {
      return null;
    }

    if (!ascii || ascii.length > 253) return null;
    const labels = ascii.split('.');
    if (labels.some(label => label.length > 63 || !DOMAIN_LABEL.test(label))) return null;
    return wildcard ? `*.${ascii}` : ascii;
  }

  function textForDomain(domain) {
    return typeof domainToUnicode === 'function' ? domainToUnicode(domain) : domain;
  }

  function setStatus(type, message) {
    const status = $('popup-whitelist-status');
    if (!status) return;
    if (statusTimer) clearTimeout(statusTimer);
    status.className = `whitelist-status${type ? ` ${type}` : ''}`;
    status.textContent = message || '';
    if (message) {
      statusTimer = setTimeout(() => {
        status.className = 'whitelist-status';
        status.textContent = '';
        statusTimer = null;
      }, 3500);
    }
  }

  function applyText() {
    const title = $('whitelist-title');
    if (title) title.textContent = localized('linkumori_whitelist_section_title', 'Domain Whitelist');

    const back = $('popup-whitelist-back');
    if (back) back.textContent = localized('linkumori_popup_whitelist_back', '← Back');

    const description = $('whitelist-description');
    if (description) {
      description.textContent = localized(
        'linkumori_whitelist_section_description',
        'Domains and IP addresses added here bypass URL cleaning. Tracking parameters will be preserved on these sites.'
      );
    }

    const input = $('popup-whitelist-input');
    if (input)
      input.placeholder = localized(
        'linkumori_whitelist_input_placeholder',
        'example.com, *.example.com, or 192.168.1.1'
      );
    const inputLabel = $('popup-whitelist-input-label');
    if (inputLabel) inputLabel.textContent = localized('linkumori_popup_whitelist_input_label', 'Domain or IP address');
    const hint = $('popup-whitelist-hint');
    if (hint)
      hint.textContent = localized(
        'linkumori_popup_whitelist_input_hint',
        'Use a domain, *.example.com, or an IP address. International domain names are converted to Punycode when saved.'
      );

    const scopeLabel = $('popup-whitelist-scope-label');
    if (scopeLabel) scopeLabel.textContent = localized('linkumori_whitelist_mode_label', 'Whitelist scope');
    const scopeHint = $('popup-whitelist-scope-hint');
    if (scopeHint)
      scopeHint.textContent = localized(
        'linkumori_popup_whitelist_scope_hint',
        'General bypasses all URL cleaning; History API only skips cleaning after same-page navigation.'
      );
    const generalOption = $('popup-whitelist-scope')?.querySelector('option[value="general"]');
    if (generalOption) generalOption.textContent = localized('linkumori_whitelist_mode_general', 'General whitelist');
    const historyOption = $('popup-whitelist-scope')?.querySelector('option[value="history"]');
    if (historyOption)
      historyOption.textContent = localized('linkumori_whitelist_mode_history_api', 'History API only');

    const add = $('popup-whitelist-add');
    if (add) add.textContent = localized('linkumori_whitelist_add_button', 'Add');
    const search = $('popup-whitelist-search');
    if (search) search.placeholder = localized('linkumori_whitelist_search_placeholder', 'Search whitelisted domains');
    const searchLabel = $('popup-whitelist-search-label');
    if (searchLabel) searchLabel.textContent = localized('linkumori_whitelist_search_placeholder', 'Search');

    renderEntries();
    renderPunycodePreview();
    if (typeof applyPopupLanguageLayout === 'function') applyPopupLanguageLayout();
  }

  function allEntries() {
    const general = Array.isArray(userWhitelist) ? userWhitelist : [];
    const history = Array.isArray(historyApiWhitelist) ? historyApiWhitelist : [];
    return [
      ...general.map(domain => ({ domain, scope: 'general' })),
      ...history.map(domain => ({ domain, scope: 'history' }))
    ]
      .filter(entry => typeof entry.domain === 'string')
      .sort((a, b) => a.domain.localeCompare(b.domain) || a.scope.localeCompare(b.scope));
  }

  function renderEntries() {
    const list = $('popup-whitelist-entries');
    if (!list) return;

    const entries = allEntries();
    const query = searchTerm.trim().toLowerCase();
    const visible = entries.filter(({ domain, scope }) => {
      if (!query) return true;
      const unicode = textForDomain(domain);
      const scopeLabel =
        scope === 'history'
          ? localized('linkumori_whitelist_type_history_api', 'History API only')
          : localized('linkumori_whitelist_type_general', 'General');
      return (
        domain.toLowerCase().includes(query) ||
        unicode.toLowerCase().includes(query) ||
        scopeLabel.toLowerCase().includes(query)
      );
    });

    const count = $('popup-whitelist-count');
    if (count) {
      const locale = typeof getPopupLanguageCode === 'function' ? getPopupLanguageCode() : 'en';
      const formatted = new Intl.NumberFormat(locale || 'en').format(entries.length);
      count.textContent = localized('linkumori_whitelist_exception_count', `${formatted} exception(s)`).replace(
        '%d',
        formatted
      );
    }

    const fragment = document.createDocumentFragment();
    if (visible.length === 0) {
      const empty = document.createElement('li');
      empty.className = 'empty-message';
      empty.textContent = localized('linkumori_whitelist_exception_empty', 'No whitelist exceptions');
      fragment.appendChild(empty);
    } else {
      visible.forEach(({ domain, scope }) => {
        const item = document.createElement('li');
        item.className = 'whitelist-popup-item';

        const entry = document.createElement('div');
        entry.className = 'whitelist-popup-entry';

        const displayDomain = textForDomain(domain);
        const domainLabel = document.createElement('span');
        domainLabel.className = 'whitelist-popup-domain';
        domainLabel.textContent = displayDomain;
        domainLabel.title = domain;
        entry.appendChild(domainLabel);

        if (displayDomain !== domain) {
          const asciiLabel = document.createElement('code');
          asciiLabel.className = 'whitelist-popup-ascii';
          asciiLabel.textContent = domain;
          entry.appendChild(asciiLabel);
        }

        const scopeLabel = document.createElement('span');
        scopeLabel.className = 'whitelist-popup-scope';
        scopeLabel.textContent =
          scope === 'history'
            ? localized('linkumori_whitelist_type_history_api', 'History API only')
            : localized('linkumori_whitelist_type_general', 'General');
        entry.appendChild(scopeLabel);

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'whitelist-popup-remove';
        remove.dataset.domain = domain;
        remove.dataset.scope = scope;
        remove.textContent = localized('linkumori_whitelist_remove_button', 'Remove');
        remove.setAttribute(
          'aria-label',
          `${localized('linkumori_whitelist_remove_button', 'Remove')} ${displayDomain}`
        );

        item.append(entry, remove);
        fragment.appendChild(item);
      });
    }
    list.replaceChildren(fragment);
  }

  function renderPunycodePreview() {
    const preview = $('popup-whitelist-punycode');
    const input = $('popup-whitelist-input');
    if (!preview || !input) return;

    const ascii = cleanDomainInput(input.value);
    if (!ascii) {
      preview.textContent = '';
      return;
    }
    const unicode = textForDomain(ascii);
    preview.textContent =
      unicode !== ascii ? localized('linkumori_popup_whitelist_punycode_preview', `Punycode: ${ascii}`, [ascii]) : '';
  }

  async function refreshEntries() {
    const background = globalThis.LinkumoriBackground;
    const [general, history] = await Promise.all([
      background.call('getSetting', 'userWhitelist'),
      background.call('getSetting', 'historyApiWhitelist')
    ]).catch(() => {
      throw new Error('Could not load whitelist');
    });
    userWhitelist = Array.isArray(general) ? general : [];
    historyApiWhitelist = Array.isArray(history) ? history : [];
    renderEntries();
  }

  async function addDomain(event) {
    event.preventDefault();
    const input = $('popup-whitelist-input');
    const submit = $('popup-whitelist-add');
    const raw = input?.value || '';
    if (!raw.trim()) {
      setStatus('error', localized('linkumori_whitelist_enter_domain', 'Please enter a domain name'));
      input?.focus();
      return;
    }

    const domain = cleanDomainInput(raw);
    if (!domain) {
      setStatus(
        'error',
        localized('linkumori_whitelist_invalid_format', 'Enter a valid domain, wildcard, or IP address.')
      );
      input?.focus();
      return;
    }

    const scope = $('popup-whitelist-scope')?.value === 'history' ? 'history' : 'general';
    const list = scope === 'history' ? historyApiWhitelist : userWhitelist;
    if (list.some(entry => entry.toLowerCase() === domain)) {
      setStatus('error', localized('linkumori_whitelist_already_exists', 'Domain already in whitelist or invalid'));
      return;
    }

    if (submit) submit.disabled = true;
    try {
      const added = await globalThis.LinkumoriBackground.call(
        scope === 'history' ? 'addToHistoryApiWhitelist' : 'addToWhitelist',
        domain
      );
      if (!added) {
        setStatus('error', localized('linkumori_whitelist_already_exists', 'Domain already in whitelist or invalid'));
        return;
      }

      input.value = '';
      renderPunycodePreview();
      await refreshEntries();
      const display = textForDomain(domain);
      const key = scope === 'history' ? 'linkumori_whitelist_added_history_api' : 'linkumori_whitelist_added_general';
      const fallback =
        scope === 'history' ? `Added ${display} as a History API exception` : `Added ${display} to general whitelist`;
      setStatus('success', localized(key, fallback).replace('%s', display));
    } catch (_) {
      setStatus('error', localized('linkumori_whitelist_add_failed', 'Failed to add domain to whitelist'));
    } finally {
      if (submit) submit.disabled = false;
    }
  }

  async function removeDomain(button) {
    const domain = button.dataset.domain;
    const scope = button.dataset.scope === 'history' ? 'history' : 'general';
    if (!domain) return;

    button.disabled = true;
    try {
      const removed = await globalThis.LinkumoriBackground.call(
        scope === 'history' ? 'removeFromHistoryApiWhitelist' : 'removeFromWhitelist',
        domain
      );
      if (!removed) throw new Error('Remove failed');
      await refreshEntries();
      const display = textForDomain(domain);
      const key =
        scope === 'history' ? 'linkumori_whitelist_removed_history_api' : 'linkumori_whitelist_removed_general';
      const fallback =
        scope === 'history'
          ? `Removed History API exception for ${display}`
          : `Removed ${display} from general whitelist`;
      setStatus('success', localized(key, fallback).replace('%s', display));
    } catch (_) {
      setStatus('error', localized('linkumori_whitelist_remove_failed', 'Failed to remove domain from whitelist'));
      button.disabled = false;
    }
  }

  const panel = $('whitelist-panel');
  const mainContent = $('main-content-panel');

  async function openPanel() {
    if (!panel || !mainContent) return;
    mainContent.style.display = 'none';
    const license = $('license-content');
    if (license) license.style.display = 'none';
    const troubleshooter = $('troubleshooter-panel');
    if (troubleshooter) troubleshooter.hidden = true;
    panel.hidden = false;
    applyText();
    try {
      await refreshEntries();
      setStatus('', '');
    } catch (_) {
      setStatus('error', localized('linkumori_whitelist_load_failed', 'Failed to load whitelist'));
    }
  }

  // Leave the whitelist through the Main tab so the nav state and every
  // other panel are restored the same way a tab click restores them.
  function closePanel() {
    const mainTab = document.querySelector('.nav-item[data-target="main-content-panel"]');
    if (mainTab) mainTab.click();
    else if (panel) {
      panel.hidden = true;
      mainContent.style.display = 'flex';
      mainContent.hidden = false;
    }
    $('whitelist-page')?.focus({ preventScroll: true });
  }

  $('whitelist-page')?.addEventListener('click', openPanel);
  $('popup-whitelist-back')?.addEventListener('click', closePanel);
  panel?.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      closePanel();
    }
  });
  $('popup-whitelist-form')?.addEventListener('submit', addDomain);
  $('popup-whitelist-input')?.addEventListener('input', renderPunycodePreview);
  $('popup-whitelist-search')?.addEventListener('input', event => {
    searchTerm = event.target.value || '';
    renderEntries();
  });
  $('popup-whitelist-entries')?.addEventListener('click', event => {
    const button = event.target.closest('.whitelist-popup-remove');
    if (button) removeDomain(button);
  });

  applyText();
  if (typeof waitForPopupI18n === 'function') {
    Promise.resolve(waitForPopupI18n())
      .then(applyText)
      .catch(() => {});
  }
})();
