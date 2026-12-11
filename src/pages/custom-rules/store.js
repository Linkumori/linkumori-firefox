/*
 * Linkumori — src/pages/custom-rules/store.js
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

export async function saveCustomRules() {
  try {
    await askBackground('setSetting', 'custom_rules', JSON.stringify(state.customRules));
  } catch (_) {
    updateEditorStatus('error', i18n('custom_rules_editor_save_failed'));
    return;
  }
  state.hasUnsavedChanges = false;
  updateEditorStatus('saved', i18n('status_saved'));
  try {
    await askBackground('reloadCustomRules');
    await updateRulesStatus();
  } catch (_) {
  }
}

export function updateUI() {
  updateProviderList();
  updateProviderCount();
  updateRulesStatus();
  updateRuleSetsStatus();
  if (!state.currentProvider) showEmptyState();
}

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

export async function enforceRules() {
  try {
    await askBackground('restartAddon');
    flashButton(
      byId('enforce-rules-btn'),
      'check-success',
      'custom_rules_editor_enforce_success',
      'btn-success',
      2000
    );
  } catch (_) {
    flashButton(
      byId('enforce-rules-btn'),
      'warning-triangle',
      'custom_rules_editor_enforce_error',
      'btn-danger',
      3000
    );
  }
}
