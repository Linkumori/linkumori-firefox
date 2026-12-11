/*
 * Linkumori — src/shared/linkumori_rule_sets.js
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
 * An optional authoring feature of rule source files, expanded by the
 * CLI (linkumori.js) when it reads a rules file. The files it
 * builds (data/linkumori-rules.json and the LZ4 bundle) are plain
 * CLN 1.0, so the extension never sees a rule set.
 *
 * A top-level "ruleSets" object names lists of entries. In a provider's
 * rule lists, an entry { "include": "<name>" } stands for that set's
 * entries, in place and in order:
 *
 *   ruleSets:
 *     affiliate-exceptions:
 *       - id: field-mailinglist-removeparam-utm-i
 *         matchPattern: "@@mailinglist$removeparam=/^utm_.*$/i"
 *   providers:
 *     shop:
 *       domainPatterns: ["||shop.example^"]
 *       rules:
 *         - utm_source
 *         - include: affiliate-exceptions
 *
 * Expanding gives exactly the file with the entries written out: each
 * include gets its own copy of the entries, and a file with no
 * "ruleSets" and no include entries is returned as is. A set cannot
 * include another set. See docs/filter-syntax.md "ruleSets".
 *
 * Loaded by linkumori.js; reads and writes
 * globalThis.LinkumoriRuleSets.
 */
(function (root) {
  'use strict';

  const CLN = root.LinkumoriCLN;
  const RULE_SET_SECTIONS = CLN.RULE_LISTS;
  const RULE_SET_NAME = /^[a-z0-9][a-z0-9_-]*$/;

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function isIncludeEntry(entry) {
    return isPlainObject(entry) && Object.prototype.hasOwnProperty.call(entry, 'include');
  }

  function cloneEntry(entry) {
    if (typeof structuredClone === 'function') return structuredClone(entry);
    return JSON.parse(JSON.stringify(entry));
  }

  function findRuleSetProblems(data) {
    const errors = [];
    const warnings = [];
    if (!isPlainObject(data)) return { errors, warnings };
    const hasSets = Object.prototype.hasOwnProperty.call(data, 'ruleSets');
    const sets = hasSets ? data.ruleSets : null;
    if (hasSets && !isPlainObject(sets)) {
      errors.push('"ruleSets" must be an object of named lists');
    }
    const known = new Set();
    if (isPlainObject(sets)) {
      for (const [name, entries] of Object.entries(sets)) {
        if (!RULE_SET_NAME.test(name)) {
          errors.push(
            `ruleSets.${name}: a set name uses lowercase letters, digits, "-" and "_", and starts with a letter or digit`
          );
          continue;
        }
        if (!Array.isArray(entries) || entries.length === 0) {
          errors.push(`ruleSets.${name}: must be a non-empty list of entries`);
          continue;
        }
        entries.forEach((entry, index) => {
          if (isIncludeEntry(entry)) {
            errors.push(`ruleSets.${name}[${index}]: a rule set cannot include another set`);
          }
        });
        known.add(name);
      }
    }
    const used = new Set();
    const providers = isPlainObject(data.providers) ? data.providers : {};
    for (const [providerName, provider] of Object.entries(providers)) {
      if (!isPlainObject(provider)) continue;
      for (const section of RULE_SET_SECTIONS) {
        const list = provider[section];
        if (!Array.isArray(list)) continue;
        list.forEach((entry, index) => {
          if (!isIncludeEntry(entry)) return;
          const label = `providers.${providerName}.${section}[${index}]`;
          const keys = Object.keys(entry);
          if (keys.length !== 1) {
            errors.push(`${label}: an include entry has only the "include" key`);
          }
          const name = entry.include;
          if (typeof name !== 'string' || !name) {
            errors.push(`${label}: "include" must name a rule set`);
            return;
          }
          if (!hasSets) {
            errors.push(`${label}: includes "${name}", but the file has no "ruleSets"`);
            return;
          }
          if (!known.has(name)) {
            if (!isPlainObject(sets) || !Object.prototype.hasOwnProperty.call(sets, name)) {
              errors.push(`${label}: no rule set named "${name}"`);
            }
            return;
          }
          used.add(name);
        });
      }
    }
    for (const name of known) {
      if (!used.has(name)) warnings.push(`ruleSets.${name}: not included by any provider`);
    }
    return { errors, warnings };
  }

  function fileUsesRuleSets(data) {
    if (!isPlainObject(data)) return false;
    if (Object.prototype.hasOwnProperty.call(data, 'ruleSets')) return true;
    const providers = isPlainObject(data.providers) ? data.providers : {};
    for (const provider of Object.values(providers)) {
      if (!isPlainObject(provider)) continue;
      for (const section of RULE_SET_SECTIONS) {
        const list = provider[section];
        if (Array.isArray(list) && list.some(isIncludeEntry)) return true;
      }
    }
    return false;
  }

  function expandRuleSets(data) {
    if (!fileUsesRuleSets(data)) return data;
    const { errors } = findRuleSetProblems(data);
    if (errors.length > 0) {
      throw new Error(`Invalid rule sets:\n${errors.map(e => `  - ${e}`).join('\n')}`);
    }
    const sets = isPlainObject(data.ruleSets) ? data.ruleSets : {};
    const out = {};
    for (const [key, value] of Object.entries(data)) {
      if (key === 'ruleSets') continue;
      out[key] = value;
    }
    const providers = {};
    for (const [providerName, provider] of Object.entries(data.providers || {})) {
      if (!isPlainObject(provider)) {
        providers[providerName] = provider;
        continue;
      }
      const copy = { ...provider };
      for (const section of RULE_SET_SECTIONS) {
        const list = copy[section];
        if (!Array.isArray(list) || !list.some(isIncludeEntry)) continue;
        const expanded = [];
        for (const entry of list) {
          if (isIncludeEntry(entry)) {
            for (const setEntry of sets[entry.include]) expanded.push(cloneEntry(setEntry));
          } else {
            expanded.push(entry);
          }
        }
        copy[section] = expanded;
      }
      providers[providerName] = copy;
    }
    out.providers = providers;
    return out;
  }

  root.LinkumoriRuleSets = Object.freeze({
    RULE_SET_SECTIONS,
    isIncludeEntry,
    fileUsesRuleSets,
    findRuleSetProblems,
    expandRuleSets
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
