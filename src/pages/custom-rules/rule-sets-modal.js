/*
 * Linkumori — src/pages/custom-rules/rule-sets-modal.js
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
 * The shared rule sets dialog: edits the custom rules' "ruleSets", checked
 * together with the providers that include them.
 */

import { forgetEditorLint, lintProvider, renderProviderLint } from './lint.js';
import { providerUsesRuleSets } from './rule-sets.js';
import { scheduleProviderRunOrder } from './run-order.js';
import { state } from './state.js';
import { saveCustomRules } from './store.js';
import { byId, getLocalizedNumber, i18n, isPlainObject } from './utils.js';

const ruleSetsModal = () => byId('rule-sets-modal');

export function setupRuleSetsModal() {
  const modal = ruleSetsModal();
  if (!modal) return;
  byId('open-rule-sets-btn')?.addEventListener('click', openRuleSetsModal);
  byId('rule-sets-modal-close')?.addEventListener('click', closeRuleSetsModal);
  byId('rule-sets-cancel')?.addEventListener('click', closeRuleSetsModal);
  byId('rule-sets-save')?.addEventListener('click', saveRuleSetsFromModal);
  byId('rule-sets-json')?.addEventListener('input', () => showRuleSetsProblems(checkRuleSetsText()));
  modal.addEventListener('click', event => {
    if (event.target === modal) closeRuleSetsModal();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modal.classList.contains('show')) closeRuleSetsModal();
  });
  updateRuleSetsStatus();
}

export function updateRuleSetsStatus() {
  const status = byId('rule-sets-status');
  if (!status) return;
  const count = isPlainObject(state.customRules.ruleSets) ? Object.keys(state.customRules.ruleSets).length : 0;
  status.textContent = i18n('custom_rules_editor_rule_sets_count', getLocalizedNumber(count));
}

function openRuleSetsModal() {
  const textarea = byId('rule-sets-json');
  if (!ruleSetsModal() || !textarea) return;
  textarea.value = JSON.stringify(isPlainObject(state.customRules.ruleSets) ? state.customRules.ruleSets : {}, null, 2);
  showRuleSetsProblems(checkRuleSetsText());
  ruleSetsModal().classList.add('show');
  setTimeout(() => textarea.focus(), 0);
}

function closeRuleSetsModal() {
  if (!ruleSetsModal()) return;
  ruleSetsModal().classList.remove('show');
  byId('open-rule-sets-btn')?.focus();
}

function checkRuleSetsText() {
  const text = (byId('rule-sets-json')?.value || '').trim();
  let ruleSets;
  try {
    ruleSets = text ? JSON.parse(text) : {};
  } catch (error) {
    return {
      ruleSets: null,
      errors: [i18n('custom_rules_editor_rule_sets_json_invalid', error.message)],
      warnings: []
    };
  }
  if (!isPlainObject(ruleSets)) {
    return { ruleSets: null, errors: [i18n('custom_rules_editor_rule_sets_not_object')], warnings: [] };
  }
  const { errors, warnings } = LinkumoriRuleSets.findRuleSetProblems({
    ruleSets,
    providers: state.customRules.providers || {}
  });
  const source = { present: true, ruleSets };
  if (errors.length === 0) {
    for (const [name, provider] of Object.entries(state.customRules.providers || {})) {
      if (!providerUsesRuleSets(provider)) continue;
      const providerError = lintProvider(provider, name, source).find(problem => problem.severity === 'error');
      if (providerError) errors.push(providerError.message);
    }
  }
  return { ruleSets, errors, warnings };
}

function showRuleSetsProblems(result) {
  const list = byId('rule-sets-problems');
  const saveButton = byId('rule-sets-save');
  if (saveButton) saveButton.disabled = result.errors.length > 0;
  if (!list) return;
  const items = [
    ...result.errors.map(message => ({ message, severity: 'error' })),
    ...result.warnings.map(message => ({ message, severity: 'warning' }))
  ];
  list.hidden = items.length === 0;
  list.replaceChildren(
    ...items.map(({ message, severity }) => {
      const li = document.createElement('li');
      li.className = `json-lint-item json-lint-${severity}`;
      li.textContent = message;
      return li;
    })
  );
}

async function saveRuleSetsFromModal() {
  const result = checkRuleSetsText();
  showRuleSetsProblems(result);
  if (result.errors.length > 0 || !result.ruleSets) return;
  if (Object.keys(result.ruleSets).length > 0) state.customRules.ruleSets = result.ruleSets;
  else delete state.customRules.ruleSets;
  await saveCustomRules();
  updateRuleSetsStatus();
  closeRuleSetsModal();
  const jsonEditor = byId('json-editor');
  if (jsonEditor && state.currentProvider) {
    forgetEditorLint();
    renderProviderLint(jsonEditor.value);
    scheduleProviderRunOrder();
  }
}
