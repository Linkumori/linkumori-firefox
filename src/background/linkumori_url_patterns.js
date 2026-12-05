/*
 * Linkumori — src/background/linkumori_url_patterns.js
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
 * Every URL pattern (domainPatterns, and the pattern in front of
 * $removeparam, exceptions and redirections) is compiled once, here, into
 * one object whose match(url) says whether the pattern matches the URL.
 *
 * Matching is done by Linkumori's URL matcher
 * (src/background/linkumori_url_matcher.js), the way filter lists such as
 * uBlock Origin's are matched: a pattern is parsed once, then matched
 * against each URL.
 *
 * Linkumori's own pattern rules are kept, as changes made to the pattern
 * before the matcher parses it, or as checks that can only narrow a match:
 *
 *   ^/                "^" right before "/" takes no character, so
 *                     ||host^/path means the path starts with /path
 *   ||host            a host with nothing after it (host characters, "*"
 *                     and maybe a port) ends at the end of the host (parsed
 *                     as ||host^), so ||example.com does not match
 *                     example.com.evil.org. Text such as "&a=" or "?a"
 *                     after the host is matched as written, with nothing
 *                     added
 *   ||*.host          same as ||host
 *   ||host.           a host that starts with these labels, as in
 *                     uBlock Origin: "||www.amazon." matches
 *                     www.amazon.de, "||email-link." email-link.example.com
 *   ||host.* + rest   host on any public suffix, then the rest of the
 *                     pattern right after it: "||amazon.*" followed by
 *                     "/gp/" matches amazon.co.uk/gp/ but not
 *                     amazon.evil.com/gp/ or amazon.de/a/gp/. The suffix
 *                     comes from the Public Suffix List
 *                     (linkumori_public_suffix.js). While the list
 *                     is loading, or for a host it does not list, the
 *                     pattern is a plain wildcard: "amazon." then
 *                     anything, then the rest.
 *   ||bücher.example  the host is matched in its punycode form
 *   /body/flags       a regex tested against the URL as given
 *   *                 every URL
 *
 * A URL with no host (it does not parse, or has an empty host) matches no
 * pattern.
 *
 * Exposes globalThis.LinkumoriUrlPatterns.
 */
(function (root) {
  'use strict';

  const COMPILED_MAX = 20000;
  const URL_CACHE_MAX = 256;

  const engine = () => root.LinkumoriUrlMatcher || null;

  const NEVER = Object.freeze({ kind: 'never', hostKey: null, match: () => false });
  const ALWAYS = Object.freeze({ kind: 'all', hostKey: null, match: () => true });
  const NO_HOST_KEYS = Object.freeze(new Set());

  // ---------------------------------------------------------------------
  // URLs
  // ---------------------------------------------------------------------
  // A URL as the patterns read it: the matcher's readUrl() (null when the URL
  // has no host). Checks alternate
  // between a request URL and its page URLs, so the last few are kept,
  // then up to URL_CACHE_MAX more.
  const recentUrls = [null, null, null, null];
  const recentEntries = [null, null, null, null];
  let recentNext = 0;
  const urlCache = new Map();

  // "scheme://[user@]host" up to the end of the host, and its trailing dots.
  const HOST_TRAILING_DOTS = /^([a-z][a-z0-9+.-]*:\/\/(?:[^\/?#@]*@)?[^\/?#:.][^\/?#:]*?)\.+(?=[:\/?#]|$)/i;

  function makeUrlEntry(url) {
    const entry = { url, request: null, requestNoDots: null, hostKeys: null, urlTokens: null };
    const g = engine();
    if (!g || typeof url !== 'string' || !url) return entry;
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch (_) {
      return entry;
    }
    if (!host) return entry;
    try {
      const request = g.readUrl(url);
      if (request && request.hostname) entry.request = request;
    } catch (_) {
      /* no request: matches nothing */
    }
    // A host with trailing dots ("example.com.") names the same host, but
    // a pattern with a path (||example.com/go) is matched against the URL
    // text, where the dot sits between host and path. So the URL is also
    // read with those dots dropped (only the host changes), and a pattern
    // matches if either reading does: one that spells the dot out
    // (|https://www.example.*) still matches the first.
    if (entry.request) {
      const noDots = url.replace(HOST_TRAILING_DOTS, '$1');
      if (noDots !== url) {
        try {
          const request = g.readUrl(noDots);
          if (request && request.hostname) entry.requestNoDots = request;
        } catch (_) {
          /* the URL as given still applies */
        }
      }
    }
    return entry;
  }

  // filter.matches() on the URL as given, or with its host's trailing dots
  // dropped.
  function matchEntry(filter, entry) {
    return filter.matches(entry.request) || (entry.requestNoDots !== null && filter.matches(entry.requestNoDots));
  }

  function urlEntry(url) {
    for (let i = 0; i < 4; i++) if (recentUrls[i] === url) return recentEntries[i];
    let entry = urlCache.get(url);
    if (entry === undefined) {
      entry = makeUrlEntry(url);
      if (urlCache.size >= URL_CACHE_MAX) urlCache.clear();
      urlCache.set(url, entry);
    }
    recentUrls[recentNext] = url;
    recentEntries[recentNext] = entry;
    recentNext = (recentNext + 1) & 3;
    return entry;
  }

  // Every run of whole labels of the URL's hostname, joined with dots
  // ("a.b.c" gives a, b, c, a.b, b.c and a.b.c): what hostKey() is looked
  // up in. Labels are split at any character that cannot be in a label,
  // not only at dots. Extra keys only mean more rules are checked in full.
  // Empty when the URL has no host.
  function hostKeysOf(url) {
    const entry = urlEntry(url);
    if (!entry.request) return NO_HOST_KEYS;
    if (entry.hostKeys === null) {
      const labels = entry.request.hostname.split(/[^a-z0-9_-]+/).filter(Boolean);
      const keys = new Set();
      for (let i = 0; i < labels.length; i++) {
        let key = labels[i];
        keys.add(key);
        for (let j = i + 1; j < labels.length; j++) {
          key += '.' + labels[j];
          keys.add(key);
        }
      }
      entry.hostKeys = keys;
    }
    return entry.hostKeys;
  }

  const URL_TOKEN = /[a-z0-9]+/g;

  function urlTokensOf(url) {
    const entry = urlEntry(url);
    if (entry.urlTokens === null) {
      // Use the very same string that the pattern matcher sees. Include
      // its alternate reading too when the URL has trailing host dots.
      const tokens = new Set();
      for (const request of [entry.request, entry.requestNoDots]) {
        if (!request) continue;
        for (const token of request.url.match(URL_TOKEN) || []) tokens.add(token);
        // Host-anchored filters see ASCII labels even for an input
        // URL written with a Unicode or percent-escaped hostname.
        for (const token of request.hostname.match(URL_TOKEN) || []) tokens.add(token);
      }
      entry.urlTokens = tokens;
    }
    return entry.urlTokens;
  }

  // Only return whole tokens that the compiled pattern must match. A word
  // next to a wildcard or an unanchored edge can match part of a URL token
  // (e.g. "ads*" in "ads2"). A separator (^) consumes a non-token
  // character or reaches the end of the string. Full regexes stay unindexed.
  function urlTokenCandidates(filter) {
    const pattern = filter.text;
    const leftAnchored = filter.anchoredStart && !filter.hostAnchored;
    const rightAnchored = filter.anchoredEnd;
    const tokens = new Set();
    for (const match of pattern.matchAll(URL_TOKEN)) {
      const token = match[0];
      const start = match.index;
      const end = start + token.length;
      if (start === 0 ? !leftAnchored : pattern[start - 1] === '*') continue;
      if (end === pattern.length ? !rightAnchored : pattern[end] === '*') continue;
      tokens.add(token);
    }
    return [...tokens];
  }

  // ---------------------------------------------------------------------
  // Patterns
  // ---------------------------------------------------------------------
  const compiledCache = new Map();

  function toPunycodeHost(host) {
    if (!/[^\x00-\x7f]/.test(host)) return host;
    try {
      return new URL('http://' + host).hostname;
    } catch (_) {
      return host;
    }
  }

  // A pattern that Linkumori reads as a regex: /body/ or /body/flags with
  // flag letters only (a path such as /click is not one).
  function compileRegexLiteral(p) {
    if (p.charAt(0) !== '/') return null;
    const closingSlash = p.lastIndexOf('/');
    if (closingSlash <= 0) return null;
    const flags = p.slice(closingSlash + 1);
    if (!/^[a-z]*$/i.test(flags)) return null;
    let re;
    try {
      re = new RegExp(p.slice(1, closingSlash), flags.replace(/[gy]/g, ''));
    } catch (_) {
      return null;
    }
    return {
      kind: 'regex',
      hostKey: null,
      match(url) {
        return !!urlEntry(url).request && re.test(url);
      }
    };
  }

  // The labels every URL a ||host filter matches has in its hostname, as
  // a run of whole labels, or null when there are none to rely on (no
  // host anchor). This follows the matcher's hostname matching: the
  // filter's host must sit in the URL's hostname on label boundaries,
  // except that a dot at either end of it, or a "*" right after it,
  // leaves that end open. So a leading or trailing dot is dropped (the
  // labels next to it are still whole), and before a "*" the last label
  // is dropped (it may continue: ||img*.nga matches img4.nga).
  // Like uBlock Origin's per-hostname filter buckets: a filter whose key
  // is not among the URL's hostKeysOf() cannot match it.
  function hostKeyOf(filter) {
    if (!filter.hostAnchored) return null;
    let host = filter.host.replace(/^\.+/, '');
    if (host.endsWith('.')) host = host.replace(/\.+$/, '');
    else if (filter.text.charCodeAt(0) === 42) {
      const dot = host.lastIndexOf('.');
      host = dot === -1 ? '' : host.slice(0, dot);
    }
    return host && host.indexOf('..') === -1 ? host : null;
  }

  function compileUncached(pattern) {
    const g = engine();
    let p = String(pattern || '').trim();
    if (!p) return NEVER;
    if (p === '*') return ALWAYS;
    const regex = compileRegexLiteral(p);
    if (regex) return regex;
    if (!g) return NEVER;

    p = p.toLowerCase();
    // "^" right before "/" takes no character in Linkumori: ||host^/go
    // is ||host/go, "the path starts with /go". (uBlock Origin would want
    // a separator and then a "/".)
    p = p.split('^/').join('/');
    let anySuffixBase = null;
    let anySuffixRest = null;
    if (p.startsWith('||')) {
      let body = p.slice(2);
      if (body.startsWith('*.')) body = body.slice(2);
      // Only a host: host characters and "*" (a Unicode host too), and
      // maybe a port. Anything else after the host (a path, "?", "&",
      // "=", "#", ...) is part of the URL to match, not a host.
      const hostOnly = /^[a-z0-9_.*\u0080-\uffff-]+(?::[0-9]+)?$/.test(body);
      const hostRun = body.match(/^[^\/^|*?#:]*/)[0];
      let host = toPunycodeHost(hostRun);
      let rest = body.slice(hostRun.length);
      // ||host.* : host on any public suffix.
      if (
        host.endsWith('.') &&
        host.length > 1 &&
        rest.startsWith('*') &&
        (rest.length === 1 || /[\/^|?#:]/.test(rest.charAt(1)))
      ) {
        anySuffixBase = host.slice(0, -1);
        anySuffixRest = rest.slice(1);
        if (hostOnly && anySuffixRest === '') anySuffixRest = '^';
      }
      // ||host : ends at the end of the host. Not ||host. (a trailing
      // dot), which uBlock Origin reads as a host starting
      // with those labels: "||www.amazon." is www.amazon.de and
      // www.amazon.co.uk, "||email-link." is email-link.example.com.
      const hostEndsWithDot = rest === '' && host.endsWith('.');
      if (hostOnly && !hostEndsWithDot && !rest.endsWith('^') && !rest.endsWith('|')) rest += '^';
      p = '||' + host + rest;
    }

    let filter = null;
    try {
      filter = g.compilePattern(p);
    } catch (_) {
      filter = null;
    }
    if (!filter) return NEVER;

    if (anySuffixBase === null) {
      const hostKey = hostKeyOf(filter);
      return {
        kind: 'pattern',
        hostKey,
        getUrlTokenCandidates: !filter.isRegexLiteral ? () => urlTokenCandidates(filter) : null,
        match(url) {
          const entry = urlEntry(url);
          return !!entry.request && matchEntry(filter, entry);
        }
      };
    }

    // ||host.*rest: the generic filter must match, the host must be base + "." + a public suffix, and
    // ||base.<that suffix>rest must match too.
    const bySuffix = new Map();
    const filterForSuffix = suffix => {
      let f = bySuffix.get(suffix);
      if (f === undefined) {
        try {
          f = g.compilePattern('||' + anySuffixBase + '.' + suffix + anySuffixRest);
        } catch (_) {
          f = null;
        }
        if (bySuffix.size >= 64) bySuffix.clear();
        bySuffix.set(suffix, f);
      }
      return f;
    };
    return {
      kind: 'anySuffix',
      hostKey: hostKeyOf(filter),
      // The generic filter must match before the suffix check runs.
      getUrlTokenCandidates: () => urlTokenCandidates(filter),
      match(url) {
        const entry = urlEntry(url);
        const request = entry.request;
        if (!request || !matchEntry(filter, entry)) return false;
        let parsed;
        try {
          parsed = g.parseDomain(request.hostname);
        } catch (_) {
          parsed = null;
        }
        const suffix = parsed && parsed.publicSuffix;
        // No suffix: the Public Suffix List is still loading, or it
        // does not list this host (localhost, .lan). Fall back to the
        // plain wildcard match
        // ("amazon." then anything), which the generic filter is.
        if (!suffix) return true;
        if (request.hostname.length <= suffix.length + 1) return false;
        const beforeSuffix = request.hostname.slice(0, -(suffix.length + 1));
        if (beforeSuffix !== anySuffixBase && !beforeSuffix.endsWith('.' + anySuffixBase)) return false;
        const exact = filterForSuffix(suffix);
        return !!exact && matchEntry(exact, entry);
      }
    };
  }

  function compile(pattern) {
    const key = String(pattern || '');
    let compiled = compiledCache.get(key);
    if (compiled === undefined) {
      compiled = compileUncached(key);
      if (compiledCache.size >= COMPILED_MAX) compiledCache.clear();
      compiledCache.set(key, compiled);
    }
    return compiled;
  }

  function matches(pattern, url) {
    return compile(pattern).match(url);
  }

  // The pattern's host labels (see hostKeyOf), or null.
  function hostKey(pattern) {
    return compile(pattern).hostKey;
  }

  // The URL's host labels as a Set (see hostKeysOf), for callers that
  // test many keys against one URL. Do not change it.
  function hostKeys(url) {
    return hostKeysOf(url);
  }

  function clearCaches() {
    compiledCache.clear();
    urlCache.clear();
    for (let i = 0; i < 4; i++) {
      recentUrls[i] = null;
      recentEntries[i] = null;
    }
  }

  root.LinkumoriUrlPatterns = Object.freeze({
    compile,
    matches,
    hostKey,
    hostKeys,
    urlTokens: urlTokensOf,
    clearCaches,
    isReady: () => !!engine()
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
