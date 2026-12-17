/*
 * Linkumori — src/pages/custom-rules/disabled-rules-page.js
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
 * The rule switches in the Rule Activation sub-tab: one dialog with a search box
 * and two tabs. "Active rules" lists every active rule (by match pattern or by
 * provider) so it can be switched off; "Disabled rules" lists providers excluded
 * from a rule source, rule ids switched off and switches left over from rules
 * that no longer exist. Changes wait until Save, so the rules are written and
 * rebuilt once for all of them.
 */

import {
  getRuleSourceLabel,
  getSignatureLabel,
  loadImportExclusions,
  renderImportDisabledList,
  saveImportExclusions
} from './import-exclusions.js';
import { loadProvidersForSource, updateSourceCounts } from './provider-import.js';
import {
  applyRuleIdSwitch,
  buildProviderRuntimeRuleId,
  getProviderRuleDisableKeys,
  loadDisabledProviderRuleIds,
  loadProviderSnapshot,
  preparePinForDisable,
  renderProviderRuleIdControlsFromEditor,
  trimPinsToDisabledIds
} from './rule-ids.js';
import { state } from './state.js';
import { askBackground, byId, escapeHtml, getLocalizedNumber, i18n, modalConfirm, setHTMLContent } from './utils.js';

const PAGE_SIZE = 100;
const RULE_ID_SOURCE = 'clearurls-rule-ids';

const MODAL = 'rule-switch-modal';
const VIEWS = {
  active: { tab: 'rule-switch-tab-active', panel: 'disable-rules-modal-content', search: 'rule_switch_search_active' },
  disabled: {
    tab: 'rule-switch-tab-disabled',
    panel: 'disabled-rules-page-content',
    search: 'rule_switch_search_disabled'
  }
};

let activationMode = 'pattern';
let visibleLimit = PAGE_SIZE;
let currentView = 'active';

const isModalOpen = () => byId(MODAL)?.classList.contains('show') === true;

function searchTerms() {
  const value = byId('rule-switch-search')?.value || '';
  return value.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

function matchesTerms(terms, ...fields) {
  if (terms.length === 0) return true;
  const text = fields
    .flat()
    .map(field => String(field || ''))
    .join(' ')
    .toLowerCase();
  return terms.every(term => text.includes(term));
}

function selectView(view, focusTab = false) {
  currentView = view === 'disabled' ? 'disabled' : 'active';
  for (const [name, { tab, panel }] of Object.entries(VIEWS)) {
    const selected = name === currentView;
    const button = byId(tab);
    button?.classList.toggle('active', selected);
    button?.setAttribute('aria-selected', String(selected));
    if (button) button.tabIndex = selected ? 0 : -1;
    const content = byId(panel);
    if (content) content.hidden = !selected;
  }
  const search = byId('rule-switch-search');
  if (search) {
    const label = i18n(VIEWS[currentView].search);
    search.placeholder = label;
    search.setAttribute('aria-label', label);
  }
  const clearAll = byId('disabled-rules-page-clear-all-btn');
  if (clearAll) clearAll.hidden = currentView !== 'disabled';
  visibleLimit = PAGE_SIZE;
  renderDisabledRulesPageContent();
  if (focusTab) byId(VIEWS[currentView].tab)?.focus();
}

function openRuleModal() {
  const modal = byId(MODAL);
  if (!modal) return;
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  selectView(currentView);
  byId('rule-switch-search')?.focus();
}

// Switches made in the dialog change the lists in memory only. lastSaved keeps
// the lists as they were saved, for Discard and to count the changes;
// pinTargets remembers how to pin each rule switched off, which is done on Save.
let lastSaved = null;
let justSaved = false;
let saving = false;
let closing = false;
const pinTargets = new Map();

function beginChange() {
  justSaved = false;
  if (lastSaved) return;
  lastSaved = {
    disabledIds: [...state.disabledProviderRuleIds],
    pins: structuredClone(state.providerRuleIdPins),
    exclusions: structuredClone(state.importExclusionsBySource)
  };
}

const exclusionKeys = exclusions =>
  new Set(
    Object.entries(exclusions).flatMap(([source, signatures]) =>
      (Array.isArray(signatures) ? signatures : []).map(signature => `${source}\u0000${signature}`)
    )
  );

function countDifferences(current, saved) {
  let count = 0;
  for (const item of current) if (!saved.has(item)) count++;
  for (const item of saved) if (!current.has(item)) count++;
  return count;
}

function pendingChanges() {
  if (!lastSaved) return { count: 0, exclusionsChanged: false };
  const ids = countDifferences(new Set(state.disabledProviderRuleIds), new Set(lastSaved.disabledIds));
  const exclusions = countDifferences(
    exclusionKeys(state.importExclusionsBySource),
    exclusionKeys(lastSaved.exclusions)
  );
  return { count: ids + exclusions, exclusionsChanged: exclusions > 0 };
}

function renderPendingBar() {
  const { count } = pendingChanges();
  const text = byId('rule-switch-pending');
  if (text) {
    if (count > 0) text.textContent = i18n('rule_switch_pending', getLocalizedNumber(count));
    else text.textContent = i18n(justSaved ? 'rule_switch_saved' : 'rule_switch_no_pending');
  }
  for (const id of ['rule-switch-save-btn', 'rule-switch-discard-btn']) {
    const button = byId(id);
    if (button) button.disabled = count === 0 || saving;
  }
}

async function saveRuleSwitches() {
  const { count, exclusionsChanged } = pendingChanges();
  if (count === 0 || saving) return;
  saving = true;
  renderPendingBar();
  try {
    const disabled = new Set(state.disabledProviderRuleIds);
    let customRulesChanged = false;
    for (const [key, target] of pinTargets) {
      if (disabled.has(key) && (await preparePinForDisable(target, key))) customRulesChanged = true;
    }
    trimPinsToDisabledIds();
    if (exclusionsChanged) await saveImportExclusions();
    const values = {
      linkumori_disabled_rule_ids: state.disabledProviderRuleIds,
      linkumori_rule_id_pins: state.providerRuleIdPins
    };
    if (customRulesChanged) values.custom_rules = state.customRules;
    // One write for the lists, so the background rebuilds its rules once.
    await askBackground('setSettings', values);
    const rulesMerged = exclusionsChanged || customRulesChanged;
    await applyRuleIdSwitch(rulesMerged);
    lastSaved = null;
    pinTargets.clear();
    justSaved = true;
    await refreshAfterChange(rulesMerged);
    if (exclusionsChanged && byId('provider-import-modal')?.classList.contains('show')) {
      renderImportDisabledList();
      loadProvidersForSource(state.currentRuleSource);
    }
  } catch (error) {
    console.error('Error saving rule switches:', error);
  } finally {
    saving = false;
    renderPendingBar();
  }
}

function discardRuleSwitches() {
  if (!lastSaved) return;
  state.disabledProviderRuleIds = lastSaved.disabledIds;
  state.providerRuleIdPins = lastSaved.pins;
  state.importExclusionsBySource = lastSaved.exclusions;
  lastSaved = null;
  justSaved = false;
  pinTargets.clear();
  visibleLimit = PAGE_SIZE;
  renderDisabledRulesPageContent();
}

async function closeRuleModal() {
  const modal = byId(MODAL);
  if (!modal?.classList.contains('show') || closing || saving) return;
  if (pendingChanges().count > 0) {
    closing = true;
    const discard = await modalConfirm(i18n('rule_switch_discard_confirm'));
    closing = false;
    if (!discard) return;
  }
  discardRuleSwitches();
  justSaved = false;
  modal.classList.remove('show');
  if (!document.querySelector('.modal.show')) document.body.style.overflow = '';
  byId('open-rule-switch-modal')?.focus();
}

function focusAfterRemoval(container, selector, index) {
  const buttons = container.querySelectorAll(selector);
  const target = buttons[Math.min(index, buttons.length - 1)];
  (target || byId('rule-switch-search'))?.focus();
}

function setupRuleModal() {
  const modal = byId(MODAL);
  if (!modal) return;
  byId('open-rule-switch-modal')?.addEventListener('click', openRuleModal);
  byId(`${MODAL}-close`)?.addEventListener('click', closeRuleModal);
  modal.addEventListener('click', event => {
    if (event.target === modal) closeRuleModal();
  });
  byId('rule-switch-save-btn')?.addEventListener('click', saveRuleSwitches);
  byId('rule-switch-discard-btn')?.addEventListener('click', () => {
    discardRuleSwitches();
    byId('rule-switch-search')?.focus();
  });
  byId('rule-switch-search')?.addEventListener('input', () => {
    visibleLimit = PAGE_SIZE;
    renderDisabledRulesPageContent();
  });
  const names = Object.keys(VIEWS);
  for (const name of names) {
    const tab = byId(VIEWS[name].tab);
    tab?.addEventListener('click', () => selectView(name));
    tab?.addEventListener('keydown', event => {
      const index = names.indexOf(name);
      const next = {
        ArrowRight: names[(index + 1) % names.length],
        ArrowLeft: names[(index + names.length - 1) % names.length],
        Home: names[0],
        End: names[names.length - 1]
      }[event.key];
      if (!next) return;
      event.preventDefault();
      selectView(next, true);
    });
  }
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.querySelectorAll('.modal.show').length !== 1) return;
    if (isModalOpen()) closeRuleModal();
  });
}

export function setupDisabledRulesPage() {
  if (!byId('disabled-rules-view')) return;
  byId('disabled-rules-page-clear-all-btn')?.addEventListener('click', clearAllDisabledRules);
  setupRuleModal();
  bindActiveList(byId('disable-rules-modal-content'));
  bindDisabledList(byId('disabled-rules-page-content'));
  document.addEventListener('linkumori:settings-tab', event => {
    if (event.detail?.id !== 'rule-activation') return;
    showDisabledRulesPage().catch(error => console.error('Error loading disabled rules page:', error));
  });
}

export async function showDisabledRulesPage() {
  if (!byId('disabled-rules-view')) return;
  visibleLimit = PAGE_SIZE;
  await Promise.all([loadImportExclusions(), loadDisabledProviderRuleIds(), loadProviderSnapshot()]);
  renderDisabledRulesPageContent();
}

export const isDisabledRulesPageShown = () => byId('rule-activation')?.hidden === false;

// The rule snapshot changes only when the rules were merged again; switching
// a rule id on or off leaves it as it was.
async function refreshAfterChange(rulesMerged) {
  updateSourceCounts();
  renderProviderRuleIdControlsFromEditor();
  if (rulesMerged) await loadProviderSnapshot();
  renderDisabledRulesPageContent();
}

// Nothing is applied until Save, and Discard brings the list back, so this
// needs no confirmation.
function clearAllDisabledRules() {
  if (Object.keys(state.importExclusionsBySource).length === 0 && state.disabledProviderRuleIds.length === 0) return;
  beginChange();
  state.importExclusionsBySource = {};
  state.disabledProviderRuleIds = [];
  pinTargets.clear();
  renderDisabledRulesPageContent();
  byId('rule-switch-search')?.focus();
}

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

function removeOrphanedToggle(provider, generatedId) {
  const row = orphanedToggleRows().find(item => item.provider === provider && item.generatedId === generatedId);
  const keys = new Set(row ? row.keys : []);
  beginChange();
  state.disabledProviderRuleIds = state.disabledProviderRuleIds.filter(ruleId => !keys.has(ruleId));
  state.providerRuleIdPins = state.providerRuleIdPins.filter(
    pin => !(pin.provider === provider && pin.generatedId === generatedId)
  );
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
                <span class="provider-disabled-source">${escapeHtml(i18n('provider_import_orphaned_toggle_reason'))}</span>
            </span>
            <button type="button" class="btn btn-sm btn-danger orphaned-toggle-remove-btn">${i18n('button_remove')}</button>
        </li>
    `
    )
    .join('');
  return `
        <div class="provider-disabled-section orphaned-toggles-section">
            ${sectionHeader(i18n('provider_import_orphaned_toggles'), rows.length)}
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
            <button type="button" class="btn btn-sm btn-warning rule-activation-disable-btn">${i18n('provider_import_disable')}</button>
        </li>
    `;
}

const activationFields = row => [
  row.runtimeRuleId,
  row.providerName,
  row.scopeId,
  row.ruleId,
  row.section,
  row.kind,
  row.match
];

function renderActivationSection(allByPattern, allByProvider) {
  if (allByPattern.length === 0 && allByProvider.length === 0) {
    return `<p class="provider-disabled-empty">${escapeHtml(i18n('provider_import_no_provider_rule_activations'))}</p>`;
  }
  const terms = searchTerms();
  const byPattern = allByPattern.filter(row => matchesTerms(terms, activationFields(row)));
  const byProvider = allByProvider.filter(row => matchesTerms(terms, activationFields(row)));
  const modes = [
    { mode: 'pattern', label: i18n('provider_import_disable_by_pattern'), count: byPattern.length },
    { mode: 'provider', label: i18n('provider_import_disable_by_provider'), count: byProvider.length }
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
      ? `<div class="rule-activation-more-wrap"><button type="button" class="btn btn-secondary rule-activation-more-btn">${escapeHtml(i18n('provider_import_show_more_rule_activations'))}</button></div>`
      : '';
  const list =
    rows.length > 0
      ? `<ul class="provider-disabled-list rule-activation-list">${visible.map(renderActivationRow).join('')}</ul>${more}`
      : `<p class="provider-disabled-empty">${escapeHtml(i18n(terms.length > 0 ? 'rule_switch_no_match' : 'provider_import_no_provider_rule_activations'))}</p>`;
  return `
        <div class="provider-disabled-section">
            ${sectionHeader(i18n('provider_import_rule_activation'), rows.length)}
            <div class="provider-filter-nav" aria-label="${escapeHtml(i18n('provider_import_provider_rule_nav'))}">
                ${modes}
            </div>
            ${list}
        </div>
    `;
}

function entryKind(source, signature) {
  if (source === RULE_ID_SOURCE) return 'providerRuleId';
  if (typeof signature !== 'string') return 'other';
  if (signature.startsWith('url:') || signature.startsWith('regexPattern:')) return 'regexPattern';
  if (signature.startsWith('domain:') || signature.startsWith('domainPattern:')) return 'domainPatterns';
  return 'other';
}

const KIND_TITLES = [
  ['regexPattern', 'custom_rules_editor_regex_pattern'],
  ['domainPatterns', 'custom_rules_editor_domain_patterns'],
  ['providerRuleId', 'provider_import_provider_rule_ids'],
  ['other', 'custom_rules_editor_rules']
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
                    <button type="button" class="btn btn-sm btn-primary disabled-rules-restore-btn">${i18n('provider_import_disabled_restore')}</button>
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

function setCount(id, count) {
  const element = byId(id);
  if (element) element.textContent = getLocalizedNumber(count);
}

export function renderDisabledRulesPageContent() {
  const orphanedRows = orphanedToggleRows();
  const orphanedKeys = new Set(orphanedRows.flatMap(row => row.keys));
  const disabledIds = state.disabledProviderRuleIds.filter(ruleId => !orphanedKeys.has(ruleId));
  const sources = Object.keys(state.importExclusionsBySource).sort((a, b) => a.localeCompare(b));
  if (disabledIds.length > 0 && !sources.includes(RULE_ID_SOURCE)) sources.push(RULE_ID_SOURCE);
  const signaturesOf = source =>
    source === RULE_ID_SOURCE ? disabledIds : state.importExclusionsBySource[source] || [];
  const entries = sources.flatMap(source =>
    (Array.isArray(signaturesOf(source)) ? signaturesOf(source) : [])
      .slice()
      .sort((a, b) => a.localeCompare(b))
      .map(signature => ({ source, signature, kind: entryKind(source, signature) }))
  );
  const byPattern = patternRows();
  const byProvider = providerRows();

  const disabledTotal = entries.length + orphanedRows.length;
  setCount('disable-rules-active-count', byProvider.length);
  setCount('disabled-rules-total-count', disabledTotal);
  const clearAll = byId('disabled-rules-page-clear-all-btn');
  if (clearAll) clearAll.disabled = disabledTotal === 0;

  renderPendingBar();
  if (!isModalOpen()) return;
  if (currentView === 'active') renderActiveModal(byPattern, byProvider);
  else renderDisabledModal(entries, sources, orphanedRows);
}

function renderActiveModal(byPattern, byProvider) {
  const container = byId('disable-rules-modal-content');
  if (!container) return;
  const scrollTop = container.scrollTop;
  setHTMLContent(container, renderActivationSection(byPattern, byProvider));
  container.scrollTop = scrollTop;
}

function renderDisabledModal(entries, sources, orphanedRows) {
  const container = byId('disabled-rules-page-content');
  if (!container) return;
  const scrollTop = container.scrollTop;
  if (entries.length === 0 && orphanedRows.length === 0) {
    setHTMLContent(
      container,
      `<div class="provider-list-empty"><p>${escapeHtml(i18n('provider_import_disabled_empty'))}</p></div>`
    );
    return;
  }
  const terms = searchTerms();
  const shownEntries = entries.filter(({ source, signature }) =>
    matchesTerms(terms, signature, getSignatureLabel(signature), getRuleSourceLabel(source))
  );
  const shownOrphans = orphanedRows.filter(row =>
    matchesTerms(terms, row.provider, row.generatedId, row.section, row.pinnedText, row.keys)
  );
  const body =
    shownEntries.length === 0 && shownOrphans.length === 0
      ? `<p class="provider-disabled-empty">${escapeHtml(i18n('rule_switch_no_match'))}</p>`
      : `${renderDisabledSections(shownEntries, sources.length > 1)}${renderOrphanedSection(shownOrphans)}`;
  setHTMLContent(
    container,
    `
        <div class="disabled-rules-content">
            <div class="disabled-rules-meta">
                <span>${escapeHtml(i18n('custom_rules_editor_total').replace(/[:：]\s*$/, ''))}: <strong>${getLocalizedNumber(entries.length + orphanedRows.length)}</strong></span>
                <span>${escapeHtml(i18n('provider_import_sources'))}: <strong>${getLocalizedNumber(sources.length)}</strong></span>
            </div>
            ${body}
        </div>
    `
  );
  container.scrollTop = scrollTop;
}

function onClick(container, selector, handler) {
  container?.addEventListener('click', event => {
    const button = event.target.closest(selector);
    if (button && container.contains(button)) handler(button);
  });
}

function bindActiveList(container) {
  onClick(container, '.provider-filter-nav-btn[data-activation-mode]', button => {
    activationMode = button.dataset.activationMode === 'provider' ? 'provider' : 'pattern';
    visibleLimit = PAGE_SIZE;
    renderDisabledRulesPageContent();
    container.querySelector(`[data-activation-mode="${activationMode}"]`)?.focus();
  });
  onClick(container, '.rule-activation-more-btn', () => {
    visibleLimit += PAGE_SIZE;
    renderDisabledRulesPageContent();
  });
  onClick(container, '.rule-activation-disable-btn', button => {
    const item = button.closest('.rule-activation-item');
    const runtimeId = item?.dataset?.runtimeId;
    if (!runtimeId) return;
    const index = [...container.querySelectorAll('.rule-activation-disable-btn')].indexOf(button);
    let pinTarget = null;
    try {
      pinTarget = JSON.parse(item.dataset.pinTarget || 'null');
    } catch (_) {}
    beginChange();
    state.disabledProviderRuleIds = [...new Set([...state.disabledProviderRuleIds, runtimeId])];
    pinTargets.set(runtimeId, pinTarget);
    renderDisabledRulesPageContent();
    focusAfterRemoval(container, '.rule-activation-disable-btn', index);
  });
}

function bindDisabledList(container) {
  const restoreButtons = '.orphaned-toggle-remove-btn, .disabled-rules-restore-btn';
  const indexOf = button => [...container.querySelectorAll(restoreButtons)].indexOf(button);
  onClick(container, '.orphaned-toggle-remove-btn', button => {
    const item = button.closest('.orphaned-toggle-item');
    if (!item) return;
    const index = indexOf(button);
    removeOrphanedToggle(item.dataset.provider || '', item.dataset.generatedId || '');
    renderDisabledRulesPageContent();
    focusAfterRemoval(container, restoreButtons, index);
  });
  onClick(container, '.disabled-rules-restore-btn', button => {
    const item = button.closest('.provider-disabled-item');
    const { source, signature } = item?.dataset || {};
    if (!source || !signature) return;
    const index = indexOf(button);
    beginChange();
    if (source === RULE_ID_SOURCE) {
      state.disabledProviderRuleIds = state.disabledProviderRuleIds.filter(ruleId => ruleId !== signature);
      pinTargets.delete(signature);
    } else {
      const remaining = (state.importExclusionsBySource[source] || []).filter(item => item !== signature);
      if (remaining.length > 0) state.importExclusionsBySource[source] = remaining;
      else delete state.importExclusionsBySource[source];
    }
    renderDisabledRulesPageContent();
    focusAfterRemoval(container, restoreButtons, index);
  });
}
