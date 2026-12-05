/*
 * Linkumori — src/pages/custom-rules/rule-test-lab.js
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
 * The rule test lab dialog: runs one URL through the active rules and
 * shows which rule changed it.
 */

import { askBackground, byId, i18n } from './utils.js';

const KEY = 'linkumori_customRulesEditor_ruleTestLab_';

// Result fields in display order: [label key suffix, result property].
const RESULT_FIELDS = [
  ['input', 'input'],
  ['output', 'output'],
  ['changed', 'changed'],
  ['matchedProvider', 'matchedProvider'],
  ['matchedRule', 'matchedRule'],
  ['patternType', 'patternType'],
  ['patternValue', 'patternValue'],
  ['action', 'action'],
  ['testedParam', 'testedParam'],
  ['matchedException', 'matchedException'],
  ['matchedDomainException', 'matchedDomainException'],
  ['matchedRedirection', 'matchedRedirection'],
  ['matchedDomainRedirection', 'matchedDomainRedirection'],
  ['matchedRuleRegex', 'matchedRuleRegex'],
  ['matchedRawRule', 'matchedRawRule'],
  ['matchedReferral', 'matchedReferral'],
  ['matchedRemoveParamRule', 'matchedRemoveParamRule'],
  ['matchedRemoveParamException', 'matchedRemoveParamException'],
  ['block', 'block']
];

export function showRuleTestLabModal() {
  const modal = byId('rule-test-modal');
  if (!modal) return;
  modal.classList.add('show');
  const input = byId('rule-test-input');
  if (input) setTimeout(() => input.focus(), 0);
}

export function hideRuleTestLabModal() {
  byId('rule-test-modal')?.classList.remove('show');
}

function showStatus(message) {
  byId('rule-test-status').textContent = message;
  byId('rule-test-output').textContent = '';
}

function formatValue(field, result) {
  const yesNo = flag => i18n(KEY + (flag ? 'value_true' : 'value_false'));
  const value = result[field];
  if (field === 'changed') return yesNo(value);
  if (field === 'block') return typeof value === 'boolean' ? yesNo(value) : i18n(KEY + 'value_none');
  return value || i18n(KEY + 'value_none');
}

function renderRuleTestResult(result) {
  const output = byId('rule-test-output');
  const status = byId('rule-test-status');
  if (!output || !status) return;
  if (result?.success !== true) {
    showStatus(result?.error || i18n(KEY + 'failed'));
    return;
  }
  status.textContent = i18n(KEY + (result.changed ? 'success_changed' : 'success_unchanged'));
  output.textContent = RESULT_FIELDS.map(
    ([label, field]) => `${i18n(KEY + 'field_' + label)}: ${formatValue(field, result)}`
  ).join('\n');
}

export async function runRuleTestLabFromUI() {
  const input = byId('rule-test-input');
  if (!input || !byId('rule-test-output') || !byId('rule-test-status')) return;

  const url = (input.value || '').trim();
  const testParam = (byId('rule-test-param-input')?.value || '').trim();
  if (!url) {
    showStatus(i18n(KEY + 'enter_url'));
    return;
  }
  byId('rule-test-status').textContent = i18n(KEY + 'testing');
  try {
    renderRuleTestResult((await askBackground('runRuleTestLab', url, testParam)) || null);
  } catch (_) {
    showStatus(i18n(KEY + 'failed'));
  }
}
