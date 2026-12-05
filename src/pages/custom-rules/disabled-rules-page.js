/*
 * Linkumori — src/pages/custom-rules/disabled-rules-page.js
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
 * The disabled rules view: providers excluded from a rule source, rule ids
 * switched off, every active rule (to switch off, by match pattern or by
 * provider), and switches left over from rules that no longer exist.
 */

import { switchCustomRulesView } from './app.js';
import {
  getRuleSourceLabel,
  getSignatureLabel,
  loadImportExclusions,
  reloadRulesAfterExclusionChange,
  removeExcludedSignature,
  renderImportDisabledList,
  saveImportExclusions
} from './import-exclusions.js';
import { loadProvidersForSource, updateSourceCounts } from './provider-import.js';
import {
  buildProviderRuntimeRuleId,
  getProviderRuleDisableKeys,
  loadDisabledProviderRuleIds,
  loadProviderSnapshot,
  renderProviderRuleIdControlsFromEditor,
  saveDisabledProviderRuleIds,
  saveProviderRuleIdPins,
  setProviderRuleDisabled,
  syncProviderRuleIdPinsWithDisabledIds
} from './rule-ids.js';
import { state } from './state.js';
import { byId, escapeHtml, getLocalizedNumber, i18n, modalConfirm, setHTMLContent } from './utils.js';

const PAGE_SIZE = 100;
const RULE_ID_SOURCE = 'clearurls-rule-ids';

let activationMode = 'pattern'; // 'pattern' | 'provider'
let visibleLimit = PAGE_SIZE;

export function setupDisabledRulesPage() {
  byId('disabled-rules-btn')?.addEventListener('click', showDisabledRulesPage);
  if (!byId('disabled-rules-view')) return;
  byId('disabled-rules-page-close-btn')?.addEventListener('click', hideDisabledRulesPage);
  byId('disabled-rules-page-clear-all-btn')?.addEventListener('click', clearAllDisabledRules);
}

export async function showDisabledRulesPage() {
  if (!byId('disabled-rules-view')) return;
  visibleLimit = PAGE_SIZE;
  await Promise.all([loadImportExclusions(), loadDisabledProviderRuleIds(), loadProviderSnapshot()]);
  renderDisabledRulesPageContent();
  switchCustomRulesView('disabled-rules');
}

export function hideDisabledRulesPage() {
  if (!byId('disabled-rules-view')) return;
  switchCustomRulesView('rules');
  byId('disabled-rules-btn')?.focus();
}

// Refreshes everything that shows switched-off rules.
async function refreshAfterChange() {
  updateSourceCounts();
  renderProviderRuleIdControlsFromEditor();
  await loadProviderSnapshot();
  renderDisabledRulesPageContent();
}

async function clearAllDisabledRules() {
  if (Object.keys(state.importExclusionsBySource).length === 0 && state.disabledProviderRuleIds.length === 0) return;
  if (!(await modalConfirm(i18n('linkumori_providerImport_disabledClearAllConfirm')))) return;
  state.importExclusionsBySource = {};
  state.disabledProviderRuleIds = [];
  await saveImportExclusions();
  await saveDisabledProviderRuleIds();
  await syncProviderRuleIdPinsWithDisabledIds();
  await reloadRulesAfterExclusionChange();
  updateSourceCounts();
  renderProviderRuleIdControlsFromEditor();
  renderDisabledRulesPageContent();
}

// "<scope>::<ruleId>" split at its last "::".
function parseActivationId(activationId, fallbackRuleId = '') {
  const parts = String(activationId || '').split('::');
  if (parts.length >= 2) return { scopeId: parts.slice(0, -1).join('::'), ruleId: parts[parts.length - 1] };
  return { scopeId: '', ruleId: fallbackRuleId || String(activationId || '') };
}

const snapshotRules = () => Object.values(state.providerSnapshotCache?.ruleIds || {});

const rowDetails = rule => ({
  generated: !!rule.generated,
  section: rule.section || '',
  kind: rule.kind || '',
  match: rule.match || ''
});

// Active rules that can be switched off for one match pattern.
function patternRows() {
  const disabled = new Set(state.disabledProviderRuleIds);
  const rows = [];
  for (const rule of snapshotRules()) {
    const activationIds =
      Array.isArray(rule?.activationIds) && rule.activationIds.length > 0
        ? rule.activationIds
        : [rule?.runtimeRuleId || buildProviderRuntimeRuleId(rule?.providerName || '', rule?.id || '')];
    for (const activationId of activationIds) {
      const runtimeRuleId = String(activationId || '').trim();
      const { scopeId, ruleId } = parseActivationId(runtimeRuleId, rule.id || '');
      const keys = getProviderRuleDisableKeys(scopeId, ruleId, rule.providerName || '');
      if (!runtimeRuleId || keys.some(key => disabled.has(key))) continue;
      rows.push({ runtimeRuleId, scopeId, providerName: rule.providerName || '', ruleId, ...rowDetails(rule) });
    }
  }
  return rows.sort((a, b) => a.runtimeRuleId.localeCompare(b.runtimeRuleId));
}

// Active rules that can be switched off for their whole provider.
function providerRows() {
  const disabled = new Set(state.disabledProviderRuleIds);
  const rows = [];
  for (const rule of snapshotRules()) {
    const providerName = rule?.providerName || '';
    const ruleId = rule?.id || '';
    const runtimeRuleId = rule?.runtimeRuleId || buildProviderRuntimeRuleId(providerName, ruleId);
    if (!runtimeRuleId || disabled.has(runtimeRuleId)) continue;
    rows.push({ runtimeRuleId, providerName, ruleId, ...rowDetails(rule) });
  }
  return rows.sort(
    (a, b) =>
      (a.providerName || '').localeCompare(b.providerName || '') || a.runtimeRuleId.localeCompare(b.runtimeRuleId)
  );
}

// Pins that match no rule any more (see src/shared/linkumori_rule_pins.js)
// but still have rules switched off under them, with the keys that do.
// A key that also switches off a live rule (another provider can share the
// same match-pattern scope and id) stays with that rule.
function orphanedToggleRows() {
  const orphaned = state.providerSnapshotCache?.rulePins?.orphaned;
  if (!Array.isArray(orphaned) || orphaned.length === 0) return [];
  const disabled = new Set(state.disabledProviderRuleIds);
  const liveKeys = new Set();
  for (const rule of Object.values(state.providerSnapshotCache?.disabledRules || {})) {
    if (rule?.runtimeRuleId) liveKeys.add(rule.runtimeRuleId);
    (rule?.disabledActivationIds || []).forEach(id => liveKeys.add(id));
  }
  return orphaned
    .map(pin => ({
      ...pin,
      keys: (Array.isArray(pin.disableKeys) ? pin.disableKeys : []).filter(
        key => disabled.has(key) && !liveKeys.has(key)
      )
    }))
    .filter(pin => pin.keys.length > 0)
    .sort((a, b) => `${a.provider}::${a.generatedId}`.localeCompare(`${b.provider}::${b.generatedId}`));
}

// Drops an orphaned pin and the disabled-rule ids saved under it.
async function removeOrphanedToggle(provider, generatedId) {
  const row = orphanedToggleRows().find(item => item.provider === provider && item.generatedId === generatedId);
  const keys = new Set(row ? row.keys : []);
  state.disabledProviderRuleIds = state.disabledProviderRuleIds.filter(ruleId => !keys.has(ruleId));
  state.providerRuleIdPins = state.providerRuleIdPins.filter(
    pin => !(pin.provider === provider && pin.generatedId === generatedId)
  );
  await saveProviderRuleIdPins();
  await saveDisabledProviderRuleIds();
  await reloadRulesAfterExclusionChange();
}

function sectionHeader(title, count) {
  return `<div class="provider-disabled-title-row">
                <h5 class="provider-disabled-title">${escapeHtml(title)}</h5>
                <span class="provider-disabled-count-badge">${getLocalizedNumber(count)}</span>
            </div>`;
}

function renderOrphanedSection(rows) {
  if (rows.length === 0) return '';
  const items = rows
    .map(
      row => `
        <li class="provider-disabled-item orphaned-toggle-item" data-provider="${escapeHtml(row.provider)}" data-generated-id="${escapeHtml(row.generatedId)}">
            <span class="provider-disabled-signature" title="${escapeHtml(row.keys.join('\n'))}">
                <strong>${escapeHtml(row.generatedId)}</strong>
                <span class="provider-disabled-source">
                    ${escapeHtml(row.provider)} · ${escapeHtml(row.section)} · ${escapeHtml(row.pinnedText)}
                </span>
                <span class="provider-disabled-source">${escapeHtml(i18n('linkumori_providerImport_orphanedToggleReason'))}</span>
            </span>
            <button type="button" class="btn btn-sm btn-danger orphaned-toggle-remove-btn">${i18n('linkumori_providerImport_orphanedToggleRemove')}</button>
        </li>
    `
    )
    .join('');
  return `
        <div class="provider-disabled-section orphaned-toggles-section">
            ${sectionHeader(i18n('linkumori_providerImport_orphanedToggles'), rows.length)}
            <ul class="provider-disabled-list">${items}</ul>
        </div>
    `;
}

function renderActivationRow(row) {
  const pinTarget = {
    providerName: row.providerName,
    section: row.section,
    ruleId: row.ruleId,
    match: row.match,
    generated: row.generated
  };
  return `
        <li class="provider-disabled-item rule-activation-item" data-runtime-id="${escapeHtml(row.runtimeRuleId)}" data-pin-target="${escapeHtml(JSON.stringify(pinTarget))}">
            <span class="provider-disabled-signature" title="${escapeHtml(row.runtimeRuleId)}">
                <strong>${escapeHtml(row.ruleId)}</strong>
                <span class="provider-disabled-source">
                    ${row.providerName ? `${escapeHtml(row.providerName)} · ` : ''}${row.scopeId ? `${escapeHtml(row.scopeId)} · ` : ''}${escapeHtml(row.section)} · ${escapeHtml(row.kind)}
                    ${row.match ? ` · ${escapeHtml(row.match)}` : ''}
                </span>
            </span>
            <button type="button" class="btn btn-sm btn-warning rule-activation-disable-btn">${i18n('linkumori_providerImport_disable')}</button>
        </li>
    `;
}

// Every active rule, by match pattern or by provider, a page at a time.
function renderActivationSection() {
  const byPattern = patternRows();
  const byProvider = providerRows();
  if (byPattern.length === 0 && byProvider.length === 0) return '';
  const modes = [
    { mode: 'pattern', label: i18n('linkumori_providerImport_disableByPattern'), count: byPattern.length },
    { mode: 'provider', label: i18n('linkumori_providerImport_disableByProvider'), count: byProvider.length }
  ]
    .map(
      item => `
        <button type="button"
            class="provider-filter-nav-btn ${item.mode === activationMode ? 'active' : ''}"
            data-activation-mode="${escapeHtml(item.mode)}"
            title="${escapeHtml(item.label)}">
            <span>${escapeHtml(item.label)}</span>
            <span class="provider-filter-count">${getLocalizedNumber(item.count)}</span>
        </button>
    `
    )
    .join('');
  const rows = activationMode === 'provider' ? byProvider : byPattern;
  const visible = rows.slice(0, visibleLimit);
  const more =
    visible.length < rows.length
      ? `<div class="rule-activation-more-wrap"><button type="button" class="btn btn-secondary rule-activation-more-btn">${escapeHtml(i18n('linkumori_providerImport_showMoreRuleActivations'))}</button></div>`
      : '';
  const list =
    rows.length > 0
      ? `<ul class="provider-disabled-list rule-activation-list">${visible.map(renderActivationRow).join('')}</ul>${more}`
      : `<p class="provider-disabled-empty">${escapeHtml(i18n('linkumori_providerImport_noProviderRuleActivations'))}</p>`;
  return `
        <div class="provider-disabled-section">
            ${sectionHeader(i18n('linkumori_providerImport_ruleActivation'), rows.length)}
            <div class="provider-filter-nav" aria-label="${escapeHtml(i18n('linkumori_providerImport_providerRuleNav'))}">
                ${modes}
            </div>
            ${list}
        </div>
    `;
}

// What kind of thing a disabled entry names.
function entryKind(source, signature) {
  if (source === RULE_ID_SOURCE) return 'providerRuleId';
  if (typeof signature !== 'string') return 'other';
  if (signature.startsWith('url:') || signature.startsWith('regexPattern:')) return 'regexPattern';
  if (signature.startsWith('domain:') || signature.startsWith('domainPattern:')) return 'domainPatterns';
  return 'other';
}

const KIND_TITLES = [
  ['regexPattern', 'linkumori_customRulesEditor_regexPattern'],
  ['domainPatterns', 'linkumori_customRulesEditor_domainPatterns'],
  ['providerRuleId', 'linkumori_providerImport_providerRuleIds'],
  ['other', 'linkumori_customRulesEditor_rules']
];

function renderDisabledSections(entries, showSourceLabel) {
  return KIND_TITLES.map(([kind, titleKey]) => {
    const group = entries.filter(entry => entry.kind === kind);
    if (group.length === 0) return '';
    const items = group
      .map(
        ({ source, signature }) => `
                <li class="provider-disabled-item" data-source="${escapeHtml(source)}" data-signature="${escapeHtml(signature)}">
                    <span class="provider-disabled-signature" title="${escapeHtml(signature)}">${escapeHtml(getSignatureLabel(signature))}</span>
                    ${showSourceLabel ? `<span class="provider-disabled-source">${escapeHtml(getRuleSourceLabel(source))}</span>` : ''}
                    <button type="button" class="btn btn-sm btn-primary disabled-rules-restore-btn">${i18n('linkumori_providerImport_disabledRestore')}</button>
                </li>
            `
      )
      .join('');
    return `
                <div class="provider-disabled-section">
                    <div class="provider-disabled-title-row">
                        <h5 class="provider-disabled-title">${escapeHtml(i18n(titleKey))}</h5>
                        <span class="provider-disabled-count-badge">${getLocalizedNumber(group.length)}</span>
                    </div>
                    <ul class="provider-disabled-list">${items}</ul>
                </div>
            `;
  }).join('');
}

export function renderDisabledRulesPageContent() {
  const container = byId('disabled-rules-page-content');
  if (!container) return;
  const scrollTop = container.scrollTop;

  // Toggles whose rule is gone upstream are listed on their own, at the
  // bottom, instead of among the ids that still switch a rule off.
  const orphanedRows = orphanedToggleRows();
  const orphanedKeys = new Set(orphanedRows.flatMap(row => row.keys));
  const disabledIds = state.disabledProviderRuleIds.filter(ruleId => !orphanedKeys.has(ruleId));
  const orphanedSection = renderOrphanedSection(orphanedRows);
  const sources = Object.keys(state.importExclusionsBySource).sort((a, b) => a.localeCompare(b));
  if (disabledIds.length > 0 && !sources.includes(RULE_ID_SOURCE)) sources.push(RULE_ID_SOURCE);
  const activationSection = renderActivationSection();
  if (sources.length === 0 && !activationSection && !orphanedSection) {
    setHTMLContent(
      container,
      `
            <div class="provider-list-empty">
                <p>${i18n('linkumori_providerImport_disabledEmpty')}</p>
            </div>
        `
    );
    return;
  }

  const signaturesOf = source =>
    source === RULE_ID_SOURCE ? disabledIds : state.importExclusionsBySource[source] || [];
  const total = sources.reduce((sum, source) => {
    const list = signaturesOf(source);
    return sum + (Array.isArray(list) ? list.length : 0);
  }, 0);
  const entries = sources.flatMap(source =>
    signaturesOf(source)
      .slice()
      .sort((a, b) => a.localeCompare(b))
      .map(signature => ({ source, signature, kind: entryKind(source, signature) }))
  );

  setHTMLContent(
    container,
    `
        <div class="disabled-rules-content">
            <div class="disabled-rules-meta">
                <span>${escapeHtml(i18n('linkumori_customRulesEditor_total'))}: <strong>${getLocalizedNumber(total)}</strong></span>
                <span>${escapeHtml(i18n('linkumori_providerImport_sources'))}: <strong>${getLocalizedNumber(sources.length)}</strong></span>
            </div>
            ${renderDisabledSections(entries, sources.length > 1)}
            ${activationSection}
            ${orphanedSection}
        </div>
    `
  );
  container.scrollTop = scrollTop;
  bindPageButtons(container);
}

function bindPageButtons(container) {
  const each = (selector, handler) =>
    container
      .querySelectorAll(selector)
      .forEach(button => button.addEventListener('click', event => handler(event, button)));

  each('.orphaned-toggle-remove-btn', async event => {
    const item = event.target.closest('.orphaned-toggle-item');
    if (!item) return;
    await removeOrphanedToggle(item.dataset.provider || '', item.dataset.generatedId || '');
    await refreshAfterChange();
  });
  each('.provider-filter-nav-btn[data-activation-mode]', (_, button) => {
    activationMode = button.dataset.activationMode === 'provider' ? 'provider' : 'pattern';
    visibleLimit = PAGE_SIZE;
    renderDisabledRulesPageContent();
  });
  each('.rule-activation-more-btn', () => {
    visibleLimit += PAGE_SIZE;
    renderDisabledRulesPageContent();
  });
  each('.rule-activation-disable-btn', async event => {
    const item = event.target.closest('.rule-activation-item');
    const runtimeId = item?.dataset?.runtimeId;
    if (!runtimeId) return;
    let pinTarget = null;
    try {
      pinTarget = JSON.parse(item.dataset.pinTarget || 'null');
    } catch (_) {}
    await setProviderRuleDisabled(runtimeId, true, [], pinTarget);
    await loadProviderSnapshot();
    renderDisabledRulesPageContent();
  });
  each('.disabled-rules-restore-btn', async event => {
    const item = event.target.closest('.provider-disabled-item');
    const { source, signature } = item?.dataset || {};
    if (!source || !signature) return;
    if (source === RULE_ID_SOURCE) {
      state.disabledProviderRuleIds = state.disabledProviderRuleIds.filter(ruleId => ruleId !== signature);
      await saveDisabledProviderRuleIds();
      await syncProviderRuleIdPinsWithDisabledIds();
    } else {
      await removeExcludedSignature(source, signature);
    }
    await reloadRulesAfterExclusionChange();
    await refreshAfterChange();
    if (byId('provider-import-modal')?.classList.contains('show')) {
      renderImportDisabledList();
      loadProvidersForSource(state.currentRuleSource);
    }
  });
}
