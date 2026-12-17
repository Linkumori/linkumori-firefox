/*
 * Linkumori — src/pages/custom-rules/rule-ids.js
 * Copyright (c) 2025 Subham Mahesh
 * License-Identifier: Apache-2.0
 *
 * Licensed under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 *     licenses/Apache-2.0.txt
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 *
 * Rule ids and rule switches. Every rule has an id (its own "id", or one
 * generated from its list and text, the way the engine generates it). A
 * rule is switched off by storing a disable key, "<scope>::<ruleId>" or
 * "<provider>::<ruleId>", in linkumori_disabled_rule_ids. A rule without an
 * "id" gets a stable one before it is first switched off: written onto the
 * rule when it is a custom rule, or kept as a pin otherwise
 * (src/shared/linkumori_rule_pins.js).
 */

import { reloadRulesAfterExclusionChange } from './import-exclusions.js';
import { updateJsonTextMateHighlighting } from './json-highlight.js';
import { renderProviderLint } from './lint.js';
import { updateSourceCounts } from './provider-import.js';
import { toDomainPatternArray } from './rule-syntax.js';
import { updateDisabledCount } from './rules-status.js';
import { scheduleProviderRunOrder } from './run-order.js';
import { state } from './state.js';
import { askBackground, byId, escapeHtml, i18n, isPlainObject, setHTMLContent, updateEditorStatus } from './utils.js';

const DISABLED_IDS_KEY = 'linkumori_disabled_rule_ids';
const RULE_ID_SECTIONS = ['rules', 'rawRules', 'referral', 'redirections', 'paramRedirects', 'exceptions'];
const KIND_FOR_SECTION = { rawRules: 'raw', redirections: 'redirection', exceptions: 'exception' };

function parseDisabledIds(value) {
  if (!value) return [];
  if (typeof value === 'string') {
    try {
      return parseDisabledIds(JSON.parse(value));
    } catch (_) {
      return value
        .split(/\r?\n/)
        .map(ruleId => ruleId.trim())
        .filter(Boolean);
    }
  }
  return Array.isArray(value) ? [...new Set(value.map(ruleId => String(ruleId || '').trim()).filter(Boolean))] : [];
}

export async function loadDisabledProviderRuleIds() {
  try {
    state.disabledProviderRuleIds = parseDisabledIds(await askBackground('getSetting', DISABLED_IDS_KEY));
  } catch (_) {
    state.disabledProviderRuleIds = [];
  }
  try {
    state.providerRuleIdPins = LinkumoriRulePins.normalizePins(
      await askBackground('getSetting', LinkumoriRulePins.PIN_STORAGE_KEY)
    );
  } catch (_) {
    state.providerRuleIdPins = [];
  }
}

export const saveDisabledProviderRuleIds = () =>
  askBackground('setSetting', DISABLED_IDS_KEY, JSON.stringify(state.disabledProviderRuleIds));

export const saveProviderRuleIdPins = () =>
  askBackground('setSetting', LinkumoriRulePins.PIN_STORAGE_KEY, state.providerRuleIdPins);

export async function loadProviderSnapshot() {
  try {
    const snapshot = await askBackground('getProviderSnapshot');
    state.providerSnapshotCache = snapshot && typeof snapshot === 'object' ? snapshot : null;
  } catch (_) {
    state.providerSnapshotCache = null;
  }
}

export const buildProviderRuntimeRuleId = (providerName, ruleId) => `${providerName}::${ruleId}`;
export const buildProviderPatternRuntimeRuleId = (scopeId, ruleId) => `${scopeId}::${ruleId}`;

export function getProviderRuleActivationScopeIds(providerName, provider) {
  const regexPattern = typeof provider?.regexPattern === 'string' ? provider.regexPattern.trim() : '';
  if (regexPattern) return [`regexPattern:${regexPattern}`];
  const domains = [...new Set(toDomainPatternArray(provider?.domainPatterns))];
  return domains.length > 0 ? domains.map(pattern => `domainPattern:${pattern}`) : [providerName];
}

export function getProviderRuleDisableKeys(scopeId, ruleId, providerName = '') {
  return [
    scopeId ? buildProviderPatternRuntimeRuleId(scopeId, ruleId) : '',
    providerName ? buildProviderRuntimeRuleId(providerName, ruleId) : ''
  ].filter(Boolean);
}

function collectRuleIdEntries(providerName, provider) {
  if (!providerName || !provider || typeof provider !== 'object') return [];
  const scopeIds = getProviderRuleActivationScopeIds(providerName, provider);
  const assignedIds = LinkumoriRuleIds.assignProviderRuleIds(provider);
  const pinnedIds = LinkumoriRulePins.resolveProviderPins(
    provider,
    state.providerRuleIdPins.filter(pin => pin.provider === providerName)
  ).overrides;
  const disabledIds = new Set(state.disabledProviderRuleIds);
  const entries = [];
  for (const section of RULE_ID_SECTIONS) {
    if (!Array.isArray(provider[section])) continue;
    const listed = new Set();
    provider[section].forEach((rule, index) => {
      const text = LinkumoriRuleIds.getRuleText(rule);
      const generated = assignedIds[section][index];
      const pinnedId = generated?.generated ? pinnedIds.get(`${section}\u0000${text}`) : null;
      const assigned = pinnedId ? { id: pinnedId, generated: true } : generated;
      if (!assigned || listed.has(assigned.id)) return;
      if ((section === 'exceptions' || section === 'redirections') && text.trim().startsWith('|')) return;
      listed.add(assigned.id);
      for (const scopeId of scopeIds) {
        const disableKeys = getProviderRuleDisableKeys(scopeId, assigned.id, providerName);
        entries.push({
          section,
          index,
          id: assigned.id,
          generated: assigned.generated,
          runtimeId: buildProviderPatternRuntimeRuleId(scopeId, assigned.id),
          scopeId,
          providerName,
          disableKeys,
          kind: KIND_FOR_SECTION[section] || 'field',
          match: text,
          disabled: disableKeys.some(key => disabledIds.has(key))
        });
      }
    });
  }
  return entries;
}

function renderRuleIdRow(entry) {
  const pinTarget = {
    providerName: entry.providerName,
    section: entry.section,
    ruleId: entry.id,
    match: entry.match,
    generated: entry.generated
  };
  const details = `${entry.providerName ? `${entry.providerName} · ` : ''}${entry.section} · ${entry.kind}${entry.scopeId ? ` · ${entry.scopeId}` : ''}${entry.match ? ` · ${entry.match}` : ''}`;
  const section = escapeHtml(entry.section);
  return `
            <li class="provider-disabled-item provider-rule-id-item" data-rule-id="${escapeHtml(entry.runtimeId)}" data-runtime-id="${escapeHtml(entry.runtimeId)}" data-provider-name="${escapeHtml(entry.providerName)}" data-scope-id="${escapeHtml(entry.scopeId)}" data-canonical-id="${escapeHtml(entry.id)}">
                <input type="hidden" class="provider-rule-id-disable-keys" value="${escapeHtml(JSON.stringify(entry.disableKeys))}">
                <input type="hidden" class="provider-rule-id-pin-target" value="${escapeHtml(JSON.stringify(pinTarget))}">
                <span class="provider-disabled-signature" title="${escapeHtml(entry.runtimeId)}">
                    <strong>${escapeHtml(entry.id)}</strong>
                    <span class="provider-disabled-source">${escapeHtml(details)}</span>
                </span>
                <span class="provider-rule-id-actions">
                    <button type="button" class="btn btn-sm btn-secondary provider-rule-id-copy-btn" data-section="${section}" data-index="${entry.index}">
                        ${i18n('custom_rules_editor_copy_rule')}
                    </button>
                    <button type="button" class="btn btn-sm btn-secondary provider-rule-id-rename-btn" data-section="${section}" data-index="${entry.index}" data-rule-id="${escapeHtml(entry.id)}">
                        ${i18n('custom_rules_editor_rename_rule_id')}
                    </button>
                    <button type="button" class="btn btn-sm ${entry.disabled ? 'btn-secondary provider-rule-id-restore-btn' : 'btn-warning provider-rule-id-disable-btn'}">
                        ${entry.disabled ? i18n('provider_import_disabled_restore') : i18n('provider_import_disable')}
                    </button>
                </span>
            </li>
        `;
}

const helpBlock = key => `
            <div class="json-key-toolbar-help">${i18n(key)}</div>
        `;

export function renderProviderRuleIdControlsFromEditor() {
  const jsonEditor = byId('json-editor');
  if (!state.currentProvider || !jsonEditor) return;
  renderProviderLint(jsonEditor.value);
  const container = byId('provider-rule-id-controls');
  try {
    const provider = JSON.parse(jsonEditor.value);
    if (!container) return;
    const entries = collectRuleIdEntries(state.currentProvider, provider);
    setHTMLContent(
      container,
      entries.length === 0
        ? helpBlock('provider_import_no_rule_ids')
        : `
        <ul class="provider-disabled-list">${entries.map(renderRuleIdRow).join('')}</ul>
    `
    );
  } catch (_) {
    if (!container) return;
    setHTMLContent(
      container,
      `
                <div class="json-key-toolbar-help">${i18n('provider_import_rule_ids_require_valid_json')}</div>
            `
    );
  }
}

function findCustomProviderForRule(providerName, section, match) {
  const providers = isPlainObject(state.customRules?.providers) ? state.customRules.providers : {};
  const candidates = new Set([providerName, String(providerName || '').replace(/_\d+$/, '')]);
  return (
    [...candidates].find(
      name =>
        isPlainObject(providers[name]) &&
        Array.isArray(providers[name][section]) &&
        providers[name][section].some(rule => LinkumoriRuleIds.getRuleText(rule) === match)
    ) || null
  );
}

export function writeGeneratedRuleIdsIntoProvider(provider, section, match, ruleId) {
  if (!isPlainObject(provider)) return false;
  const assignedIds = LinkumoriRuleIds.assignProviderRuleIds(provider);
  const base = LinkumoriRuleIds.baseRuleId(section, match);
  let changed = false;
  for (const list of LinkumoriRuleIds.RULE_ID_SECTIONS) {
    if (!Array.isArray(provider[list])) continue;
    provider[list] = provider[list].map((rule, index) => {
      const assigned = assignedIds[list][index];
      if (!assigned?.generated) return rule;
      const text = LinkumoriRuleIds.getRuleText(rule);
      const isTarget = list === section && text === match;
      if (!isTarget && LinkumoriRuleIds.baseRuleId(list, text) !== base) return rule;
      const id = isTarget && ruleId ? ruleId : assigned.id;
      changed = true;
      return typeof rule === 'string' ? { id, matchPattern: rule } : { id, ...rule };
    });
  }
  return changed;
}

function writeGeneratedRuleIdsIntoEditor(providerName, section, match, ruleId) {
  const jsonEditor = byId('json-editor');
  if (!jsonEditor || !providerName || providerName !== state.currentProvider) return false;
  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (_) {
    return false;
  }
  if (!writeGeneratedRuleIdsIntoProvider(provider, section, match, ruleId)) return false;
  jsonEditor.value = JSON.stringify(provider, null, 2);
  updateJsonTextMateHighlighting(jsonEditor);
  scheduleProviderRunOrder();
  return true;
}

async function currentRuleListId() {
  try {
    const source = (await askBackground('getSetting', 'mergeStats'))?.source;
    return typeof source === 'string' && source ? source : 'built-in';
  } catch (_) {
    return 'built-in';
  }
}

// Returns true when the rule id was written into a custom provider, which
// changes the custom rules and so needs the rules merged again. With save
// false the pins and custom rules change in memory only, for the caller to
// save together with the rest.
async function pinRuleIdBeforeDisable(target, disableKey, save = true) {
  if (!target?.generated || !target.ruleId || !target.match || !target.providerName) return false;
  const existing = LinkumoriRulePins.findPin(state.providerRuleIdPins, target.providerName, target.ruleId);
  if (existing) {
    if (!existing.disableKeys.includes(disableKey)) {
      existing.disableKeys.push(disableKey);
      if (save) await saveProviderRuleIdPins();
    }
    return false;
  }

  const { providerName, section, match, ruleId } = target;
  const customName = findCustomProviderForRule(providerName, section, match);
  if (customName) {
    writeGeneratedRuleIdsIntoProvider(state.customRules.providers[customName], section, match, ruleId);
    writeGeneratedRuleIdsIntoEditor(customName, section, match, ruleId);
    if (save) await askBackground('setSetting', 'custom_rules', JSON.stringify(state.customRules));
    return true;
  }
  if (writeGeneratedRuleIdsIntoEditor(providerName, section, match, ruleId)) {
    state.hasUnsavedChanges = true;
    updateEditorStatus('valid', i18n('status_valid_json_unsaved'));
    return false;
  }
  state.providerRuleIdPins = LinkumoriRulePins.upsertPin(
    state.providerRuleIdPins,
    LinkumoriRulePins.createPin({
      provider: providerName,
      section,
      generatedId: ruleId,
      text: match,
      sourceListId: await currentRuleListId(),
      disableKeys: [disableKey]
    })
  );
  if (save) await saveProviderRuleIdPins();
  return false;
}

export const preparePinForDisable = (target, disableKey) => pinRuleIdBeforeDisable(target, disableKey, false);

// Drops switches from the pins that are no longer in the disabled list.
// Returns true when a pin changed.
export function trimPinsToDisabledIds() {
  const disabled = new Set(state.disabledProviderRuleIds);
  let changed = false;
  for (const pin of state.providerRuleIdPins) {
    const kept = pin.disableKeys.filter(key => disabled.has(key));
    if (kept.length === pin.disableKeys.length) continue;
    pin.disableKeys = kept;
    changed = true;
  }
  return changed;
}

export async function syncProviderRuleIdPinsWithDisabledIds() {
  if (trimPinsToDisabledIds()) await saveProviderRuleIdPins();
}

// The background rebuilds its rules by itself when the disabled list or the
// pins are saved. A full reload is needed only when the custom rules changed:
// it reads every rule file again and downloads the remote ones.
export async function applyRuleIdSwitch(customRulesChanged = false) {
  if (customRulesChanged) await reloadRulesAfterExclusionChange();
  else updateDisabledCount();
}

export async function setProviderRuleDisabled(ruleId, shouldDisable, equivalentIds = [], pinTarget = null) {
  const key = String(ruleId || '').trim();
  if (!key) return;
  const disabled = new Set(state.disabledProviderRuleIds);
  let customRulesChanged = false;
  if (shouldDisable) {
    customRulesChanged = await pinRuleIdBeforeDisable(pinTarget, key);
    disabled.add(key);
  } else {
    disabled.delete(key);
    equivalentIds.forEach(id => disabled.delete(id));
  }
  state.disabledProviderRuleIds = Array.from(disabled);
  await saveDisabledProviderRuleIds();
  if (!shouldDisable) await syncProviderRuleIdPinsWithDisabledIds();
  await applyRuleIdSwitch(customRulesChanged);
  updateSourceCounts();
  renderProviderRuleIdControlsFromEditor();
  return customRulesChanged;
}
