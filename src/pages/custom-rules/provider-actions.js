/*
 * Linkumori — src/pages/custom-rules/provider-actions.js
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
 * Saving, deleting, adding, renaming and copying providers, the provider
 * dialog, and the editor panel shown when no provider is open.
 */

import { compactProviderForEditor, createProviderSkeleton, normalizeProviderForEditor } from './json-fields.js';
import {
  createProviderListItemHTML,
  deleteAllProvidersFromPanel,
  deleteProviderFromList,
  duplicateProviderFromList
} from './provider-list-modal.js';
import { selectProvider, setEditorButtonsDisplay } from './provider-list.js';
import { expandProviderRuleSets } from './rule-sets.js';
import {
  assertProviderArrayFields,
  assertRuleEntrySyntax,
  formatHostHintsValue,
  normalizeHostHintsValue,
  toDomainPatternArray
} from './rule-syntax.js';
import { state } from './state.js';
import { saveCustomRules, updateUI } from './store.js';
import { byId, editorIcon, i18n, modalAlert, modalConfirm, setHTMLContent, updateEditorStatus } from './utils.js';

const hasText = value => typeof value === 'string' && value.trim() !== '';

// A domain pattern needs a dot, a "||" anchor or a wildcard.
const isPlausibleDomainPattern = pattern => pattern.includes('.') || pattern.startsWith('||') || pattern.includes('*');

// The provider in the JSON editor, checked and compacted, or null after
// telling the person what is wrong. Throws on a syntax error.
async function readProviderToSave(jsonEditor) {
  const provider = JSON.parse(jsonEditor.value);
  const name = state.currentProvider || '';
  // Includes are checked written out; the provider is saved as written.
  const expansion = expandProviderRuleSets(provider, name);
  if (expansion.problems.length > 0) {
    await modalAlert(expansion.problems[0]);
    return null;
  }
  assertProviderArrayFields(expansion.provider, name);
  assertRuleEntrySyntax(expansion.provider, name);
  provider.hostHints = normalizeHostHintsValue(provider.hostHints);
  if (!provider.hostHints) delete provider.hostHints;

  // Either a URL pattern or domain patterns, not both.
  const domains = toDomainPatternArray(provider.domainPatterns);
  const hasRegexPattern = !!provider.regexPattern && provider.regexPattern.trim() !== '';
  if (!hasRegexPattern && domains.length === 0) {
    await modalAlert(i18n('linkumori_customRulesEditor_regexPatternOrDomainPatternsRequired'));
    return null;
  }
  if (hasRegexPattern && domains.length > 0) {
    await modalAlert(i18n('linkumori_customRulesEditor_regexPatternAndDomainPatternsExclusive'));
    return null;
  }
  if (hasRegexPattern) {
    try {
      new RegExp(provider.regexPattern);
    } catch (error) {
      await modalAlert(i18n('linkumori_customRulesEditor_invalidRegexPattern', error.message));
      return null;
    }
  }
  if (domains.length > 0) {
    provider.domainPatterns = domains;
    const invalid = domains.find(pattern => !isPlausibleDomainPattern(pattern));
    if (invalid !== undefined) {
      await modalAlert(i18n('linkumori_customRulesEditor_invalidDomainPattern', invalid));
      return null;
    }
  }
  return compactProviderForEditor(provider);
}

export async function saveCurrentProvider() {
  if (!state.currentProvider) return;
  try {
    const jsonEditor = byId('json-editor');
    if (!jsonEditor || !jsonEditor.value.trim()) {
      await modalAlert(i18n('linkumori_customRulesEditor_jsonRequired'));
      return;
    }
    const provider = await readProviderToSave(jsonEditor);
    if (!provider) return;
    state.customRules.providers[state.currentProvider] = provider;
    await saveCustomRules();
  } catch (_) {
    updateEditorStatus('error', i18n('linkumori_status_saveFailed'));
  }
}

export async function deleteCurrentProvider() {
  if (!state.currentProvider) return;
  if (!(await modalConfirm(i18n('linkumori_customRulesEditor_confirmDelete', state.currentProvider)))) return;
  try {
    delete state.customRules.providers[state.currentProvider];
    await saveCustomRules();
    state.currentProvider = null;
    state.isEditing = false;
    state.hasUnsavedChanges = false;
    updateUI();
    showEmptyState();
  } catch (_) {
    updateEditorStatus('error', i18n('linkumori_status_deleteFailed'));
  }
}

// The editor panel with no provider open: every provider as a card (with a
// search box and "Delete all"), or a welcome message when there are none.
export function showEmptyState() {
  const title = byId('editor-title');
  if (!title) return;
  const names = Object.keys(state.customRules.providers);
  const list = byId('provider-list');
  if (list) list.style.display = names.length > 0 ? 'none' : '';
  title.textContent = i18n('linkumori_customRulesEditor_selectProvider');
  setEditorButtonsDisplay('none');
  const content = byId('editor-content');
  if (!content) return;
  if (names.length > 0) showProviderCards(content, names);
  else showWelcome(content);
}

function showProviderCards(content, names) {
  const cards = names
    .sort((a, b) => a.localeCompare(b))
    .map(name => createProviderListItemHTML(name, state.customRules.providers[name]))
    .join('');
  setHTMLContent(
    content,
    `
                <div class="provider-list-page">
                    <div class="provider-list-page-header">
                        <h3 class="modal-title">${i18n('linkumori_providerList_title')}</h3>
                        <button type="button" class="btn btn-danger btn-sm" id="editor-delete-all-btn">${i18n('linkumori_customRulesEditor_deleteAll')}</button>
                    </div>
                    <input type="text" class="provider-list-search" id="editor-provider-list-search" data-i18n-placeholder="linkumori_providerList_searchPlaceholder" placeholder="${i18n('linkumori_providerList_searchPlaceholder')}">
                    <div class="provider-list-modal-content" id="editor-provider-list-content">
                        ${cards}
                    </div>
                </div>
            `
  );
  const search = byId('editor-provider-list-search');
  search?.addEventListener('input', () => {
    const term = search.value.toLowerCase().trim();
    for (const item of content.querySelectorAll('.provider-list-item')) {
      const name = item.querySelector('.provider-list-item-name')?.textContent.toLowerCase() || '';
      const url = item.querySelector('.provider-list-item-url')?.textContent.toLowerCase() || '';
      item.style.display = name.includes(term) || url.includes(term) ? 'flex' : 'none';
    }
  });
  byId('editor-delete-all-btn')?.addEventListener('click', async event => {
    event.preventDefault();
    await deleteAllProvidersFromPanel();
  });
  for (const item of content.querySelectorAll('.provider-list-item')) {
    item.addEventListener('click', () => {
      if (item.dataset.provider) selectProvider(item.dataset.provider);
    });
  }
  const onCardButton = (selector, handler) => {
    for (const button of content.querySelectorAll(selector)) {
      button.addEventListener('click', event => {
        event.stopPropagation();
        if (button.dataset.provider) handler(button.dataset.provider);
      });
    }
  };
  onCardButton('.provider-list-edit-btn', selectProvider);
  onCardButton('.provider-list-delete-btn', deleteProviderFromList);
  onCardButton('.provider-list-duplicate-btn', duplicateProviderFromList);
}

function showWelcome(content) {
  setHTMLContent(
    content,
    `
                <div class="empty-state">
                    <h3>${i18n('linkumori_customRulesEditor_welcome')}</h3>
                    <p>${i18n('linkumori_customRulesEditor_description')}</p>
                    <button type="button" class="btn btn-primary" id="empty-state-add-btn">
                        ${editorIcon('plus', 14)}
                        ${i18n('linkumori_customRulesEditor_createFirst')}
                    </button>
                </div>
            `
  );
  byId('empty-state-add-btn')?.addEventListener('click', showAddProviderModal);
}

function setValue(id, value) {
  const input = byId(id);
  if (input) input.value = value;
}

function setChecked(id, checked) {
  const input = byId(id);
  if (input) input.checked = checked;
}

// Fills the dialog with a provider's name, options and patterns.
function fillProviderForm(name, provider) {
  setValue('provider-name', name);
  setChecked('provider-block', provider.block || false);
  setChecked('redirect-tab', provider.redirectTab || false);
  const domains = toDomainPatternArray(provider.domainPatterns);
  if (provider.regexPattern) {
    setChecked('pattern-type-url', true);
    setValue('regex-pattern', provider.regexPattern);
    setValue('host-hints', formatHostHintsValue(provider.hostHints));
    setValue('domain-patterns', '');
  } else if (domains.length > 0) {
    setChecked('pattern-type-domain', true);
    setValue('domain-patterns', domains.join('\n'));
    setValue('regex-pattern', '');
    setValue('host-hints', '');
  } else {
    setChecked('pattern-type-url', true);
    setValue('regex-pattern', '');
    setValue('host-hints', '');
    setValue('domain-patterns', '');
  }
}

// The add/edit provider dialog; `editProvider` is the name of the provider
// to edit, or null to add one. (Called with a click event as "add".)
export function showAddProviderModal(editProvider = null) {
  const modal = byId('provider-modal');
  const title = byId('modal-title');
  const form = byId('provider-form');
  if (!modal || !title || !form) {
    console.error('Provider modal elements not found');
    return;
  }
  const isEdit = editProvider !== null;
  title.textContent = i18n(
    isEdit ? 'linkumori_customRulesEditor_editProvider' : 'linkumori_customRulesEditor_addNewProvider'
  );
  if (isEdit && state.customRules.providers[editProvider]) {
    fillProviderForm(editProvider, state.customRules.providers[editProvider]);
  } else {
    form.reset();
    setValue('host-hints', '');
    setChecked('pattern-type-url', true);
  }
  updatePatternTypeDisplay();
  byId('pattern-type-url')?.addEventListener('change', updatePatternTypeDisplay);
  byId('pattern-type-domain')?.addEventListener('change', updatePatternTypeDisplay);
  form.dataset.editProvider = editProvider || '';
  modal.classList.add('show');
}

function updatePatternTypeDisplay() {
  const useUrl = !!byId('pattern-type-url')?.checked;
  const show = (id, visible) => {
    const group = byId(id);
    if (group) group.style.display = visible ? 'block' : 'none';
  };
  show('regex-pattern-group', useUrl);
  show('host-hints-group', useUrl);
  show('domain-patterns-group', !useUrl);
}

export function hideProviderModal() {
  const modal = byId('provider-modal');
  const form = byId('provider-form');
  if (!modal || !form) return;
  modal.classList.remove('show');
  form.reset();
  delete form.dataset.editProvider;
}

// The dialog's values, or null after telling the person what is missing.
async function readProviderForm(form) {
  const formData = new FormData(form);
  const providerName = formData.get('provider-name') || byId('provider-name').value;
  const patternType = formData.get('pattern-type');
  const regexPattern = byId('regex-pattern').value || '';
  const values = {
    providerName,
    patternType,
    regexPattern,
    hostHints: normalizeHostHintsValue(byId('host-hints').value || ''),
    domainPatterns: (byId('domain-patterns').value || '')
      .split('\n')
      .map(pattern => pattern.trim())
      .filter(pattern => pattern !== ''),
    block: byId('provider-block').checked,
    redirectTab: byId('redirect-tab').checked
  };
  const alert = async (key, ...args) => {
    await modalAlert(i18n(`linkumori_customRulesEditor_${key}`, ...args));
    return null;
  };
  if (!providerName) return alert('providerNameRequired');
  if (patternType === 'regexPattern') {
    if (!hasText(regexPattern)) return alert('regexPatternRequired');
    try {
      new RegExp(regexPattern);
    } catch (error) {
      return alert('invalidRegexPattern', error.message);
    }
  } else if (patternType === 'domainPatterns') {
    if (values.domainPatterns.length === 0) return alert('domainPatternsRequired');
    const invalid = values.domainPatterns.find(pattern => !isPlausibleDomainPattern(pattern));
    if (invalid !== undefined) return alert('invalidDomainPattern', invalid);
  } else {
    return alert('patternTypeRequired');
  }
  return values;
}

// Adds a provider, or updates (and maybe renames) the one being edited,
// keeping the fields the dialog doesn't show (rules, exceptions, …).
export async function handleProviderSubmit(event) {
  event.preventDefault();
  const form = byId('provider-form');
  const values = await readProviderForm(form);
  if (!values) return;
  const { providerName, patternType } = values;
  const editProvider = form.dataset.editProvider;
  const isEdit = editProvider !== '';
  // Renaming must not replace a different provider's saved rules.
  if (
    providerName !== editProvider &&
    Object.prototype.hasOwnProperty.call(state.customRules.providers, providerName)
  ) {
    await modalAlert(i18n('linkumori_customRulesEditor_providerNameExists'));
    return;
  }

  const existing = isEdit ? state.customRules.providers[editProvider] : null;
  const provider = normalizeProviderForEditor(
    existing ? JSON.parse(JSON.stringify(existing)) : createProviderSkeleton()
  );
  if (values.block) provider.block = true;
  else delete provider.block;
  if (values.redirectTab) provider.redirectTab = true;
  else delete provider.redirectTab;
  if (patternType === 'regexPattern') {
    provider.regexPattern = values.regexPattern;
    if (values.hostHints) provider.hostHints = values.hostHints;
    else delete provider.hostHints;
    delete provider.domainPatterns;
  } else {
    provider.domainPatterns = values.domainPatterns;
    delete provider.regexPattern;
    delete provider.hostHints;
  }

  try {
    if (isEdit && editProvider !== providerName) delete state.customRules.providers[editProvider];
    state.customRules.providers[providerName] = compactProviderForEditor(provider);
    await saveCustomRules();
    hideProviderModal();
    updateUI();
    await selectProvider(providerName);
  } catch (_) {
    await modalAlert(i18n('linkumori_customRulesEditor_failedToSaveProvider'));
  }
}

export function editProviderName(providerName) {
  showAddProviderModal(providerName);
}

// Copies a provider as "<name>_Copy", "<name>_Copy_1", … and opens it.
export function duplicateProvider(providerName) {
  const provider = state.customRules.providers[providerName];
  if (!provider) return;
  const base = `${providerName}_${i18n('linkumori_customRulesEditor_copy')}`;
  let newName = base;
  for (let counter = 1; state.customRules.providers[newName]; counter++) newName = `${base}_${counter}`;
  state.customRules.providers[newName] = JSON.parse(JSON.stringify(provider));
  saveCustomRules();
  updateUI();
  selectProvider(newName);
}
