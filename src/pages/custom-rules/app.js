/*
 * Linkumori — src/pages/custom-rules/app.js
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
  '#provider-list': 'provider-list'
});
const VIEW_TO_HASH = Object.freeze({
  rules: '#customrule',
  'provider-list': '#provider-list'
});

let navigateToView = null;

export function switchCustomRulesView(viewName) {
  if (navigateToView) navigateToView(viewName);
}

function setupSections() {
  const bar = document.querySelector('.cr-sectiontabs');
  if (!bar) return;
  const tabs = [...bar.querySelectorAll('.cr-subtab')];
  let active = 'providers';
  const show = (section, focus = false) => {
    if (!tabs.some(tab => tab.dataset.section === section)) section = 'providers';
    active = section;
    for (const tab of tabs) {
      const on = tab.dataset.section === section;
      tab.classList.toggle('active', on);
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.tabIndex = on ? 0 : -1;
      if (on && focus) tab.focus();
    }
    for (const pane of document.querySelectorAll('.cr-section-pane')) {
      pane.hidden = pane.dataset.section !== section;
    }
  };
  bar.addEventListener('click', event => {
    const tab = event.target.closest('.cr-subtab');
    if (tab) show(tab.dataset.section);
  });
  bar.addEventListener('keydown', event => {
    const index = tabs.findIndex(tab => tab.dataset.section === active);
    const rtl = getComputedStyle(bar).direction === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    let next = null;
    if (step) next = tabs[(index + step + tabs.length) % tabs.length];
    else if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    event.preventDefault();
    show(next.dataset.section, true);
  });
  document.addEventListener('linkumori:provider-editor', event => {
    if (event.detail?.open) show('providers');
  });
  show('providers');
}

function setupViews() {
  const panels = {
    rules: byId('custom-rules-view'),
    'provider-list': byId('provider-list-view')
  };
  if (Object.values(panels).some(panel => !panel)) return;

  const applyView = viewName => {
    const known = Object.hasOwn(panels, viewName) ? viewName : 'rules';
    for (const [name, panel] of Object.entries(panels)) panel.classList.toggle('active', name === known);
  };
  navigateToView = viewName => {
    const hash = VIEW_TO_HASH[viewName] || '#customrule';
    if (window.location.hash === hash) applyView(viewName);
    else window.location.hash = hash;
  };

  window.addEventListener('hashchange', () => applyView(HASH_TO_VIEW[window.location.hash] || 'rules'));
  applyView(HASH_TO_VIEW[window.location.hash] || 'rules');
}

export function initializeI18n() {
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
  if (examples) setHTMLContent(examples, i18n('whitelist_examples_text'));
}

export function initializeApp() {
  setupViews();
  setupSections();
  setupFAQ();
  setupDisabledRulesPage();
  setupProviderImport();
  setupProviderListModal();
  setupEventListeners();
  setupWhitelistUI();
  loadWhitelist();
  const customRulesLoad = loadCustomRules();
  const hash = window.location.hash;
  if (hash === '#disabled-rules' || hash === '#disabled-rule' || hash === '#rules-information') {
    showDisabledRulesPage().catch(error => console.error('Error loading disabled rules page:', error));
  }
  customRulesLoad
    .then(() => {
      if (window.location.hash === '#provider-list') showProviderListModal();
    })
    .catch(error => console.error('Error loading initial custom rules view:', error));
}

export function initializeTheme() {
  globalThis.LinkumoriTheme.initializeThemeToggle(null);
}

const on = (id, type, listener) => byId(id)?.addEventListener(type, listener);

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

  window.addEventListener('beforeunload', event => {
    if (!state.hasUnsavedChanges) return;
    event.preventDefault();
    event.returnValue = '';
    return '';
  });
}
