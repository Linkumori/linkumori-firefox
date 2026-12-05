/*
 * Linkumori — src/pages/custom-rules/provider-editor.js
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
  return `
        <div class="editor-layout">
            <section class="editor-section pattern-section">
                <h4 class="editor-section-title">${i18n('linkumori_customRulesEditor_patternType')}</h4>

                <div class="form-group pattern-type-selector">
                    <div class="radio-group">
                        <label class="radio-option">
                            <input type="radio" name="edit-pattern-type" id="edit-pattern-type-url" value="regexPattern" ${hasRegexPattern ? 'checked' : ''}>
                            <span>${i18n('linkumori_customRulesEditor_regexPatternOption')}</span>
                        </label>
                        <label class="radio-option">
                            <input type="radio" name="edit-pattern-type" id="edit-pattern-type-domain" value="domainPatterns" ${!hasRegexPattern ? 'checked' : ''}>
                            <span>${i18n('linkumori_customRulesEditor_domainPatternsOption')}</span>
                        </label>
                    </div>
                </div>

                <div class="form-group" id="edit-regex-pattern-group" style="${hasRegexPattern ? '' : 'display:none;'}">
                    <label class="form-label">${i18n('linkumori_customRulesEditor_regexPattern')}</label>
                    <input type="text" class="form-input" id="edit-regex-pattern" value="${escapeHtml(provider.regexPattern || '')}" placeholder="${i18n('linkumori_customRulesEditor_regexPatternPlaceholder')}">
                </div>

                <div class="form-group" id="edit-host-hints-group" style="${hasRegexPattern ? '' : 'display:none;'}">
                    <label class="form-label">${i18n('linkumori_customRulesEditor_hostHints')}</label>
                    <textarea class="form-input" id="edit-host-hints" rows="3" placeholder="${i18n('linkumori_customRulesEditor_hostHintsPlaceholder')}">${escapeHtml(formatHostHintsValue(provider.hostHints))}</textarea>
                </div>

                <div class="form-group" id="edit-domain-patterns-group" style="${hasRegexPattern ? 'display:none;' : ''}">
                    <textarea class="form-input" id="edit-domain-patterns" placeholder="${i18n('linkumori_customRulesEditor_domainPatternsPlaceholder')}" rows="5">${escapeHtml(domainPatternText)}</textarea>
                </div>
            </section>

            <div class="json-editor">
                <div class="json-editor-header">
                    <span class="json-editor-title">${i18n('linkumori_customRulesEditor_advancedJsonEditor')}</span>
                </div>
                <div class="json-key-toolbar">
                    <div class="json-key-toolbar-title">${i18n('linkumori_customRulesEditor_jsonToolbarTitle')}</div>
                    <div class="json-key-toolbar-help">${i18n('linkumori_customRulesEditor_v3ProviderFields')}</div>
                    <div class="json-key-buttons">
                        ${fieldButtons}
                    </div>
                    <div class="json-key-toolbar-help">${i18n('linkumori_customRulesEditor_v3RuleTemplates')}</div>
                    <div class="json-rule-template-buttons">
                        ${templateButtons}
                    </div>
                    <div class="json-key-toolbar-help">${i18n('linkumori_customRulesEditor_ruleTemplatesHelp')}</div>
                </div>
                <div class="json-key-toolbar">
                    <div class="json-key-toolbar-title">${i18n('linkumori_providerImport_ruleIdControls')}</div>
                    <div class="json-key-toolbar-help">${i18n('linkumori_providerImport_ruleIdControlsHelp')}</div>
                    <div id="provider-rule-id-controls"></div>
                </div>
                <div class="json-editor-content">
                    <div class="json-textmate-input-shell">
                        <pre class="json-highlight-layer" id="json-editor-highlight" aria-hidden="true"></pre>
                        <textarea class="json-editor-textarea" id="json-editor" placeholder="${i18n('linkumori_customRulesEditor_jsonPlaceholder')}" wrap="off" spellcheck="false" autocapitalize="off" autocomplete="off">${JSON.stringify(provider, null, 2)}</textarea>
                    </div>
                    <div id="json-validation" style="display: none;"></div>
                    <div class="json-lint" id="json-lint" aria-live="polite"></div>
                    <div class="json-lint json-run-order" id="json-run-order" hidden></div>
                </div>
            </div>
        </div>
    `;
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
    // The content element stays; its listeners are added once.
    content.removeEventListener('click', handleJsonKeyButtonClick);
    content.removeEventListener('click', handleProviderRuleIdControlsClick);
    content.addEventListener('click', handleJsonKeyButtonClick);
    content.addEventListener('click', handleProviderRuleIdControlsClick);
  }
  setupPatternEditorEvents();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  openRunOrderForProvider();
}

function handleJsonEditorInput() {
  forgetRunOrderUndo();
  updateJsonTextMateHighlighting();
  validateAndUpdateJSON();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  scheduleProviderRunOrder();
}
