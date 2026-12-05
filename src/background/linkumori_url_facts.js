/*
 * Linkumori — src/background/linkumori_url_facts.js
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
 * Facts about a URL the background needs before cleaning it. Published as
 * globalThis.LinkumoriUrlFacts.
 */
(function (root) {
  'use strict';
  function parse(value) {
    try {
      return new URL(value);
    } catch (_) {
      return null;
    }
  }

  // "localhost", or an IP address IP-Ranger calls private (RFC 1918, CGNAT,
  // ULA, loopback) or special-use (link-local, multicast, broadcast,
  // reserved), IPv4-mapped IPv6 included. Host names are never resolved.
  function isLocalNetwork(value) {
    const host = parse(value)?.hostname.toLowerCase() || '';
    if (host === 'localhost') return true;
    const looksLikeAddress = /^[0-9.]+$/.test(host) || host.includes(':');
    const ranger = root.IP;
    if (!looksLikeAddress || !ranger?.isValid?.(host)) return false;
    try {
      const address = ranger.address(host);
      return address.isPrivate() || address.isSpecial();
    } catch (_) {
      return false;
    }
  }

  // How many parameters a URL carries: its query, plus a "?…" query inside
  // the fragment ("#/page?a=1&b=2"). A fragment starting "#?" is not counted.
  function parameterCount(value) {
    const url = parse(value);
    if (!url) return 0;
    let count = [...url.searchParams.keys()].length;
    const fragment = url.hash;
    const queryStart = fragment.startsWith('#?') ? -1 : fragment.indexOf('?');
    if (queryStart >= 0)
      count += fragment
        .slice(queryStart + 1)
        .split('&')
        .filter(Boolean).length;
    return count;
  }

  root.LinkumoriUrlFacts = Object.freeze({ isLocalNetwork, parameterCount });
})(typeof globalThis !== 'undefined' ? globalThis : this);
