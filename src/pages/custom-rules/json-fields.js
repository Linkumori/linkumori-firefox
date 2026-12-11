/*
 * Linkumori — src/pages/custom-rules/json-fields.js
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

const JSON_FIELDS = Object.freeze([
  ['rules', 'custom_rules_editor_rules', () => []],
  ['rawRules', 'custom_rules_editor_raw_rules', () => []],
  ['referral', 'custom_rules_editor_referral', () => []],
  ['redirections', 'custom_rules_editor_redirections', () => []],
  ['paramRedirects', 'custom_rules_editor_param_redirects', () => []],
  ['exceptions', 'custom_rules_editor_exceptions', () => []],
  ['block', 'custom_rules_editor_block', () => false],
  ['redirectTab', 'custom_rules_editor_redirect_tab', () => false],
  ['cleanHistory', 'custom_rules_editor_clean_history', () => false],
  ['regexPattern', 'custom_rules_editor_regex_pattern', () => ''],
  ['hostHints', 'custom_rules_editor_host_hints', () => []],
  ['domainPatterns', 'custom_rules_editor_domain_patterns', () => []],
  ['methods', 'custom_rules_editor_http_methods', () => []],
  ['resourceTypes', 'custom_rules_editor_defaults_field_resource_types', () => []]
]);

const OPTIONAL_LISTS = LinkumoriCLN.PROVIDER_LISTS;

export const RULE_TEMPLATES = Object.freeze({
  field: Object.freeze({
    list: 'rules',
    labelKey: 'custom_rules_editor_add_field_rule',
    rule: Object.freeze({ id: 'field-rule', matchPattern: '$removeparam=example_param' })
  }),
  referral: Object.freeze({
    list: 'referral',
    labelKey: 'custom_rules_editor_add_referral_rule',
    rule: Object.freeze({ id: 'referral-rule', matchPattern: 'example_ref' })
  }),
  raw: Object.freeze({
    list: 'rawRules',
    labelKey: 'custom_rules_editor_add_raw_rule',
    rule: Object.freeze({ id: 'raw-rule', matchPattern: '\\/example_ref=[^/?]*' })
  }),
  rawException: Object.freeze({
    list: 'rawRules',
    labelKey: 'custom_rules_editor_add_raw_exception_rule',
    rule: Object.freeze({ id: 'raw-exception', matchPattern: '@@||example.com^$rawrule=', targetId: '' })
  }),
  redirection: Object.freeze({
    list: 'redirections',
    labelKey: 'custom_rules_editor_add_redirect_rule',
    rule: Object.freeze({
      id: 'redirect-rule',
      matchPattern: '^https?:\\/\\/example\\.com\\/out\\?.*?url=(https?[^&]+)'
    })
  }),
  paramRedirect: Object.freeze({
    list: 'paramRedirects',
    labelKey: 'custom_rules_editor_add_param_redirect_rule',
    rule: Object.freeze({ id: 'param-redirect-rule', matchPattern: 'example_url' })
  }),
  exception: Object.freeze({
    list: 'exceptions',
    labelKey: 'custom_rules_editor_add_exception_rule',
    rule: Object.freeze({ id: 'exception-rule', matchPattern: '||example.com^/login' })
  })
});

export const RULE_TEMPLATE_PLACEHOLDERS = new Set(
  Object.values(RULE_TEMPLATES).map(template => template.rule.matchPattern)
);

const clone = value => JSON.parse(JSON.stringify(value));

export const createProviderSkeleton = () => ({ regexPattern: '', rules: [] });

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

export function showJsonError(error) {
  const validation = byId('json-validation');
  if (!validation) return;
  validation.style.display = 'block';
  validation.className = 'json-editor-error';
  validation.textContent = i18n('custom_rules_editor_json_error', error.message);
}

function hideJsonError() {
  const validation = byId('json-validation');
  if (validation) validation.style.display = 'none';
}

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

function addJsonFieldIfMissing(key) {
  const jsonEditor = byId('json-editor');
  if (!jsonEditor) return;
  let provider;
  try {
    provider = JSON.parse(jsonEditor.value);
  } catch (error) {
    showJsonError(error);
    updateEditorStatus('invalid', i18n('status_invalid_json'));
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
  updateEditorStatus('valid', i18n('status_valid_json_unsaved'));
}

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
    if (hasError) updateEditorStatus('invalid', i18n('status_invalid_json'));
    else updateEditorStatus('valid', i18n('status_valid_json_unsaved'));
  } catch (error) {
    updateJsonTextMateHighlighting(jsonEditor);
    showJsonError(error);
    updateEditorStatus('invalid', i18n('status_invalid_json'));
  }
}
