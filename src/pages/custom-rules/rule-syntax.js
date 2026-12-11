/*
 * Linkumori — src/pages/custom-rules/rule-syntax.js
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
 * The syntax checks a provider must pass before it is saved: known fields
 * and options, well-formed rule objects, and mistakes that are valid JSON
 * but silently do the wrong thing. Every check throws an Error with a
 * translated message; the first problem found wins.
 */

import { i18n, isPlainObject } from './utils.js';

const CLN = globalThis.LinkumoriCLN;

export const PROVIDER_FIELDS = CLN.PROVIDER_FIELDS;

const PROVIDER_ARRAY_FIELDS = CLN.PROVIDER_LISTS;

export const OBJECT_STYLE_RULE_FIELDS = CLN.RULE_LISTS;

const FIELD_RULE_LISTS = Object.freeze(['rules', 'referral', 'paramRedirects']);

export const ORDERABLE_RULE_LISTS = CLN.ORDERABLE_LISTS;

const REFERRAL_MARKETING_KEY_LISTS = CLN.REFERRAL_KEY_LISTS;

export const RULE_ID_PATTERN = /^[a-z0-9][a-z0-9_-]*$/;

const DEFAULT_SCHEME_LISTS = CLN.REDIRECT_LISTS;

const RULE_OBJECT_KEYS = Object.freeze([
  ...CLN.RULE_KEYS,
  '_linkumoriActivationIds',
  '_linkumoriSource',
  '_linkumoriNoRedirect'
]);

const REMOVEPARAM_VALUE_OPTIONS = new Set(['removeparam', 'domain', 'to', 'method', 'clean-history']);
const REMOVEPARAM_NEGATABLE_OPTIONS = new Set([
  'document',
  'subdocument',
  'script',
  'stylesheet',
  'image',
  'imageset',
  'media',
  'object',
  'other',
  'ping',
  'websocket',
  'xmlhttprequest',
  'font'
]);
const REMOVEPARAM_FLAG_OPTIONS = new Set([
  'first-party',
  'third-party',
  'strict-first-party',
  'strict-third-party',
  'match-case',
  ...REMOVEPARAM_NEGATABLE_OPTIONS
]);
const HTTP_METHODS = ['get', 'head', 'options', 'post', 'put', 'patch', 'delete', 'connect'];
const BOOLEAN_WORDS = ['true', 'false', '1', '0', 'yes', 'no'];

const listOf = (provider, field) => (Array.isArray(provider[field]) ? provider[field] : []);

export const countRuleEntries = entries => (Array.isArray(entries) ? entries.length : 0);

export function toDomainPatternArray(value) {
  if (Array.isArray(value)) {
    return value
      .filter(item => typeof item === 'string')
      .map(item => item.trim())
      .filter(item => item.length > 0);
  }
  return typeof value === 'string' && value.trim().length > 0 ? [value.trim()] : [];
}

export function normalizeHostHintsValue(value) {
  const values = Array.isArray(value) ? value : typeof value === 'string' ? value.split(/\r?\n|,/) : [];
  const unique = [
    ...new Set(
      values
        .filter(item => typeof item === 'string')
        .map(item => item.trim())
        .filter(Boolean)
    )
  ];
  if (unique.length === 0) return '';
  return unique;
}

export function formatHostHintsValue(value) {
  if (Array.isArray(value)) return value.filter(item => typeof item === 'string' && item.trim()).join('\n');
  return typeof value === 'string' ? value : '';
}

export function getRuleEntryText(entry) {
  if (typeof entry === 'string') return entry;
  return isPlainObject(entry) && typeof entry.matchPattern === 'string' ? entry.matchPattern : '';
}

export function getRuleEntryNames(entry) {
  if (!isPlainObject(entry)) return [];
  return [entry.id, ...(Array.isArray(entry.aliases) ? entry.aliases : [])].filter(name => typeof name === 'string');
}

function assertOnlyKeys(value, allowedKeys, label) {
  for (const key of Object.keys(value || {})) {
    if (!allowedKeys.includes(key)) throw new Error(i18n('custom_rules_editor_syntax_unknown_key', label, key));
  }
}

export function assertProviderArrayFields(provider, providerName = '') {
  for (const key of PROVIDER_ARRAY_FIELDS) {
    if (provider[key] !== undefined && !Array.isArray(provider[key])) {
      throw new Error(i18n('custom_rules_editor_syntax_list_not_array', providerName || 'Provider', key));
    }
  }
}

function getRemoveParamOptions(text) {
  const shared = globalThis.LinkumoriRemoveParam;
  const options = shared.getRemoveParamOptions(text);
  if (!options.some(option => /^removeparam(?:=|$)/i.test(option))) return null;
  const modifiers = String(text)
    .slice(shared.findLinkumoriModifierStart(text) + 1)
    .replace(/\/(?:\\.|[^/\\])*\//g, '');
  if (/(?:^|,)\s*(?:,|$)/.test(modifiers)) options.push('');
  return options;
}

export const isRemoveParamRuleText = text => getRemoveParamOptions(text) !== null;

function splitScopedRawRule(matchPattern) {
  const scoped = globalThis.LinkumoriRemoveParam.splitScopedRawRule(String(matchPattern || ''));
  return scoped && { ...scoped, pattern: String(scoped.pattern).trim() };
}

function assertDomainRedirectEntry(entry, label) {
  const markerIndex = entry.indexOf('$redirect=');
  const pattern = markerIndex === -1 ? '' : entry.slice(0, markerIndex).trim();
  const target = markerIndex === -1 ? '' : entry.slice(markerIndex + '$redirect='.length).trim();
  if (!pattern || !target) throw new Error(i18n('custom_rules_editor_syntax_redirect_entry_format', label));
  if (!LinkumoriRuleIds.isValidRedirectTarget(target)) {
    throw new Error(i18n('custom_rules_editor_syntax_redirect_target_not_http', label));
  }
}

function assertPreprocessorSyntax(preprocessor, prefix) {
  if (!isPlainObject(preprocessor)) throw new Error(i18n('custom_rules_editor_syntax_must_be_object', prefix));
  assertOnlyKeys(preprocessor, ['type', 'inputs'], prefix);
  if (typeof preprocessor.type !== 'string' || preprocessor.type.trim() === '') {
    throw new Error(i18n('custom_rules_editor_syntax_preprocessor_type_empty', prefix));
  }
  const supported = CLN.PREPROCESSOR_TYPES;
  if (!supported.includes(preprocessor.type)) {
    throw new Error(
      i18n('custom_rules_editor_syntax_preprocessor_type_unsupported', prefix, supported.join(', '))
    );
  }
  const { inputs } = preprocessor;
  if (inputs !== undefined && (!Array.isArray(inputs) || inputs.some(input => !Number.isInteger(input) || input < 1))) {
    throw new Error(i18n('custom_rules_editor_syntax_preprocessor_inputs', prefix));
  }
}

const isStringList = value => Array.isArray(value) && value.every(item => typeof item === 'string');

function assertObjectStyleRuleSyntax(rule, providerName, fieldName, index) {
  const prefix = `${providerName || 'Provider'}: ${fieldName}[${index}]`;
  const fail = (key, ...args) => {
    throw new Error(i18n(`custom_rules_editor_${key}`, prefix, ...args));
  };
  if (!isPlainObject(rule)) fail('syntax_rule_must_be_string_or_object');
  assertOnlyKeys(rule, RULE_OBJECT_KEYS, prefix);
  if (typeof rule.matchPattern !== 'string') fail('syntax_match_pattern_not_string');
  if (rule.replacePattern !== undefined && typeof rule.replacePattern !== 'string')
    fail('syntax_replace_pattern_not_string');
  if (rule.targetId !== undefined) {
    if (typeof rule.targetId !== 'string' || !rule.targetId) fail('syntax_target_id_not_rule_id');
    if (fieldName !== 'rawRules') fail('syntax_target_id_only_raw_rules');
  }
  if (rule.flags !== undefined && typeof rule.flags !== 'string') fail('syntax_flags_not_string');
  if (rule.referral !== undefined) {
    if (typeof rule.referral !== 'boolean') fail('syntax_referral_not_boolean');
    if (!REFERRAL_MARKETING_KEY_LISTS.includes(fieldName)) {
      fail('syntax_referral_no_effect', fieldName, REFERRAL_MARKETING_KEY_LISTS.join(', '));
    }
  }
  if (rule.order !== undefined) {
    if (rule.order !== null && (typeof rule.order !== 'number' || !Number.isFinite(rule.order))) {
      fail('syntax_order_not_number');
    }
    if (!ORDERABLE_RULE_LISTS.includes(fieldName)) {
      fail('syntax_order_no_effect_in_list', fieldName, ORDERABLE_RULE_LISTS.join(', '));
    }
    if (isRemoveParamRuleText(rule.matchPattern)) fail('syntax_order_no_effect_on_filter');
  }
  if (rule.active !== undefined && typeof rule.active !== 'boolean') fail('syntax_active_not_boolean');
  if (rule.id !== undefined && typeof rule.id !== 'string') fail('syntax_id_not_string');
  if (rule.id !== undefined && !RULE_ID_PATTERN.test(rule.id)) fail('syntax_id_pattern', RULE_ID_PATTERN.source);
  if (
    rule.aliases !== undefined &&
    (!Array.isArray(rule.aliases) ||
      rule.aliases.some(alias => typeof alias !== 'string' || !RULE_ID_PATTERN.test(alias)))
  ) {
    fail('syntax_aliases_pattern', RULE_ID_PATTERN.source);
  }
  if (rule.aliases !== undefined && rule.id !== undefined && rule.aliases.includes(rule.id)) {
    fail('syntax_aliases_contain_own_id');
  }
  if (rule.description !== undefined && typeof rule.description !== 'string') fail('syntax_description_not_string');
  if (rule.cleanHistory !== undefined && typeof rule.cleanHistory !== 'boolean') {
    fail('syntax_history_bypass_not_boolean');
  }
  if (rule.exceptions !== undefined && !isStringList(rule.exceptions)) fail('syntax_exceptions_not_strings');
  if (rule.resourceTypes !== undefined && (!isStringList(rule.resourceTypes) || rule.resourceTypes.includes('all')))
    fail('syntax_resource_types_not_strings');
  if (rule.preprocessors !== undefined && !Array.isArray(rule.preprocessors)) fail('syntax_preprocessors_not_array');
  if ((rule.preprocessors || []).length > CLN.MAX_PREPROCESSORS) {
    fail('syntax_preprocessors_too_many', String(CLN.MAX_PREPROCESSORS));
  }
  if (rule.defaultScheme !== undefined) {
    if (!CLN.DEFAULT_SCHEMES.includes(rule.defaultScheme)) fail('syntax_default_scheme_invalid');
    if (!DEFAULT_SCHEME_LISTS.includes(fieldName)) {
      fail('syntax_default_scheme_no_effect', fieldName, DEFAULT_SCHEME_LISTS.join(', '));
    }
  }
  if (rule.decodeTarget !== undefined) {
    if (typeof rule.decodeTarget !== 'boolean') fail('syntax_decode_target_not_boolean');
    if (!DEFAULT_SCHEME_LISTS.includes(fieldName)) {
      fail('syntax_decode_target_no_effect', fieldName, DEFAULT_SCHEME_LISTS.join(', '));
    }
  }
  (rule.preprocessors || []).forEach((preprocessor, i) =>
    assertPreprocessorSyntax(preprocessor, `${prefix}.preprocessors[${i}]`)
  );

  const flags = typeof rule.flags === 'string' ? rule.flags : null;
  const scoped = fieldName === 'rawRules' ? splitScopedRawRule(rule.matchPattern) : null;
  if (rule.matchPattern.trim().startsWith('|') && (fieldName === 'exceptions' || fieldName === 'redirections')) {
    if (fieldName === 'redirections') assertDomainRedirectEntry(rule.matchPattern, prefix);
  } else if (scoped) {
    new RegExp(scoped.regex, flags ?? 'gi');
  } else {
    new RegExp(rule.matchPattern, flags ?? 'i');
  }
  (rule.exceptions || []).forEach(exception => new RegExp(exception));
}

function isKnownRemoveParamOption(option) {
  const lower = option.toLowerCase();
  if (lower.includes('=')) return REMOVEPARAM_VALUE_OPTIONS.has(lower.split('=')[0]);
  return (
    lower === 'removeparam' ||
    REMOVEPARAM_FLAG_OPTIONS.has(lower) ||
    (lower.startsWith('~') && REMOVEPARAM_NEGATABLE_OPTIONS.has(lower.slice(1)))
  );
}

function assertKnownFieldsAndOptions(provider, providerName = '') {
  const label = providerName || 'Provider';
  for (const key of Object.keys(provider)) {
    if (!PROVIDER_FIELDS.includes(key))
      throw new Error(i18n('custom_rules_editor_syntax_unknown_field', label, key));
  }
  for (const fieldName of FIELD_RULE_LISTS) {
    listOf(provider, fieldName).forEach((entry, index) => {
      const where = `${label}: ${fieldName}[${index}]`;
      const text = getRuleEntryText(entry);
      if (fieldName === 'paramRedirects' && text.trim().startsWith('@@')) {
        throw new Error(i18n('custom_rules_editor_syntax_param_redirect_exception', where));
      }
      const options = getRemoveParamOptions(text);
      if (!options) return;
      const removeParam = options.find(option => /^removeparam=/i.test(option));
      const escapeProblem = removeParam
        ? LinkumoriRuleIds.findRemoveParamEscapeProblem(removeParam.slice(removeParam.indexOf('=') + 1))
        : null;
      if (escapeProblem) throw new Error(`${where} ${escapeProblem}`);
      const unknown = options.find(option => !isKnownRemoveParamOption(option));
      if (unknown !== undefined) {
        throw new Error(i18n('custom_rules_editor_syntax_unknown_removeparam_option', where, unknown));
      }
    });
  }
  listOf(provider, 'redirections').forEach((entry, index) => {
    if (typeof entry === 'string' && entry.trim().startsWith('|')) {
      assertDomainRedirectEntry(entry, `${label}: redirections[${index}]`);
    }
  });
}

function rawRuleOptionProblem(options, isException) {
  const lower = options.map(option => option.toLowerCase());
  for (const option of lower) {
    const name = option.split('=')[0];
    if (name === 'removeparam' || name === 'rawrule') {
      return `has "${name}" among its options; "rawrule=" goes last, once`;
    }
    const known = option.includes('=')
      ? REMOVEPARAM_VALUE_OPTIONS.has(name) && name !== 'removeparam'
      : REMOVEPARAM_FLAG_OPTIONS.has(option) ||
        (option.startsWith('~') && REMOVEPARAM_NEGATABLE_OPTIONS.has(option.slice(1)));
    if (!known) return `has unknown option "${option}"`;
    const value = option.slice(option.indexOf('=') + 1);
    if (['domain', 'to', 'method'].includes(name) && !value.replace(/\|/g, '').trim()) {
      return `has an empty "${name}=" option`;
    }
    if (name === 'method' && value.split('|').some(m => !HTTP_METHODS.includes(m.replace(/^~/, '').trim()))) {
      return `has an unknown method in "${option}"`;
    }
    if (name === 'clean-history' && !BOOLEAN_WORDS.includes(value.trim())) {
      return `"${option}" must be true or false`;
    }
  }
  const has = option => lower.includes(option);
  if (
    (has('first-party') && has('third-party')) ||
    (has('strict-first-party') && has('strict-third-party')) ||
    (has('strict-first-party') && has('third-party')) ||
    (has('strict-third-party') && has('first-party'))
  ) {
    return 'has contradictory first-party/third-party options';
  }
  if (isException && has('match-case')) return 'is an "@@" exception, so "match-case" would do nothing';
  return null;
}

function isBrokenSinglePipePattern(pattern) {
  const text = String(pattern || '').trim();
  return text.startsWith('|') && !text.startsWith('||') && !/^\|(?:\*|[a-z*][a-z0-9+.*-]*:)/i.test(text);
}

const countCaptureGroups = (source, flags) => new RegExp(`${source}|`, flags).exec('').length - 1;

function assertNoSilentMistakes(provider, providerName = '') {
  const label = providerName || 'Provider';
  const checkPattern = (pattern, where) => {
    if (!isBrokenSinglePipePattern(pattern)) return;
    const rest = String(pattern).trim().slice(1);
    throw new Error(i18n('custom_rules_editor_syntax_single_pipe', `${label}: ${where}`, pattern, rest));
  };
  const rawText = entry => (typeof entry === 'string' ? entry : isPlainObject(entry) ? entry.matchPattern : '');

  const hasRegexPattern = typeof provider.regexPattern === 'string' && provider.regexPattern.trim() !== '';
  if (hasRegexPattern && toDomainPatternArray(provider.domainPatterns).length > 0) {
    throw new Error(i18n('custom_rules_editor_provider_has_both_pattern_types', label));
  }
  toDomainPatternArray(provider.domainPatterns).forEach((p, i) => checkPattern(p, `domainPatterns[${i}]`));
  toDomainPatternArray(provider.hostHints).forEach((p, i) => checkPattern(p, `hostHints[${i}]`));
  for (const fieldName of ['exceptions', 'redirections']) {
    listOf(provider, fieldName).forEach((entry, index) => {
      checkPattern(String(rawText(entry) || '').split('$redirect=')[0], `${fieldName}[${index}]`);
    });
  }
  for (const fieldName of FIELD_RULE_LISTS) {
    listOf(provider, fieldName).forEach((entry, index) => {
      const text = typeof entry === 'string' ? entry : isPlainObject(entry) ? String(entry.matchPattern || '') : '';
      const body = text.startsWith('@@') ? text.slice(2) : text;
      if (body.startsWith('/') || !/\$removeparam/i.test(body)) return;
      checkPattern(body.slice(0, body.indexOf('$')), `${fieldName}[${index}]`);
    });
  }

  const rawRules = listOf(provider, 'rawRules');
  const rawRuleIds = new Set();
  const rawRuleRegexes = new Set();
  for (const entry of rawRules) {
    const text = typeof entry === 'string' ? entry : isPlainObject(entry) ? String(entry.matchPattern || '') : '';
    const scoped = splitScopedRawRule(text);
    if (scoped?.pattern.startsWith('@@')) continue;
    rawRuleRegexes.add(scoped ? scoped.regex : text);
    getRuleEntryNamesLoose(entry).forEach(name => rawRuleIds.add(name));
  }
  rawRules.forEach((entry, index) => {
    const scoped = splitScopedRawRule(rawText(entry));
    const where = `${label}: rawRules[${index}]`;
    const fail = (key, ...args) => {
      throw new Error(i18n(`custom_rules_editor_${key}`, where, ...args));
    };
    const targetId = isPlainObject(entry) ? entry.targetId : undefined;
    const isException = !!scoped && scoped.pattern.startsWith('@@');
    if (targetId !== undefined && !isException) fail('syntax_target_id_needs_exception');
    if (!scoped) return;
    const optionProblem = rawRuleOptionProblem(scoped.options, isException);
    if (optionProblem) throw new Error(`${where} ${optionProblem}`);
    if (isException && typeof targetId === 'string') {
      if (scoped.regex) fail('syntax_target_id_and_regex');
      if (!rawRuleIds.has(targetId)) fail('syntax_target_id_unknown', targetId);
    } else if (isException && scoped.regex && !rawRuleRegexes.has(scoped.regex)) {
      fail('syntax_exception_regex_unknown', scoped.regex);
    }
    if (isException && isPlainObject(entry)) {
      const key = ['replacePattern', 'preprocessors', 'order', 'flags'].find(k => entry[k] !== undefined);
      if (key) fail('syntax_exception_key_no_effect', key);
    }
    if (!isException && !scoped.regex) fail('syntax_raw_rule_missing_regex');
    checkPattern(isException ? scoped.pattern.slice(2).trim() : scoped.pattern, `rawRules[${index}]`);
    if (!scoped.regex) return;
    try {
      new RegExp(scoped.regex, isPlainObject(entry) && typeof entry.flags === 'string' ? entry.flags : 'gi');
    } catch (error) {
      fail('syntax_raw_rule_invalid_regex', error.message);
    }
  });

  listOf(provider, 'redirections').forEach((entry, index) => {
    const source = rawText(entry);
    if (typeof source !== 'string' || source.trim().startsWith('|')) return;
    if (isPlainObject(entry) && typeof entry.replacePattern === 'string' && entry.replacePattern !== '') return;
    let groups;
    try {
      groups = countCaptureGroups(source, isPlainObject(entry) && entry.flags ? entry.flags : 'i');
    } catch (_) {
      return;
    }
    if (groups !== 1) {
      throw new Error(
        i18n('custom_rules_editor_syntax_redirect_capture_groups', `${label}: redirections[${index}]`, groups)
      );
    }
  });
}

function getRuleEntryNamesLoose(entry) {
  if (!isPlainObject(entry)) return [];
  const names = typeof entry.id === 'string' ? [entry.id] : [];
  return Array.isArray(entry.aliases) ? names.concat(entry.aliases) : names;
}

export function assertRuleEntrySyntax(provider, providerName = '') {
  assertKnownFieldsAndOptions(provider, providerName);
  assertNoSilentMistakes(provider, providerName);
  const firstSeen = new Map();
  for (const fieldName of OBJECT_STYLE_RULE_FIELDS) {
    if (!Array.isArray(provider[fieldName])) continue;
    provider[fieldName].forEach((entry, index) => {
      if (typeof entry === 'string') return;
      assertObjectStyleRuleSyntax(entry, providerName, fieldName, index);
      const here = `${fieldName}[${index}]`;
      for (const name of getRuleEntryNamesLoose(entry)) {
        if (firstSeen.has(name)) {
          throw new Error(
            i18n(
              'custom_rules_editor_syntax_rule_id_reused',
              providerName || 'Provider',
              name,
              here,
              firstSeen.get(name)
            )
          );
        }
        firstSeen.set(name, here);
      }
    });
  }
}

export function tryRuleEntrySyntax(provider, providerName) {
  try {
    assertProviderArrayFields(provider, providerName);
    assertRuleEntrySyntax(provider, providerName);
    return null;
  } catch (error) {
    return error.message;
  }
}
