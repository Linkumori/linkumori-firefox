/*
 * Linkumori — src/pages/custom-rules/rules-status.js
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
 * The rules status sidebar: provider counts, how the rules were loaded,
 * and the rule defaults each loaded source applies.
 */

import { loadDisabledProviderRuleIds } from './rule-ids.js';
import { state } from './state.js';
import { askBackground, byId, getLocalizedNumber, i18n } from './utils.js';

// Translation keys for the background's rulesLoadState values; an unknown
// state is shown as it is.
const LOAD_STATE_KEYS = Object.freeze({
  remote_verified: 'linkumori_hashStatus_remote_verified',
  remote_built_in_merged: 'linkumori_hashStatus_remote_built_in_merged',
  remote_built_in_merged_custom: 'linkumori_hashStatus_remote_built_in_merged_custom',
  remote_failed: 'linkumori_hashStatus_remote_failed',
  hash_url_missing: 'linkumori_hashStatus_hash_url_missing',
  remote_rules_loaded: 'linkumori_remote_rules_loaded',
  remote_custom_rules_merged: 'linkumori_hash_status_remote_custom_merged',
  bundled_rules_loaded: 'linkumori_status_builtinOnly',
  bundled_rules_fallback: 'linkumori_hashStatus_bundled_rules_fallback',
  custom_only_loaded: 'linkumori_hashStatus_custom_only_loaded',
  custom_only_no_rules: 'linkumori_hashStatus_custom_only_no_rules',
  bundled_fallback_loaded: 'linkumori_hashStatus_bundled_fallback_loaded',
  fallback_rules_used: 'linkumori_status_usingFallback',
  fallback_rules_used_after_remote_failure: 'linkumori_hashStatus_fallback_rules_used_after_remote_failure',
  fallback_rules_loaded: 'linkumori_fallback_rules_loaded',
  cached_rules_used: 'linkumori_status_usingCached',
  cache_remote_rules_after_remote_failure: 'linkumori_hashStatus_cache_remote_rules_after_remote_failure',
  cache_remote_rules_after_bundled_failure: 'linkumori_hashStatus_cache_remote_rules_after_bundled_failure',
  cache_remote_built_in_merged: 'linkumori_hashStatus_cache_remote_built_in_merged',
  cache_remote_custom_rules_after_remote_failure: 'linkumori_hashStatus_cache_remote_custom_rules_after_remote_failure',
  cache_remote_custom_rules_after_bundled_failure:
    'linkumori_hashStatus_cache_remote_custom_rules_after_bundled_failure',
  cache_remote_built_in_merged_custom: 'linkumori_hashStatus_cache_remote_built_in_merged_custom',
  custom_rules_merged: 'linkumori_status_customMerged',
  custom_rules_failed: 'linkumori_status_customFailed'
});

const COUNT_IDS = ['custom-count', 'builtin-count', 'total-count', 'disabled-count'];

let statusRequest = 0;

function loadStateText(rulesLoadState) {
  if (!rulesLoadState) return i18n('linkumori_status_unknown');
  const key = Object.prototype.hasOwnProperty.call(LOAD_STATE_KEYS, rulesLoadState)
    ? LOAD_STATE_KEYS[rulesLoadState]
    : null;
  return key ? i18n(key) : rulesLoadState;
}

function setText(id, text) {
  const element = byId(id);
  if (element) element.textContent = text;
}

function showStats(stats) {
  const loading = stats.rulesLoadState === 'bundled_rules_pending';
  const show = (id, count) => setText(id, loading ? i18n('linkumori_status_loading') : getLocalizedNumber(count));
  show('custom-count', stats.customProviders ?? 0);
  show('builtin-count', stats.builtInProviders ?? 0);
  show('total-count', stats.totalProviders ?? stats.runtimeProviders ?? 0);
  show('disabled-count', Number(stats.disabledProviders || 0) + state.disabledProviderRuleIds.length);
  setText('merge-status', loading ? i18n('linkumori_status_loading') : loadStateText(stats.rulesLoadState));
}

export async function updateRulesStatus() {
  const request = ++statusRequest;
  try {
    await Promise.allSettled([loadDisabledProviderRuleIds()]);
    const [statsResult, rulesResult] = await Promise.allSettled([
      askBackground('getCustomRulesStats'),
      askBackground('getSetting', 'LinkumoriRulesData')
    ]);
    if (request !== statusRequest) return;
    const response = statsResult.status === 'fulfilled' ? statsResult.value : null;
    if (!response) throw new Error('The background did not return rule statistics');

    const runtimeRules = (rulesResult.status === 'fulfilled' ? rulesResult.value : null) || {};
    const stats = { ...response };
    if (isPlainObjectLike(runtimeRules.providers) && !Number.isFinite(Number(stats.runtimeProviders))) {
      stats.runtimeProviders = Object.keys(runtimeRules.providers).length;
    }
    showStats(stats);
    await updateRuleDefaultsStatus();
  } catch (_) {
    if (request !== statusRequest) return;
    COUNT_IDS.forEach(id => setText(id, '?'));
    setText('merge-status', i18n('linkumori_status_unavailable'));
  }
}

const isPlainObjectLike = value => typeof value === 'object' && value !== null;

const SHORT_LIST = 3;
const SHORT_TEXT = 40;
const COUNT_KEYS = Object.freeze({
  resourceTypes: 'linkumori_customRulesEditor_defaultsCountResourceTypes',
  exceptions: 'linkumori_customRulesEditor_defaultsCountExceptions',
  preprocessors: 'linkumori_customRulesEditor_defaultsCountPreprocessors'
});

// One source's defaults as text: "key: value" lines, or "None" when it
// has none that change anything. With `full` false (the sidebar), a list
// longer than a few items is shown as a count and a long description is
// cut short.
export function describeRuleDefaults(defaults, full = true) {
  const entries = Object.entries(LinkumoriRuleDefaults.normalizeRuleDefaults(defaults));
  if (entries.length === 0) return i18n('linkumori_customRulesEditor_defaultsNone');
  const describe = (key, value) => {
    const items =
      key === 'preprocessors'
        ? value.map(item => `${item.type}(${Array.isArray(item.inputs) ? item.inputs.join(', ') : item.inputs})`)
        : value;
    if (!Array.isArray(items)) {
      const text = String(items);
      return !full && text.length > SHORT_TEXT ? `${text.slice(0, SHORT_TEXT - 1)}…` : text;
    }
    // Exceptions are long regexes, so the sidebar always counts them.
    if (!full && (items.length > SHORT_LIST || key === 'exceptions')) {
      if (key === 'exceptions' && items.length === 1)
        return i18n('linkumori_customRulesEditor_defaultsCountExceptionsOne');
      return i18n(COUNT_KEYS[key], getLocalizedNumber(items.length));
    }
    return items.join(', ');
  };
  return entries.map(([key, value]) => `${key}: ${describe(key, value)}`).join('\n');
}

const MODE_NOTE_KEYS = Object.freeze({
  unified: 'linkumori_customRulesEditor_defaultsModeUnifiedNote',
  final: 'linkumori_customRulesEditor_defaultsModeFinalNote'
});

function noteElement(text) {
  const note = document.createElement('div');
  note.className = 'rules-status-merge';
  note.textContent = text;
  return note;
}

// The defaults each loaded rule source applies to its own rules: a short
// summary, with the full values on hover. A source whose own defaults the
// person edited, or that the user's defaults replace, is marked so.
export async function updateRuleDefaultsStatus() {
  const container = byId('rule-defaults-status');
  if (!container) return;
  let status = null;
  try {
    status = (await askBackground('getRuleDefaultsStatus')) || null;
  } catch (_) {}

  const mode = LinkumoriRuleDefaults.normalizeRuleDefaultsMode(status && status.mode);
  const overrides = status?.sourceOverrides || {};
  const addRow = (label, fileDefaults, sourceKind = null, ruleURL = null) => {
    const override =
      sourceKind === 'builtIn'
        ? overrides.builtIn
        : sourceKind === 'remote' && overrides.remote
          ? overrides.remote[ruleURL]
          : undefined;
    const defaults = override !== undefined ? override : fileDefaults;
    const marks = [];
    if (override !== undefined) marks.push(i18n('linkumori_customRulesEditor_defaultsEditedMarker'));
    if (sourceKind && LinkumoriRuleDefaults.usesUserRuleDefaults(mode, sourceKind)) {
      marks.push(i18n('linkumori_customRulesEditor_defaultsReplaced'));
    }
    const suffix = marks.map(mark => `\n${mark}`).join('');
    const labelSpan = document.createElement('span');
    labelSpan.textContent = label;
    const valueSpan = document.createElement('span');
    valueSpan.textContent = describeRuleDefaults(defaults, false) + suffix;
    const fullText = describeRuleDefaults(defaults, true) + suffix;
    if (fullText !== valueSpan.textContent) valueSpan.title = fullText;
    const row = document.createElement('div');
    row.className = 'rules-status-row rules-status-row-stack';
    row.append(labelSpan, valueSpan);
    container.appendChild(row);
  };

  container.replaceChildren();
  if (status?.builtIn) addRow(i18n('linkumori_customRulesEditor_defaultsBuiltIn'), status.builtIn, 'builtIn');
  for (const source of Array.isArray(status?.remote) ? status.remote : []) {
    addRow(
      i18n('linkumori_customRulesEditor_defaultsRemote', source.ruleURL || '?'),
      source.defaults,
      'remote',
      source.ruleURL
    );
  }
  // The editor's own copy, so a change shows before the rules reload.
  addRow(i18n('linkumori_customRulesEditor_defaultsCustom'), state.customRules.defaults, 'custom');
  if (mode !== 'source') addRow(i18n('linkumori_customRulesEditor_defaultsUser'), status && status.userDefaults);

  container.appendChild(
    noteElement(i18n(MODE_NOTE_KEYS[mode] || 'linkumori_customRulesEditor_defaultsModeSourceNote'))
  );
  if (mode === 'source' && status?.overloadModeEnabled && status.builtIn && status.remote.length > 0) {
    container.appendChild(noteElement(i18n('linkumori_customRulesEditor_defaultsOverloadNote')));
  }
}
