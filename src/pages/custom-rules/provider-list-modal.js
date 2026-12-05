/*
 * Linkumori — src/pages/custom-rules/provider-list-modal.js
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
 * The provider list view: every custom provider as a card that can be
 * edited, copied or deleted, with a search box. The same cards make up the
 * editor panel when no provider is open.
 */

import { switchCustomRulesView } from './app.js';
import { hideDisabledRulesPage } from './disabled-rules-page.js';
import { showAddProviderModal, showEmptyState } from './provider-actions.js';
import { selectProvider } from './provider-list.js';
import { countRuleEntries, toDomainPatternArray } from './rule-syntax.js';
import { hideRuleTestLabModal } from './rule-test-lab.js';
import { state } from './state.js';
import { saveCustomRules, updateUI } from './store.js';
import {
  byId,
  editorIcon,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  modalAlert,
  modalConfirm,
  setHTMLContent
} from './utils.js';

export function setupProviderListModal() {
  const button = byId('provider-list-btn');
  if (!button || !byId('provider-list-view')) return;
  button.addEventListener('click', showProviderListModal);
  byId('provider-list-close-btn')?.addEventListener('click', hideProviderListModal);
  const search = byId('provider-list-search');
  search?.addEventListener('input', () => filterProviderList(search.value));

  // Escape leaves the provider list and disabled rules views, and closes
  // the rule test lab.
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    if (byId('provider-list-view')?.classList.contains('active')) hideProviderListModal();
    if (byId('disabled-rules-view')?.classList.contains('active')) hideDisabledRulesPage();
    if (byId('rule-test-modal')?.classList.contains('show')) hideRuleTestLabModal();
  });
}

export function showProviderListModal() {
  if (!byId('provider-list-view')) return;
  populateProviderList();
  switchCustomRulesView('provider-list');
  const search = byId('provider-list-search');
  if (!search) return;
  search.value = '';
  filterProviderList('');
  search.focus();
}

function hideProviderListModal() {
  if (!byId('provider-list-view')) return;
  switchCustomRulesView('rules');
  byId('provider-list-btn')?.focus();
}

// Wires the edit, copy and delete buttons of the cards in `container`.
function bindCardButtons(container, onEdit) {
  const each = (selector, handler) =>
    container
      .querySelectorAll(selector)
      .forEach(button => button.addEventListener('click', () => handler(button.dataset.provider)));
  each('.provider-list-edit-btn', onEdit);
  each('.provider-list-delete-btn', deleteProviderFromList);
  each('.provider-list-duplicate-btn', duplicateProviderFromList);
}

function populateProviderList() {
  const content = byId('provider-list-modal-content');
  if (!content) {
    console.error('Provider list modal content element not found');
    return;
  }
  const names = Object.keys(state.customRules.providers);
  if (names.length === 0) {
    setHTMLContent(
      content,
      `
            <div class="provider-list-empty">
                <p>${i18n('linkumori_providerList_noProvidersFound')}</p>
                <button type="button" class="btn btn-primary" id="provider-list-create-first-btn">
                    ${i18n('linkumori_providerList_createFirst')}
                </button>
            </div>
        `
    );
    byId('provider-list-create-first-btn')?.addEventListener('click', () => {
      hideProviderListModal();
      showAddProviderModal();
    });
    return;
  }
  setHTMLContent(
    content,
    names.map(name => createProviderListItemHTML(name, state.customRules.providers[name])).join('')
  );
  bindCardButtons(content, name => {
    hideProviderListModal();
    selectProvider(name);
  });
}

function providerStats(provider, domainPatterns) {
  const stats = [];
  const count = (n, key) => n > 0 && stats.push(`${getLocalizedNumber(n)} ${i18n(key)}`);
  count(countRuleEntries(provider.rules), 'linkumori_providerList_rules');
  count(countRuleEntries(provider.exceptions), 'linkumori_providerList_exceptions');
  count(domainPatterns.length, 'linkumori_customRulesEditor_domainPatterns');
  if (provider.hostHints) stats.push(`Index: ${provider.hostHints}`);
  if (provider.block) stats.push(i18n('linkumori_providerList_blocks'));
  if (provider.cleanHistory === false) stats.push(i18n('linkumori_providerList_cleanHistory'));
  return stats;
}

// One provider card.
export function createProviderListItemHTML(providerName, provider) {
  const domainPatterns = toDomainPatternArray(provider.domainPatterns);
  const domains = domainPatterns.join(', ');
  const urlTitle = provider.regexPattern || (domainPatterns.length > 0 ? domains : '');
  const urlText =
    provider.regexPattern ||
    (domainPatterns.length > 0 ? `Domain: ${domains}` : i18n('linkumori_providerList_noRegexPattern'));
  const name = escapeHtml(providerName);
  const action = (kind, buttonClass, icon, tooltipKey, labelKey) => `
                <button type="button" class="btn btn-sm ${buttonClass} provider-list-${kind}-btn" data-provider="${name}" title="${i18n(tooltipKey)}">
                    ${editorIcon(icon, 12)}
                    ${i18n(labelKey)}
                </button>`;
  return `
        <div class="provider-list-item" data-provider="${name}">
            <div class="provider-list-item-info">
                <h4 class="provider-list-item-name" title="${name}">${name}</h4>
                <p class="provider-list-item-url" title="${escapeHtml(urlTitle)}">${escapeHtml(urlText)}</p>
                <div class="provider-list-item-stats">
                    ${providerStats(provider, domainPatterns)
                      .map(stat => `<span class="provider-list-item-stat">${stat}</span>`)
                      .join('')}
                </div>
            </div>
            <div class="provider-list-item-actions">${action('edit', 'btn-primary', 'edit', 'linkumori_providerList_editTooltip', 'linkumori_providerList_edit')}${action('duplicate', 'btn-warning', 'duplicate', 'linkumori_providerList_duplicateTooltip', 'linkumori_providerList_duplicate')}${action('delete', 'btn-danger', 'delete-rules', 'linkumori_providerList_deleteTooltip', 'linkumori_providerList_delete')}
            </div>
        </div>
    `;
}

// Shows the cards whose name or pattern contains the search term.
function filterProviderList(searchTerm) {
  const term = searchTerm.toLowerCase().trim();
  for (const item of document.querySelectorAll('.provider-list-item')) {
    const url = item.querySelector('.provider-list-item-url')?.textContent.toLowerCase() || '';
    item.style.display = item.dataset.provider.toLowerCase().includes(term) || url.includes(term) ? 'flex' : 'none';
  }
}

// Forgets the open provider when it no longer exists.
function closeProviderIfOpen(name) {
  if (state.currentProvider !== name) return false;
  state.currentProvider = null;
  state.isEditing = false;
  state.hasUnsavedChanges = false;
  return true;
}

export async function deleteProviderFromList(providerName) {
  if (!(await modalConfirm(i18n('linkumori_providerList_confirmDelete', providerName)))) return;
  try {
    delete state.customRules.providers[providerName];
    saveCustomRules();
    populateProviderList();
    updateUI();
    if (closeProviderIfOpen(providerName)) showEmptyState();
  } catch (_) {
    await modalAlert(i18n('linkumori_providerList_deleteFailed'));
  }
}

// Copies a provider as "<name>_Copy", "<name>_Copy_1", …
export function duplicateProviderFromList(providerName) {
  const provider = state.customRules.providers[providerName];
  if (!provider) return;
  const base = `${providerName}_${i18n('linkumori_providerList_copySuffix')}`;
  let newName = base;
  for (let counter = 1; state.customRules.providers[newName]; counter++) newName = `${base}_${counter}`;
  state.customRules.providers[newName] = JSON.parse(JSON.stringify(provider));
  saveCustomRules();
  populateProviderList();
  updateUI();
}

export async function deleteAllProvidersFromPanel() {
  const total = Object.keys(state.customRules.providers).length;
  if (total === 0) return;
  if (!(await modalConfirm(i18n('linkumori_customRulesEditor_confirmDeleteAll', getLocalizedNumber(total))))) return;
  try {
    state.customRules.providers = {};
    state.currentProvider = null;
    state.isEditing = false;
    state.hasUnsavedChanges = false;
    await saveCustomRules();
    updateUI();
  } catch (_) {
    await modalAlert(i18n('linkumori_customRulesEditor_deleteAllFailed'));
  }
}
