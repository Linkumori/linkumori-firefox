/*
 * Linkumori — src/pages/custom-rules/rules-status.js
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
 * The rules status summary: provider counts, how the rules were loaded,
 * and the rule defaults each loaded source applies.
 */

import { loadDisabledProviderRuleIds } from './rule-ids.js';
import { state } from './state.js';
import { askBackground, byId, getLocalizedNumber, i18n } from './utils.js';

const LOAD_STATE_KEYS = Object.freeze({
  remote_verified: 'hash_status_remote_verified',
  remote_built_in_merged: 'hash_status_remote_built_in_merged',
  remote_built_in_merged_custom: 'hash_status_remote_built_in_merged_custom',
  remote_failed: 'hash_status_remote_failed',
  hash_url_missing: 'hash_status_hash_url_missing',
  remote_rules_loaded: 'remote_rules_loaded',
  remote_custom_rules_merged: 'hash_status_remote_custom_merged',
  bundled_rules_loaded: 'status_builtin_only',
  bundled_rules_fallback: 'hash_status_bundled_rules_fallback',
  custom_only_loaded: 'hash_status_custom_only_loaded',
  custom_only_no_rules: 'hash_status_custom_only_no_rules',
  bundled_fallback_loaded: 'hash_status_bundled_fallback_loaded',
  fallback_rules_used: 'status_using_fallback',
  fallback_rules_used_after_remote_failure: 'hash_status_fallback_rules_used_after_remote_failure',
  fallback_rules_loaded: 'fallback_rules_loaded',
  cached_rules_used: 'status_using_cached',
  cache_remote_rules_after_remote_failure: 'hash_status_cache_remote_rules_after_remote_failure',
  cache_remote_rules_after_bundled_failure: 'hash_status_cache_remote_rules_after_bundled_failure',
  cache_remote_built_in_merged: 'hash_status_cache_remote_built_in_merged',
  cache_remote_custom_rules_after_remote_failure: 'hash_status_cache_remote_custom_rules_after_remote_failure',
  cache_remote_custom_rules_after_bundled_failure:
    'hash_status_cache_remote_custom_rules_after_bundled_failure',
  cache_remote_built_in_merged_custom: 'hash_status_cache_remote_built_in_merged_custom',
  custom_rules_merged: 'status_custom_merged',
  custom_rules_failed: 'status_custom_failed'
});

const COUNT_IDS = ['custom-count', 'builtin-count', 'total-count', 'disabled-count'];

let statusRequest = 0;

function loadStateText(rulesLoadState) {
  if (!rulesLoadState) return i18n('status_unknown');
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
  const show = (id, count) => setText(id, loading ? i18n('status_loading') : getLocalizedNumber(count));
  show('custom-count', stats.customProviders ?? 0);
  show('builtin-count', stats.builtInProviders ?? 0);
  show('total-count', stats.totalProviders ?? stats.runtimeProviders ?? 0);
  show('disabled-count', Number(stats.disabledProviders || 0) + state.disabledProviderRuleIds.length);
  setText('merge-status', loading ? i18n('status_loading') : loadStateText(stats.rulesLoadState));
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
    setText('merge-status', i18n('status_unavailable'));
  }
}

const isPlainObjectLike = value => typeof value === 'object' && value !== null;

const SHORT_LIST = 3;
const SHORT_TEXT = 40;
const COUNT_KEYS = Object.freeze({
  resourceTypes: 'custom_rules_editor_defaults_count_resource_types',
  exceptions: 'custom_rules_editor_defaults_count_exceptions',
  preprocessors: 'custom_rules_editor_defaults_count_preprocessors'
});

export function describeRuleDefaults(defaults, full = true) {
  const entries = Object.entries(LinkumoriRuleDefaults.normalizeRuleDefaults(defaults));
  if (entries.length === 0) return i18n('custom_rules_editor_defaults_none');
  const describe = (key, value) => {
    const items =
      key === 'preprocessors'
        ? value.map(item => `${item.type}(${Array.isArray(item.inputs) ? item.inputs.join(', ') : item.inputs})`)
        : value;
    if (!Array.isArray(items)) {
      const text = String(items);
      return !full && text.length > SHORT_TEXT ? `${text.slice(0, SHORT_TEXT - 1)}…` : text;
    }
    if (!full && (items.length > SHORT_LIST || key === 'exceptions')) {
      if (key === 'exceptions' && items.length === 1)
        return i18n('custom_rules_editor_defaults_count_exceptions_one');
      return i18n(COUNT_KEYS[key], getLocalizedNumber(items.length));
    }
    return items.join(', ');
  };
  return entries.map(([key, value]) => `${key}: ${describe(key, value)}`).join('\n');
}

const MODE_NOTE_KEYS = Object.freeze({
  unified: 'custom_rules_editor_defaults_mode_unified_note',
  final: 'custom_rules_editor_defaults_mode_final_note'
});

function noteElement(text) {
  const note = document.createElement('div');
  note.className = 'rules-status-merge';
  note.textContent = text;
  return note;
}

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
    if (override !== undefined) marks.push(i18n('custom_rules_editor_defaults_edited_marker'));
    if (sourceKind && LinkumoriRuleDefaults.usesUserRuleDefaults(mode, sourceKind)) {
      marks.push(i18n('custom_rules_editor_defaults_replaced'));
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
  if (status?.builtIn) addRow(i18n('custom_rules_editor_defaults_built_in'), status.builtIn, 'builtIn');
  for (const source of Array.isArray(status?.remote) ? status.remote : []) {
    addRow(
      i18n('custom_rules_editor_defaults_remote', source.ruleURL || '?'),
      source.defaults,
      'remote',
      source.ruleURL
    );
  }
  addRow(i18n('custom_rules_editor_defaults_custom'), state.customRules.defaults, 'custom');
  if (mode !== 'source') addRow(i18n('custom_rules_editor_defaults_user'), status && status.userDefaults);

  container.appendChild(
    noteElement(i18n(MODE_NOTE_KEYS[mode] || 'custom_rules_editor_defaults_mode_source_note'))
  );
  if (mode === 'source' && status?.overloadModeEnabled && status.builtIn && status.remote.length > 0) {
    container.appendChild(noteElement(i18n('custom_rules_editor_defaults_overload_note')));
  }
}
