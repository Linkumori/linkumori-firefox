/*
 * Linkumori — src/background/linkumori_provider.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * Linkumori provider matching, defined by docs/filter-syntax.md.
 */
(function (root) {
  'use strict';

  function asList(value) {
    return Array.isArray(value) ? value : value == null ? [] : [value];
  }
  function requestType(request) {
    const type = String(request?.type || 'main_frame');
    return type === 'main_frame' || type === 'history' ? 'document' : type === 'sub_frame' ? 'subdocument' : type;
  }
  function withGeneratedIds(data) {
    if (!root.LinkumoriRuleIds) return data;
    const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(data);
    const output = { ...data };
    for (const section of root.LinkumoriRuleIds.RULE_ID_SECTIONS) {
      const entries = asList(data[section]);
      if (!entries.length) continue;
      output[section] = entries.map((entry, index) => {
        const id = assigned[section]?.[index]?.id;
        if (typeof entry === 'string') return { matchPattern: entry, ...(id ? { id } : {}) };
        return entry && typeof entry === 'object' ? { ...entry, ...(entry.id || !id ? {} : { id }) } : entry;
      });
    }
    return output;
  }

  class Provider {
    constructor(name, data = {}, options = {}) {
      this.name = String(name || 'provider');
      this.data = withGeneratedIds(data && typeof data === 'object' ? data : {});
      this.active = this.data.active !== false;
      this.block = this.data.block === true;
      this.redirectTab = this.data.redirectTab === true;
      this.cleanHistory = this.data.cleanHistory !== false;
      this.methods = asList(this.data.methods).map(value => String(value).toUpperCase());
      this.resourceTypes = asList(this.data.resourceTypes || options.resourceTypes).map(value =>
        String(value).toLowerCase()
      );
      this.patterns = asList(this.data.domainPatterns).map(String);
      // domainPatterns win over a stale regexPattern left in the same provider.
      this.regexPattern =
        !this.patterns.length && typeof this.data.regexPattern === 'string' ? this.data.regexPattern : '';
      this.compiledRegexPattern = this.regexPattern ? safeRegExp(this.regexPattern, 'i') : null;
      this.exceptionRules = asList(this.data.exceptions).map(item =>
        typeof item === 'string' ? { matchPattern: item } : item || {}
      );
      this.exceptionsByHost = new Map();
      this.unindexedExceptions = [];
      for (const rule of this.exceptionRules) {
        const text = String(rule.matchPattern || '');
        const pattern = text.startsWith('|') ? root.LinkumoriUrlPatterns.compile(text) : null;
        const entry = { rule, text, pattern };
        if (!pattern?.hostKey) this.unindexedExceptions.push(entry);
        else {
          if (!this.exceptionsByHost.has(pattern.hostKey)) this.exceptionsByHost.set(pattern.hostKey, []);
          this.exceptionsByHost.get(pattern.hostKey).push(entry);
        }
      }
    }

    getName() {
      return this.name;
    }
    getMethods() {
      return this.methods.slice();
    }
    getResourceTypes() {
      return this.resourceTypes.slice();
    }
    getLookupTokens() {
      // A provider is looked up by host only when every pattern names one;
      // otherwise ("*", a regex, a missing hostHints) it is tried for all URLs.
      const patterns = this.regexPattern ? asList(this.data.hostHints) : this.patterns;
      const keys = patterns.map(pattern => root.LinkumoriUrlPatterns.hostKey(pattern));
      return keys.length && keys.every(Boolean) ? [...new Set(keys)] : [];
    }
    matchMethod(method) {
      return !this.methods.length || this.methods.includes(String(method || 'GET').toUpperCase());
    }
    matchResourceType(type) {
      return !this.resourceTypes.length || this.resourceTypes.includes(String(type || '').toLowerCase());
    }
    matchURL(url) {
      if (!this.active) return false;
      try {
        const parsed = new URL(url);
        if (!parsed.hostname) return false;
      } catch (_) {
        return false;
      }
      if (this.regexPattern) return !!this.compiledRegexPattern && this.compiledRegexPattern.test(url);
      if (!this.patterns.length) return false;
      return this.patterns.some(pattern => root.LinkumoriUrlPatterns.matches(pattern, url));
    }
    matchRequestURL(request) {
      if (!this.matchURL(request?.url || '')) return false;
      if (!this.matchMethod(request?.method)) return false;
      const type = requestType(request);
      return this.matchResourceType(type) || this.matchResourceType(request?.type);
    }
    isExcepted(url, request = {}) {
      if (!this.exceptionRules.length) return false;
      const matchesEntry = ({ rule, text, pattern }) => {
        if (!text) return false;
        // Most provider exceptions name another site. Match their URL
        // before evaluating request types, activation ids and exceptions.
        let matches;
        if (pattern) matches = pattern.match(url);
        else if (root.LinkumoriProviderCleaner?.urlExceptionMatches)
          matches = root.LinkumoriProviderCleaner.urlExceptionMatches(text, url);
        else if (text.startsWith('|') || text === '*') matches = root.LinkumoriUrlPatterns.matches(text, url);
        else {
          const literal = root.LinkumoriRemoveParam?.parseLinkumoriRegexLiteral(text, 'i');
          matches = literal ? literal.test(url) : testRegex(text, url);
        }
        if (!matches) return false;
        const applies = root.LinkumoriProviderCleaner?.ruleApplies
          ? root.LinkumoriProviderCleaner.ruleApplies(rule, this.name, request, url, rule._linkumoriActivationIds || [])
          : rule.active !== false;
        return applies;
      };
      if (this.unindexedExceptions.some(matchesEntry)) return true;
      // A hostname bucket only narrows candidates; full scheme/path matching
      // and live rule eligibility still run for every selected exception.
      if (typeof url === 'string')
        for (const key of root.LinkumoriUrlPatterns.hostKeys(url))
          if (this.exceptionsByHost.get(key)?.some(matchesEntry)) return true;
      return false;
    }
    getAppliedPatternForUrl(url) {
      if (this.regexPattern && this.compiledRegexPattern?.test(url)) return this.regexPattern;
      return this.patterns.find(pattern => root.LinkumoriUrlPatterns.matches(pattern, url)) || '';
    }
    describeRunOrder() {
      const stages = ['rawRules', 'rules', 'referral'];
      return stages.flatMap((section, rank) =>
        asList(this.data[section]).map((entry, index) => {
          const rule = typeof entry === 'string' ? { matchPattern: entry } : entry || {};
          return {
            section,
            rank,
            index,
            id: rule.id || '',
            matchPattern: rule.matchPattern || '',
            order: Number.isFinite(rule.order) ? rule.order : null,
            active: rule.active !== false
          };
        })
      );
    }
  }

  function safeRegExp(source, flags = '') {
    try {
      return new RegExp(source, flags);
    } catch (_) {
      return null;
    }
  }
  function testRegex(source, value) {
    const regex = safeRegExp(source, 'i');
    return !!regex && regex.test(value);
  }
  root.Provider = Provider;
  root.LinkumoriProvider = Object.freeze({ Provider, asList, requestType, safeRegExp, testRegex, withGeneratedIds });
})(typeof globalThis !== 'undefined' ? globalThis : this);
