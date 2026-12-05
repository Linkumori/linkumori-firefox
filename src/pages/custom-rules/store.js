/*
 * Linkumori — src/pages/custom-rules/store.js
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
 * Loading and saving the custom rules, refreshing the page from them, and
 * "Enforce rules" (restarting the add-on).
 */

import { showEmptyState } from './provider-actions.js';
import { updateProviderCount, updateProviderList } from './provider-list.js';
import { loadDisabledProviderRuleIds } from './rule-ids.js';
import { updateRuleSetsStatus } from './rule-sets-modal.js';
import { updateRulesStatus } from './rules-status.js';
import { state } from './state.js';
import { askBackground, byId, editorIcon, i18n, setHTMLContent, updateEditorStatus } from './utils.js';

// The stored custom rules (a JSON string or an object); a value without
// providers counts as none.
function readStoredRules(stored) {
  if (!stored) return { providers: {} };
  const data = typeof stored === 'string' ? JSON.parse(stored) : stored;
  return data.providers ? data : { providers: {} };
}

export async function loadCustomRules() {
  try {
    await loadDisabledProviderRuleIds();
    state.customRules = readStoredRules(await askBackground('getSetting', 'custom_rules'));
    updateUI();
  } catch (_) {
    state.customRules = { providers: {} };
    updateUI();
  }
}

// Stores the custom rules and has the background reload them.
export async function saveCustomRules() {
  try {
    await askBackground('setSetting', 'custom_rules', JSON.stringify(state.customRules));
  } catch (_) {
    updateEditorStatus('error', i18n('linkumori_status_saveFailed'));
    return;
  }
  state.hasUnsavedChanges = false;
  updateEditorStatus('saved', i18n('linkumori_status_saved'));
  try {
    await askBackground('reloadCustomRules');
    await updateRulesStatus();
  } catch (_) {
    // The background may not support reloading.
  }
}

export function updateUI() {
  updateProviderList();
  updateProviderCount();
  updateRulesStatus();
  updateRuleSetsStatus();
  if (!state.currentProvider) showEmptyState();
}

// Shows `icon` and a message on the button for `duration` ms in place of
// `btn-info`, then restores it.
function flashButton(button, icon, messageKey, className, duration) {
  const original = button.innerHTML;
  setHTMLContent(
    button,
    `
            ${editorIcon(icon, 14)}
            <span>${i18n(messageKey)}</span>
        `
  );
  button.classList.remove('btn-info');
  button.classList.add(className);
  setTimeout(() => {
    setHTMLContent(button, original);
    button.classList.remove(className);
    button.classList.add('btn-info');
  }, duration);
}

// Restarts the add-on so every rule change applies.
export async function enforceRules() {
  try {
    await askBackground('restartAddon');
    flashButton(
      byId('enforce-rules-btn'),
      'check-success',
      'linkumori_customRulesEditor_enforceSuccess',
      'btn-success',
      2000
    );
  } catch (_) {
    flashButton(
      byId('enforce-rules-btn'),
      'warning-triangle',
      'linkumori_customRulesEditor_enforceError',
      'btn-danger',
      3000
    );
  }
}
