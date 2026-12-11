/*
 * Linkumori — src/content/linkumori_page_copy.js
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
 * Injected into a tab by the "Copy clean link" menu item: puts the cleaned
 * link on the clipboard from inside the page, which needs no clipboard
 * permission because the user has just clicked the menu. Defines
 * globalThis.linkumoriCopyText(text) in the injected script's world.
 */
(function (root) {
  'use strict';
  root.linkumoriCopyText = text => {
    const clipboard = root.navigator?.clipboard;
    if (typeof clipboard?.writeText !== 'function') return Promise.resolve(false);
    return clipboard.writeText(String(text)).then(
      () => true,
      () => false
    );
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
