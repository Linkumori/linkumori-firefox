/*
 * Linkumori — src/content/linkumori_yandex_link_fix.js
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
 * Yandex search link fix: the site profile for linkumori_search_link_cleaner.js,
 * which loads first.
 *
 * Yandex counts result clicks with its page function _borschik and the
 * data-counter / data-cthref attributes, and redirect links carry the real
 * address in their `url` parameter.
 */
(function () {
  'use strict';
  globalThis.LinkumoriSearchLinks?.install({
    redirectHost: /(^|\.)yandex\.[a-z]{2,3}(\.[a-z]{2})?$/i,
    redirectPaths: null,
    destinationParams: ['url'],
    trackingAttributes: ['data-counter', 'data-cthref'],
    pageFunctions: { _borschik: false }
  });
})();
