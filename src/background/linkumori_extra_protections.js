/*
 * Linkumori — src/background/linkumori_extra_protections.js
 * Copyright (c) 2025–2026 Subham Mahesh
 * License-Identifier: Apache-2.0
 *
 * Licensed under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 *     licenses/Apache-2.0.txt
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 *
 * The optional protections that work alongside URL cleaning, each behind
 * its own setting. They read other background modules only when they run,
 * after every module has loaded.
 *
 * CNAME uncloaking: Firefox DNS alias replay. When a request's host is an
 * alias of a tracker on another domain, the request is checked again under
 * the tracker's name. Published as globalThis.LinkumoriDNS.
 *
 * History API cleaning: clean URLs that pages push with the History API.
 * Published as globalThis.syncHistoryCleaner(), which attaches or detaches
 * the listener to match the settings.
 *
 * ETag filtering: the opaque part of each ETag a server sends is replaced
 * by random characters, so the tag cannot identify the browser on the next
 * request. Registered while loading. Published as
 * globalThis.LinkumoriEntityTag.anonymize() for tests.
 */
(function (root) {
  'use strict';

  const TTL_MS = 10 * 60 * 1000;
  const MAX_ENTRIES = 512;
  const cache = new Map();

  function normalizeHost(value) {
    return String(value || '')
      .trim()
      .toLowerCase()
      .replace(/\.$/, '');
  }
  function hostOf(value) {
    try {
      return normalizeHost(new URL(String(value || '')).hostname);
    } catch (_) {
      return '';
    }
  }
  function isIP(host) {
    if (!host) return false;
    if (host.startsWith('[') && host.endsWith(']')) return true;
    if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) return host.split('.').every(part => Number(part) <= 255);
    return false;
  }
  function registrableDomain(host) {
    try {
      const psl = root.linkumoriPsl;
      const normalized = psl?.normalizeHostnameNoExtract?.(host) || host;
      const parsed = psl?.parseNormalizedHostname?.(normalized);
      if (parsed?.domain) return parsed.domain;
    } catch (_) {}
    return host;
  }
  function isProxy(request) {
    const proxy = request?.proxyInfo;
    if (!proxy || typeof proxy !== 'object') return false;
    if (proxy.proxyDNS) return true;
    const type = String(proxy.type || 'direct').toLowerCase();
    return !!type && type !== 'direct';
  }
  function cacheGet(host) {
    const value = cache.get(host);
    if (!value) return null;
    if (value.expiresAt <= Date.now()) {
      cache.delete(host);
      return null;
    }
    return value;
  }
  function cacheSet(host, value) {
    cache.delete(host);
    cache.set(host, value);
    while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value);
  }
  async function resolveCanonicalName(host) {
    const cached = cacheGet(host);
    if (cached) return cached.promise ? await cached.promise : cached.target;
    if (!root.browser?.dns?.resolve) return '';
    const promise = root.browser.dns
      .resolve(host, ['canonical_name'])
      .then(result => normalizeHost(result?.canonicalName || result?.canonical_name || ''))
      .catch(() => '');
    cacheSet(host, { promise, expiresAt: Date.now() + TTL_MS });
    const target = await promise;
    cacheSet(host, { target, expiresAt: Date.now() + TTL_MS });
    return target;
  }
  function shouldCheck(request, host) {
    if (!request || request.linkumoriAliasURL || root.liveSettings?.linkumoriCNAMEUncloakEnabled === false)
      return false;
    if (!/^https?:\/\//i.test(request.url || '') || !host || isIP(host)) return false;
    if (request.type === 'main_frame' || isProxy(request)) return false;
    if (root.liveSettings?.cnameIgnoreRootDocument !== false) {
      const documentHost = hostOf(request.documentUrl || request.originUrl || '');
      if (documentHost && documentHost === host) return false;
    }
    return true;
  }
  function canonicalURL(input, canonicalHost, fullURL) {
    try {
      const url = new URL(input);
      url.hostname = canonicalHost;
      if (!fullURL) {
        url.pathname = '/';
        url.search = '';
        url.hash = '';
      }
      return url.href;
    } catch (_) {
      return '';
    }
  }
  function restoreAliasHost(target, originalUrl) {
    try {
      const cleaned = new URL(target);
      const original = new URL(originalUrl);
      cleaned.hostname = original.hostname;
      return cleaned.href;
    } catch (_) {
      return target;
    }
  }
  async function replayCNAMEIfNeeded(request, replay) {
    const aliasHost = hostOf(request?.url);
    if (!shouldCheck(request, aliasHost) || typeof replay !== 'function') return null;
    const canonicalHost = await resolveCanonicalName(aliasHost);
    if (!canonicalHost || canonicalHost === aliasHost) return null;
    if (registrableDomain(canonicalHost) === registrableDomain(aliasHost)) return null;
    const fullURL =
      root.liveSettings?.cnameReplayFullURL === true && root.liveSettings?.cnameIgnoreRootDocument === false;
    const aliasUrl = canonicalURL(request.url, canonicalHost, fullURL);
    if (!aliasUrl) return null;
    const result = await replay({ ...request, url: aliasUrl, linkumoriAliasURL: true });
    if (!result || (!result.redirectUrl && !result.cancel)) return null;
    if (result.cancel) return { cancel: true, cname: canonicalHost };
    return { ...result, redirectUrl: restoreAliasHost(result.redirectUrl, request.url), cname: canonicalHost };
  }

  root.LinkumoriDNS = Object.freeze({
    replayCNAMEIfNeeded,
    resolveCanonicalName,
    clearCache: () => cache.clear()
  });

  let attached = false;
  function tabPaused(details) {
    if (!(details.tabId >= 0)) return false;
    let host = '';
    try {
      host = new URL(details.url).hostname;
    } catch (_) {
      return false;
    }
    const list = root.getTemporaryTabWhitelistForTab?.(details.tabId) || [];
    return !!root.LinkumoriHostPatterns?.listMatches(list, host);
  }
  async function onHistory(details) {
    if (!root.isCleaningStarted?.() || root.liveSettings?.historyCleaningEnabled === false) return;
    if (root.liveSettings?.cleaningEnabled === false || root.isTemporarilyPaused?.()) return;
    if (root.isWhitelisted?.({ url: details.url, tabId: details.tabId, type: 'main_frame' }) || tabPaused(details))
      return;
    if (root.isHistoryWhitelisted?.(details.url)) return;
    const result = await root.cleanLink(details.url, {
      type: 'history',
      method: 'GET',
      tabId: details.tabId,
      frameId: details.frameId
    });
    const clean = typeof result === 'string' ? result : result?.url;
    if (!clean || clean === details.url) return;
    try {
      await root.browser.scripting.executeScript({
        target: { tabId: details.tabId, frameIds: details.frameId ? [details.frameId] : undefined },
        args: [details.url, clean],
        func: (before, after) => {
          if (location.href === before) history.replaceState(history.state, '', after);
        }
      });
    } catch (_) {}
  }
  function syncHistoryCleaner() {
    const event = root.browser?.webNavigation?.onHistoryStateUpdated;
    if (!event) return;
    if (root.liveSettings?.historyCleaningEnabled === false && attached) {
      event.removeListener(onHistory);
      attached = false;
    } else if (root.liveSettings?.historyCleaningEnabled !== false && !attached) {
      event.addListener(onHistory, { url: [{ schemes: ['http', 'https'] }] });
      attached = true;
    }
  }
  root.syncHistoryCleaner = syncHistoryCleaner;

  // Entity tags follow RFC 9110, section 8.8.3: an optional "W/" weak
  // marker, then an opaque value in double quotes. The marker and quotes
  // say how the server may compare the tag, so they are kept as sent; the
  // opaque characters, which a server can use to recognise the browser, are
  // swapped for random ones of the same count. A header that does not fit
  // that form is replaced by a strong tag of the same size.
  const ENTITY_TAG = /^(W\/)?"([^"]*)"$/;
  const OPAQUE_CHARACTERS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const MAX_OPAQUE_LENGTH = 1024;
  function randomOpaque(count) {
    const picks = crypto.getRandomValues(new Uint32Array(Math.min(count, MAX_OPAQUE_LENGTH)));
    let opaque = '';
    for (const pick of picks) opaque += OPAQUE_CHARACTERS[pick % OPAQUE_CHARACTERS.length];
    return opaque;
  }
  function anonymizeEntityTag(value) {
    const text = String(value ?? '').trim();
    const parts = ENTITY_TAG.exec(text);
    if (!parts) return `"${randomOpaque(text.length)}"`;
    const [, weakMarker = '', opaque] = parts;
    return `${weakMarker}"${randomOpaque(opaque.length)}"`;
  }
  root.LinkumoriEntityTag = Object.freeze({ anonymize: anonymizeEntityTag });
  function replaceETagHeader(details) {
    if (
      !root.isCleaningStarted?.() ||
      !root.liveSettings.etagReplacementEnabled ||
      root.liveSettings.cleaningEnabled === false
    )
      return undefined;
    if (root.isTemporarilyPaused?.()) return undefined;
    if (root.liveSettings.skipLocalNetwork && root.LinkumoriUrlFacts.isLocalNetwork(details.url)) return undefined;
    if (root.isWhitelisted?.(details)) return undefined;
    const headers = Array.isArray(details.responseHeaders) ? details.responseHeaders : [];
    const index = headers.findIndex(header => String(header?.name || '').toLowerCase() === 'etag');
    if (index < 0) return undefined;
    headers[index] = { ...headers[index], value: anonymizeEntityTag(headers[index].value) };
    root.LinkumoriActivity.record(
      details.url,
      details.url,
      root.LinkumoriRuntime.message('e_tag_filtering_log') || 'ETag filtered',
      {
        logCategory: 'feature',
        requestMethod: details.method || null,
        requestType: details.type || null,
        tabId: Number.isInteger(details.tabId) ? details.tabId : -1
      },
      details
    );
    return { responseHeaders: headers };
  }
  root.browser.webRequest.onHeadersReceived.addListener(replaceETagHeader, { urls: ['<all_urls>'] }, [
    'blocking',
    'responseHeaders'
  ]);
})(typeof globalThis !== 'undefined' ? globalThis : this);
