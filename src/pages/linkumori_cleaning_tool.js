/*
 * Linkumori — src/pages/linkumori_cleaning_tool.js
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
 * Linkumori batch cleaner page, using the same request engine as navigation.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const themeKey = globalThis.LinkumoriTheme?.THEME_STORAGE_KEY || 'linkumori-theme';
  let statusTimer = 0;

  function t(key, fallback = '') {
    try {
      const value = globalThis.LinkumoriI18n?.getMessage(key) || browser.i18n?.getMessage(key);
      return value && value !== key ? value : fallback || key;
    } catch (_) {
      return fallback || key;
    }
  }

  function showStatus(text, state = 'ok') {
    const node = $('copy-status');
    if (!node) return;
    node.textContent = text;
    node.dataset.state = state;
    node.style.display = 'block';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      node.style.display = 'none';
    }, 2500);
  }

  function setText() {
    document.title = t('linkumori_clean_urls_tool_title', 'Linkumori Advanced URL Cleaning Tool');
    const labels = {
      'header-title': ['linkumori_cleanUrlsToolHeader', 'Linkumori link cleaner'],
      'input-urls-description': ['linkumori_input_urls_description', 'Paste one URL per line.'],
      'clean-urls-button': ['linkumori_clean_urls_button', 'Clean URLs'],
      'copy-urls-button': ['linkumori_copy_urls_button', 'Copy Results'],
      'input-urls-title': ['linkumori_input_urls_title', 'Input URLs'],
      'cleaned-urls-title': ['linkumori_cleaned_urls_title', 'Cleaned URLs']
    };
    Object.entries(labels).forEach(([id, [key, fallback]]) => {
      if ($(id)) $(id).textContent = t(key, fallback);
    });
    if ($('input-urls'))
      $('input-urls').placeholder = t('linkumori_inputUrlsPlaceholder', 'Paste your URLs here, one per line...');
    if ($('output-urls'))
      $('output-urls').placeholder = t('linkumori_cleanedUrlsPlaceholder', 'Cleaned URLs will appear here...');
    if ($('theme-toggle'))
      $('theme-toggle').setAttribute('aria-label', t('linkumori_themeToggleAriaLabel', 'Toggle theme'));
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const value = t(node.dataset.i18n, '');
      if (value) node.textContent = value;
    });
  }

  function applyTheme(value) {
    const theme = globalThis.LinkumoriTheme?.normalizeTheme?.(value) || value || 'dark';
    document.documentElement.dataset.theme = theme;
    globalThis.LinkumoriTheme?.syncBootstrapTheme?.(theme);
  }

  async function toggleTheme() {
    const current = document.documentElement.dataset.theme || 'dark';
    const saved = await browser.storage.local.get([
      'linkumori-last-dark-theme',
      'linkumori-light-mode-theme',
      'linkumori-dark-mode-theme'
    ]);
    const result = globalThis.LinkumoriTheme?.buildThemeTogglePayload?.(current, saved);
    const next = result?.nextTheme || (['light', 'icecold', 'sunset'].includes(current) ? 'dark' : 'light');
    applyTheme(next);
    await browser.storage.local.set(result?.payload || { [themeKey]: next });
  }

  async function cleanEnteredLinks() {
    const input = $('input-urls'),
      output = $('output-urls'),
      button = $('clean-urls-button');
    if (!input || !output || !button) return;
    const lines = input.value.split(/\r?\n/);
    const urls = lines.map(line => line.trim());
    if (!urls.some(Boolean)) {
      output.value = '';
      showStatus(t('linkumori_copy_urls_empty', 'Enter at least one URL.'), 'error');
      input.focus();
      return;
    }

    button.disabled = true;
    const original = button.textContent;
    button.setAttribute('aria-busy', 'true');
    let failures = 0;
    try {
      const results = await Promise.all(
        urls.map(async (url, index) => {
          if (!url) return '';
          try {
            const result = await globalThis.LinkumoriBackground.call('cleanLink', url, {
              type: 'main_frame',
              method: 'GET'
            });
            return typeof result === 'string' ? result : String(result?.url || url);
          } catch (error) {
            failures += 1;
            return lines[index];
          }
        })
      );
      output.value = results.join('\n');
      const count = urls.filter(Boolean).length;
      showStatus(
        failures
          ? `${count - failures} cleaned; ${failures} could not be processed.`
          : `${count} URL${count === 1 ? '' : 's'} processed.`,
        failures ? 'error' : 'ok'
      );
    } finally {
      button.disabled = false;
      button.removeAttribute('aria-busy');
      button.textContent = original;
    }
  }

  async function copyURLs() {
    const value = $('output-urls')?.value || '';
    if (!value.trim()) {
      showStatus(t('linkumori_copy_urls_empty', 'No URLs to copy.'), 'error');
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access unavailable');
      await navigator.clipboard.writeText(value);
      showStatus(t('linkumori_copy_urls_success', 'URLs copied to clipboard!'));
    } catch (_) {
      showStatus(t('linkumori_copy_urls_fail', 'Failed to copy URLs.'), 'error');
    }
  }

  async function initialize() {
    try {
      await globalThis.LinkumoriI18n?.ready?.();
    } catch (_) {}
    setText();
    const saved = await browser.storage.local.get(themeKey);
    applyTheme(saved[themeKey] || globalThis.LinkumoriTheme?.DEFAULT_THEME || 'dark');
    $('clean-urls-button')?.addEventListener('click', () => {
      void cleanEnteredLinks().catch(error => showStatus(error.message, 'error'));
    });
    $('copy-urls-button')?.addEventListener('click', () => {
      void copyURLs();
    });
    $('theme-toggle')?.addEventListener('click', () => {
      void toggleTheme().catch(error => showStatus(error.message, 'error'));
    });
    $('input-urls')?.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void cleanEnteredLinks();
      }
    });
    browser.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[themeKey]) applyTheme(changes[themeKey].newValue);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else void initialize();
})();
