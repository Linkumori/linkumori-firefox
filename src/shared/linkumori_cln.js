/*
 * Linkumori — src/shared/linkumori_cln.js
 * Copyright (c) 2026 Subham Mahesh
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
 * The CLN 1.0 vocabulary in one place: the names a rule file may use and
 * the limits on them, as docs/filter-syntax.md defines them, and the check
 * that a file is in the written form the extension reads (it converts
 * nothing: no shorthand, no second spelling). The engine,
 * lint-rules (linkumori.js), the custom rules editor and the standalone
 * rules editor all read their field lists from here, so a new key is added
 * once. Published as globalThis.LinkumoriCLN; load it before the other
 * shared rule modules.
 *
 * Lists whose order means something (the order rule ids are assigned in,
 * the run order, the editor's buttons) stay with the code that uses them.
 */
(function (root) {
  'use strict';
  const list = (...items) => Object.freeze(items);

  const TOP_LEVEL_KEYS = list('cln', 'metadata', 'providers', 'defaults', 'ruleSets', 'patches');

  const RULE_LISTS = list('rules', 'referral', 'rawRules', 'exceptions', 'redirections', 'paramRedirects');
  const REDIRECT_LISTS = list('redirections', 'paramRedirects');
  const ORDERABLE_LISTS = list('rules', 'rawRules', 'referral');
  const REFERRAL_KEY_LISTS = list('rules', 'referral');

  const PROVIDER_BOOLEANS = list('block', 'redirectTab', 'cleanHistory', 'active');
  const PROVIDER_LISTS = list(...RULE_LISTS, 'domainPatterns', 'hostHints', 'methods', 'resourceTypes');
  const PROVIDER_FIELDS = list(
    'domainPatterns',
    'regexPattern',
    'hostHints',
    ...RULE_LISTS,
    ...PROVIDER_BOOLEANS,
    'methods',
    'resourceTypes'
  );

  const RULE_KEYS = list(
    'id',
    'aliases',
    'matchPattern',
    'replacePattern',
    'preprocessors',
    'defaultScheme',
    'decodeTarget',
    'resourceTypes',
    'exceptions',
    'order',
    'referral',
    'active',
    'flags',
    'cleanHistory',
    'description',
    'targetId'
  );
  const REDIRECT_RULE_OBJECT_KEYS = list('defaultScheme', 'decodeTarget');
  const DEFAULT_SCHEMES = list('https', 'http');

  const PREPROCESSOR_TYPES = list(
    'urlEncode',
    'urlDecode',
    'formDecode',
    'doubleUrlEncode',
    'doubleUrlDecode',
    'base64Encode',
    'base64Decode',
    'base64UrlDecode'
  );
  const MAX_PREPROCESSORS = 16;

  const HTTP_METHODS = list('GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE', 'CONNECT');
  const REQUEST_TYPES = list(
    'document',
    'subdocument',
    'main_frame',
    'sub_frame',
    'script',
    'stylesheet',
    'image',
    'imageset',
    'media',
    'font',
    'object',
    'object_subrequest',
    'xmlhttprequest',
    'websocket',
    'ping',
    'beacon',
    'csp_report',
    'speculative',
    'web_manifest',
    'xml_dtd',
    'xslt',
    'other'
  );
  const NAME_RULE_LISTS = list('rules', 'referral', 'paramRedirects');
  const ACTION_LISTS = list('rules', 'referral', 'rawRules', 'redirections', 'paramRedirects');

  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const isInternalKey = key => key.startsWith('_linkumori');

  function ruleFormProblems(rule, where) {
    const problems = [];
    if (hasOwn(rule, 'resourceTypes') && (!Array.isArray(rule.resourceTypes) || rule.resourceTypes.includes('all')))
      problems.push(`${where}.resourceTypes must be a list of types; leave it out for every type`);
    if (Array.isArray(rule.preprocessors))
      rule.preprocessors.forEach((step, index) => {
        if (isObject(step) && hasOwn(step, 'inputs') && !Array.isArray(step.inputs))
          problems.push(`${where}.preprocessors[${index}].inputs must be a list; leave it out for every value`);
      });
    return problems;
  }

  function findWrittenFormProblems(data, { file = true, remote = false } = {}) {
    if (!isObject(data)) return [];
    const problems = [];
    if (file && !hasOwn(data, 'cln')) problems.push('A rule file needs "cln": "1.0"');
    if (remote) {
      for (const key of ['defaults', 'ruleSets'])
        if (hasOwn(data, key))
          problems.push(
            `A remote file cannot have "${key}"; publish the written-out file (node linkumori.js yaml-to-json)`
          );
    }
    const providers = isObject(data.providers) ? data.providers : {};
    for (const [name, provider] of Object.entries(providers)) {
      if (!isObject(provider)) continue;
      for (const key of Object.keys(provider))
        if (!PROVIDER_FIELDS.includes(key) && !isInternalKey(key))
          problems.push(`${name}: unknown provider field "${key}"`);
      for (const key of PROVIDER_LISTS)
        if (hasOwn(provider, key) && !Array.isArray(provider[key]))
          problems.push(`${name}.${key} must be a list, even for one entry`);
      for (const list of RULE_LISTS) {
        if (!Array.isArray(provider[list])) continue;
        provider[list].forEach((rule, index) => {
          if (isObject(rule)) problems.push(...ruleFormProblems(rule, `${name}.${list}[${index}]`));
        });
      }
    }
    if (Array.isArray(data.patches))
      data.patches.forEach((patch, index) => {
        if (isObject(patch) && isObject(patch.replace))
          problems.push(...ruleFormProblems(patch.replace, `patches[${index}].replace`));
      });
    return problems;
  }

  const entryText = entry =>
    typeof entry === 'string' ? entry : isObject(entry) && typeof entry.matchPattern === 'string' ? entry.matchPattern : '';
  const regexProblem = (source, flags) => {
    try {
      new RegExp(source, flags);
      return null;
    } catch (error) {
      return error.message;
    }
  };
  const literalProblem = (text, defaultFlags) => {
    const literal = String(text).match(/^\/((?:\\.|[^/])*)\/([a-z]*)$/i);
    return literal ? regexProblem(literal[1], (literal[2] || defaultFlags).replace(/[gy]/g, '')) : null;
  };

  function findProviderProblems(provider, name = 'Provider') {
    if (!isObject(provider)) return [];
    const problems = [];
    const add = (severity, code, message, ...args) => problems.push({ severity, code, args, message });
    const error = (code, message, ...args) => add('error', code, message, ...args);
    const warning = (code, message, ...args) => add('warning', code, message, ...args);
    const items = key => (Array.isArray(provider[key]) ? provider[key] : []);

    for (const key of PROVIDER_BOOLEANS)
      if (hasOwn(provider, key) && typeof provider[key] !== 'boolean')
        error('providerBoolean', `${name}.${key} must be true or false`, name, key);

    for (const key of ['domainPatterns', 'hostHints', 'methods', 'resourceTypes'])
      items(key).forEach((value, index) => {
        if (typeof value !== 'string' || !value.trim())
          error('providerListEntry', `${name}.${key}[${index}] must be non-empty text`, name, `${key}[${index}]`);
      });
    if (items('resourceTypes').includes('all'))
      error('providerTypesAll', `${name}.resourceTypes must be a list of types; leave it out for every type`, name);
    items('methods').forEach((method, index) => {
      if (typeof method === 'string' && method.trim() && !HTTP_METHODS.includes(method.trim().toUpperCase()))
        warning(
          'unknownMethod',
          `${name}.methods[${index}] "${method}" is not an HTTP method (${HTTP_METHODS.join(', ')}), so no request matches it`,
          name,
          `methods[${index}]`,
          method
        );
    });
    const typeWarning = (types, where) =>
      types.forEach((type, index) => {
        if (typeof type === 'string' && type !== 'all' && type.trim() && !REQUEST_TYPES.includes(type.trim().toLowerCase()))
          warning(
            'unknownType',
            `${where}.resourceTypes[${index}] "${type}" is not a request type, so no request matches it`,
            `${where}.resourceTypes[${index}]`,
            type
          );
      });
    typeWarning(items('resourceTypes'), name);

    items('domainPatterns').forEach((pattern, index) => {
      const problem = typeof pattern === 'string' ? literalProblem(pattern.trim(), 'i') : null;
      if (problem)
        error(
          'patternRegex',
          `${name}.domainPatterns[${index}] is not a valid /regex/ (${problem})`,
          `${name}.domainPatterns[${index}]`,
          problem
        );
    });
    const hasRegexPattern = typeof provider.regexPattern === 'string' && provider.regexPattern.trim() !== '';
    if (items('hostHints').length && !hasRegexPattern)
      warning('hostHintsUnused', `${name}.hostHints only works with regexPattern; here it is ignored`, name);
    else
      items('hostHints').forEach((hint, index) => {
        if (typeof hint === 'string' && hint.trim() && !hint.trim().startsWith('||'))
          warning(
            'hostHintNoHost',
            `${name}.hostHints[${index}] "${hint}" names no host ("||host^"), so the provider is tried on every URL`,
            `${name}.hostHints[${index}]`,
            hint
          );
      });

    for (const key of RULE_LISTS)
      items(key).forEach((entry, index) => {
        const where = `${name}.${key}[${index}]`;
        const text = entryText(entry).trim();
        if (!text) {
          error('emptyRule', `${where} needs non-empty text or an object with matchPattern`, where);
          return;
        }
        if (isObject(entry) && Array.isArray(entry.resourceTypes)) typeWarning(entry.resourceTypes, where);
        const flags = isObject(entry) && typeof entry.flags === 'string' ? entry.flags.replace(/[gy]/g, '') : 'i';
        if (/\$removeparam/i.test(text)) {
          try {
            if (!root.LinkumoriRemoveParam?.parseLinkumoriRemoveParamRule(text) && root.LinkumoriRemoveParam)
              error('removeParamMalformed', `${where} is not a valid $removeparam filter`, where);
          } catch (problem) {
            error(
              'removeParamValue',
              `${where} has an invalid $removeparam value (${problem.message})`,
              where,
              problem.message
            );
          }
          return;
        }
        if (NAME_RULE_LISTS.includes(key) && !text.startsWith('@@')) {
          const problem = text.startsWith('/') ? literalProblem(text, flags) : regexProblem(`^(?:${text})$`, flags);
          if (problem)
            error(
              'nameRegex',
              `${where} is not a valid parameter name expression (${problem}), so it removes nothing`,
              where,
              problem
            );
        }
        if (key === 'exceptions' && !text.startsWith('|') && text !== '*') {
          const problem = text.startsWith('/') ? literalProblem(text, 'i') : regexProblem(text, 'i');
          if (problem)
            error(
              'exceptionRegex',
              `${where} is not a valid URL regular expression (${problem}), so it never matches`,
              where,
              problem
            );
        }
      });

    const actions = ACTION_LISTS.filter(key => items(key).length > 0);
    if (provider.block === true) {
      if (actions.length)
        warning(
          'blockSkipsRules',
          `${name} blocks every request it matches, so its ${actions.join(', ')} never run`,
          name,
          actions.join(', ')
        );
    } else if (!actions.length && provider.active !== false) {
      warning('noAction', `${name} has no rules, redirects or "block", so it changes nothing`, name);
    }
    if (provider.redirectTab === true && !items('redirections').length && !items('paramRedirects').length)
      warning('redirectTabUnused', `${name}.redirectTab does nothing without redirections or paramRedirects`, name);
    return problems;
  }

  root.LinkumoriCLN = Object.freeze({
    VERSION: '1.0',
    TOP_LEVEL_KEYS,
    RULE_LISTS,
    REDIRECT_LISTS,
    ORDERABLE_LISTS,
    REFERRAL_KEY_LISTS,
    PROVIDER_BOOLEANS,
    PROVIDER_LISTS,
    PROVIDER_FIELDS,
    RULE_KEYS,
    REDIRECT_RULE_OBJECT_KEYS,
    DEFAULT_SCHEMES,
    PREPROCESSOR_TYPES,
    MAX_PREPROCESSORS,
    HTTP_METHODS,
    REQUEST_TYPES,
    findWrittenFormProblems,
    findProviderProblems
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
