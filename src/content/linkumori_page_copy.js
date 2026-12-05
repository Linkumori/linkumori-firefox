/*
 * Linkumori — src/content/linkumori_page_copy.js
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
