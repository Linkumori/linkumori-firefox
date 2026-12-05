/*
 * Linkumori — src/pages/custom-rules/provider-list.js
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
 * The sidebar's provider list, and opening and closing a provider in the
 * editor.
 */

import { duplicateProvider, editProviderName, showEmptyState } from './provider-actions.js';
import { createProviderEditorHTML, setupProviderEditorEvents } from './provider-editor.js';
import { state } from './state.js';
import {
  byId,
  editorIcon,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  modalConfirm,
  setHTMLContent,
  updateEditorStatus
} from './utils.js';

// Header buttons shown only while a provider is open.
const EDITOR_BUTTON_IDS = ['save-provider-btn', 'edit-provider-name-btn', 'delete-provider-btn', 'exit-editor-btn'];

export function setEditorButtonsDisplay(display) {
  for (const id of ['editor-status', ...EDITOR_BUTTON_IDS]) {
    const element = byId(id);
    if (element) element.style.display = display;
  }
}

// Asks before discarding unsaved changes; true to go on.
async function confirmDiscard() {
  return !state.hasUnsavedChanges || modalConfirm(i18n('linkumori_customRulesEditor_unsavedChanges'));
}

export async function exitEditor() {
  if (!(await confirmDiscard())) return;
  state.currentProvider = null;
  state.isEditing = false;
  state.hasUnsavedChanges = false;
  updateProviderList();
  showEmptyState();
}

export async function selectProvider(providerName) {
  if (!(await confirmDiscard())) return;
  state.currentProvider = providerName;
  state.isEditing = true;
  state.hasUnsavedChanges = false;
  updateProviderList();
  showProviderEditor();
}

export function updateProviderList() {
  const list = byId('provider-list');
  if (!list) return;
  list.replaceChildren();
  for (const name of Object.keys(state.customRules.providers)) {
    const item = createProviderListItem(name);
    if (item) list.appendChild(item);
  }
}

function createProviderListItem(providerName) {
  try {
    const item = document.createElement('li');
    item.className = 'provider-item';
    item.dataset.provider = providerName;
    if (state.currentProvider === providerName) item.classList.add('active');
    const name = escapeHtml(providerName);
    const action = (kind, labelKey, icon) => `
                <button type="button" class="provider-action-btn ${kind}-provider-btn" data-provider="${name}" title="${i18n(labelKey)}" aria-label="${escapeHtml(i18n(labelKey))}">
                    ${editorIcon(icon, 12)}
                </button>`;
    setHTMLContent(
      item,
      `
            <span class="provider-name" title="${name}">${name}</span>
            <div class="provider-actions">${action('edit', 'linkumori_customRulesEditor_editName', 'edit')}${action('duplicate', 'linkumori_customRulesEditor_duplicate', 'duplicate')}
            </div>
        `
    );
    item.addEventListener('click', event => {
      if (!event.target.closest('.provider-actions')) selectProvider(providerName);
    });
    const onAction = (selector, handler) =>
      item.querySelector(selector)?.addEventListener('click', event => {
        event.stopPropagation();
        handler(providerName);
      });
    onAction('.edit-provider-btn', editProviderName);
    onAction('.duplicate-provider-btn', duplicateProvider);
    return item;
  } catch (error) {
    console.error('Error creating provider list item:', error);
    return null;
  }
}

export function updateProviderCount() {
  const element = byId('provider-count');
  if (!element) return;
  const count = Object.keys(state.customRules.providers).length;
  element.textContent = getLocalizedNumber(count);
  element.className = `status-indicator ${count > 0 ? 'status-valid' : 'status-invalid'}`;
}

function showProviderEditor() {
  const provider = state.currentProvider ? state.customRules.providers[state.currentProvider] : undefined;
  if (!provider) {
    showEmptyState();
    return;
  }
  const list = byId('provider-list');
  if (list) list.style.display = '';
  const title = byId('editor-title');
  if (title) title.textContent = i18n('linkumori_customRulesEditor_editing', state.currentProvider);
  setEditorButtonsDisplay('inline-flex');
  const content = byId('editor-content');
  if (!content) return;
  setHTMLContent(content, createProviderEditorHTML(provider));
  setupProviderEditorEvents();
  updateEditorStatus('valid', i18n('linkumori_status_validJson'));
}
