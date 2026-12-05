/*
 * Linkumori — src/pages/custom-rules/main.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Entry point of the custom rules editor (ui/html/custom-rules.html).
 */

import { initializeApp, initializeI18n, initializeTheme } from './app.js';
import { renderDisabledRulesPageContent } from './disabled-rules-page.js';
import { loadDisabledProviderRuleIds, loadProviderSnapshot } from './rule-ids.js';
import { updateRulesStatus } from './rules-status.js';
import { THEME_STORAGE_KEY, byId, normalizeTheme, syncBootstrapTheme } from './utils.js';

// Keys whose change means the loaded rules or rule switches changed.
const RULE_STORAGE_KEYS = [
  'LinkumoriRulesData',
  'custom_rules',
  'linkumori_disabled_rule_ids',
  'linkumori_rule_id_pins',
  'mergeStats',
  'rulesLoadState'
];

// Apply the saved theme as early as possible, then again once the DOM exists.
initializeTheme();

// Start the editor once the DOM is ready and translations have loaded (or failed).
document.addEventListener('DOMContentLoaded', () => {
  initializeTheme();
  if (typeof LinkumoriI18n === 'undefined' || !LinkumoriI18n.ready) {
    initializeApp();
    return;
  }
  LinkumoriI18n.ready()
    .then(() => {
      initializeI18n();
      initializeApp();
    })
    .catch(error => {
      console.error('Error waiting for LinkumoriI18n:', error);
      initializeApp();
    });
});

// Follow theme changes made on other pages, and refresh the rules status (and
// the disabled rules view when open) whenever stored rules change.
if (typeof browser !== 'undefined' && browser.storage?.onChanged) {
  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const theme = changes[THEME_STORAGE_KEY]?.newValue;
    if (theme) {
      document.documentElement.setAttribute('data-theme', normalizeTheme(theme));
      syncBootstrapTheme(theme);
    }
    if (!RULE_STORAGE_KEYS.some(key => Object.prototype.hasOwnProperty.call(changes, key))) return;
    void updateRulesStatus();
    if (byId('disabled-rules-view')?.classList.contains('active')) {
      Promise.all([loadDisabledProviderRuleIds(), loadProviderSnapshot()])
        .then(() => renderDisabledRulesPageContent())
        .catch(() => {});
    }
  });
}
