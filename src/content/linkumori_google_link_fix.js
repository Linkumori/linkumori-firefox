/*
 * Linkumori — src/content/linkumori_google_link_fix.js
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
