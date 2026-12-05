/*
 * Linkumori — src/shared/linkumori_privacy_policy_map.js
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
 * Privacy policy versions shown on the legal page and in Settings.
 *
 * Each entry maps a version key to its Markdown file, the message key used
 * as its label, and the label shown when that message is missing. Paths are
 * relative to the pages in ui/html/.
 * Published as globalThis.LinkumoriPrivacyPolicyMap.
 */
(function (root) {
  'use strict';

  root.LinkumoriPrivacyPolicyMap = Object.freeze({
    defaultVersion: 'en_global',
    versions: Object.freeze([
      Object.freeze({
        key: 'en_global',
        path: '../../privacy.md',
        labelKey: 'privacyVersionEnGlobal',
        label: 'English'
      })
    ])
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
