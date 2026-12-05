/*
 * Linkumori — src/pages/custom-rules/lint.js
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
 * The provider linter and its panel under the JSON editor.
 *
 * The linter reports every problem at once (saving stops at the first).
 * The panel can be collapsed (remembered across visits) and its warnings
 * cleared. Errors cannot be cleared because saving rejects them. Cleared
 * warnings stay hidden for the current provider until restored.
 */

import { RULE_TEMPLATE_PLACEHOLDERS } from './json-fields.js';
import { expandProviderRuleSets, getCustomRuleSetsSource } from './rule-sets.js';
import {
  OBJECT_STYLE_RULE_FIELDS,
  PROVIDER_FIELDS,
  getRuleEntryNames,
  getRuleEntryText,
  isRemoveParamRuleText,
  normalizeHostHintsValue,
  toDomainPatternArray,
  tryRuleEntrySyntax
} from './rule-syntax.js';
import { state } from './state.js';
import {
  LINT_COLLAPSED_STORAGE_KEY,
  byId,
  escapeHtml,
  getLocalizedNumber,
  i18n,
  isPlainObject,
  readStoredFlag,
  setHTMLContent,
  storeFlag
} from './utils.js';

// The editor lints on every keystroke from two places; both share the
// result for the same text. `problems` is null when the text is not JSON.
let lastLint = { key: null, problems: null };
let panelCollapsed = readStoredFlag(LINT_COLLAPSED_STORAGE_KEY);
let clearedWarnings = { provider: null, messages: new Set() };

const report = (problems, label) => problem =>
  problems.push({ severity: problem.severity, message: `${label}: ${problem.message}` });

// The provider with the includes of its rule lists left out.
function withoutIncludes(provider) {
  const copy = { ...provider };
  for (const list of LinkumoriRuleSets.RULE_SET_SECTIONS) {
    if (Array.isArray(provider[list]))
      copy[list] = provider[list].filter(entry => !LinkumoriRuleSets.isIncludeEntry(entry));
  }
  return copy;
}

// Raw rules an "@@" raw rule exception can point at: valid, non-exception
// raw rules whose names are not taken by an earlier one.
function rawRuleTargets(rawRules, label) {
  const targets = [];
  const names = new Set();
  for (const entry of rawRules) {
    if (getRuleEntryText(entry).trim().startsWith('@@')) continue;
    const entryNames = getRuleEntryNames(entry);
    if (entryNames.some(name => names.has(name))) continue;
    if (tryRuleEntrySyntax({ rawRules: [entry] }, label)) continue;
    entryNames.forEach(name => names.add(name));
    targets.push(entry);
  }
  return targets;
}

// Every problem in a provider at once. Errors are what saving rejects.
// Warnings are what `lint-rules` warns about (docs/filter-syntax.md §10),
// plus template placeholders left in place.
// Returns [{ severity: 'error' | 'warning', message }].
export function lintProvider(provider, providerName = '', ruleSetsSource = getCustomRuleSetsSource()) {
  const label = providerName || 'Provider';
  const problems = [];
  const error = message => problems.push({ severity: 'error', message });
  const warning = message => problems.push({ severity: 'warning', message });
  if (!isPlainObject(provider)) {
    error(i18n('linkumori_customRulesEditor_syntaxProviderNotObject', label));
    return problems;
  }

  // Shared rule sets: the provider is checked written out, the way the
  // extension loads it; an entry from a set is named by its include and
  // its place in the set. Includes that can't be written out are errors,
  // and the rest of the provider is still checked.
  const expansion = expandProviderRuleSets(provider, label, ruleSetsSource);
  let origins = null;
  if (expansion.problems.length > 0) {
    expansion.problems.forEach(error);
    provider = withoutIncludes(provider);
  } else if (expansion.origins) {
    provider = expansion.provider;
    origins = expansion.origins;
  }

  // Provider fields, checked without the rule lists.
  const base = {};
  for (const key of Object.keys(provider)) {
    if (!PROVIDER_FIELDS.includes(key)) error(i18n('linkumori_customRulesEditor_syntaxUnknownField', label, key));
    else if (!OBJECT_STYLE_RULE_FIELDS.includes(key)) base[key] = provider[key];
  }
  const baseProblem = tryRuleEntrySyntax(base, label);
  if (baseProblem) error(baseProblem);
  const hasRegexPattern = typeof provider.regexPattern === 'string' && provider.regexPattern.trim() !== '';
  if (!hasRegexPattern && toDomainPatternArray(provider.domainPatterns).length === 0) {
    error(i18n('linkumori_customRulesEditor_regexPatternOrDomainPatternsRequired'));
  }
  if (hasRegexPattern) {
    try {
      new RegExp(provider.regexPattern);
    } catch (regexError) {
      error(i18n('linkumori_customRulesEditor_invalidRegexPattern', regexError.message));
    }
    if (!normalizeHostHintsValue(provider.hostHints)) {
      warning(i18n('linkumori_customRulesEditor_lintNoHostHints', label));
    }
  }

  // Each entry is checked in a copy of the provider holding only that
  // entry, so one broken entry does not hide the others. An "@@" raw rule
  // exception also gets the raw rules it can point at.
  const probeBase = baseProblem ? {} : base;
  const targets = rawRuleTargets(Array.isArray(provider.rawRules) ? provider.rawRules : [], label);
  const firstSeen = new Map();
  for (const list of OBJECT_STYLE_RULE_FIELDS) {
    const entries = provider[list];
    if (entries === undefined) continue;
    if (!Array.isArray(entries)) {
      error(i18n('linkumori_customRulesEditor_syntaxListNotArray', label, list));
      continue;
    }
    const seenEntries = new Set();
    entries.forEach((entry, index) => {
      const here = origins?.[list]?.[index] || `${list}[${index}]`;
      const text = getRuleEntryText(entry);
      const names = getRuleEntryNames(entry);
      const context =
        list === 'rawRules' && text.trim().startsWith('@@')
          ? targets.filter(rule => rule !== entry && !getRuleEntryNames(rule).some(name => names.includes(name)))
          : [];
      const problem = tryRuleEntrySyntax({ ...probeBase, [list]: [...context, entry] }, label);
      if (problem) error(problem.split(`${list}[${context.length}]`).join(here));

      for (const name of names) {
        if (firstSeen.has(name)) {
          error(i18n('linkumori_customRulesEditor_syntaxRuleIdReused', label, name, here, firstSeen.get(name)));
        } else {
          firstSeen.set(name, here);
        }
      }

      const key = JSON.stringify(entry);
      if (seenEntries.has(key)) warning(i18n('linkumori_customRulesEditor_lintDuplicateEntry', here, text || key));
      seenEntries.add(key);
      if (RULE_TEMPLATE_PLACEHOLDERS.has(text)) {
        warning(i18n('linkumori_customRulesEditor_lintPlaceholder', here, text));
      } else if (text.trim() === '(?!)') {
        warning(i18n('linkumori_customRulesEditor_lintNeverMatches', here));
      }
    });
  }

  LinkumoriRuleIds.findRuleCollisions(provider, isRemoveParamRuleText).forEach(report(problems, label));
  LinkumoriRuleIds.findRuleOrderWarnings(provider, isRemoveParamRuleText).forEach(report(problems, label));
  return problems;
}

// The problems in the editor's text for the open provider (cached), or null
// when the text is not JSON.
export function lintEditorText(jsonText) {
  const key = `${state.currentProvider || ''}\u0000${jsonText}`;
  if (lastLint.key !== key) {
    let problems = null;
    try {
      problems = lintProvider(JSON.parse(jsonText), state.currentProvider || '');
    } catch (_) {}
    lastLint = { key, problems };
  }
  return lastLint.problems;
}

// Drops the cached result, for when something besides the text changed
// (the shared rule sets).
export function forgetEditorLint() {
  lastLint = { key: null, problems: null };
}

function clearedForProvider() {
  const provider = state.currentProvider || '';
  if (clearedWarnings.provider !== provider) clearedWarnings = { provider, messages: new Set() };
  return clearedWarnings.messages;
}

function handleLintClick(event) {
  const button = event.target.closest('[data-lint-action]');
  const jsonEditor = byId('json-editor');
  if (!button || !jsonEditor) return;
  const action = button.dataset.lintAction;
  if (action === 'toggle') {
    panelCollapsed = !panelCollapsed;
    storeFlag(LINT_COLLAPSED_STORAGE_KEY, panelCollapsed);
  } else if (action === 'clear') {
    const cleared = clearedForProvider();
    for (const problem of lintEditorText(jsonEditor.value) || []) {
      if (problem.severity === 'warning') cleared.add(problem.message);
    }
  } else if (action === 'restore') {
    clearedForProvider().clear();
  }
  renderProviderLint(jsonEditor.value);
  (
    document.querySelector(`#json-lint [data-lint-action="${action}"]`) ||
    document.querySelector('#json-lint [data-lint-action="toggle"]')
  )?.focus();
}

const actionButton = (action, key, extra = '') =>
  `<button type="button" class="json-lint-action" data-lint-action="${action}"${extra}>${i18n(key)}</button>`;

export function renderProviderLint(jsonText) {
  const container = byId('json-lint');
  if (!container) return;
  if (!container.dataset.lintBound) {
    container.addEventListener('click', handleLintClick);
    container.dataset.lintBound = 'true';
  }
  const allProblems = lintEditorText(jsonText);
  if (!allProblems) {
    // The JSON error itself is shown in #json-validation.
    container.hidden = true;
    setHTMLContent(container, '');
    return;
  }
  const cleared = clearedForProvider();
  const problems = allProblems.filter(problem => problem.severity === 'error' || !cleared.has(problem.message));
  const clearedCount = allProblems.length - problems.length;
  const errorCount = problems.filter(problem => problem.severity === 'error').length;
  const warningCount = problems.length - errorCount;

  const summary = [];
  if (problems.length > 0) {
    summary.push(
      i18n('linkumori_customRulesEditor_lintSummary', getLocalizedNumber(errorCount), getLocalizedNumber(warningCount))
    );
  } else if (clearedCount === 0) {
    summary.push(i18n('linkumori_customRulesEditor_lintClean'));
  }
  if (clearedCount > 0)
    summary.push(i18n('linkumori_customRulesEditor_lintClearedCount', getLocalizedNumber(clearedCount)));

  const items = problems
    .map(
      problem => `
        <li class="json-lint-item json-lint-${problem.severity}">
            <span class="json-lint-badge">${i18n(problem.severity === 'error' ? 'linkumori_customRulesEditor_lintError' : 'linkumori_customRulesEditor_lintWarning')}</span>
            <span class="json-lint-message">${escapeHtml(problem.message)}</span>
        </li>
    `
    )
    .join('');
  const actions = [];
  if (warningCount > 0) actions.push(actionButton('clear', 'linkumori_customRulesEditor_lintClearWarnings'));
  if (clearedCount > 0) actions.push(actionButton('restore', 'linkumori_customRulesEditor_lintRestoreWarnings'));
  if (items) {
    actions.push(
      actionButton(
        'toggle',
        panelCollapsed ? 'linkumori_customRulesEditor_lintShow' : 'linkumori_customRulesEditor_lintHide',
        ` aria-expanded="${panelCollapsed ? 'false' : 'true'}" aria-controls="json-lint-list"`
      )
    );
  }
  container.hidden = false;
  container.dataset.state = errorCount > 0 ? 'error' : warningCount > 0 ? 'warning' : 'clean';
  container.dataset.collapsed = panelCollapsed ? 'true' : 'false';
  setHTMLContent(
    container,
    `
        <div class="json-lint-header">
            <span class="json-lint-title">${i18n('linkumori_customRulesEditor_lintTitle')}</span>
            <span class="json-lint-summary">${escapeHtml(summary.join(' · '))}</span>
            ${actions.length ? `<span class="json-lint-actions">${actions.join('')}</span>` : ''}
        </div>
        ${items ? `<ul class="json-lint-list" id="json-lint-list"${panelCollapsed ? ' hidden' : ''}>${items}</ul>` : ''}
    `
  );
}
