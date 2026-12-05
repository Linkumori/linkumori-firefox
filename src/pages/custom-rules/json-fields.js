/*
 * Linkumori — src/pages/custom-rules/json-fields.js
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
 * The JSON editor's helpers: provider skeletons, the field buttons that add
 * a missing field, the rule template buttons, and checking the text as it
 * is typed.
 */

import { updateJsonTextMateHighlighting } from './json-highlight.js';
import { lintEditorText } from './lint.js';
import { syncPatternEditorFromJson } from './pattern-editor.js';
import { renderProviderRuleIdControlsFromEditor } from './rule-ids.js';
import { OBJECT_STYLE_RULE_FIELDS } from './rule-syntax.js';
import { scheduleProviderRunOrder } from './run-order.js';
import { state } from './state.js';
import { byId, i18n, isPlainObject, updateEditorStatus } from './utils.js';

// Fields the toolbar can add, with their translation keys and empty values.
const JSON_FIELDS = Object.freeze([
  ['rules', 'linkumori_customRulesEditor_rules', () => []],
  ['rawRules', 'linkumori_customRulesEditor_rawRules', () => []],
  ['referral', 'linkumori_customRulesEditor_referral', () => []],
  ['redirections', 'linkumori_customRulesEditor_redirections', () => []],
  ['paramRedirects', 'linkumori_customRulesEditor_paramRedirects', () => []],
  ['exceptions', 'linkumori_customRulesEditor_exceptions', () => []],
  ['block', 'linkumori_customRulesEditor_block', () => false],
  ['redirectTab', 'linkumori_customRulesEditor_redirectTab', () => false],
  ['cleanHistory', 'linkumori_customRulesEditor_cleanHistory', () => false],
  ['regexPattern', 'linkumori_customRulesEditor_regexPattern', () => ''],
  ['hostHints', 'linkumori_customRulesEditor_hostHints', () => []],
  ['domainPatterns', 'linkumori_customRulesEditor_domainPatterns', () => []],
  ['methods', 'linkumori_customRulesEditor_httpMethods', () => []],
  ['resourceTypes', 'linkumori_customRulesEditor_defaultsFieldResourceTypes', () => []]
]);

// Lists left out of the editor's JSON when they are empty.
const OPTIONAL_LISTS = LinkumoriCLN.PROVIDER_LISTS;

// "+ rule" buttons: the list each template goes into and the rule object it
// adds, in the rule object syntax of docs/filter-syntax.md §9. Every
// matchPattern is a placeholder on example.com / example_…, which the linter
// flags until it is replaced.
export const RULE_TEMPLATES = Object.freeze({
  field: Object.freeze({
    list: 'rules',
    labelKey: 'linkumori_customRulesEditor_addFieldRule',
    rule: Object.freeze({ id: 'field-rule', matchPattern: '$removeparam=example_param' })
  }),
  referral: Object.freeze({
    list: 'referral',
    labelKey: 'linkumori_customRulesEditor_addReferralRule',
    rule: Object.freeze({ id: 'referral-rule', matchPattern: 'example_ref' })
  }),
  raw: Object.freeze({
    list: 'rawRules',
    labelKey: 'linkumori_customRulesEditor_addRawRule',
    rule: Object.freeze({ id: 'raw-rule', matchPattern: '\\/example_ref=[^/?]*' })
  }),
  rawException: Object.freeze({
    list: 'rawRules',
    labelKey: 'linkumori_customRulesEditor_addRawExceptionRule',
    // targetId is filled in with a raw rule of the provider.
    rule: Object.freeze({ id: 'raw-exception', matchPattern: '@@||example.com^$rawrule=', targetId: '' })
  }),
  redirection: Object.freeze({
    list: 'redirections',
    labelKey: 'linkumori_customRulesEditor_addRedirectRule',
    // Exactly one capture group: the destination URL.
    rule: Object.freeze({
      id: 'redirect-rule',
      matchPattern: '^https?:\\/\\/example\\.com\\/out\\?.*?url=(https?[^&]+)'
    })
  }),
  paramRedirect: Object.freeze({
    list: 'paramRedirects',
    labelKey: 'linkumori_customRulesEditor_addParamRedirectRule',
    rule: Object.freeze({ id: 'param-redirect-rule', matchPattern: 'example_url' })
  }),
  exception: Object.freeze({
    list: 'exceptions',
    labelKey: 'linkumori_customRulesEditor_addExceptionRule',
    rule: Object.freeze({ id: 'exception-rule', matchPattern: '||example.com^/login' })
  })
});

export const RULE_TEMPLATE_PLACEHOLDERS = new Set(
  Object.values(RULE_TEMPLATES).map(template => template.rule.matchPattern)
);

const clone = value => JSON.parse(JSON.stringify(value));

export const createProviderSkeleton = () => ({ regexPattern: '', rules: [] });

// The provider without the empty lists and default values the editor adds.
export function compactProviderForEditor(provider) {
  const next = clone(provider || {});
  OPTIONAL_LISTS.forEach(key => {
    if (Array.isArray(next[key]) && next[key].length === 0) delete next[key];
  });
  ['regexPattern'].forEach(key => {
    if (typeof next[key] === 'string' && next[key].trim() === '') delete next[key];
  });
  if (next.block === false) delete next.block;
  if (next.redirectTab === false) delete next.redirectTab;
  if (next.cleanHistory === true) delete next.cleanHistory;
  return next;
}

// A copy of the provider with a "rules" list.
export function normalizeProviderForEditor(provider) {
  const next = clone(provider || {});
  if (!Array.isArray(next.rules)) next.rules = [];
  return next;
}

export const getJsonFieldButtons = () => JSON_FIELDS.map(([key, labelKey]) => ({ key, label: i18n(labelKey) }));

function defaultValueForKey(key) {
  const field = JSON_FIELDS.find(([name]) => name === key);
  return field ? field[2]() : undefined;
}

// Shows a JSON syntax error under the editor.
export function showJsonError(error) {
  const validation = byId('json-validation');
  if (!validation) return;
  validation.style.display = 'block';
  validation.className = 'json-editor-error';
  validation.textContent = i18n('linkumori_customRulesEditor_jsonError', error.message);
}

function hideJsonError() {
  const validation = byId('json-validation');
  if (validation) validation.style.display = 'none';
}

// `baseId`, or `baseId-2`, `-3`, … when a rule of the provider has it.
function createUniqueRuleId(provider, baseId) {
  const occupied = new Set(
    OBJECT_STYLE_RULE_FIELDS.flatMap(list => (Array.isArray(provider[list]) ? provider[list] : []))
      .filter(isPlainObject)
      .flatMap(rule => [rule.id, ...(Array.isArray(rule.aliases) ? rule.aliases : [])])
      .filter(id => typeof id === 'string')
  );
  if (!occupied.has(baseId)) return baseId;
  let counter = 2;
  while (occupied.has(`${baseId}-${counter}`)) counter++;
  return `${baseId}-${counter}`;
}

// The id of the provider's last raw rule that has an "id" and is not itself
// an "@@" exception, or null.
function findRawRuleTargetId(provider) {
  const candidates = (Array.isArray(provider.rawRules) ? provider.rawRules : []).filter(
    rule =>
      isPlainObject(rule) &&
      typeof rule.id === 'string' &&
      !String(rule.matchPattern || '')
        .trim()
        .startsWith('@@')
  );
  return candidates.length > 0 ? candidates[candidates.length - 1].id : null;
}

export function handleJsonKeyButtonClick(event) {
  const templateButton = event.target.closest('.json-rule-template-btn');
  if (templateButton) {
    addRuleTemplate(templateButton.dataset.ruleTemplate);
    return;
  }
  const key = event.target.closest('.json-key-add-btn')?.dataset.jsonKey;
  if (key) addJsonFieldIfMissing(key);
}

// Adds a template rule with a unique id; an "@@" raw rule exception also
// gets a raw rule to stop when the provider has none with an id.
function addRuleTemplate(kind) {
  const jsonEditor = byId('json-editor');
  const definition = RULE_TEMPLATES[kind];
  if (!jsonEditor || !definition) return;
  const list = definition.list;
  try {
    const provider = normalizeProviderForEditor(JSON.parse(jsonEditor.value));
    if (!Array.isArray(provider[list])) provider[list] = [];
    const template = { ...definition.rule };
    if (kind === 'rawException') {
      let targetId = findRawRuleTargetId(provider);
      if (!targetId) {
        const rawRule = { ...RULE_TEMPLATES.raw.rule };
        rawRule.id = createUniqueRuleId(provider, rawRule.id);
        provider[list].push(rawRule);
        targetId = rawRule.id;
      }
      template.targetId = targetId;
    }
    template.id = createUniqueRuleId(provider, template.id);
    provider[list].push(template);
    jsonEditor.value = JSON.stringify(compactProviderForEditor(provider), null, 2);
    updateJsonTextMateHighlighting(jsonEditor);
    scheduleProviderRunOrder();
    renderProviderRuleIdControlsFromEditor();
    state.hasUnsavedChanges = true;
    hideJsonError();
  } catch (error) {
    showJsonError(error);
  }
}

// Adds a field with its empty value. The URL pattern and the domain
// patterns exclude each other.
function addJsonFieldIfMissing(key) {
  const jsonEditor = byId('json-editor');
  if (!jsonEditor) return;
  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (error) {
    showJsonError(error);
    updateEditorStatus('invalid', i18n('linkumori_status_invalidJson'));
    return;
  }
  const has = name => Object.prototype.hasOwnProperty.call(provider, name);
  if (key === 'regexPattern') delete provider.domainPatterns;
  else if (key === 'domainPatterns') delete provider.regexPattern;
  if (!has(key)) {
    const value = defaultValueForKey(key);
    if (value !== undefined) provider[key] = value;
  }
  jsonEditor.value = JSON.stringify(provider, null, 2);
  updateJsonTextMateHighlighting(jsonEditor);
  scheduleProviderRunOrder();
  hideJsonError();
  syncPatternEditorFromJson();
  renderProviderRuleIdControlsFromEditor();
  state.hasUnsavedChanges = true;
  updateEditorStatus('valid', i18n('linkumori_status_validJsonUnsaved'));
}

// Checks the editor's text as it is typed: a JSON syntax error is shown
// under the editor; rule problems are listed by the linter (#json-lint).
export function validateAndUpdateJSON() {
  const jsonEditor = byId('json-editor');
  const validation = byId('json-validation');
  if (!jsonEditor || !validation) return;
  state.hasUnsavedChanges = true;
  try {
    JSON.parse(jsonEditor.value);
    updateJsonTextMateHighlighting(jsonEditor);
    validation.style.display = 'none';
    const hasError = lintEditorText(jsonEditor.value).some(problem => problem.severity === 'error');
    if (hasError) updateEditorStatus('invalid', i18n('linkumori_status_invalidJson'));
    else updateEditorStatus('valid', i18n('linkumori_status_validJsonUnsaved'));
  } catch (error) {
    updateJsonTextMateHighlighting(jsonEditor);
    showJsonError(error);
    updateEditorStatus('invalid', i18n('linkumori_status_invalidJson'));
  }
}
