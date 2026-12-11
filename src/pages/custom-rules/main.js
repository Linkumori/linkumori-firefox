/*
 * Linkumori — src/pages/custom-rules/main.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Entry point of the custom rules editor (the Custom Rules tab of
 * ui/html/settings.html).
 */

import { initializeApp, initializeI18n, initializeTheme } from './app.js';
import { isDisabledRulesPageShown, renderDisabledRulesPageContent } from './disabled-rules-page.js';
import { loadDisabledProviderRuleIds, loadProviderSnapshot } from './rule-ids.js';
import { updateRulesStatus } from './rules-status.js';
import { THEME_STORAGE_KEY, normalizeTheme, syncBootstrapTheme } from './utils.js';

const RULE_STORAGE_KEYS = [
  'LinkumoriRulesData',
  'custom_rules',
  'linkumori_disabled_rule_ids',
  'linkumori_rule_id_pins',
  'mergeStats',
  'rulesLoadState'
];

initializeTheme();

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
    if (isDisabledRulesPageShown()) {
      Promise.all([loadDisabledProviderRuleIds(), loadProviderSnapshot()])
        .then(() => renderDisabledRulesPageContent())
        .catch(() => {});
    }
  });
}
