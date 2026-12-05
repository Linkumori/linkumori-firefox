/*
 * Linkumori — src/background/linkumori_rule_activation.js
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
 * Rule switch state shared by the engine and rule-management pages.
 */
(function (root) {
  'use strict';
  function key(scope, id) {
    return `${scope}::${id}`;
  }
  function isEnabled(scope, rule, disabled = root.liveSettings?.linkumori_disabled_rule_ids) {
    if (rule?.active === false) return false;
    if (!rule?.id || !Array.isArray(disabled)) return true;
    const ids = [rule.id, ...(Array.isArray(rule.aliases) ? rule.aliases : [])];
    return !ids.some(id => disabled.includes(key(scope, id)));
  }
  function snapshot(providers = {}) {
    const entries = [];
    for (const [name, data] of Object.entries(providers)) {
      for (const section of ['rules', 'referral', 'rawRules', 'redirections', 'paramRedirects']) {
        (Array.isArray(data?.[section]) ? data[section] : []).forEach(rule => {
          const item = typeof rule === 'string' ? { matchPattern: rule } : rule;
          entries.push({
            scope: name,
            section,
            id: item.id || '',
            aliases: item.aliases || [],
            matchPattern: item.matchPattern || '',
            active: item.active !== false
          });
        });
      }
    }
    return entries;
  }
  root.LinkumoriRuleActivation = Object.freeze({ key, isEnabled, snapshot });
})(typeof globalThis !== 'undefined' ? globalThis : this);
