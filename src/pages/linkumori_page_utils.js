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

  function uiLanguage() {
    try {
      return String(root.browser?.i18n?.getUILanguage?.() || root.navigator?.language || 'en').replace('_', '-');
    } catch (_) {
      return 'en';
    }
  }

  function translate(key, fallback = key, substitutions) {
    try {
      const message = root.browser?.i18n?.getMessage(key, substitutions);
      if (message) return message;
    } catch (_) {}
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

  let digits = null;
  function localizeDigits(value) {
    try {
      if (!digits) {
        const format = new Intl.NumberFormat(uiLanguage(), { useGrouping: false });
        digits = Array.from({ length: 10 }, (_, digit) => format.format(digit));
      }
      return String(value).replace(/[0-9]/g, digit => digits[digit]);
    } catch (_) {
      return String(value);
    }
  }

  function formatNumber(value, options = { maximumFractionDigits: 0 }) {
    const number = Number(value);
    if (!Number.isFinite(number)) return localizeDigits(value);
    try {
      return new Intl.NumberFormat(uiLanguage(), options).format(number);
    } catch (_) {
      return localizeDigits(number);
    }
  }

  function formatDateTime(value, options = { dateStyle: 'medium', timeStyle: 'medium' }) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return translate('invalid_date_label', 'Invalid Date');
    try {
      return new Intl.DateTimeFormat(uiLanguage(), options).format(date);
    } catch (_) {
      return date.toLocaleString();
    }
  }

  function applyLanguageLayout(doc = root.document) {
    if (!doc?.documentElement) return;
    const language = uiLanguage();
    doc.documentElement.lang = language;
    doc.documentElement.dir = ['ar', 'fa', 'he', 'ur'].includes(language.split('-')[0].toLowerCase()) ? 'rtl' : 'ltr';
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
    uiLanguage,
    translate,
    localizeDigits,
    formatNumber,
    formatDateTime,
    applyLanguageLayout,
    escapeHtml,
    setHTML,
    canonicalizeIpEntry,
    domainToPunycode,
    domainToUnicode,
    normalizeDomain
  });
})(globalThis);
