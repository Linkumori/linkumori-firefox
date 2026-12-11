/*
 * Linkumori — src/pages/custom-rules/provider-editor.js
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
 * The provider editor: the pattern fields, the JSON field and rule template
 * buttons, the rule list, and the JSON editor with its highlighting,
 * linter and run-order panels.
 */

import {
  RULE_TEMPLATES,
  getJsonFieldButtons,
  handleJsonKeyButtonClick,
  normalizeProviderForEditor,
  validateAndUpdateJSON
} from './json-fields.js';
import { syncJsonTextMateScroll, updateJsonTextMateHighlighting } from './json-highlight.js';
import { setupPatternEditorEvents, syncPatternEditorFromJson } from './pattern-editor.js';
import { handleProviderRuleIdControlsClick } from './rule-id-actions.js';
import { renderProviderRuleIdControlsFromEditor } from './rule-ids.js';
import { formatHostHintsValue, toDomainPatternArray } from './rule-syntax.js';
import { forgetRunOrderUndo, openRunOrderForProvider, scheduleProviderRunOrder } from './run-order.js';
import { byId, escapeHtml, i18n } from './utils.js';

const fieldButton = field => `
                            <button type="button" class="btn btn-secondary btn-sm json-key-add-btn" data-json-key="${field.key}" title="${escapeHtml(field.label)}">
                                ${field.key}
                            </button>
                        `;

const templateButton = ([kind, template]) => `
                            <button type="button" class="btn btn-secondary btn-sm json-rule-template-btn" data-rule-template="${kind}" title="${escapeHtml(template.list)}">+ ${i18n(template.labelKey)}</button>
                        `;

export function createProviderEditorHTML(provider) {
  provider = normalizeProviderForEditor(provider);
  const hasRegexPattern = typeof provider.regexPattern === 'string' && provider.regexPattern.trim() !== '';
  const domainPatternText = toDomainPatternArray(provider.domainPatterns).join('\n');
  const fieldButtons = getJsonFieldButtons().map(fieldButton).join('');
  const templateButtons = Object.entries(RULE_TEMPLATES).map(templateButton).join('');
  const tab = (pane, labelKey, badge = '') => `
                <button type="button" class="cr-subtab" role="tab" id="cr-subtab-${pane}" data-pane="${pane}" aria-controls="cr-pane-${pane}" aria-selected="false" tabindex="-1">
                    <span>${i18n(labelKey)}</span>${badge}
                </button>`;
  return `
        <div class="editor-layout">
            <div class="cr-subtabs" role="tablist" aria-label="${escapeHtml(i18n('custom_rules_editor_advanced_json_editor'))}">
                ${tab('pattern', 'custom_rules_editor_pattern_type')}
                ${tab('json', 'custom_rules_editor_advanced_json_editor')}
                ${tab('rule-ids', 'provider_import_provider_rule_ids', '<span class="cr-subtab-badge" id="cr-subtab-rule-ids-count" hidden></span>')}
                ${tab('lint', 'custom_rules_editor_lint_title', '<span class="cr-subtab-badge" id="cr-subtab-lint-count" hidden></span>')}
                ${tab('run-order', 'custom_rules_editor_run_order_title')}
            </div>

            <div class="cr-pane" id="cr-pane-pattern" role="tabpanel" aria-labelledby="cr-subtab-pattern" data-pane="pattern">
            <section class="editor-section pattern-section">
                <h4 class="editor-section-title">${i18n('custom_rules_editor_pattern_type')}</h4>
                <p class="form-help">${escapeHtml(i18n('custom_rules_editor_provider_override_help'))}</p>

                <div class="form-group pattern-type-selector">
                    <div class="radio-group">
                        <label class="radio-option">
                            <input type="radio" name="edit-pattern-type" id="edit-pattern-type-url" value="regexPattern" ${hasRegexPattern ? 'checked' : ''}>
                            <span>${i18n('custom_rules_editor_regex_pattern_option')}</span>
                        </label>
                        <label class="radio-option">
                            <input type="radio" name="edit-pattern-type" id="edit-pattern-type-domain" value="domainPatterns" ${!hasRegexPattern ? 'checked' : ''}>
                            <span>${i18n('custom_rules_editor_domain_patterns_option')}</span>
                        </label>
                    </div>
                </div>

                <div class="form-group" id="edit-regex-pattern-group" style="${hasRegexPattern ? '' : 'display:none;'}">
                    <label class="form-label" for="edit-regex-pattern">${i18n('custom_rules_editor_regex_pattern')}</label>
                    <input type="text" class="form-input" id="edit-regex-pattern" value="${escapeHtml(provider.regexPattern || '')}" placeholder="${i18n('custom_rules_editor_regex_pattern_placeholder')}">
                </div>

                <div class="form-group" id="edit-host-hints-group" style="${hasRegexPattern ? '' : 'display:none;'}">
                    <label class="form-label" for="edit-host-hints">${i18n('custom_rules_editor_host_hints')}</label>
                    <textarea class="form-input" id="edit-host-hints" rows="3" placeholder="${i18n('custom_rules_editor_host_hints_placeholder')}">${escapeHtml(formatHostHintsValue(provider.hostHints))}</textarea>
                </div>

                <div class="form-group" id="edit-domain-patterns-group" style="${hasRegexPattern ? 'display:none;' : ''}">
                    <label class="form-label" for="edit-domain-patterns">${i18n('custom_rules_editor_domain_patterns')}</label>
                    <textarea class="form-input" id="edit-domain-patterns" placeholder="${i18n('custom_rules_editor_domain_patterns_placeholder')}" rows="5">${escapeHtml(domainPatternText)}</textarea>
                </div>
            </section>
            </div>

            <div class="cr-pane" id="cr-pane-json" role="tabpanel" aria-labelledby="cr-subtab-json" data-pane="json" hidden>
            <div class="json-editor">
                <div class="json-key-toolbar cr-chip-toolbar">
                    <div class="cr-chipnav">
                        <span class="json-key-toolbar-title" id="cr-chipnav-title">${i18n('custom_rules_editor_json_toolbar_title')}</span>
                        <div class="cr-chipnav-tabs" role="tablist" aria-labelledby="cr-chipnav-title">
                            <button type="button" class="cr-chipnav-tab" role="tab" id="cr-chipnav-fields" data-chips="fields" aria-controls="cr-chips-fields" aria-selected="false" tabindex="-1">${i18n('custom_rules_editor_v3_provider_fields')}</button>
                            <button type="button" class="cr-chipnav-tab" role="tab" id="cr-chipnav-templates" data-chips="templates" aria-controls="cr-chips-templates" aria-selected="false" tabindex="-1">${i18n('custom_rules_editor_v3_rule_templates')}</button>
                        </div>
                    </div>
                    <div class="cr-chip-pane" id="cr-chips-fields" role="tabpanel" aria-labelledby="cr-chipnav-fields" data-chips="fields">
                        <div class="json-key-buttons">
                            ${fieldButtons}
                        </div>
                    </div>
                    <div class="cr-chip-pane" id="cr-chips-templates" role="tabpanel" aria-labelledby="cr-chipnav-templates" data-chips="templates" hidden>
                        <div class="json-rule-template-buttons">
                            ${templateButtons}
                        </div>
                        <div class="json-key-toolbar-help">${i18n('custom_rules_editor_rule_templates_help')}</div>
                    </div>
                </div>
                <div class="json-editor-content">
                    <div class="json-textmate-input-shell">
                        <pre class="json-highlight-layer" id="json-editor-highlight" aria-hidden="true"></pre>
                        <textarea class="json-editor-textarea" id="json-editor" placeholder="${i18n('custom_rules_editor_json_placeholder')}" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off">${JSON.stringify(provider, null, 2)}</textarea>
                    </div>
                    <div id="json-validation" style="display: none;"></div>
                </div>
            </div>
            </div>

            <div class="cr-pane" id="cr-pane-rule-ids" role="tabpanel" aria-labelledby="cr-subtab-rule-ids" data-pane="rule-ids" hidden>
            <div class="json-editor">
                <div class="json-key-toolbar">
                    <div class="json-key-toolbar-title">${i18n('provider_import_rule_id_controls')}</div>
                    <div class="json-key-toolbar-help">${i18n('provider_import_rule_id_controls_help')}</div>
                    <div id="provider-rule-id-controls"></div>
                </div>
            </div>
            </div>

            <div class="cr-pane" id="cr-pane-lint" role="tabpanel" aria-labelledby="cr-subtab-lint" data-pane="lint" hidden>
                <div class="json-lint" id="json-lint" aria-live="polite"></div>
            </div>

            <div class="cr-pane" id="cr-pane-run-order" role="tabpanel" aria-labelledby="cr-subtab-run-order" data-pane="run-order" hidden>
                <div class="json-lint json-run-order" id="json-run-order" hidden></div>
            </div>
        </div>
    `;
}

let activePane = 'pattern';
let activeChips = 'fields';

function showChips(chips, focus = false) {
  const tabs = [...document.querySelectorAll('#editor-content .cr-chipnav-tab')];
  if (!tabs.some(tab => tab.dataset.chips === chips)) chips = 'fields';
  activeChips = chips;
  for (const tab of tabs) {
    const on = tab.dataset.chips === chips;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  for (const pane of document.querySelectorAll('#editor-content .cr-chip-pane')) {
    pane.hidden = pane.dataset.chips !== chips;
  }
}

function setupChipNav() {
  const nav = document.querySelector('#editor-content .cr-chipnav-tabs');
  if (!nav) return;
  nav.addEventListener('click', event => {
    const tab = event.target.closest('.cr-chipnav-tab');
    if (tab) showChips(tab.dataset.chips);
  });
  nav.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const tabs = [...nav.querySelectorAll('.cr-chipnav-tab')];
    const index = tabs.findIndex(tab => tab.dataset.chips === activeChips);
    const next =
      event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + 1) % tabs.length;
    showChips(tabs[next].dataset.chips, true);
  });
  showChips(activeChips);
}
let paneObservers = [];

function showPane(pane, focus = false) {
  const tabs = [...document.querySelectorAll('#editor-content .cr-subtab')];
  if (!tabs.some(tab => tab.dataset.pane === pane)) pane = 'pattern';
  activePane = pane;
  for (const tab of tabs) {
    const on = tab.dataset.pane === pane;
    tab.classList.toggle('active', on);
    tab.setAttribute('aria-selected', on ? 'true' : 'false');
    tab.tabIndex = on ? 0 : -1;
    if (on && focus) tab.focus();
  }
  for (const panel of document.querySelectorAll('#editor-content .cr-pane')) {
    panel.hidden = panel.dataset.pane !== pane;
  }
  if (pane === 'json') {
    const jsonEditor = byId('json-editor');
    if (jsonEditor) syncJsonTextMateScroll(jsonEditor);
  }
}

function updatePaneBadges() {
  const lintBadge = byId('cr-subtab-lint-count');
  const lint = byId('json-lint');
  if (lintBadge && lint) {
    const errors = lint.querySelectorAll('.json-lint-item.json-lint-error').length;
    const warnings = lint.querySelectorAll('.json-lint-item.json-lint-warning').length;
    lintBadge.hidden = errors + warnings === 0;
    lintBadge.textContent = String(errors || warnings);
    lintBadge.classList.toggle('is-error', errors > 0);
    lintBadge.classList.toggle('is-warning', errors === 0 && warnings > 0);
  }
  const idsBadge = byId('cr-subtab-rule-ids-count');
  const ids = byId('provider-rule-id-controls');
  if (idsBadge && ids) {
    const count = ids.querySelectorAll('.provider-disabled-item').length;
    idsBadge.hidden = count === 0;
    idsBadge.textContent = String(count);
  }
}

function setupEditorCompartments() {
  for (const observer of paneObservers) observer.disconnect();
  paneObservers = [];
  const bar = document.querySelector('#editor-content .cr-subtabs');
  if (!bar) return;
  bar.addEventListener('click', event => {
    const tab = event.target.closest('.cr-subtab');
    if (tab) showPane(tab.dataset.pane);
  });
  bar.addEventListener('keydown', event => {
    const tabs = [...bar.querySelectorAll('.cr-subtab')];
    const index = tabs.findIndex(tab => tab.dataset.pane === activePane);
    const rtl = getComputedStyle(bar).direction === 'rtl';
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    let next = null;
    if (step) next = tabs[(index + step + tabs.length) % tabs.length];
    else if (event.key === 'Home') next = tabs[0];
    else if (event.key === 'End') next = tabs[tabs.length - 1];
    if (!next) return;
    event.preventDefault();
    showPane(next.dataset.pane, true);
  });
  for (const id of ['json-lint', 'provider-rule-id-controls']) {
    const element = byId(id);
    if (!element) continue;
    const observer = new MutationObserver(updatePaneBadges);
    observer.observe(element, { childList: true, subtree: true });
    paneObservers.push(observer);
  }
  showPane(activePane);
  setupChipNav();
  updatePaneBadges();
}

export function setupProviderEditorEvents() {
  const jsonEditor = byId('json-editor');
  if (jsonEditor) {
    jsonEditor.addEventListener('input', handleJsonEditorInput);
    jsonEditor.addEventListener('scroll', () => syncJsonTextMateScroll(jsonEditor));
    updateJsonTextMateHighlighting(jsonEditor);
  }
  const content = byId('editor-content');
  if (content) {
    content.removeEventListener('click', handleJsonKeyButtonClick);
    content.removeEventListener('click', handleProviderRuleIdControlsClick);
    content.addEventListener('click', handleJsonKeyButtonClick);
    content.addEventListener('click', handleProviderRuleIdControlsClick);
  }
  setupEditorCompartments();
  setupPatternEditorEvents();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  openRunOrderForProvider();
  updatePaneBadges();
}

function handleJsonEditorInput() {
  forgetRunOrderUndo();
  updateJsonTextMateHighlighting();
  validateAndUpdateJSON();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  scheduleProviderRunOrder();
}
