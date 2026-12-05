/*
 * Linkumori — src/shared/linkumori_rule_defaults.js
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
 * A rules file may have a top-level "defaults" block, like the ClearURLs
 * new rule format's: values every rule of that file gets unless it sets
 * its own. They are written into the file's rules when the file is loaded,
 * so after bundled, remote and custom rules are merged, each rule still
 * has its own file's defaults. See docs/filter-syntax.md "defaults".
 *
 * The user can instead set their own defaults (ruleDefaultsMode):
 * "source" uses each file's own, "final" uses the user's for built-in and
 * remote rules while custom rules keep theirs, and "unified" uses the
 * user's for built-in, remote and custom rules alike.
 *
 * Loaded as a classic script (background, custom rules page) and imported
 * by linkumori.js; all read globalThis.LinkumoriRuleDefaults.
 */
(function (root) {
  'use strict';

  const RULE_DEFAULT_KEYS = Object.freeze([
    'active',
    'description',
    'resourceTypes',
    'preprocessors',
    'exceptions',
    'cleanHistory'
  ]);
  const CLN = root.LinkumoriCLN;
  // Provider "exceptions" is left out: a default such as "active": false
  // must not switch off every exception of the file.
  const RULE_DEFAULT_LISTS = Object.freeze(CLN.RULE_LISTS.filter(list => list !== 'exceptions'));
  // The steps, and the most one rule may chain: a longer list makes the rule
  // invalid, so a broken or hostile file cannot stack decodes without end.
  const { PREPROCESSOR_TYPES, MAX_PREPROCESSORS } = CLN;
  const RULE_DEFAULTS_MODES = Object.freeze(['source', 'final', 'unified']);
  // Request types that only the ping-blocking toggle handles, like the
  // original add-on: a "defaults" resourceTypes list never includes them
  // (they are dropped when defaults are read, from files, the user's own
  // defaults or a merge).
  const TOGGLE_ONLY_REQUEST_TYPES = Object.freeze(['ping', 'beacon']);

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  // What is wrong with a "defaults" block, as messages ([] when fine or
  // absent).
  function findRuleDefaultsProblems(defaults) {
    if (defaults === undefined) return [];
    if (!isPlainObject(defaults)) return ['"defaults" must be an object'];
    const problems = [];
    Object.keys(defaults).forEach(key => {
      if (!RULE_DEFAULT_KEYS.includes(key)) problems.push(`"defaults" has unknown key "${key}"`);
    });
    ['active', 'cleanHistory'].forEach(key => {
      if (key in defaults && typeof defaults[key] !== 'boolean')
        problems.push(`"defaults.${key}" must be true or false`);
    });
    if ('description' in defaults && typeof defaults.description !== 'string') {
      problems.push('"defaults.description" must be a string');
    }
    if (
      'resourceTypes' in defaults &&
      !(
        Array.isArray(defaults.resourceTypes) &&
        defaults.resourceTypes.every(type => typeof type === 'string' && type.trim() && type.trim() !== 'all')
      )
    ) {
      problems.push('"defaults.resourceTypes" must be a list of request types; leave it out for every type');
    }
    if ('exceptions' in defaults) {
      if (!Array.isArray(defaults.exceptions) || !defaults.exceptions.every(item => typeof item === 'string')) {
        problems.push('"defaults.exceptions" must be a list of URL regexes');
      } else {
        defaults.exceptions.forEach(item => {
          try {
            new RegExp(item, 'i');
          } catch (error) {
            problems.push(`"defaults.exceptions" has an invalid regex "${item}": ${error.message}`);
          }
        });
      }
    }
    if ('preprocessors' in defaults) {
      if (!Array.isArray(defaults.preprocessors)) {
        problems.push('"defaults.preprocessors" must be a list');
      } else if (defaults.preprocessors.length > MAX_PREPROCESSORS) {
        problems.push(`"defaults.preprocessors" may have at most ${MAX_PREPROCESSORS} steps`);
      } else {
        defaults.preprocessors.forEach((preprocessor, index) => {
          const where = `"defaults.preprocessors[${index}]"`;
          if (!isPlainObject(preprocessor) || !PREPROCESSOR_TYPES.includes(preprocessor.type)) {
            problems.push(`${where} needs a "type": one of ${PREPROCESSOR_TYPES.join(', ')}`);
          } else if (
            'inputs' in preprocessor &&
            !(Array.isArray(preprocessor.inputs) && preprocessor.inputs.every(n => Number.isInteger(n) && n >= 1))
          ) {
            problems.push(`${where} "inputs" must be a list of capture group numbers; leave it out for every value`);
          }
        });
      }
    }
    return problems;
  }

  // The defaults that change anything, as copies. Values equal to the
  // built-in defaults ("active": true, no "resourceTypes", empty
  // lists, …) are left out, so they do not turn plain rules into objects.
  function normalizeRuleDefaults(defaults) {
    if (!isPlainObject(defaults) || findRuleDefaultsProblems(defaults).length > 0) return {};
    const result = {};
    if (defaults.active === false) result.active = false;
    if (typeof defaults.description === 'string' && defaults.description) result.description = defaults.description;
    if (Array.isArray(defaults.resourceTypes)) {
      // ping and beacon belong to the ping-blocking toggle, never to defaults.
      const types = defaults.resourceTypes
        .map(type => type.trim())
        .filter(type => !TOGGLE_ONLY_REQUEST_TYPES.includes(type.toLowerCase()));
      // A list of only toggle types limits nothing, so it means every type.
      if (types.length) result.resourceTypes = types;
    }
    if (Array.isArray(defaults.preprocessors) && defaults.preprocessors.length > 0) {
      result.preprocessors = defaults.preprocessors.map(preprocessor =>
        Array.isArray(preprocessor.inputs)
          ? { type: preprocessor.type, inputs: preprocessor.inputs.slice() }
          : { type: preprocessor.type }
      );
    }
    if (Array.isArray(defaults.exceptions) && defaults.exceptions.length > 0)
      result.exceptions = defaults.exceptions.slice();
    if (defaults.cleanHistory === false) result.cleanHistory = false;
    return result;
  }

  function copyValue(value) {
    return Array.isArray(value) ? JSON.parse(JSON.stringify(value)) : value;
  }

  // One rule with the defaults it does not set itself. A provider-level
  // "cleanHistory" beats the file default.
  function applyToRule(rule, defaults, providerSetsHistory) {
    let object;
    if (typeof rule === 'string') object = { matchPattern: rule };
    else if (isPlainObject(rule) && typeof rule.matchPattern === 'string') object = { ...rule };
    else return rule;
    let changed = false;
    Object.keys(defaults).forEach(key => {
      if (key === 'cleanHistory' && providerSetsHistory) return;
      if (Object.prototype.hasOwnProperty.call(object, key)) return;
      object[key] = copyValue(defaults[key]);
      changed = true;
    });
    return changed ? object : rule;
  }

  // A blocking provider blocks every request it matches before any rule
  // is looked at, so the defaults that limit where rules run limit the
  // block too: they become its own "resourceTypes" (with its rules'
  // own types, so no rule loses one) and "exceptions" join its own.
  // `provider` is a copy whose rule lists already have the defaults.
  function applyToBlockingProvider(provider, defaults) {
    const hasOwnTypes = Array.isArray(provider.resourceTypes) && provider.resourceTypes.length > 0;
    if (Array.isArray(defaults.resourceTypes) && !hasOwnTypes) {
      const types = new Set(defaults.resourceTypes);
      RULE_DEFAULT_LISTS.forEach(list => {
        (Array.isArray(provider[list]) ? provider[list] : []).forEach(rule => {
          if (isPlainObject(rule) && Array.isArray(rule.resourceTypes))
            rule.resourceTypes.forEach(type => types.add(type));
        });
      });
      provider.resourceTypes = [...types];
    }
    if (Array.isArray(defaults.exceptions)) {
      const existing = Array.isArray(provider.exceptions) ? provider.exceptions : [];
      provider.exceptions = [...existing, ...defaults.exceptions.filter(exception => !existing.includes(exception))];
    }
  }

  // `providers` with `defaults` written into every rule of the rule lists.
  // Returns `providers` itself when the defaults change nothing.
  function applyRuleDefaults(providers, defaults) {
    const normalized = normalizeRuleDefaults(defaults);
    if (!isPlainObject(providers) || Object.keys(normalized).length === 0) return providers;
    const result = {};
    Object.entries(providers).forEach(([name, provider]) => {
      if (!isPlainObject(provider)) {
        result[name] = provider;
        return;
      }
      const providerSetsHistory = typeof provider.cleanHistory === 'boolean';
      const copy = { ...provider };
      RULE_DEFAULT_LISTS.forEach(list => {
        if (Array.isArray(copy[list]))
          copy[list] = copy[list].map(rule => applyToRule(rule, normalized, providerSetsHistory));
      });
      if (copy.block === true) applyToBlockingProvider(copy, normalized);
      result[name] = copy;
    });
    return result;
  }

  // A rules file ({ defaults?, providers, … }) with `defaults` (its own
  // "defaults" block when not given) written into its rules and the
  // block removed, so applying the file's own twice changes nothing.
  function applyRuleFileDefaults(rulesData, defaults) {
    if (!isPlainObject(rulesData)) return rulesData;
    const { defaults: fileDefaults, ...rest } = rulesData;
    const providers = applyRuleDefaults(rest.providers, defaults === undefined ? fileDefaults : defaults);
    if (!('defaults' in rulesData) && providers === rest.providers) return rulesData;
    return { ...rest, providers };
  }

  function normalizeRuleDefaultsMode(mode) {
    return RULE_DEFAULTS_MODES.includes(mode) ? mode : 'source';
  }

  // Whether a source ('builtIn', 'remote' or 'custom') gets the user's
  // defaults in place of its file's own.
  function usesUserRuleDefaults(mode, sourceKind) {
    const normalizedMode = normalizeRuleDefaultsMode(mode);
    return normalizedMode === 'unified' || (normalizedMode === 'final' && sourceKind !== 'custom');
  }

  // The defaults a source's rules get under `mode`.
  function pickRuleDefaults(mode, sourceKind, fileDefaults, userDefaults) {
    if (!usesUserRuleDefaults(mode, sourceKind)) return fileDefaults;
    return isPlainObject(userDefaults) ? userDefaults : {};
  }

  // Lists a merge can combine instead of picking one source's value.
  const COMBINABLE_KEYS = Object.freeze(['resourceTypes', 'exceptions', 'preprocessors']);
  // Lists a merge always combines: every source's exceptions are added to
  // the ones already there, so they never conflict.
  const ALWAYS_COMBINED_KEYS = Object.freeze(['exceptions']);

  // A value's identity for comparing sources. Leaving a key out means its
  // built-in behaviour (every request type, no exceptions, ...), and the
  // order of request types does not matter.
  function canonicalDefaultsValue(key, value) {
    if (value === undefined) return 'unset';
    if (key === 'resourceTypes' && Array.isArray(value)) return JSON.stringify([...value].sort());
    return JSON.stringify(value);
  }

  function combineDefaultsValues(key, values) {
    if (key === 'resourceTypes') {
      // A source that allows every type keeps every type allowed.
      return values.some(value => value === undefined) ? undefined : [...new Set(values.flat())];
    }
    const seen = new Set();
    const combined = [];
    values
      .filter(Array.isArray)
      .flat()
      .forEach(item => {
        const id = JSON.stringify(item);
        if (seen.has(id)) return;
        seen.add(id);
        combined.push(item);
      });
    return combined.length > 0 ? combined : undefined;
  }

  // Plans merging several "defaults" blocks ([{ name, defaults }]).
  // Keys the sources agree on go straight into `merged`, and so do the
  // exceptions of every source, added together (listed in `combined`).
  // Each other key they disagree on is a conflict with its distinct values
  // as `options` ({ value, sources, combined }); list keys also get a
  // combined option, which is the preselected `choice`, other keys the
  // first source's.
  function planRuleDefaultsMerge(entries) {
    const merged = {};
    const conflicts = [];
    const combined = [];
    RULE_DEFAULT_KEYS.forEach(key => {
      const groups = [];
      (Array.isArray(entries) ? entries : []).forEach(entry => {
        const value = normalizeRuleDefaults(entry && entry.defaults)[key];
        const id = canonicalDefaultsValue(key, value);
        let group = groups.find(candidate => candidate.id === id);
        if (!group) {
          group = { id, value, sources: [] };
          groups.push(group);
        }
        group.sources.push(entry && entry.name);
      });
      if (groups.length <= 1) {
        if (groups[0] && groups[0].value !== undefined) merged[key] = copyValue(groups[0].value);
        return;
      }
      if (ALWAYS_COMBINED_KEYS.includes(key)) {
        const value = combineDefaultsValues(
          key,
          groups.map(group => group.value)
        );
        if (value !== undefined) merged[key] = copyValue(value);
        combined.push({ key, count: Array.isArray(value) ? value.length : 0 });
        return;
      }
      const options = groups.map(group => ({ value: group.value, sources: group.sources, combined: false }));
      let choice = 0;
      if (COMBINABLE_KEYS.includes(key)) {
        const combinedValue = combineDefaultsValues(
          key,
          groups.map(group => group.value)
        );
        const combinedId = canonicalDefaultsValue(key, combinedValue);
        let index = options.findIndex(option => canonicalDefaultsValue(key, option.value) === combinedId);
        if (index === -1) {
          options.unshift({ value: combinedValue, sources: [], combined: true });
          index = 0;
        } else {
          options[index].combined = true;
        }
        choice = index;
      }
      conflicts.push({ key, options, choice });
    });
    return { merged, conflicts, combined };
  }

  // The merged block, taking for each conflict the option index in
  // `choices[key]` (or its preselected choice).
  function resolveRuleDefaultsMerge(plan, choices = {}) {
    const values = { ...(plan && plan.merged) };
    (plan && Array.isArray(plan.conflicts) ? plan.conflicts : []).forEach(conflict => {
      const index = Number.isInteger(choices[conflict.key]) ? choices[conflict.key] : conflict.choice;
      const option = conflict.options[index] || conflict.options[conflict.choice];
      if (option && option.value !== undefined) values[conflict.key] = copyValue(option.value);
    });
    const result = {};
    RULE_DEFAULT_KEYS.forEach(key => {
      if (values[key] !== undefined) result[key] = values[key];
    });
    return normalizeRuleDefaults(result);
  }

  root.LinkumoriRuleDefaults = Object.freeze({
    PREPROCESSOR_TYPES,
    MAX_PREPROCESSORS,
    RULE_DEFAULTS_MODES,
    RULE_DEFAULT_KEYS,
    RULE_DEFAULT_LISTS,
    TOGGLE_ONLY_REQUEST_TYPES,
    applyRuleDefaults,
    applyRuleFileDefaults,
    findRuleDefaultsProblems,
    normalizeRuleDefaults,
    normalizeRuleDefaultsMode,
    pickRuleDefaults,
    planRuleDefaultsMerge,
    resolveRuleDefaultsMerge,
    usesUserRuleDefaults
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
