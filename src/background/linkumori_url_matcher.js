/*
 * Linkumori — src/background/linkumori_url_matcher.js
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
 * Linkumori's URL pattern matcher: compiles one pattern of the
 * filter-list syntax shared with uBlock Origin (without "$options") and
 * matches it against URLs. src/background/linkumori_url_patterns.js adds
 * Linkumori's own pattern rules on top of it.
 *
 *   ||host…   the URL's host, or one of its subdomains, then the rest
 *   |…        the start of the URL           …|   the end of the URL
 *   *         any characters                 ^    a separator or the end
 *   /regex/   a regular expression (case-insensitive)
 *
 * Patterns and URLs are compared in lower case. A pattern that starts with
 * "@@" (an exception) or has "$options" is not a URL pattern.
 *
 * Hostnames and public suffixes come from linkumori_public_suffix.js
 * (globalThis.linkumoriPsl), which must be loaded before this file.
 *
 * Exposes globalThis.LinkumoriUrlMatcher = { compilePattern, readUrl,
 * parseDomain }.
 */
(function (root) {
  'use strict';

  const NO_DOMAIN = Object.freeze({ hostname: null, domain: null, publicSuffix: null, subdomain: null, isIp: false });

  function suffixList() {
    const list = root.linkumoriPsl;
    if (!list || typeof list.normalizeHostname !== 'function') {
      throw new Error('linkumoriPsl is not loaded (linkumori_public_suffix.js)');
    }
    return list;
  }

  function normalizeHost(list, host) {
    return host ? list.normalizeHostname(String(host).replace(/\.+$/, '')) || '' : '';
  }

  function parseDomain(input, options = {}) {
    const list = suffixList();
    const raw =
      options.extractHostname === false
        ? String(input || '')
        : list.extractHostnameFromInput(input, options.mixedInputs !== false);
    const hostname = normalizeHost(list, raw);
    if (!hostname) return NO_DOMAIN;
    const unlisted = { hostname, domain: null, publicSuffix: null, subdomain: null, isIp: false };
    if (list.isIp(hostname)) return { ...unlisted, isIp: true };
    const parsed = list.status === 'ready' ? list.parseNormalizedHostname(hostname) : null;
    if (!parsed?.listed) return unlisted;
    return {
      hostname,
      domain: parsed.domain || null,
      publicSuffix: parsed.tld || null,
      subdomain: parsed.subdomain || null,
      isIp: false
    };
  }

  const AUTHORITY = /^[a-z][a-z0-9+.-]*:[/\\]*(?:[^/?#\\]*@)?(\[[^\]]+\]|[^:/?#\\]+)/;

  class UrlTarget {
    constructor(url, hostname) {
      this.url = url.toLowerCase();
      this.hostname = hostname || '';
      this.scheme = this.url.startsWith('https:') ? 'https' : this.url.startsWith('http:') ? 'http' : 'other';
      this.fromHost = null;
    }

    urlFromHost() {
      if (this.fromHost === null) {
        const text = this.url.trimStart();
        const authority = AUTHORITY.exec(text);
        if (!authority) return '';
        const trailingDots = /\.+$/.exec(authority[1]);
        this.fromHost = this.hostname + (trailingDots ? trailingDots[0] : '') + text.slice(authority[0].length);
      }
      return this.fromHost;
    }
  }

  function readUrl(url, hostname) {
    url = String(url ?? '');
    if (hostname === undefined) {
      const list = suffixList();
      hostname = normalizeHost(list, list.extractHostnameFromInput(url, false));
    }
    return new UrlTarget(url, hostname);
  }

  const HOST_CHAR = /[a-z0-9_.-]/i;
  const SCHEME_ONLY = Object.freeze({
    'http://': { http: true, https: false },
    'https://': { http: false, https: true },
    'http*://': { http: true, https: true },
    'ws://': { http: false, https: false }
  });

  function hasOptions(text) {
    let at = text.lastIndexOf('$');
    while (at > 0 && text[at - 1] === '\\') at = text.lastIndexOf('$', at - 1);
    return at !== -1 && text[at + 1] !== '/';
  }

  function wildcardRegExp(body, anchoredStart, anchoredEnd) {
    let source = body.replace(/[|.$+?{}()[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    if (!anchoredStart) source = source.replace(/^(?:\.\*)+/, '');
    if (!anchoredEnd) source = source.replace(/(?:\.\*)+$/, '');
    source = source.replace(/\^/g, '(?:[^\\w\\d_.%-]|$)');
    return new RegExp((anchoredStart ? '^' : '') + source + (anchoredEnd ? '$' : ''), 'i');
  }

  class UrlPattern {
    constructor(parts) {
      this.text = parts.text || '';
      this.host = parts.host || '';
      this.hostAnchored = !!parts.hostAnchored;
      this.anchoredStart = !!parts.anchoredStart;
      this.anchoredEnd = !!parts.anchoredEnd;
      this.isRegexLiteral = !!parts.isRegexLiteral;
      this.schemes = parts.schemes || { http: true, https: true };
      this.regex = parts.regex || null;
    }

    matchText(text, from) {
      if (this.regex) return this.regex.test(text.slice(from));
      const body = this.text;
      if (this.anchoredStart) {
        return text.startsWith(body, from) && (!this.anchoredEnd || from + body.length === text.length);
      }
      if (this.anchoredEnd) return from + body.length <= text.length && text.endsWith(body);
      return text.includes(body, from);
    }

    hostFitsAt(hostname, at) {
      const host = this.host;
      const end = at + host.length;
      const startOk = at === 0 || hostname[at - 1] === '.' || host.startsWith('.');
      const endOk = end === hostname.length || hostname[end] === '.' || host.endsWith('.') || this.text.startsWith('*');
      return startOk && endOk;
    }

    matches(target) {
      if (target.scheme !== 'other' && !this.schemes[target.scheme]) return false;
      if (!this.hostAnchored) return this.matchText(target.url, 0);
      const host = this.host;
      const hostname = target.hostname;
      if (!host) return this.matchText(target.urlFromHost(), 0);
      if (!this.text && this.anchoredEnd) {
        if (hostname === host) return true;
        const at = hostname.length - host.length;
        return at > 0 && hostname.endsWith(host) && (hostname[at - 1] === '.' || host.startsWith('.'));
      }
      for (let at = hostname.indexOf(host); at !== -1; at = hostname.indexOf(host, at + 1)) {
        if (!this.hostFitsAt(hostname, at)) continue;
        if (!this.text || this.matchText(target.urlFromHost(), at + host.length)) return true;
      }
      return false;
    }
  }

  function readHost(text, at, end) {
    let next = at;
    while (next < end && HOST_CHAR.test(text[next])) next++;
    const host = text.slice(at, next);
    if (next === end) return { host, next, anchoredStart: false, anchoredEnd: false, wildcard: false };
    const after = text[next];
    if (after === '^' && next === end - 1) {
      return { host, next: end, anchoredStart: false, anchoredEnd: true, wildcard: false };
    }
    if (after === '^') return { host, next, anchoredStart: true, anchoredEnd: false, wildcard: true };
    if (after === '*') return { host, next, anchoredStart: false, anchoredEnd: false, wildcard: true };
    return { host, next, anchoredStart: true, anchoredEnd: false, wildcard: false };
  }

  function compilePattern(source) {
    const text = String(source);
    if (text.startsWith('@@') || hasOptions(text)) return null;

    if (text.length >= 2 && text[0] === '/' && text[text.length - 1] === '/') {
      let regex;
      try {
        regex = new RegExp(text.slice(1, -1), 'i');
      } catch (_) {
        return null;
      }
      return new UrlPattern({ text, isRegexLiteral: true, regex });
    }

    let start = 0;
    let end = text.length;
    let anchoredStart = false;
    let anchoredEnd = false;
    let hostAnchored = false;
    let host = '';
    let wildcard = false;

    if (end > 0 && text[end - 1] === '|') {
      anchoredEnd = true;
      end--;
    }
    if (start < end && text[start] === '|') {
      if (start < end - 1 && text[start + 1] === '|') {
        hostAnchored = true;
        start += 2;
      } else {
        anchoredStart = true;
        start++;
      }
    }
    if (hostAnchored) {
      const read = readHost(text, start, end);
      ({ host, next: start } = read);
      anchoredStart = anchoredStart || read.anchoredStart;
      anchoredEnd = anchoredEnd || read.anchoredEnd;
      wildcard = read.wildcard;
    }
    if (!anchoredEnd && start < end && text[end - 1] === '*') end--;
    if (!hostAnchored && start < end && text[start] === '*') {
      anchoredStart = false;
      start++;
    }

    let schemes = { http: true, https: true };
    if (anchoredStart && Object.prototype.hasOwnProperty.call(SCHEME_ONLY, text.slice(start, end))) {
      schemes = SCHEME_ONLY[text.slice(start, end)];
      anchoredStart = false;
      start = end;
    }

    const body = text.slice(start, end).toLowerCase();
    if (/[*^]/.test(body)) wildcard = true;
    return new UrlPattern({
      text: body,
      host: host.toLowerCase(),
      hostAnchored,
      anchoredStart,
      anchoredEnd,
      schemes,
      regex: wildcard && body ? wildcardRegExp(body, anchoredStart, anchoredEnd) : null
    });
  }

  root.LinkumoriUrlMatcher = Object.freeze({ compilePattern, readUrl, parseDomain });
})(typeof globalThis !== 'undefined' ? globalThis : this);
