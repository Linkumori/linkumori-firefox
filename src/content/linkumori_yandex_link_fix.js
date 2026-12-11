/*
 * Linkumori — src/content/linkumori_yandex_link_fix.js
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
