/*
 * Linkumori — src/shared/linkumori_removeparam.js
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
 * Linkumori CLN 1.0 filter text helpers. The grammar follows docs/filter-syntax.md.
 */
(function (root) {
  'use strict';
  const VALUE = new Set(['removeparam', 'rawrule', 'domain', 'to', 'method', 'clean-history']);
  const FLAGS = new Set([
    'removeparam',
    'match-case',
    'first-party',
    'third-party',
    'strict-first-party',
    'strict-third-party',
    'document',
    'subdocument',
    'script',
    'stylesheet',
    'image',
    'imageset',
    'media',
    'font',
    'object',
    'xmlhttprequest',
    'websocket',
    'ping',
    'other'
  ]);
  const NEGATABLE = new Set([
    'domain',
    'to',
    'method',
    'document',
    'subdocument',
    'script',
    'stylesheet',
    'image',
    'imageset',
    'media',
    'font',
    'object',
    'xmlhttprequest',
    'websocket',
    'ping',
    'other'
  ]);

  function scan(text, separator) {
    const out = [];
    let value = '',
      escaped = false,
      inRegex = false,
      inClass = false;
    for (const ch of String(text || '')) {
      if (escaped) {
        value += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        value += ch;
        escaped = true;
        continue;
      }
      if (inRegex) {
        value += ch;
        if (ch === '[') inClass = true;
        else if (ch === ']') inClass = false;
        else if (ch === '/' && !inClass) inRegex = false;
        continue;
      }
      if (ch === '/') {
        value += ch;
        inRegex = true;
        continue;
      }
      if (ch === separator) {
        if (value.trim()) out.push(value.trim());
        value = '';
        continue;
      }
      value += ch;
    }
    if (value.trim()) out.push(value.trim());
    return out;
  }

  function findLinkumoriModifierStart(text) {
    const source = String(text || '');
    const offset = source.startsWith('@@') ? 2 : 0;
    const value = source.slice(offset);
    if (value.startsWith('/')) {
      let escaped = false,
        inClass = false;
      for (let i = 1; i < value.length; i++) {
        const ch = value[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (inClass) {
          if (ch === ']') inClass = false;
          continue;
        }
        if (ch === '[') {
          inClass = true;
          continue;
        }
        if (ch === '/') {
          const found = value.indexOf('$', i + 1);
          return found < 0 ? -1 : offset + found;
        }
      }
      return -1;
    }
    let escaped = false,
      inClass = false;
    for (let i = 0; i < value.length; i++) {
      const ch = value[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (inClass) {
        if (ch === ']') inClass = false;
        continue;
      }
      if (ch === '[') {
        inClass = true;
        continue;
      }
      if (ch === '$') return offset + i;
    }
    return -1;
  }

  function getRemoveParamOptions(text) {
    const rawRule = splitScopedRawRule(text);
    if (rawRule) return [...rawRule.options, `rawrule=${rawRule.regex}`];
    const start = findLinkumoriModifierStart(text);
    return start < 0 ? [] : scan(String(text).slice(start + 1), ',');
  }

  function splitScopedRawRule(text) {
    const start = findLinkumoriModifierStart(text);
    if (start < 0) return null;
    const source = String(text);
    const suffix = source.slice(start + 1);
    const marker = suffix.toLowerCase().lastIndexOf(',rawrule=');
    let options = [],
      regex = '';
    if (marker >= 0) {
      options = scan(suffix.slice(0, marker), ',');
      regex = suffix.slice(marker + ',rawrule='.length);
    } else {
      const match = suffix.match(/^rawrule(?:=([\s\S]*))?$/i);
      if (!match) return null;
      regex = match[1] || '';
    }
    const before = source.slice(0, start);
    return { pattern: before, regex, options, exception: before.startsWith('@@') };
  }

  function rawRuleOptionProblem(options, exception) {
    const values = Array.isArray(options) ? options : [];
    if (exception !== true && exception !== false) return 'invalid raw-rule exception';
    const valueNames = new Set(['domain', 'to', 'method', 'clean-history']);
    const flagNames = new Set([
      'match-case',
      'first-party',
      'third-party',
      'strict-first-party',
      'strict-third-party',
      'document',
      'subdocument',
      'script',
      'stylesheet',
      'image',
      'imageset',
      'media',
      'font',
      'object',
      'xmlhttprequest',
      'websocket',
      'ping',
      'other'
    ]);
    for (const option of values) {
      const lower = String(option).toLowerCase();
      const equal = lower.indexOf('=');
      const name = equal < 0 ? lower : lower.slice(0, equal);
      if (valueNames.has(name)) {
        if (equal < 0 || !String(option).slice(equal + 1)) return `rawrule option ${name} needs a value`;
        continue;
      }
      const negated = name.startsWith('~') && flagNames.has(name.slice(1));
      if (equal < 0 && (flagNames.has(name) || negated)) continue;
      return `rawrule does not accept option ${name}`;
    }
    return null;
  }

  const CONTENT_TYPES = new Set([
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
  const METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE', 'CONNECT']);
  const PARTY = ['first-party', 'third-party', 'strict-first-party', 'strict-third-party'];

  function parseValue(value) {
    if (value === undefined || value === '') return { kind: 'all' };
    if (value[0] === '~') {
      const inner = parseValue(value.slice(1).trim());
      if (inner.kind === 'exact') return { kind: 'except', name: inner.name };
      if (inner.kind === 'all') throw new Error('Invalid $removeparam value');
      return { ...inner, negate: true };
    }
    // A leading backslash makes the value a plain name ("\~a", "\|a", "\/a/").
    if (value[0] === '\\') return { kind: 'exact', name: value.replace(/\\([~|/,\\])/g, '$1') };
    if (value[0] === '|') return { kind: 'prefix', name: value.slice(1).replace(/\\([~|/,\\])/g, '$1') };
    if (value[0] === '/') {
      const literal = value.match(/^\/((?:\\.|[^/])*)\/([a-z]*)$/i);
      if (!literal) throw new Error('Invalid $removeparam regular expression');
      return { kind: 'regex', regex: new RegExp(literal[1], literal[2].replace(/[gy]/g, '')) };
    }
    return { kind: 'exact', name: value.replace(/\\([~|/,\\])/g, '$1') };
  }

  // True when every modifier is one Linkumori supports (CLN 1.0 §Options);
  // a filter with any other option is not a filter.
  function modifiersSupported(modifiers) {
    const party = new Set();
    for (const token of modifiers) {
      const lower = token.toLowerCase();
      const equal = lower.indexOf('=');
      const name = equal < 0 ? lower : lower.slice(0, equal);
      const value = equal < 0 ? '' : token.slice(equal + 1).trim();
      if (name === 'match-case' && equal < 0) continue;
      if (PARTY.includes(name) && equal < 0) {
        party.add(name);
        continue;
      }
      if (name === 'domain' || name === 'to') {
        if (!value || !scan(value, '|').length) return false;
        continue;
      }
      if (name === 'method') {
        const methods = scan(value, '|');
        if (!methods.length || methods.some(method => !METHODS.has(method.replace(/^~/, '').toUpperCase())))
          return false;
        continue;
      }
      if (name === 'clean-history') {
        if (!/^(true|false|1|0|yes|no)$/i.test(value)) return false;
        continue;
      }
      if (equal < 0 && CONTENT_TYPES.has(name.replace(/^~/, ''))) continue;
      return false;
    }
    if (party.has('first-party') && party.has('third-party')) return false;
    if (party.has('strict-first-party') && (party.has('strict-third-party') || party.has('third-party'))) return false;
    if (party.has('strict-third-party') && party.has('first-party')) return false;
    return true;
  }

  function parseLinkumoriRemoveParamRule(text) {
    const source = String(text || '').trim();
    if (!source || source.startsWith('!') || source.startsWith('[')) return null;
    const exception = source.startsWith('@@');
    const body = exception ? source.slice(2) : source;
    const start = findLinkumoriModifierStart(body);
    if (start < 0) return null;
    const suffix = body.slice(start + 1).trim();
    if (!suffix) return null;
    let removeToken = null;
    const modifiers = [];
    for (const token of scan(suffix, ',')) {
      if (/^removeparam(?:=|$)/i.test(token)) {
        if (removeToken !== null) return null;
        removeToken = token;
      } else modifiers.push(token);
    }
    if (removeToken === null || !modifiersSupported(modifiers)) return null;
    const equal = removeToken.indexOf('=');
    const rawValue = equal < 0 ? undefined : removeToken.slice(equal + 1).trim();
    const pattern = body.slice(0, start).trim() || '*';
    return { exception, pattern, value: parseValue(rawValue), modifiers };
  }

  function parseLinkumoriRegexLiteral(value, defaultFlags = '') {
    const m = String(value || '').match(/^\/((?:\\.|[^/])*)\/([a-z]*)$/i);
    if (!m) return null;
    try {
      return new RegExp(m[1], m[2] || defaultFlags);
    } catch (_) {
      return null;
    }
  }
  function rawRuleOptionProblemForEntry(options, exception) {
    return rawRuleOptionProblem(options, exception);
  }
  function splitLinkumoriDelimitedValues(text) {
    return scan(text, '|');
  }

  const api = Object.freeze({
    REMOVEPARAM_VALUE_OPTIONS: VALUE,
    REMOVEPARAM_FLAG_OPTIONS: FLAGS,
    REMOVEPARAM_NEGATABLE_OPTIONS: NEGATABLE,
    REMOVEPARAM_TYPE_OPTIONS: new Set(['domain', 'to', 'method']),
    findLinkumoriModifierStart,
    getRemoveParamOptions,
    splitScopedRawRule,
    rawRuleOptionProblem: rawRuleOptionProblemForEntry,
    parseLinkumoriRemoveParamRule,
    parseLinkumoriRegexLiteral,
    splitLinkumoriDelimitedValues
  });
  root.LinkumoriRemoveParam = api;
  root.parseLinkumoriRemoveParamRule = parseLinkumoriRemoveParamRule;
  root.findLinkumoriModifierStart = findLinkumoriModifierStart;
  root.splitLinkumoriDelimitedValues = splitLinkumoriDelimitedValues;
})(typeof globalThis !== 'undefined' ? globalThis : this);
