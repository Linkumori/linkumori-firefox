/*
 * Linkumori — src/shared/linkumori_cln.js
 * Copyright (c) 2026 Subham Mahesh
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

  // Top-level keys of a rule file.
  const TOP_LEVEL_KEYS = list('cln', 'metadata', 'providers', 'defaults', 'ruleSets', 'patches');

  // A provider's lists of rules, in the order the spec describes them.
  const RULE_LISTS = list('rules', 'referral', 'rawRules', 'exceptions', 'redirections', 'paramRedirects');
  // The lists whose entries can redirect.
  const REDIRECT_LISTS = list('redirections', 'paramRedirects');
  // The lists a rule's "order" can rearrange.
  const ORDERABLE_LISTS = list('rules', 'rawRules', 'referral');
  // The lists where a rule's "referral": true means something.
  const REFERRAL_KEY_LISTS = list('rules', 'referral');

  // Provider fields that are true or false.
  const PROVIDER_BOOLEANS = list('block', 'redirectTab', 'cleanHistory', 'active');
  // Provider fields that must be lists when present (one pattern is still a list).
  const PROVIDER_LISTS = list(...RULE_LISTS, 'domainPatterns', 'hostHints', 'methods', 'resourceTypes');
  // Every provider field. A rule file has exactly these: the extension
  // reads the file as written and converts nothing.
  const PROVIDER_FIELDS = list(
    'domainPatterns',
    'regexPattern',
    'hostHints',
    ...RULE_LISTS,
    ...PROVIDER_BOOLEANS,
    'methods',
    'resourceTypes'
  );

  // Keys of a rule object.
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
  // Rule keys that only mean something in REDIRECT_LISTS.
  const REDIRECT_RULE_OBJECT_KEYS = list('defaultScheme', 'decodeTarget');
  const DEFAULT_SCHEMES = list('https', 'http');

  // Preprocessor steps (§Preprocessors) and the most one rule may chain.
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

  const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  // Keys the extension adds to custom rules for its own bookkeeping.
  const isInternalKey = key => key.startsWith('_linkumori');

  // Problems with the written form of one rule object's type and step
  // lists: "resourceTypes" and a step's "inputs" are lists or left out.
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

  // What keeps `data` from being a rule file the extension reads as written
  // (§File structure), as messages; [] when there is nothing.
  //   file:   it is a file (built-in, remote, imported), so "cln" is required
  //   remote: it is a remote file, so "defaults" and "ruleSets" are not
  //           allowed; `node linkumori.js yaml-to-json` writes them out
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
    findWrittenFormProblems
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
