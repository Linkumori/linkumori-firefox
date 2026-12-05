/*
 * Linkumori — src/background/linkumori_whitelist.js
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
 * Persistent general and History API whitelist operations, and the host
 * patterns used by whitelists and the domain=/to= filter options.
 */
(function (root) {
  'use strict';
  const cache = new Map();
  function asciiHost(value) {
    let text = String(value || '')
      .trim()
      .toLowerCase();
    if (!text) return '';
    if (text.includes('://')) {
      try {
        text = new URL(text).hostname;
      } catch (_) {
        return '';
      }
    }
    text = text.replace(/\.$/, '');
    if (/^\[[0-9a-f:.]+\]$/.test(text)) return text;
    if (/^[\x00-\x7F]+$/.test(text)) return /^[a-z0-9_.-]+$/.test(text) ? text : '';
    try {
      return new URL(`http://${text}`).hostname.replace(/\.$/, '');
    } catch (_) {
      return '';
    }
  }
  function isIP(value) {
    const candidate = value.startsWith('[') && value.endsWith(']') ? value.slice(1, -1) : value;
    // IP-Ranger's `class IP` is a global binding, not a globalThis property.
    try {
      if (typeof IP !== 'undefined' && typeof IP.isValid === 'function') return IP.isValid(candidate);
    } catch (_) {
      return false;
    }
    return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(candidate) || candidate.includes(':');
  }
  // example.com and *.example.com: the host and its subdomains; example.*:
  // that name on any public suffix; *.example.*: its subdomains only; an IP:
  // that address only. Null for a pattern that matches nothing.
  function parse(pattern) {
    const key = String(pattern || '');
    if (cache.has(key)) return cache.get(key);
    let text = key.trim().toLowerCase();
    if (text.startsWith('||')) text = text.slice(2).replace(/\^$/, '');
    let kind = 'domain';
    const anyTld = text.endsWith('.*');
    const sub = text.startsWith('*.');
    if (anyTld) text = text.slice(0, -2);
    if (sub) text = text.slice(2);
    const value = asciiHost(text);
    let parsed = null;
    if (value) {
      if (!anyTld && isIP(value)) kind = 'ip';
      else if (anyTld) kind = sub ? 'anyTldSubdomain' : 'anyTld';
      parsed = { kind, value };
    }
    if (cache.size > 5000) cache.clear();
    cache.set(key, parsed);
    return parsed;
  }
  function publicSuffix(host) {
    const psl = root.linkumoriPsl;
    try {
      if (psl?.status === 'ready') return psl.parseNormalizedHostname?.(host)?.tld || '';
    } catch (_) {}
    return '';
  }
  function matches(hostname, pattern) {
    const host = asciiHost(hostname);
    const parsed = parse(pattern);
    if (!host || !parsed) return false;
    if (parsed.kind === 'ip') return host === parsed.value;
    if (parsed.kind === 'anyTld' || parsed.kind === 'anyTldSubdomain') {
      const tld = publicSuffix(host);
      if (!tld || !host.endsWith(`.${tld}`)) return false;
      const before = host.slice(0, -(tld.length + 1));
      if (!before) return false;
      if (parsed.kind === 'anyTldSubdomain') return before.endsWith(`.${parsed.value}`);
      return before === parsed.value || before.endsWith(`.${parsed.value}`);
    }
    return host === parsed.value || host.endsWith(`.${parsed.value}`);
  }
  function listMatches(entries, hostname) {
    return (Array.isArray(entries) ? entries : []).some(item =>
      matches(hostname, typeof item === 'string' ? item : item?.domain || item?.host || '')
    );
  }
  // The text to store for a whitelist entry, or '' when it is not valid.
  function normalizeEntry(value) {
    let text = String(value || '')
      .trim()
      .toLowerCase();
    if (text.includes('://')) {
      try {
        text = new URL(text).hostname;
      } catch (_) {
        return '';
      }
    }
    text = text.replace(/\/.*$/, '');
    const parsed = parse(text);
    if (!parsed) return '';
    if (parsed.kind === 'anyTldSubdomain') return `*.${parsed.value}.*`;
    if (parsed.kind === 'anyTld') return `${parsed.value}.*`;
    return text.startsWith('*.') ? `*.${parsed.value}` : parsed.value;
  }
  root.LinkumoriHostPatterns = Object.freeze({ asciiHost, parse, matches, listMatches, normalizeEntry });

  function host(value) {
    return normalizeEntry(value);
  }
  function includes(entries, value) {
    const target = asciiHost(value);
    return !!target && listMatches(entries, target);
  }
  async function addToHistoryApiWhitelist(value) {
    const candidate = host(value);
    if (!candidate) return false;
    const entries = Array.isArray(root.liveSettings.historyApiWhitelist)
      ? root.liveSettings.historyApiWhitelist.slice()
      : [];
    if (entries.some(item => normalizeEntry(item) === candidate)) return false;
    entries.push(candidate);
    root.liveSettings.historyApiWhitelist = entries;
    await root.LinkumoriSettings.save('historyApiWhitelist');
    return true;
  }
  async function removeFromHistoryApiWhitelist(value) {
    const candidate = host(value);
    root.liveSettings.historyApiWhitelist = (root.liveSettings.historyApiWhitelist || []).filter(
      item => host(item) !== candidate && item !== value
    );
    await root.LinkumoriSettings.save('historyApiWhitelist');
    return true;
  }
  function getHistoryApiWhitelist() {
    return (root.liveSettings.historyApiWhitelist || []).slice();
  }
  function isHistoryWhitelisted(value) {
    return includes(root.liveSettings.historyApiWhitelist, value);
  }
  root.addToHistoryApiWhitelist = addToHistoryApiWhitelist;
  root.removeFromHistoryApiWhitelist = removeFromHistoryApiWhitelist;
  root.getHistoryApiWhitelist = getHistoryApiWhitelist;
  root.isHistoryWhitelisted = isHistoryWhitelisted;
})(typeof globalThis !== 'undefined' ? globalThis : this);
