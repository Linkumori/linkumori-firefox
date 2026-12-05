/*
 * Linkumori — src/background/linkumori_url_matcher.js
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

  // ---------------------------------------------------------------
  // Hostnames
  // ---------------------------------------------------------------
  const NO_DOMAIN = Object.freeze({ hostname: null, domain: null, publicSuffix: null, subdomain: null, isIp: false });

  function suffixList() {
    const list = root.linkumoriPsl;
    if (!list || typeof list.normalizeHostname !== 'function') {
      throw new Error('linkumoriPsl is not loaded (linkumori_public_suffix.js)');
    }
    return list;
  }

  // A hostname in lower-case ASCII without its trailing dots
  // ("tv.apple.com.." is tv.apple.com), or '' for none.
  function normalizeHost(list, host) {
    return host ? list.normalizeHostname(String(host).replace(/\.+$/, '')) || '' : '';
  }

  // { hostname, domain, publicSuffix, subdomain, isIp } of a URL or a
  // hostname (options.extractHostname === false: `input` is a hostname).
  // While the Public Suffix List is loading, and for hosts it does not
  // list, only the hostname is known.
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

  // ---------------------------------------------------------------
  // URLs
  // ---------------------------------------------------------------
  // "scheme:" then slashes, an optional "user@", and the host.
  const AUTHORITY = /^[a-z][a-z0-9+.-]*:[/\\]*(?:[^/?#\\]*@)?(\[[^\]]+\]|[^:/?#\\]+)/;

  // A URL as patterns read it: in lower case, with its hostname.
  class UrlTarget {
    constructor(url, hostname) {
      this.url = url.toLowerCase();
      this.hostname = hostname || '';
      this.scheme = this.url.startsWith('https:') ? 'https' : this.url.startsWith('http:') ? 'http' : 'other';
      this.fromHost = null;
    }

    // The URL from its hostname on: what a ||host pattern reads after the
    // host. The hostname is in ASCII here even when the URL spells it in
    // Unicode; trailing dots of the host, the port, path, query and
    // fragment are kept as written.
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

  // The URL as patterns read it; its hostname is read from it unless given.
  function readUrl(url, hostname) {
    url = String(url ?? '');
    if (hostname === undefined) {
      const list = suffixList();
      hostname = normalizeHost(list, list.extractHostnameFromInput(url, false));
    }
    return new UrlTarget(url, hostname);
  }

  // ---------------------------------------------------------------
  // Patterns
  // ---------------------------------------------------------------
  const HOST_CHAR = /[a-z0-9_.-]/i;
  const SCHEME_ONLY = Object.freeze({
    'http://': { http: true, https: false },
    'https://': { http: false, https: true },
    'http*://': { http: true, https: true },
    'ws://': { http: false, https: false }
  });

  // True when the text has "$options": a "$" not escaped as "\$" and not
  // followed by "/" (a "$" ending a regex group such as "$/").
  function hasOptions(text) {
    let at = text.lastIndexOf('$');
    while (at > 0 && text[at - 1] === '\\') at = text.lastIndexOf('$', at - 1);
    return at !== -1 && text[at + 1] !== '/';
  }

  // The wildcard body of a pattern as a regular expression: "*" is any
  // characters, "^" a separator (anything but a letter, a digit or one of
  // "_.%-") or the end of the URL. An unanchored edge needs no "*".
  function wildcardRegExp(body, anchoredStart, anchoredEnd) {
    let source = body.replace(/[|.$+?{}()[\]\\]/g, '\\$&').replace(/\*/g, '.*');
    if (!anchoredStart) source = source.replace(/^(?:\.\*)+/, '');
    if (!anchoredEnd) source = source.replace(/(?:\.\*)+$/, '');
    source = source.replace(/\^/g, '(?:[^\\w\\d_.%-]|$)');
    return new RegExp((anchoredStart ? '^' : '') + source + (anchoredEnd ? '$' : ''), 'i');
  }

  class UrlPattern {
    constructor(parts) {
      // text: the pattern after its anchors and host, in lower case ('' for
      // none); host: the ||host ('' for none).
      this.text = parts.text || '';
      this.host = parts.host || '';
      this.hostAnchored = !!parts.hostAnchored;
      this.anchoredStart = !!parts.anchoredStart;
      this.anchoredEnd = !!parts.anchoredEnd;
      this.isRegexLiteral = !!parts.isRegexLiteral;
      this.schemes = parts.schemes || { http: true, https: true };
      this.regex = parts.regex || null;
    }

    // Whether `text`, read from `from`, matches the pattern's text.
    matchText(text, from) {
      if (this.regex) return this.regex.test(text.slice(from));
      const body = this.text;
      if (this.anchoredStart) {
        return text.startsWith(body, from) && (!this.anchoredEnd || from + body.length === text.length);
      }
      if (this.anchoredEnd) return from + body.length <= text.length && text.endsWith(body);
      return text.includes(body, from);
    }

    // Whether the host of `hostname` at `at` sits on label boundaries: a
    // dot at either end of the pattern's host, or a "*" right after it,
    // leaves that end open.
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
        // ||host^ alone: the host itself or a subdomain of it.
        if (hostname === host) return true;
        const at = hostname.length - host.length;
        return at > 0 && hostname.endsWith(host) && (hostname[at - 1] === '.' || host.startsWith('.'));
      }
      // Every place the host fits can anchor the rest of the pattern, e.g.
      // the second "site.test" in site.test.site.test/go.
      for (let at = hostname.indexOf(host); at !== -1; at = hostname.indexOf(host, at + 1)) {
        if (!this.hostFitsAt(hostname, at)) continue;
        if (!this.text || this.matchText(target.urlFromHost(), at + host.length)) return true;
      }
      return false;
    }
  }

  // Reads "||host" from `text` at `at`: { host, next, anchors } where
  // anchors says what follows the host.
  function readHost(text, at, end) {
    let next = at;
    while (next < end && HOST_CHAR.test(text[next])) next++;
    const host = text.slice(at, next);
    if (next === end) return { host, next, anchoredStart: false, anchoredEnd: false, wildcard: false };
    const after = text[next];
    if (after === '^' && next === end - 1) {
      // ||host^ : the host, and nothing to match after it.
      return { host, next: end, anchoredStart: false, anchoredEnd: true, wildcard: false };
    }
    if (after === '^') return { host, next, anchoredStart: true, anchoredEnd: false, wildcard: true };
    if (after === '*') return { host, next, anchoredStart: false, anchoredEnd: false, wildcard: true };
    // ||host/path : the path follows the host directly.
    return { host, next, anchoredStart: true, anchoredEnd: false, wildcard: false };
  }

  // The pattern, or null when the text is not a URL pattern ("@@…",
  // "$options", or a /regex/ that does not compile).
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
    // A "*" at an unanchored edge matches nothing more than the edge.
    if (!anchoredEnd && start < end && text[end - 1] === '*') end--;
    if (!hostAnchored && start < end && text[start] === '*') {
      anchoredStart = false;
      start++;
    }

    let schemes = { http: true, https: true };
    if (anchoredStart && Object.prototype.hasOwnProperty.call(SCHEME_ONLY, text.slice(start, end))) {
      // |https:// and the like name only a scheme.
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
