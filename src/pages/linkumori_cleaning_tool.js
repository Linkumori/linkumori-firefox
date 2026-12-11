/*
 * Linkumori — src/pages/linkumori_cleaning_tool.js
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
 * The Link Cleaner tab of the settings page (ui/html/settings.html#cleaner):
 * cleans pasted URLs, one per line, with the same request engine as
 * navigation, and copies the result. The settings page owns the title,
 * theme and translations; this only wires the tab.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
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
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      node.textContent = '';
      delete node.dataset.state;
    }, 4000);
  }

  function setPlaceholders() {
    if ($('input-urls'))
      $('input-urls').placeholder = t('input_urls_placeholder', 'Paste your URLs here, one per line...');
    if ($('output-urls'))
      $('output-urls').placeholder = t('cleaned_urls_placeholder', 'Cleaned URLs will appear here...');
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
      showStatus(t('copy_urls_empty', 'Enter at least one URL.'), 'error');
      input.focus();
      return;
    }

    button.disabled = true;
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
          } catch (_) {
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
    }
  }

  async function copyURLs() {
    const value = $('output-urls')?.value || '';
    if (!value.trim()) {
      showStatus(t('copy_urls_empty', 'No URLs to copy.'), 'error');
      return;
    }
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access unavailable');
      await navigator.clipboard.writeText(value);
      showStatus(t('copy_urls_success', 'URLs copied to clipboard!'));
    } catch (_) {
      showStatus(t('copy_urls_fail', 'Failed to copy URLs.'), 'error');
    }
  }

  async function initialize() {
    if (!$('cleaner')) return;
    try {
      await globalThis.LinkumoriI18n?.ready?.();
    } catch (_) {}
    setPlaceholders();
    $('clean-urls-button')?.addEventListener('click', () => {
      void cleanEnteredLinks().catch(error => showStatus(error.message, 'error'));
    });
    $('copy-urls-button')?.addEventListener('click', () => {
      void copyURLs();
    });
    $('input-urls')?.addEventListener('keydown', event => {
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        void cleanEnteredLinks();
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else void initialize();
})();
