/*
 * Linkumori — src/pages/linkumori_page_utils.js
 * Copyright (c) 2026 Subham Mahesh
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
 * Shared helpers for extension-page controllers.
 */
(function (root) {
  'use strict';

  function translate(key, fallback = key, substitutions) {
    const customI18n = root.LinkumoriI18n;
    if (customI18n && typeof customI18n.getMessage === 'function' && (!customI18n.isReady || customI18n.isReady())) {
      try {
        const message = customI18n.getMessage(key, substitutions);
        if (message && message !== key) return message;
      } catch (_) {}
    }

    const extensionI18n = root.browser?.i18n || root.chrome?.i18n;
    if (extensionI18n && typeof extensionI18n.getMessage === 'function') {
      try {
        const message = extensionI18n.getMessage(key, substitutions);
        if (message) return message;
      } catch (_) {}
    }

    return formatFallback(fallback || key, substitutions);
  }

  function formatFallback(fallback, substitutions) {
    if (substitutions === undefined || substitutions === null) return fallback;
    const values = Array.isArray(substitutions) ? substitutions : [substitutions];
    return String(fallback).replace(/\$(\d+)/g, (match, index) => {
      const value = values[Number(index) - 1];
      return value === undefined ? match : String(value);
    });
  }

  function localizeDigits(value) {
    try {
      const i18n = root.LinkumoriI18n;
      if (typeof i18n?.localizeNumbers === 'function') return i18n.localizeNumbers(String(value));
    } catch (_) {}
    return String(value);
  }

  function formatNumber(value, options = { maximumFractionDigits: 0 }) {
    try {
      const i18n = root.LinkumoriI18n;
      if (typeof i18n?.formatNumber === 'function') return i18n.formatNumber(value, options);
    } catch (_) {}
    return localizeDigits(value);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function setHTML(target, html) {
    if (!target) return;
    const doc = new DOMParser().parseFromString(`<!doctype html><body>${html || ''}</body>`, 'text/html');
    target.replaceChildren(...Array.from(doc.body.childNodes));
  }

  function canonicalizeIpEntry(value) {
    const ranger = typeof IP !== 'undefined' ? IP : null;
    if (!value || typeof value !== 'string' || !ranger?.isValid?.(value.replace(/^\[|\]$/g, ''))) return null;
    try {
      const address = ranger.address(value.replace(/^\[|\]$/g, ''));
      return address.type === 'ipv6' ? `[${address.toString()}]` : address.toString();
    } catch (_) {
      return null;
    }
  }

  function domainToPunycode(value) {
    if (typeof value !== 'string') return value;
    const input = value.trim().toLowerCase();
    const wildcard = input.startsWith('*.');
    const base = wildcard ? input.slice(2) : input;
    const ip = canonicalizeIpEntry(base);
    if (ip) return wildcard ? input : ip;
    try {
      return `${wildcard ? '*.' : ''}${root.punycode?.toASCII?.(base) || new URL(`https://${base}`).hostname.toLowerCase()}`;
    } catch (_) {
      return input;
    }
  }

  function domainToUnicode(value) {
    if (typeof value !== 'string') return value;
    const input = value.trim();
    const wildcard = input.startsWith('*.');
    const base = wildcard ? input.slice(2) : input;
    try {
      return `${wildcard ? '*.' : ''}${root.punycode?.toUnicode?.(base) || base}`;
    } catch (_) {
      return input;
    }
  }

  function normalizeDomain(value) {
    if (typeof value !== 'string') return value;
    const input = value.trim().toLowerCase();
    return canonicalizeIpEntry(input) || domainToPunycode(input);
  }

  root.LinkumoriPageUtils = Object.freeze({
    translate,
    localizeDigits,
    formatNumber,
    escapeHtml,
    setHTML,
    canonicalizeIpEntry,
    domainToPunycode,
    domainToUnicode,
    normalizeDomain
  });
})(globalThis);
