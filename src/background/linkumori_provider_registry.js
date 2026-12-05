/*
 * Linkumori — src/background/linkumori_provider_registry.js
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
 * Hostname lookup for the compiled provider list.
 */
(function (root) {
  'use strict';
  const CACHE_LIMIT = 512;
  function build(providers) {
    const byToken = new Map(),
      globalProviders = [];
    for (const provider of providers || []) {
      const keys = provider.getLookupTokens();
      if (!keys.length) {
        globalProviders.push(provider);
        continue;
      }
      for (const key of keys) {
        if (!byToken.has(key)) byToken.set(key, []);
        byToken.get(key).push(provider);
      }
    }
    return {
      providers: (providers || []).slice(),
      byToken,
      globalProviders,
      positions: new Map((providers || []).map((provider, index) => [provider, index])),
      candidatesByHost: new Map()
    };
  }
  function candidates(registry, url) {
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch (_) {
      return [];
    }
    if (!registry) return [];
    const cached = registry.candidatesByHost.get(host);
    if (cached) return cached;
    const keys = root.LinkumoriUrlPatterns.hostKeys(url);
    const out = new Set(registry?.globalProviders || []);
    for (const key of keys) for (const provider of registry?.byToken.get(key) || []) out.add(provider);
    // Sorting just the matching providers preserves source order without
    // scanning the entire registry on each request. A rebuild owns a new cache.
    const candidates = Object.freeze(
      Array.from(out).sort((a, b) => registry.positions.get(a) - registry.positions.get(b))
    );
    if (registry.candidatesByHost.size >= CACHE_LIMIT)
      registry.candidatesByHost.delete(registry.candidatesByHost.keys().next().value);
    registry.candidatesByHost.set(host, candidates);
    return candidates;
  }
  root.LinkumoriProviderRegistry = Object.freeze({ build, candidates });
})(typeof globalThis !== 'undefined' ? globalThis : this);
