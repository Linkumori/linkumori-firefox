/*
 * Linkumori — src/background/linkumori_public_suffix.js
 * Copyright (c) 2026 Subham Mahesh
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
 * Public suffixes and registrable domains, read from
 * data/public_suffix_list.dat with the algorithm the list describes at
 * https://publicsuffix.org/list/ :
 *
 *   - A rule matches a host when its labels match the host's last labels;
 *     "*" matches any one label.
 *   - The prevailing rule is a matching exception rule ("!") if there is
 *     one, otherwise the matching rule with the most labels.
 *   - An exception rule's public suffix is the rule without its first
 *     label.
 *   - With no matching rule, the default rule "*" applies: the public
 *     suffix is the last label (as for "localhost" or "host.internal").
 *
 * Only a host with an empty label (".example.com", "a..com") is unlisted:
 * callers then fall back to the plain host name.
 *
 * Exposes globalThis.linkumoriPsl. Rules in Unicode are converted with
 * punycode.toASCII (src/shared/light-punycode.js, loaded first).
 */
(function (root) {
  'use strict';

  const CACHE_LIMIT = 4096;

  const exactRules = new Set();
  const wildcardBases = new Set();
  const exceptionRules = new Set();
  const cache = new Map();
  let hostnameToAscii = host => root.punycode.toASCII(host);

  // Use the same canonical spelling for list entries and input hosts.
  function asciiHostname(value, toAscii = hostnameToAscii) {
    const host = String(value ?? '')
      .trim()
      .normalize('NFC')
      .toLowerCase()
      .replace(/[\u3002\uff0e\uff61]/g, '.')
      .replace(/\.+$/, '');
    if (!host) return null;
    // eslint-disable-next-line no-control-regex
    return /[^\x00-\x7f]/.test(host) ? toAscii(host) : host;
  }

  // Reads the list's text. Everything after "//" on a line is a comment,
  // and a rule ends at the first white space.
  function readList(text, toAscii) {
    exactRules.clear();
    wildcardBases.clear();
    exceptionRules.clear();
    hostnameToAscii = toAscii;
    cache.clear();
    for (const rawLine of text.split('\n')) {
      let line = rawLine.trim();
      const comment = line.indexOf('//');
      if (comment !== -1) line = line.slice(0, comment).trim();
      if (!line) continue;
      line = line.split(/\s/, 1)[0];
      let destination = exactRules;
      if (line === '*') {
        wildcardBases.add('');
        continue;
      }
      if (line.startsWith('!')) {
        destination = exceptionRules;
        line = line.slice(1);
      } else if (line.startsWith('*.')) {
        destination = wildcardBases;
        line = line.slice(2);
      }
      const rule = asciiHostname(line, toAscii);
      if (rule && isPlainHostname(rule)) destination.add(rule);
    }
  }

  // Visit complete host suffixes from longest to shortest. Keep the first
  // exact or wildcard match, but continue looking for an exception, which
  // takes precedence even over a longer ordinary rule. A wildcard consumes
  // exactly one label. There is no implicit match for an unlisted ending.
  function findSuffix(host) {
    if (!host || host.startsWith('.') || host.endsWith('.') || host.includes('..')) return null;

    let suffixStart = -1;
    let position = 0;
    while (position < host.length) {
      const candidate = host.slice(position);
      const dot = host.indexOf('.', position);
      if (exceptionRules.has(candidate)) {
        // Remove the exception's first label to obtain the public suffix.
        if (dot === -1) return null;
        suffixStart = dot + 1;
        break;
      }
      if (
        suffixStart === -1 &&
        (exactRules.has(candidate) || wildcardBases.has(dot === -1 ? '' : host.slice(dot + 1)))
      ) {
        suffixStart = position;
      }
      if (dot === -1) break;
      position = dot + 1;
    }

    if (suffixStart === -1) return null;
    const publicSuffix = host.slice(suffixStart);
    const domain = suffixStart === 0 ? '' : host.slice(host.lastIndexOf('.', suffixStart - 2) + 1);
    return { publicSuffix, domain };
  }

  function cachedSuffix(host) {
    if (cache.has(host)) return cache.get(host);
    const found = findSuffix(host);
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value);
    cache.set(host, found);
    return found;
  }

  // An IPv4 address "a.b.c.d" or an IPv6 address, with or without brackets.
  function isIp(hostname) {
    if (!hostname) return false;
    const plain = hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname;
    if (plain.includes(':')) {
      try {
        return new URL(`http://[${plain.split('%', 1)[0]}]/`).hostname.startsWith('[');
      } catch (_) {
        return false;
      }
    }
    const octets = plain.split('.');
    return (
      octets.length === 4 &&
      octets.every(part => {
        const number = Number(part);
        return Number.isInteger(number) && number >= 0 && number <= 255 && String(number) === part;
      })
    );
  }

  // Extract an authority when URL rejects the input (for example, because
  // a port is not numeric). Bracketed literals remain a single host token.
  function hostFromText(text) {
    const authority = /^(?:[a-z][a-z0-9+.-]*:\/\/|\/\/)?([^/?#]*)/i.exec(text)?.[1] || '';
    const host = /^(?:[^@]*@)*(\[[^\]]+\]|[^:]+)(?::[^:]*)?$/.exec(authority)?.[1];
    return host?.trim() || null;
  }

  const linkumoriPsl = {
    status: 'idle',
    loadPromise: null,
    error: null,

    // Lower-case ASCII, with IDNA dot separators and trailing root labels
    // normalized in the same way for URLs and bare hostnames.
    normalizeHostname(hostname) {
      try {
        return asciiHostname(hostname);
      } catch (_) {
        return null;
      }
    },

    normalizeHostnameNoExtract(input) {
      return this.normalizeHostname(input);
    },

    isIp,

    // The hostname of a URL. With mixedInputs, text without a scheme, path
    // or user (such as "example.com") is taken as a hostname as it is, and
    // a URL without a scheme is read as http.
    extractHostnameFromInput(input, mixedInputs = true) {
      const raw = String(input || '').trim();
      if (!raw) return null;
      const bareHost = !/[\s/?#@]/.test(raw);
      if (mixedInputs && bareHost && (!raw.includes(':') || isIp(raw))) return raw;
      const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
      const address = mixedInputs && !hasScheme ? (raw.startsWith('//') ? 'http:' : 'http://') + raw : raw;
      try {
        return new URL(address).hostname || null;
      } catch (_) {
        return hostFromText(raw);
      }
    },

    emptyResult() {
      return { hostname: null, tld: null, domain: null, subdomain: null, listed: false };
    },

    // { hostname, tld, domain, subdomain, listed } of a normalized host.
    parseNormalizedHostname(hostname) {
      if (this.status !== 'ready' || !hostname) return this.emptyResult();
      hostname = this.normalizeHostname(hostname);
      if (!hostname) return this.emptyResult();
      const found = isIp(hostname) ? null : cachedSuffix(hostname);
      if (!found) return { ...this.emptyResult(), hostname };
      const { publicSuffix, domain } = found;
      const subdomain =
        domain && hostname.length > domain.length ? hostname.slice(0, hostname.length - domain.length - 1) : null;
      return { hostname, tld: publicSuffix, domain: domain || null, subdomain: subdomain || null, listed: true };
    },

    lookup(hostname) {
      const result = this.parseNormalizedHostname(this.normalizeHostname(hostname));
      return result.listed ? result : null;
    },

    // options: extractHostname (default true; false: `input` is a host),
    // mixedInputs, detectIp and validateHostname (default true each).
    parse(input, options = {}) {
      if (this.status !== 'ready') return this.emptyResult();
      const host =
        options.extractHostname === false ? input : this.extractHostnameFromInput(input, options.mixedInputs !== false);
      const hostname = this.normalizeHostname(host);
      if (!hostname) return this.emptyResult();
      if (options.detectIp !== false && isIp(hostname)) {
        return { hostname, tld: null, domain: null, subdomain: null, listed: false };
      }
      if (options.validateHostname !== false && !isPlainHostname(hostname)) return this.emptyResult();
      return this.parseNormalizedHostname(hostname);
    },

    async init({ dataPath = 'data/public_suffix_list.dat', runtimeAPI = root.browser?.runtime, punycodeAPI } = {}) {
      if (this.status === 'loading' || this.status === 'ready') return this.loadPromise;
      this.status = 'loading';
      this.loadPromise = (async () => {
        try {
          const ascii = punycodeAPI || root.punycode;
          if (typeof ascii?.toASCII !== 'function') throw new Error('punycode.toASCII is not loaded');
          if (typeof runtimeAPI?.getURL !== 'function') throw new Error('runtime.getURL is unavailable');
          const response = await fetch(runtimeAPI.getURL(dataPath));
          if (!response.ok) throw new Error(`Unable to load the public suffix list (status ${response.status})`);
          readList(await response.text(), rule => ascii.toASCII(rule));
          this.status = 'ready';
          this.error = null;
        } catch (error) {
          this.status = 'failed';
          this.error = error;
          throw error;
        }
      })();
      return this.loadPromise;
    },

    // Loads the list from its text, for tools and tests.
    loadText(text, toAscii = rule => root.punycode.toASCII(rule)) {
      readList(String(text), toAscii);
      this.status = 'ready';
      this.error = null;
      this.loadPromise = Promise.resolve();
    }
  };

  // Labels of letters, digits and inner hyphens, at most 253 characters.
  function isPlainHostname(hostname) {
    if (hostname.length > 253) return false;
    return hostname
      .split('.')
      .every(label => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label));
  }

  root.linkumoriPsl = linkumoriPsl;
})(globalThis);
