/*
 * Linkumori — src/pages/custom-rules/provider-import.js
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
 * The import dialog: copies providers from the bundled rules or from the
 * active rules into the custom rules. Providers can also be excluded from
 * their source here (see import-exclusions.js).
 */

import {
  clearExcludedSignatures,
  disableSelectedProviders,
  getRuleSourceLabel,
  isProviderExcluded,
  loadImportExclusions,
  reloadRulesAfterExclusionChange,
  renderImportDisabledList
} from './import-exclusions.js';
import { countRuleEntries, toDomainPatternArray } from './rule-syntax.js';
import { state } from './state.js';
import { saveCustomRules, updateUI } from './store.js';
import {
  askBackground,
  byId,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  modalAlert,
  modalConfirm,
  setHTMLContent
} from './utils.js';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function setupProviderImport() {
  const modal = byId('provider-import-modal');
  const openButton = byId('import-from-rules-btn');
  if (!openButton || !modal) return;

  openButton.addEventListener('click', showProviderImportModal);
  byId('provider-import-modal-close')?.addEventListener('click', hideProviderImportModal);
  byId('provider-import-cancel')?.addEventListener('click', hideProviderImportModal);
  byId('provider-import-confirm')?.addEventListener('click', confirmProviderImport);
  byId('provider-import-disable-selected')?.addEventListener('click', disableSelectedProviders);
  byId('provider-import-disabled-clear-btn')?.addEventListener('click', clearExcludedProviders);
  modal.addEventListener('click', event => {
    if (event.target === modal) hideProviderImportModal();
  });
  const sources = modal.querySelector('.provider-source-list');
  sources?.addEventListener('click', event => {
    const item = event.target.closest('.provider-source-item');
    if (item && sources.contains(item) && item.dataset.source) selectRuleSource(item.dataset.source);
  });
  const search = byId('provider-search');
  search?.addEventListener('input', () => filterProviders(search.value));
  byId('select-all-btn')?.addEventListener('click', selectAllProviders);
  byId('clear-selection-btn')?.addEventListener('click', clearProviderSelection);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modal.classList.contains('show')) hideProviderImportModal();
  });
}

async function clearExcludedProviders() {
  if (!(await modalConfirm(i18n('linkumori_providerImport_disabledClearConfirm')))) return;
  await clearExcludedSignatures(state.currentRuleSource);
  await reloadRulesAfterExclusionChange();
  renderImportDisabledList();
  loadProvidersForSource(state.currentRuleSource);
  updateSourceCounts();
}

async function showProviderImportModal() {
  const modal = byId('provider-import-modal');
  if (!modal) return;
  state.selectedProviders.clear();
  state.currentRuleSource = 'bundled';
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  await loadImportExclusions();
  await loadAvailableRuleSources();
  selectRuleSource('bundled');
  modal.querySelector(FOCUSABLE)?.focus();
}

function hideProviderImportModal() {
  const modal = byId('provider-import-modal');
  if (!modal) return;
  modal.classList.remove('show');
  document.body.style.overflow = '';
  state.selectedProviders.clear();
  state.availableRuleSources = {};
  byId('import-from-rules-btn')?.focus();
}

// The bundled rules and the rules active now; the bundled ones fall back to
// an empty list when they can't be read.
async function loadAvailableRuleSources() {
  try {
    const [bundled, active] = await Promise.allSettled([
      loadBundledRules(),
      readRules('getSetting', 'LinkumoriRulesData')
    ]);
    state.availableRuleSources.bundled =
      bundled.status === 'fulfilled'
        ? bundled.value
        : { metadata: { name: 'Bundled Rules', source: 'bundled' }, providers: {} };
    state.availableRuleSources.activeProviders = active.status === 'fulfilled' ? active.value : null;
    updateSourceCounts();
  } catch (error) {
    console.error('Error loading rule sources:', error);
    showProviderImportError(i18n('linkumori_providerImport_failedToLoadSources', error.message));
  }
}

// Rules with providers from the background, or an error.
async function readRules(operation, ...args) {
  const rules = await askBackground(operation, ...args);
  if (rules && rules.providers) return rules;
  throw new Error(i18n('linkumori_providerImport_noBundledRules'));
}

async function loadBundledRules() {
  try {
    return await readRules('getBundledRulesOnly');
  } catch (error) {
    throw new Error(i18n('linkumori_providerImport_failedToLoadBundled', error.message));
  }
}

// The number of active providers not excluded from the bundled source.
export function updateSourceCounts() {
  const count = byId('active-provider-count');
  const sources = state.availableRuleSources;
  if (!count || !sources.bundled) return;
  const providers = Object.values((sources.activeProviders || sources.bundled).providers || {});
  count.textContent = getLocalizedNumber(providers.filter(provider => !isProviderExcluded('bundled', provider)).length);
}

function selectRuleSource(source) {
  state.currentRuleSource = source;
  for (const item of document.querySelectorAll('.provider-source-item')) {
    item.classList.toggle('active', item.dataset.source === source);
  }
  state.selectedProviders.clear();
  updateSelectionCount();
  renderImportDisabledList();
  loadProvidersForSource(source);
}

function showProviderImportError(message) {
  const grid = byId('provider-grid');
  if (!grid) return;
  setHTMLContent(
    grid,
    `
            <div class="provider-error">
                <span>${escapeHtml(message)}</span>
            </div>
        `
  );
}

// The provider cards of a source, without its excluded providers.
export function loadProvidersForSource(source) {
  const grid = byId('provider-grid');
  if (!grid) return;
  const providers = state.availableRuleSources[source]?.providers;
  if (!providers) {
    showProviderImportError(i18n('linkumori_providerImport_noProvidersAvailable', getRuleSourceLabel(source)));
    return;
  }
  const names = Object.keys(providers).filter(name => !isProviderExcluded(source, providers[name]));
  if (names.length === 0) {
    setHTMLContent(
      grid,
      `
            <div class="provider-loading">
                <span>${i18n('linkumori_providerImport_noProvidersFound', getRuleSourceLabel(source))}</span>
            </div>
        `
    );
    return;
  }
  setHTMLContent(grid, names.map(name => createProviderCard(name, providers[name], source)).join(''));
  for (const card of grid.querySelectorAll('.provider-card')) {
    card.addEventListener('click', event => {
      // The checkbox has its own handler.
      if (event.target.type !== 'checkbox') toggleProviderSelection(card.dataset.provider);
    });
    card.querySelector('.provider-card-checkbox')?.addEventListener('change', event => {
      event.stopPropagation();
      setProviderSelected(card.dataset.provider, event.target.checked);
    });
  }
}

function cardStat(titleKey, text) {
  return `<span class="provider-card-stat" title="${i18n(titleKey)}">${text}</span>`;
}

function createProviderCard(name, provider, source) {
  const domainPatterns = toDomainPatternArray(provider.domainPatterns);
  const rules = countRuleEntries(provider.rules);
  const exceptions = countRuleEntries(provider.exceptions);
  const existsInCustom = state.customRules.providers[name] !== undefined;
  const domains = domainPatterns.join(', ');
  const urlTitle = provider.regexPattern || (domainPatterns.length > 0 ? domains : '');
  const urlText =
    provider.regexPattern ||
    (domainPatterns.length > 0 ? `Domain: ${domains}` : i18n('linkumori_providerImport_noRegexPattern'));
  const counted = (count, titleKey, abbrKey) =>
    count > 0 ? cardStat(titleKey, `${getLocalizedNumber(count)} ${i18n(abbrKey)}`) : '';
  return `
        <div class="provider-card ${existsInCustom ? 'provider-card-exists' : ''}" data-provider="${escapeHtml(name)}" data-source="${source}">
            <div class="provider-card-header">
                <h4 class="provider-card-name" title="${escapeHtml(name)}">${escapeHtml(name)}</h4>
                <input type="checkbox" class="provider-card-checkbox">
            </div>
            <div class="provider-card-url" title="${escapeHtml(urlTitle)}">${escapeHtml(urlText)}</div>
            <div class="provider-card-stats">
                ${counted(rules, 'linkumori_providerImport_rules', 'linkumori_providerImport_rulesAbbr')}
                ${counted(exceptions, 'linkumori_providerImport_exceptions', 'linkumori_providerImport_exceptionsAbbr')}
                ${counted(domainPatterns.length, 'linkumori_providerImport_domainPatterns', 'linkumori_providerImport_domainPatternsAbbr')}
                ${provider.block ? cardStat('linkumori_providerImport_block', i18n('linkumori_providerImport_blocks')) : ''}
                ${provider.cleanHistory === false ? cardStat('linkumori_providerList_cleanHistory', i18n('linkumori_providerImport_cleanHistoryAbbr')) : ''}
            </div>
            ${existsInCustom ? `<div style="font-size: 10px; color: var(--button-warning); margin-top: 4px;">${i18n('linkumori_providerImport_existsInCustom')}</div>` : ''}
        </div>
    `;
}

// The first element of the page for this provider name (its card).
const cardFor = name => document.querySelector(`[data-provider="${name}"]`);

function setProviderSelected(name, selected) {
  if (selected) state.selectedProviders.add(name);
  else state.selectedProviders.delete(name);
  cardFor(name)?.classList.toggle('selected', selected);
  updateSelectionCount();
}

function toggleProviderSelection(name) {
  const selected = !state.selectedProviders.has(name);
  setProviderSelected(name, selected);
  const checkbox = cardFor(name)?.querySelector('.provider-card-checkbox');
  if (checkbox) checkbox.checked = selected;
}

// Selects every card the search shows.
function selectAllProviders() {
  for (const card of document.querySelectorAll('.provider-card:not([style*="display: none"])')) {
    if (!card.dataset.provider) continue;
    setProviderSelected(card.dataset.provider, true);
    const checkbox = card.querySelector('.provider-card-checkbox');
    if (checkbox) checkbox.checked = true;
  }
}

function clearProviderSelection() {
  for (const card of document.querySelectorAll('.provider-card.selected')) {
    if (!card.dataset.provider) continue;
    setProviderSelected(card.dataset.provider, false);
    const checkbox = card.querySelector('.provider-card-checkbox');
    if (checkbox) checkbox.checked = false;
  }
  state.selectedProviders.clear();
  updateSelectionCount();
}

function filterProviders(searchTerm) {
  const term = searchTerm.toLowerCase().trim();
  for (const card of document.querySelectorAll('.provider-card')) {
    const url = card.querySelector('.provider-card-url')?.textContent.toLowerCase() || '';
    card.style.display = card.dataset.provider.toLowerCase().includes(term) || url.includes(term) ? 'block' : 'none';
  }
}

export function updateSelectionCount() {
  const count = state.selectedProviders.size;
  const label = byId('selection-count');
  if (label) label.textContent = i18n('linkumori_providerImport_selectedCount', getLocalizedNumber(count));
  for (const id of ['provider-import-confirm', 'provider-import-disable-selected']) {
    const button = byId(id);
    if (button) button.disabled = count === 0;
  }
}

// Copies the selected providers into the custom rules (replacing ones with
// the same name) and reports what happened.
async function confirmProviderImport() {
  if (state.selectedProviders.size === 0) return;
  const confirmButton = byId('provider-import-confirm');
  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.textContent = i18n('linkumori_providerImport_importing');
  }
  try {
    const source = state.availableRuleSources[state.currentRuleSource];
    if (!source || !source.providers) throw new Error(i18n('linkumori_providerImport_noRulesAvailable'));
    let imported = 0;
    let skipped = 0;
    let overwritten = 0;
    for (const name of state.selectedProviders) {
      const provider = source.providers[name];
      if (!provider || isProviderExcluded(state.currentRuleSource, provider)) {
        skipped++;
        continue;
      }
      if (state.customRules.providers[name]) overwritten++;
      state.customRules.providers[name] = JSON.parse(JSON.stringify(provider));
      imported++;
    }
    await saveCustomRules();
    updateUI();
    hideProviderImportModal();
    const lines = [
      i18n('linkumori_providerImport_completed'),
      i18n('linkumori_providerImport_importedCount', imported)
    ];
    if (overwritten > 0) lines.push(i18n('linkumori_providerImport_overwrittenCount', overwritten));
    if (skipped > 0) lines.push(i18n('linkumori_providerImport_skippedCount', skipped));
    await modalAlert(lines.join('\n'));
  } catch (error) {
    console.error('Error importing providers:', error);
    await modalAlert(i18n('linkumori_providerImport_failed', error.message));
  } finally {
    if (confirmButton) {
      confirmButton.disabled = false;
      confirmButton.textContent = i18n('linkumori_providerImport_import');
    }
  }
}
