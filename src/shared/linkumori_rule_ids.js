/*
 * Linkumori — src/shared/linkumori_rule_ids.js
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
 * Every rule has an id: its own "id", or one generated from its list and
 * text ("utm_source" in rules → "field-utm-source"). The rule on/off
 * controls, show-rule and the custom rules editor all use these ids, so
 * the engine, storage, the editor and the CLI must generate the same ones.
 * See docs/filter-syntax.md §9.
 *
 * Loaded as a classic script (background, custom rules page) and imported
 * by linkumori.js; all read globalThis.LinkumoriRuleIds.
 */
(function (root) {
  'use strict';

  const RULE_ID_SECTIONS = Object.freeze([
    'exceptions',
    'rules',
    'referral',
    'rawRules',
    'redirections',
    'paramRedirects'
  ]);
  const SECTION_PREFIXES = Object.freeze({
    rules: 'field',
    referral: 'referral',
    rawRules: 'raw',
    redirections: 'redirect',
    paramRedirects: 'param-redirect',
    exceptions: 'exception'
  });

  function hashRuleText(value) {
    let hash = 2166136261;
    const text = String(value || '');
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function slugifyRuleText(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-+/g, '-');
  }

  function baseRuleId(section, matchPattern) {
    const prefix = SECTION_PREFIXES[section] || 'field';
    const slug = slugifyRuleText(matchPattern).slice(0, 32);
    return `${prefix}-${slug || hashRuleText(matchPattern)}`;
  }

  function getRuleText(rule) {
    if (typeof rule === 'string') return rule;
    if (rule && typeof rule === 'object' && !Array.isArray(rule) && typeof rule.matchPattern === 'string')
      return rule.matchPattern;
    return '';
  }

  function getExplicitRuleId(rule) {
    return rule && typeof rule === 'object' && !Array.isArray(rule) && typeof rule.id === 'string' && rule.id
      ? rule.id
      : null;
  }

  function getListValues(provider, section) {
    const value = provider ? provider[section] : undefined;
    return Array.isArray(value) ? value : [];
  }

  function assignProviderRuleIds(provider) {
    const reserved = new Set();
    const groups = new Map();
    RULE_ID_SECTIONS.forEach(section => {
      getListValues(provider, section).forEach(rule => {
        const explicitId = getExplicitRuleId(rule);
        if (explicitId) reserved.add(explicitId);
        if (rule && typeof rule === 'object' && Array.isArray(rule.aliases)) {
          rule.aliases.forEach(alias => {
            if (typeof alias === 'string') reserved.add(alias);
          });
        }
        const text = getRuleText(rule);
        if (explicitId || !text) return;
        const base = baseRuleId(section, text);
        if (!groups.has(base)) groups.set(base, new Set());
        groups.get(base).add(`${section}\u0000${text}`);
      });
    });
    const result = {};
    RULE_ID_SECTIONS.forEach(section => {
      result[section] = getListValues(provider, section).map(rule => {
        const explicitId = getExplicitRuleId(rule);
        if (explicitId) return { id: explicitId, generated: false };
        const text = getRuleText(rule);
        if (!text) return null;
        const base = baseRuleId(section, text);
        const shared = groups.get(base).size > 1 || reserved.has(base);
        return { id: shared ? `${base}-${hashRuleText(text)}` : base, generated: true };
      });
    });
    return result;
  }

  const TEXT_COLLISION_SECTIONS = Object.freeze(['rules', 'rawRules', 'referral', 'paramRedirects']);

  function isKeyedByText(section, text, isRemoveParamText) {
    if (section === 'rawRules') return !text.trim().startsWith('@@');
    if (section === 'rules' || section === 'referral') return !isRemoveParamText(text);
    return false;
  }

  function describeEntry(section, index, rule) {
    const explicitId = getExplicitRuleId(rule);
    return `${section}[${index}]${explicitId ? ` (id "${explicitId}")` : ''}`;
  }

  function findRuleCollisions(provider, isRemoveParamText, options = {}) {
    const problems = [];
    const error = (message, extra = {}) => problems.push({ severity: 'error', message, ...extra });
    const warning = message => problems.push({ severity: 'warning', message });
    const sameEntry = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    const replaced = new Set();
    TEXT_COLLISION_SECTIONS.forEach(section => {
      const entries = getListValues(provider, section);
      const groups = new Map();
      entries.forEach((rule, index) => {
        const text = getRuleText(rule);
        if (!text || !isKeyedByText(section, text, isRemoveParamText)) return;
        const referral = rule && typeof rule === 'object' && rule.referral === true;
        const key = `${referral}\u0000${text}`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(index);
      });
      groups.forEach(indexes => {
        if (indexes.length < 2) return;
        const first = indexes[0];
        indexes.slice(1).forEach(index => {
          if (sameEntry(entries[first], entries[index])) return;
          const text = getRuleText(entries[index]);
          replaced.add(`${section}\u0000${text}`);
          error(
            `${describeEntry(section, first, entries[first])} and ${describeEntry(section, index, entries[index])} ` +
              `both match "${text}"; only one of them takes effect — merge them into one entry`,
            { section, text }
          );
        });
      });
    });

    if (options.ids === false) return problems;

    const assigned = assignProviderRuleIds(provider);
    const owners = new Map();
    const addOwner = (name, owner) => {
      if (!owners.has(name)) owners.set(name, []);
      owners.get(name).push(owner);
    };
    RULE_ID_SECTIONS.forEach(section => {
      getListValues(provider, section).forEach((rule, index) => {
        const entry = assigned[section][index];
        if (!entry) return;
        const where = describeEntry(section, index, rule);
        addOwner(entry.id, { where, section, rule, generated: entry.generated });
        if (rule && typeof rule === 'object' && Array.isArray(rule.aliases)) {
          rule.aliases.forEach(alias => {
            if (typeof alias === 'string' && alias !== entry.id) {
              addOwner(alias, { where: `${where} alias`, section, rule, generated: false });
            }
          });
        }
      });
    });
    owners.forEach((list, name) => {
      if (list.length < 2 || !list.some(owner => owner.generated)) return;
      if (list.every(owner => owner.generated)) {
        const { section, rule } = list[0];
        const text = getRuleText(rule);
        if (list.every(owner => sameEntry(owner.rule, rule))) return;
        if (replaced.has(`${section}\u0000${text}`)) return;
        warning(
          `${list.map(owner => owner.where).join(', ')} share the generated id "${name}", ` +
            'so turning one off turns off all of them — give each its own "id"'
        );
        return;
      }
      error(`rule id "${name}" belongs to ${list.map(owner => owner.where).join(' and ')}`);
    });

    RULE_ID_SECTIONS.forEach(section => {
      getListValues(provider, section).forEach((rule, index) => {
        const entry = assigned[section][index];
        if (!entry || !entry.generated) return;
        const base = baseRuleId(section, getRuleText(rule));
        const holders = (owners.get(base) || []).filter(owner => !owner.generated);
        if (entry.id === base || holders.length === 0) return;
        warning(
          `${holders[0].where} uses "${base}", the id ${describeEntry(section, index, rule)} ` +
            `"${getRuleText(rule)}" would get, so that rule's id is "${entry.id}" instead and an on/off ` +
            `setting saved under "${base}" now applies to ${holders[0].where} — pick a different id`
        );
      });
    });
    return problems;
  }

  const isReferralFlagged = rule =>
    !!rule && typeof rule === 'object' && !Array.isArray(rule) && rule.referral === true;

  function findRuleOrderWarnings(provider, isRemoveParamText) {
    return findReferralTextCollisions(provider, isRemoveParamText);
  }

  const CLN_FORMAT_VERSION = root.LinkumoriCLN.VERSION;

  function findClnVersionProblem(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.prototype.hasOwnProperty.call(data, 'cln'))
      return null;
    if (data.cln === CLN_FORMAT_VERSION) return null;
    return `"cln" is ${JSON.stringify(data.cln)}, but this version of Linkumori only reads CLN "${CLN_FORMAT_VERSION}"`;
  }

  function isValidRedirectTarget(value) {
    if (typeof value !== 'string' || !value.trim()) return false;
    let parsed;
    try {
      parsed = new URL(value.trim());
    } catch (_) {
      return false;
    }
    return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && !!parsed.hostname;
  }

  const REMOVEPARAM_NAME_ESCAPES = '~|/,\\';
  function findRemoveParamEscapeProblem(value) {
    let text = String(value || '').trim();
    if (text.startsWith('~')) text = text.slice(1).trim();
    if (!text.startsWith('\\') && /^\/(?:\\.|[^/])+\/[a-z]*$/i.test(text)) return null;
    for (let i = 0; i < text.length; i++) {
      if (text.charAt(i) !== '\\') continue;
      const next = text.charAt(i + 1);
      if (!next || !REMOVEPARAM_NAME_ESCAPES.includes(next)) {
        return `has "\\${next}" in its $removeparam value; only \\~, \\|, \\/, \\, and \\\\ are escapes (write a backslash as \\\\)`;
      }
      i++;
    }
    return null;
  }

  const RULE_FILE_CAPABILITIES = Object.freeze(['strip', 'rewrite', 'except', 'redirect', 'block']);
  function deriveRuleFileCapabilities(data) {
    const found = new Set();
    const providers =
      data && typeof data === 'object' && data.providers && typeof data.providers === 'object' ? data.providers : {};
    Object.values(providers).forEach(provider => {
      if (!provider || typeof provider !== 'object' || Array.isArray(provider)) return;
      ['rules', 'rawRules', 'referral'].forEach(section => {
        getListValues(provider, section).forEach(rule => {
          const text = getRuleText(rule).trim();
          if (!text) return;
          if (text.startsWith('@@')) found.add('except');
          else found.add('strip');
        });
      });
      RULE_ID_SECTIONS.forEach(section => {
        getListValues(provider, section).forEach(rule => {
          if (rule && typeof rule === 'object' && typeof rule.replacePattern === 'string') found.add('rewrite');
        });
      });
      if (getListValues(provider, 'exceptions').length > 0) found.add('except');
      if (
        getListValues(provider, 'redirections').length > 0 ||
        getListValues(provider, 'paramRedirects').length > 0 ||
        provider.redirectTab === true
      )
        found.add('redirect');
      if (provider.block === true) found.add('block');
    });
    return RULE_FILE_CAPABILITIES.filter(capability => found.has(capability));
  }

  function restrictRuleFileCapabilities(data, acceptedCapabilities) {
    const accepted = new Set(Array.isArray(acceptedCapabilities) ? acceptedCapabilities : []);
    if (accepted.has('redirect') && accepted.has('block')) return data;
    if (!data || typeof data !== 'object' || !data.providers || typeof data.providers !== 'object') return data;
    const providers = {};
    Object.entries(data.providers).forEach(([name, provider]) => {
      if (!provider || typeof provider !== 'object' || Array.isArray(provider)) {
        providers[name] = provider;
        return;
      }
      const copy = { ...provider };
      if (!accepted.has('redirect')) {
        delete copy.redirections;
        delete copy.paramRedirects;
        delete copy.redirectTab;
        if (Array.isArray(copy.rawRules)) {
          copy.rawRules = copy.rawRules.map(rule => {
            if (typeof rule === 'string') return { matchPattern: rule, _linkumoriNoRedirect: true };
            return rule && typeof rule === 'object' && !Array.isArray(rule)
              ? { ...rule, _linkumoriNoRedirect: true }
              : rule;
          });
        }
      }
      if (!accepted.has('block')) delete copy.block;
      providers[name] = copy;
    });
    return { ...data, providers };
  }

  function findReferralTextCollisions(provider, isRemoveParamText) {
    const problems = [];
    const warning = (message, text, kind) => problems.push({ severity: 'warning', message, text, kind });

    const plain = new Map(),
      flagged = new Map();
    getListValues(provider, 'rules').forEach((rule, index) => {
      const text = getRuleText(rule);
      if (!text || !isKeyedByText('rules', text, isRemoveParamText)) return;
      const firsts = isReferralFlagged(rule) ? flagged : plain;
      if (!firsts.has(text)) firsts.set(text, index);
    });
    const replacesPlain = (where, text) => {
      const at = `rules[${plain.get(text)}]`;
      return (
        `${where}, so it replaces ${at} while referral-marketing rules run, and ${at} runs alone when ` +
        'referral marketing is allowed; keep one of them'
      );
    };
    flagged.forEach((index, text) => {
      if (!plain.has(text)) return;
      warning(
        replacesPlain(
          `rules[${index}] "${text}" has "referral": true and is also in rules[${plain.get(text)}] without it`,
          text
        ),
        text,
        'flagged-rules'
      );
    });
    const seen = new Set();
    getListValues(provider, 'referral').forEach((rule, index) => {
      const text = getRuleText(rule);
      if (!text || seen.has(text) || !isKeyedByText('referral', text, isRemoveParamText)) return;
      seen.add(text);
      if (plain.has(text)) {
        warning(
          replacesPlain(`referral[${index}] "${text}" is also in rules[${plain.get(text)}]`, text),
          text,
          'referral-rules'
        );
      }
      if (flagged.has(text)) {
        warning(
          `referral[${index}] "${text}" is also in rules[${flagged.get(text)}] with "referral": true, ` +
            `so only referral[${index}] takes effect; keep one of them`,
          text,
          'referral-flagged'
        );
      }
    });
    return problems;
  }

  root.LinkumoriRuleIds = Object.freeze({
    CLN_FORMAT_VERSION,
    RULE_FILE_CAPABILITIES,
    RULE_ID_SECTIONS,
    deriveRuleFileCapabilities,
    findClnVersionProblem,
    findRemoveParamEscapeProblem,
    isValidRedirectTarget,
    restrictRuleFileCapabilities,
    assignProviderRuleIds,
    baseRuleId,
    findReferralTextCollisions,
    findRuleCollisions,
    findRuleOrderWarnings,
    getRuleText,
    hashRuleText
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
