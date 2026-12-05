/*
 * Linkumori — src/pages/custom-rules/rule-sets-modal.js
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
  status.textContent = i18n('linkumori_customRulesEditor_ruleSetsCount', getLocalizedNumber(count));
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

// { ruleSets, errors, warnings } for the text in the dialog, checked with
// the saved providers.
function checkRuleSetsText() {
  const text = (byId('rule-sets-json')?.value || '').trim();
  let ruleSets;
  try {
    ruleSets = text ? JSON.parse(text) : {};
  } catch (error) {
    return {
      ruleSets: null,
      errors: [i18n('linkumori_customRulesEditor_ruleSetsJsonInvalid', error.message)],
      warnings: []
    };
  }
  if (!isPlainObject(ruleSets)) {
    return { ruleSets: null, errors: [i18n('linkumori_customRulesEditor_ruleSetsNotObject')], warnings: [] };
  }
  const { errors, warnings } = LinkumoriRuleSets.findRuleSetProblems({
    ruleSets,
    providers: state.customRules.providers || {}
  });
  // Each provider that includes a set is checked with the set written out.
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
  // The open provider's checks and run order depend on the sets.
  const jsonEditor = byId('json-editor');
  if (jsonEditor && state.currentProvider) {
    forgetEditorLint();
    renderProviderLint(jsonEditor.value);
    scheduleProviderRunOrder();
  }
}
