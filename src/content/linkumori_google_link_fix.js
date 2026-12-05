/*
 * Linkumori — src/content/linkumori_google_link_fix.js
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
 * Google search link fix: the site profile for linkumori_search_link_cleaner.js,
 * which loads first.
 *
 * Google sends result clicks through google.<tld>/url (and image results
 * through /imgres), carrying the real address in a query parameter, and
 * switches a link to that redirect with its page function rwt() and the
 * data-cthref attribute when the pointer reaches it.
 */
(function () {
  'use strict';
  globalThis.LinkumoriSearchLinks?.install({
    redirectHost: /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/i,
    redirectPaths: ['/url', '/imgres'],
    destinationParams: ['url', 'q', 'imgrefurl'],
    trackingAttributes: ['data-cthref', 'ping'],
    pageFunctions: { rwt: true }
  });
})();
