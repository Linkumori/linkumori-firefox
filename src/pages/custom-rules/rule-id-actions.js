/*
 * Linkumori — src/pages/custom-rules/rule-id-actions.js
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
 * The actions of the rule list under the editor: copy a rule, rename its
 * id (keeping the old one as an alias), and switch it off or back on.
 */

import { reloadRulesAfterExclusionChange } from './import-exclusions.js';
import { updateJsonTextMateHighlighting } from './json-highlight.js';
import { updateSourceCounts } from './provider-import.js';
import {
  buildProviderPatternRuntimeRuleId,
  buildProviderRuntimeRuleId,
  getProviderRuleActivationScopeIds,
  getProviderRuleDisableKeys,
  renderProviderRuleIdControlsFromEditor,
  saveDisabledProviderRuleIds,
  saveProviderRuleIdPins,
  setProviderRuleDisabled,
  writeGeneratedRuleIdsIntoProvider
} from './rule-ids.js';
import { RULE_ID_PATTERN } from './rule-syntax.js';
import { scheduleProviderRunOrder } from './run-order.js';
import { state } from './state.js';
import { askBackground, byId, i18n, isPlainObject, modalAlert, updateEditorStatus } from './utils.js';

const INTERNAL_RULE_KEYS = ['_linkumoriActivationIds', '_linkumoriSource', '_linkumoriNoRedirect'];

// The editor's provider, or null (and the status says so) when the text is
// not JSON.
function readEditorJson(jsonEditor) {
  try {
    return { provider: JSON.parse(jsonEditor.value) };
  } catch (_) {
    updateEditorStatus('invalid', i18n('linkumori_status_invalidJson'));
    return null;
  }
}

// A rule object on its own does not say which list it belongs to, so the
// copy is wrapped in that list: { "rawRules": [ { … } ] }. This is worked
// out from where the rule is now, never stored on the rule.
function buildRuleExport(section, rule) {
  if (!isPlainObject(rule)) return { [section]: [rule] };
  const clean = { ...rule };
  INTERNAL_RULE_KEYS.forEach(key => delete clean[key]);
  return { [section]: [clean] };
}

async function copyRule(section, index) {
  const jsonEditor = byId('json-editor');
  const read = jsonEditor && readEditorJson(jsonEditor);
  if (!read) return;
  const rule = Array.isArray(read.provider?.[section]) ? read.provider[section][index] : undefined;
  if (rule === undefined) return;
  try {
    await navigator.clipboard.writeText(JSON.stringify(buildRuleExport(section, rule), null, 2));
    updateEditorStatus('valid', i18n('linkumori_customRulesEditor_ruleCopied'));
  } catch (_) {
    updateEditorStatus('error', i18n('linkumori_customRulesEditor_ruleCopyFailed'));
  }
}

// Every id and alias the provider's rules use, except the rule with this
// text in `section`.
function ruleIdsInUse(provider, section, match) {
  const used = new Set();
  const assignedIds = LinkumoriRuleIds.assignProviderRuleIds(provider);
  for (const list of LinkumoriRuleIds.RULE_ID_SECTIONS) {
    (Array.isArray(provider[list]) ? provider[list] : []).forEach((rule, index) => {
      if (list === section && LinkumoriRuleIds.getRuleText(rule) === match) return;
      const assigned = assignedIds[list][index];
      if (assigned) used.add(assigned.id);
      if (isPlainObject(rule) && Array.isArray(rule.aliases)) {
        rule.aliases.filter(alias => typeof alias === 'string').forEach(alias => used.add(alias));
      }
    });
  }
  return used;
}

// Gives the rule with this text in `section` the id `newId`, keeping
// `oldId` as an alias so settings saved under it still apply. Rules that
// shared its generated id get theirs written first, so theirs stay the
// same. Returns true if the rule was found.
function renameRuleIdInProvider(provider, section, match, oldId, newId) {
  if (!isPlainObject(provider) || !Array.isArray(provider[section])) return false;
  if (!provider[section].some(rule => LinkumoriRuleIds.getRuleText(rule) === match)) return false;
  writeGeneratedRuleIdsIntoProvider(provider, section, match, oldId);
  provider[section] = provider[section].map(rule => {
    if (LinkumoriRuleIds.getRuleText(rule) !== match) return rule;
    const next = typeof rule === 'string' ? { matchPattern: rule } : { ...rule };
    const aliases = [...new Set([...(Array.isArray(next.aliases) ? next.aliases : []), oldId])].filter(
      alias => alias && alias !== newId
    );
    const renamed = { id: newId, ...next, id: newId };
    if (aliases.length > 0) renamed.aliases = aliases;
    else delete renamed.aliases;
    return renamed;
  });
  return true;
}

// Moves disabled-rule ids and pins saved under a rule's old id to its new id.
function moveRuleIdSettings(providerName, provider, oldId, newId) {
  const renamedKeys = new Map();
  for (const scopeId of getProviderRuleActivationScopeIds(providerName, provider)) {
    const newKeys = getProviderRuleDisableKeys(scopeId, newId, providerName);
    getProviderRuleDisableKeys(scopeId, oldId, providerName).forEach((key, index) =>
      renamedKeys.set(key, newKeys[index])
    );
  }
  state.disabledProviderRuleIds = [...new Set(state.disabledProviderRuleIds.map(key => renamedKeys.get(key) || key))];
  // The rule now has its own "id", so it no longer needs a pin.
  state.providerRuleIdPins = state.providerRuleIdPins.filter(
    pin => !(pin.provider === providerName && pin.generatedId === oldId)
  );
}

// The new id typed into the prompt, or null.
async function askNewRuleId(oldId) {
  const modal = window.LinkumoriModal;
  const answer =
    typeof modal?.prompt === 'function'
      ? await modal.prompt(i18n('linkumori_customRulesEditor_renameRuleIdPrompt', oldId), oldId)
      : { confirmed: false, value: '' };
  if (!answer?.confirmed) return null;
  const newId = String(answer.value || '').trim();
  return newId && newId !== oldId ? newId : null;
}

async function renameRuleId(section, index, oldId) {
  const jsonEditor = byId('json-editor');
  if (!jsonEditor || !state.currentProvider || !oldId) return;
  const read = readEditorJson(jsonEditor);
  if (!read) return;
  const { provider } = read;
  const match = LinkumoriRuleIds.getRuleText(Array.isArray(provider?.[section]) ? provider[section][index] : undefined);
  if (!match) return;

  const newId = await askNewRuleId(oldId);
  if (!newId) return;
  if (!RULE_ID_PATTERN.test(newId)) {
    await modalAlert(i18n('linkumori_customRulesEditor_renameRuleIdInvalid', newId));
    return;
  }
  if (ruleIdsInUse(provider, section, match).has(newId)) {
    await modalAlert(i18n('linkumori_customRulesEditor_renameRuleIdTaken', newId));
    return;
  }

  renameRuleIdInProvider(provider, section, match, oldId, newId);
  jsonEditor.value = JSON.stringify(provider, null, 2);
  updateJsonTextMateHighlighting(jsonEditor);
  scheduleProviderRunOrder();

  // Saved right away when the rule is already saved, so the switched-off
  // settings moved to the new id keep matching it.
  const savedProvider = state.customRules?.providers?.[state.currentProvider];
  if (renameRuleIdInProvider(savedProvider, section, match, oldId, newId)) {
    moveRuleIdSettings(state.currentProvider, savedProvider, oldId, newId);
    await askBackground('setSetting', 'custom_rules', JSON.stringify(state.customRules));
    await saveProviderRuleIdPins();
    await saveDisabledProviderRuleIds();
    await reloadRulesAfterExclusionChange();
    updateSourceCounts();
  } else {
    state.hasUnsavedChanges = true;
  }
  updateEditorStatus(
    'valid',
    i18n(
      state.hasUnsavedChanges ? 'linkumori_status_validJsonUnsaved' : 'linkumori_customRulesEditor_ruleIdRenamed',
      newId
    )
  );
  renderProviderRuleIdControlsFromEditor();
}

// Asks whether a rule is switched off for its whole provider
// ("<provider>::<ruleId>") or only for this URL/domain pattern
// ("<scope>::<ruleId>"). Resolves with the key to store, or null when
// the dialog is dismissed. Without a pattern there is nothing to ask.
function chooseDisableKey(providerName, scopeId, ruleId) {
  const providerKey = providerName ? buildProviderRuntimeRuleId(providerName, ruleId) : '';
  const patternKey = scopeId && scopeId !== providerName ? buildProviderPatternRuntimeRuleId(scopeId, ruleId) : '';
  if (!providerKey || !patternKey) return providerKey || patternKey || null;
  const modal = window.LinkumoriModal;
  if (typeof modal?.choose !== 'function') return patternKey;
  return modal.choose(
    i18n('linkumori_customRulesEditor_disableRuleScopePrompt', ruleId),
    [
      { value: providerKey, label: i18n('linkumori_customRulesEditor_disableRuleForProvider'), detail: providerKey },
      { value: patternKey, label: i18n('linkumori_customRulesEditor_disableRuleForPattern'), detail: patternKey }
    ],
    { title: i18n('linkumori_customRulesEditor_disableRuleScopeTitle') }
  );
}

function readHiddenJson(item, selector, fallback) {
  try {
    return JSON.parse(item.querySelector(selector)?.value || JSON.stringify(fallback));
  } catch (_) {
    return fallback;
  }
}

export async function handleProviderRuleIdControlsClick(event) {
  const target = event.target;
  const copyButton = target.closest('.provider-rule-id-copy-btn');
  if (copyButton) {
    await copyRule(copyButton.dataset.section, Number(copyButton.dataset.index));
    return;
  }
  const renameButton = target.closest('.provider-rule-id-rename-btn');
  if (renameButton) {
    await renameRuleId(
      renameButton.dataset.section,
      Number(renameButton.dataset.index),
      renameButton.dataset.ruleId || ''
    );
    return;
  }
  const disable = target.closest('.provider-rule-id-disable-btn');
  if (!disable && !target.closest('.provider-rule-id-restore-btn')) return;
  const item = target.closest('.provider-rule-id-item');
  const ruleId = item?.dataset?.ruleId || item?.dataset?.runtimeId;
  if (!ruleId) return;
  const equivalentIds = readHiddenJson(item, '.provider-rule-id-disable-keys', []);
  const pinTarget = readHiddenJson(item, '.provider-rule-id-pin-target', null);
  if (!disable) {
    await setProviderRuleDisabled(ruleId, false, equivalentIds, pinTarget);
    return;
  }
  const disableKey = await chooseDisableKey(
    item.dataset.providerName || '',
    item.dataset.scopeId || '',
    item.dataset.canonicalId || ''
  );
  if (disableKey) await setProviderRuleDisabled(disableKey, true, equivalentIds, pinTarget);
}
