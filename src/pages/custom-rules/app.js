/*
 * Linkumori — src/pages/custom-rules/app.js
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
 * Page set-up: the four views and their URL fragments, the static
 * translations, and the event wiring of the page's fixed controls.
 */

import { setupDisabledRulesPage, showDisabledRulesPage } from './disabled-rules-page.js';
import { setupFAQ } from './faq.js';
import { exportCustomRules, handleFileImport } from './import-export.js';
import {
  deleteCurrentProvider,
  editProviderName,
  handleProviderSubmit,
  hideProviderModal,
  saveCurrentProvider,
  showAddProviderModal
} from './provider-actions.js';
import { setupProviderImport } from './provider-import.js';
import { setupProviderListModal, showProviderListModal } from './provider-list-modal.js';
import { exitEditor } from './provider-list.js';
import { setupRuleDefaultsModal } from './rule-defaults-modal.js';
import { setupRuleSetsModal } from './rule-sets-modal.js';
import { hideRuleTestLabModal, runRuleTestLabFromUI, showRuleTestLabModal } from './rule-test-lab.js';
import { state } from './state.js';
import { enforceRules, loadCustomRules } from './store.js';
import { byId, i18n, setHTMLContent } from './utils.js';
import { loadWhitelist, setupWhitelistUI } from './whitelist.js';

const HASH_TO_VIEW = Object.freeze({
  '#customrule': 'rules',
  '#whitelist': 'whitelist',
  '#provider-list': 'provider-list',
  '#disabled-rule': 'disabled-rules',
  '#disabled-rules': 'disabled-rules'
});
const VIEW_TO_HASH = Object.freeze({
  rules: '#customrule',
  whitelist: '#whitelist',
  'provider-list': '#provider-list',
  'disabled-rules': '#disabled-rules'
});

let navigateToView = null;

// Shows a view by changing the URL fragment (the hashchange listener
// applies it); applies it directly when the fragment is already right.
export function switchCustomRulesView(viewName) {
  if (navigateToView) navigateToView(viewName);
}

function setupViews() {
  const navRules = byId('nav-custom-rules');
  const navWhitelist = byId('nav-whitelist');
  const panels = {
    rules: byId('custom-rules-view'),
    whitelist: byId('whitelist-view'),
    'provider-list': byId('provider-list-view'),
    'disabled-rules': byId('disabled-rules-view')
  };
  if (!navRules || !navWhitelist || Object.values(panels).some(panel => !panel)) return;

  const applyView = viewName => {
    const known = Object.hasOwn(panels, viewName) ? viewName : 'rules';
    navRules.classList.toggle('active', viewName !== 'whitelist');
    navWhitelist.classList.toggle('active', viewName === 'whitelist');
    for (const [name, panel] of Object.entries(panels)) panel.classList.toggle('active', name === known);
  };
  navigateToView = viewName => {
    const hash = VIEW_TO_HASH[viewName] || '#customrule';
    if (window.location.hash === hash) applyView(viewName);
    else window.location.hash = hash;
  };

  navRules.addEventListener('click', () => navigateToView('rules'));
  navWhitelist.addEventListener('click', () => navigateToView('whitelist'));
  // Fragment changes include the browser's back and forward.
  window.addEventListener('hashchange', () => applyView(HASH_TO_VIEW[window.location.hash] || 'rules'));
  // A missing or unknown fragment is replaced on first load.
  if (!HASH_TO_VIEW[window.location.hash]) history.replaceState(null, '', '#customrule');
  applyView(HASH_TO_VIEW[window.location.hash] || 'rules');
}

// Translates the page's static text (data-i18n, -title, -placeholder,
// -aria and -alt attributes).
export function initializeI18n() {
  document.title = i18n('linkumori_customRulesEditor_title');
  const targets = [
    ['data-i18n', (element, text) => (element.textContent = text)],
    ['data-i18n-title', (element, text) => (element.title = text)],
    ['data-i18n-placeholder', (element, text) => (element.placeholder = text)],
    ['data-i18n-aria', (element, text) => element.setAttribute('aria-label', text)],
    ['data-i18n-alt', (element, text) => element.setAttribute('alt', text)]
  ];
  for (const [attribute, apply] of targets) {
    for (const element of document.querySelectorAll(`[${attribute}]`)) {
      const key = element.getAttribute(attribute);
      const text = i18n(key);
      if (text && text !== key) apply(element, text);
    }
  }
  const examples = byId('whitelist-examples-text');
  if (examples) setHTMLContent(examples, i18n('linkumori_whitelist_examples_text'));
}

export function initializeApp() {
  setupViews();
  setupFAQ();
  setupDisabledRulesPage();
  setupProviderImport();
  setupProviderListModal();
  setupEventListeners();
  setupWhitelistUI();
  loadWhitelist();
  const customRulesLoad = loadCustomRules();
  const hash = window.location.hash;
  if (hash === '#disabled-rules' || hash === '#disabled-rule') {
    // The disabled-rules view does not depend on the custom rules, so it
    // starts its own reads at once.
    showDisabledRulesPage().catch(error => console.error('Error loading disabled rules page:', error));
  }
  customRulesLoad
    .then(() => {
      // The provider list does depend on the custom rules.
      if (window.location.hash === '#provider-list') showProviderListModal();
    })
    .catch(error => console.error('Error loading initial custom rules view:', error));
}

// Applies the saved theme and wires the theme button (shared with other pages).
export function initializeTheme() {
  globalThis.LinkumoriTheme.initializeThemeToggle(byId('theme-toggle'));
}

const on = (id, type, listener) => byId(id)?.addEventListener(type, listener);

// Closes a dialog when its backdrop (not its content) is clicked.
function closeOnBackdrop(id, close) {
  const modal = byId(id);
  modal?.addEventListener('click', event => {
    if (event.target === modal) close();
  });
}

function runTestOnEnter(event) {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  runRuleTestLabFromUI();
}

function setupEventListeners() {
  on('add-provider-btn', 'click', showAddProviderModal);
  on('modal-close', 'click', hideProviderModal);
  on('modal-cancel', 'click', hideProviderModal);
  on('provider-form', 'submit', handleProviderSubmit);

  on('save-provider-btn', 'click', saveCurrentProvider);
  on('edit-provider-name-btn', 'click', () => {
    if (state.currentProvider) editProviderName(state.currentProvider);
  });
  on('delete-provider-btn', 'click', deleteCurrentProvider);
  on('exit-editor-btn', 'click', exitEditor);

  const importInput = byId('import-file-input');
  if (importInput) on('import-rules-btn', 'click', () => importInput.click());
  on('export-rules-btn', 'click', exportCustomRules);
  importInput?.addEventListener('change', handleFileImport);

  setupRuleDefaultsModal();
  setupRuleSetsModal();
  on('enforce-rules-btn', 'click', enforceRules);

  on('open-rule-test-lab-btn', 'click', showRuleTestLabModal);
  on('rule-test-modal-close', 'click', hideRuleTestLabModal);
  on('rule-test-modal-dismiss', 'click', hideRuleTestLabModal);
  on('rule-test-run-btn', 'click', runRuleTestLabFromUI);
  on('rule-test-input', 'keydown', runTestOnEnter);
  on('rule-test-param-input', 'keydown', runTestOnEnter);

  closeOnBackdrop('provider-modal', hideProviderModal);
  closeOnBackdrop('rule-test-modal', hideRuleTestLabModal);

  // Warn before leaving with unsaved changes.
  window.addEventListener('beforeunload', event => {
    if (!state.hasUnsavedChanges) return;
    event.preventDefault();
    event.returnValue = '';
    return '';
  });
}
