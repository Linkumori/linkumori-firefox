/*
 * Linkumori — src/pages/linkumori_site_blocked_alert.js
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
 * Linkumori blocked-navigation page: explain the decision and allow an explicit visit.
 */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const t = (key, fallback = '') => {
    try {
      const value = globalThis.LinkumoriI18n?.getMessage(key) || browser.i18n?.getMessage(key);
      return value && value !== key ? value : fallback || key;
    } catch (_) {
      return fallback || key;
    }
  };

  function addTrustedEmphasis(target, translated) {
    if (!target) return;
    const parsed = new DOMParser().parseFromString(`<body>${translated}</body>`, 'text/html');
    const copySafe = node => {
      if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.nodeValue || '');
      if (node.nodeType !== Node.ELEMENT_NODE) return document.createDocumentFragment();
      const tag = ['B', 'STRONG', 'EM'].includes(node.tagName) ? node.tagName.toLowerCase() : '';
      if (!tag) {
        const fragment = document.createDocumentFragment();
        node.childNodes.forEach(child => fragment.append(copySafe(child)));
        return fragment;
      }
      const element = document.createElement(tag);
      node.childNodes.forEach(child => element.append(copySafe(child)));
      return element;
    };
    target.replaceChildren(...Array.from(parsed.body.childNodes, copySafe));
  }

  async function initialize() {
    try {
      await globalThis.LinkumoriI18n?.ready?.();
    } catch (_) {}
    const query = new URLSearchParams(location.search);
    // "source" is the parameter earlier versions used.
    const targetUrl = query.get('url') || query.get('source') || '';
    const title = t('linkumori_blocked_html_title', 'This site was blocked by Linkumori');
    const body = t(
      'linkumori_blocked_html_body',
      'This page was blocked by Linkumori because it matched a blocking rule.'
    );
    document.title = title.replace(/<[^>]*>/g, '');
    addTrustedEmphasis($('title'), title);
    addTrustedEmphasis($('body'), body);
    const visit = $('page');
    const parsed = (() => {
      try {
        return new URL(targetUrl);
      } catch (_) {
        return null;
      }
    })();
    if (visit) {
      visit.textContent = t('linkumori_blocked_html_button', 'Visit page');
      visit.hidden = !parsed || !['http:', 'https:'].includes(parsed.protocol);
      if (!visit.hidden) {
        visit.href = parsed.href;
        visit.rel = 'noopener noreferrer';
        visit.title = parsed.href;
      }
    }
    document.querySelectorAll('[data-i18n]').forEach(node => {
      const key = node.dataset.i18n;
      const value = t(key, '');
      if (value) node.textContent = value;
    });
    $('site-blocked-footer-prefix').textContent = t('linkumori_siteblocked_footer_prefix', 'Linkumori v.');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
  else void initialize();
})();
