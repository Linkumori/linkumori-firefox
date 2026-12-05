/*
 * Linkumori — src/background/linkumori_provider_cleaner.js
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
 * CLN 1.0 provider stages. The written contract is docs/filter-syntax.md.
 */
(function (root) {
  'use strict';
  const list = value => (Array.isArray(value) ? value : []);
  const asRule = entry =>
    typeof entry === 'string' ? { matchPattern: entry } : entry && typeof entry === 'object' ? entry : {};
  const textOf = entry => String(asRule(entry).matchPattern || '');
  const safeRegExp = (source, flags = 'i') => {
    try {
      return new RegExp(source, flags);
    } catch (_) {
      return null;
    }
  };
  const toWebType = type =>
    ({ main_frame: 'document', sub_frame: 'subdocument', history: 'document' })[type] || type || 'document';
  // A rule may chain at most this many preprocessors (CLN 1.0 §Rule objects).
  const MAX_PREPROCESSORS = root.LinkumoriCLN.MAX_PREPROCESSORS;
  // Raw C0 control characters and DEL: a capture or redirect target that
  // holds one is invalid (CLN 1.0 §Redirect targets).
  const hasControlCharacter = value => /[\u0000-\u001f\u007f]/.test(String(value));

  // Providers are snapshots: editing rules builds new Provider instances.
  // Cache only their static program; request eligibility and settings stay live.
  const programs = new WeakMap();
  const exceptionRegexes = new Map();
  const filterPatterns = new WeakMap();
  const EXCEPTION_REGEX_LIMIT = 4096;
  function patternForFilter(filter) {
    let cached = filterPatterns.get(filter);
    if (!cached || cached.source !== filter.pattern) {
      cached = { source: filter.pattern, compiled: root.LinkumoriUrlPatterns.compile(filter.pattern) };
      filterPatterns.set(filter, cached);
    }
    return cached.compiled;
  }
  function indexFilters(filters) {
    const byName = new Map(),
      fallback = [];
    for (const item of filters) {
      const value = item.filter.value;
      if (value.kind !== 'exact' || value.negate) {
        fallback.push(item);
        continue;
      }
      const name = value.name.toLowerCase();
      if (!byName.has(name)) byName.set(name, []);
      byName.get(name).push(item);
    }
    return { byName, fallback };
  }
  function filterCandidates(index, name) {
    const exact = index.byName.get(String(name).toLowerCase());
    if (!exact) return index.fallback;
    if (!index.fallback.length) return exact;
    return index.fallback.concat(exact).sort((a, b) => a.filterPosition - b.filterPosition);
  }
  function programFor(provider) {
    const data = provider.data || provider;
    const cached = programs.get(provider);
    if (cached?.data === data) return cached;
    const filters = root.LinkumoriRulePipeline.removeParamEntries(data)
      .map((item, filterPosition) => {
        const filter = parseFilter(item.text);
        return {
          ...item,
          filter,
          hostKey: filter ? root.LinkumoriUrlPatterns.hostKey(filter.pattern) : null,
          providerName: provider.name || '',
          filterPosition
        };
      })
      .filter(item => item.filter);
    const exceptions = filters.filter(item => item.filter.exception);
    const orderedWithReferral = root.LinkumoriRulePipeline.entries(data, true);
    const orderedWithoutReferral = root.LinkumoriRulePipeline.entries(data, false);
    const program = {
      data,
      filters,
      exceptions,
      exceptionIndex: indexFilters(exceptions),
      removalIndex: indexFilters(filters.filter(item => !item.filter.exception)),
      orderedWithReferral,
      orderedWithoutReferral,
      paramsOnly: !orderedWithReferral.some(step => step.stage === 0)
    };
    programs.set(provider, program);
    return program;
  }

  function decode(value, plusAsSpace = false) {
    const source = plusAsSpace ? String(value).replace(/\+/g, ' ') : String(value);
    try {
      return decodeURIComponent(source);
    } catch (_) {
      return source;
    }
  }
  // The query and fragment of a URL as parameters. Query entries keep their
  // raw spelling until changed; fragment parameters are raw text split on
  // "&", with repeated name/value pairs kept once (CLN 1.0 §Parameters).
  class ParamStore {
    constructor(url) {
      const parsed = new URL(url);
      const rawQuery = parsed.search.startsWith('?') ? parsed.search.slice(1) : '';
      const rawEntries = rawQuery ? rawQuery.split('&').filter(entry => entry !== '') : [];
      const decoded = Array.from(new URLSearchParams(rawQuery));
      this.query = decoded.map(([name, value], index) => ({ name, value, raw: rawEntries[index] }));
      this.fragment = new Map();
      const hash = parsed.hash.slice(1);
      for (const part of hash ? hash.split('&') : []) {
        if (!part) continue;
        const equals = part.indexOf('=');
        const key = equals < 0 ? part : part.slice(0, equals);
        if (!key) continue;
        this.addFragment(key, equals < 0 ? null : part.slice(equals + 1));
      }
      parsed.search = '';
      parsed.hash = '';
      this.base = parsed.href;
      this.queryDirty = false;
    }
    addFragment(key, value) {
      if (!this.fragment.has(key)) this.fragment.set(key, []);
      const values = this.fragment.get(key);
      if (!values.includes(value)) values.push(value);
    }
    queryKeys() {
      return [...new Set(this.query.map(entry => entry.name))];
    }
    queryValues(key) {
      return this.query.filter(entry => entry.name === key).map(entry => entry.value);
    }
    hasParams() {
      return this.query.length > 0 || this.fragment.size > 0;
    }
    queryString() {
      return this.query
        .map(entry =>
          entry.raw !== undefined && entry.raw !== null
            ? entry.raw
            : entry.value
              ? `${encodeURIComponent(entry.name)}=${encodeURIComponent(entry.value)}`
              : encodeURIComponent(entry.name)
        )
        .join('&');
    }
    fragmentString() {
      const out = [];
      for (const [key, values] of this.fragment)
        for (const value of values) out.push(value === null || value === undefined ? key : `${key}=${value}`);
      return out.join('&');
    }
    toString() {
      let url = this.base;
      const query = this.queryString(),
        fragment = this.fragmentString();
      if (query !== '') url += `?${query}`;
      if (fragment !== '') url += `#${fragment}`;
      return url.replace(/\?&/, '?').replace(/#&/, '#');
    }
    snapshot() {
      return `${this.queryString()}#${this.fragmentString()}`;
    }
  }
  // A fragment name to match in decoded form, or null when it is matched
  // only as written (bare anchors, double encoding, names that do not decode).
  function decodedFragmentName(name, values) {
    if (typeof name !== 'string' || !name || name.startsWith('?') || !name.includes('%')) return null;
    if (!values.some(value => value !== null)) return null;
    let decoded;
    try {
      decoded = decodeURIComponent(name);
    } catch (_) {
      return null;
    }
    if (decoded === name || decoded === '' || /%[0-9a-f]{2}/i.test(decoded)) return null;
    return decoded;
  }
  // Applies decide(name, values, part) to every parameter name. A decision
  // is null (keep), { remove: true }, or { rewrite: fn, key } where fn maps
  // one value; rewritten parameters move to the end, as they are re-added.
  function applyDecisions(store, decide, rewrites) {
    let changed = false,
      rule = '',
      first = null;
    const note = decision => {
      changed = true;
      rule ||= decision.rule || '';
      first ||= decision;
    };
    for (const key of store.queryKeys()) {
      const values = store.queryValues(key);
      const decision = decide(key, values, 'query');
      if (!decision || decision.keep) continue;
      if (decision.remove) {
        store.query = store.query.filter(entry => entry.name !== key);
        note(decision);
        continue;
      }
      if (!decision.rewrite) continue;
      const dedupe = decision.dedupe ? decision.dedupe(key, 'search') : null;
      if (dedupe && rewrites?.has(dedupe)) continue;
      store.query = store.query.filter(entry => entry.name !== key);
      for (const value of values) store.query.push({ name: key, value: decision.rewrite(value), raw: null });
      if (dedupe) rewrites?.add(dedupe);
      note(decision);
    }
    for (const key of Array.from(store.fragment.keys())) {
      const values = store.fragment.get(key);
      const decoded = decodedFragmentName(key, values);
      let decision = decoded !== null ? decide(decoded, values, 'fragment') : null;
      if (!decision) decision = decide(key, values, 'fragment');
      if (!decision || decision.keep) continue;
      if (decision.remove) {
        store.fragment.delete(key);
        note(decision);
        continue;
      }
      if (!decision.rewrite) continue;
      const dedupe = decision.dedupe ? decision.dedupe(key, 'fragment') : null;
      if (dedupe && rewrites?.has(dedupe)) continue;
      store.fragment.delete(key);
      for (const value of values) store.addFragment(key, decision.rewrite(value === null ? '' : value));
      if (dedupe) rewrites?.add(dedupe);
      note(decision);
    }
    return { changed, rule, first };
  }
  function pairsOf(name, values, part) {
    const list = values.length ? values : [''];
    return list.map(value => `${name}=${value === null ? '' : part === 'fragment' ? decode(value) : value}`);
  }
  function nameRegex(text, flags = 'i') {
    const literal = root.LinkumoriRemoveParam.parseLinkumoriRegexLiteral(text, flags);
    return literal
      ? safeRegExp(literal.source, literal.flags.replace(/[gy]/g, ''))
      : safeRegExp(`^(?:${text})$`, String(flags).replace(/[gy]/g, ''));
  }
  function matchesName(text, name, value, rule = {}) {
    const source = String(text || '').trim();
    if (!source || source.includes('$removeparam')) return false;
    const regex = nameRegex(source, typeof rule.flags === 'string' ? rule.flags : 'i');
    if (!regex) return false;
    regex.lastIndex = 0;
    return regex.test(String(name));
  }
  function urlExceptionMatches(text, url) {
    if (String(text).startsWith('|')) return root.LinkumoriUrlPatterns.matches(text, url);
    let regex = exceptionRegexes.get(text);
    if (regex === undefined) {
      regex = String(text).startsWith('/')
        ? root.LinkumoriRemoveParam.parseLinkumoriRegexLiteral(text, 'i')
        : safeRegExp(text, 'i');
      if (exceptionRegexes.size >= EXCEPTION_REGEX_LIMIT) exceptionRegexes.delete(exceptionRegexes.keys().next().value);
      exceptionRegexes.set(text, regex);
    }
    // Literal exceptions may carry g/y. Every call formerly made a new
    // RegExp, so a cached expression must start at the beginning as well.
    if (regex) regex.lastIndex = 0;
    return !!regex && regex.test(url);
  }
  function ruleEnabled(rule, providerName, activationIds = []) {
    if (rule.active === false) return false;
    const disabled = root.liveSettings?.linkumori_disabled_rule_ids;
    if (!Array.isArray(disabled) || !disabled.length) return true;
    const ids = new Set(
      [...activationIds, rule.id, ...(Array.isArray(rule.aliases) ? rule.aliases : [])].filter(Boolean)
    );
    const keys = new Set([...ids].flatMap(id => [`${providerName}::${id}`, `${rule._scope || providerName}::${id}`]));
    for (const activation of list(rule._linkumoriActivationIds)) keys.add(String(activation));
    return !Array.from(keys).some(key => disabled.includes(key));
  }
  function historyApplies(rule, request = {}) {
    const enabled = typeof rule.cleanHistory === 'boolean' ? rule.cleanHistory : request._linkumoriProviderCleanHistory;
    return request.type !== 'history' || enabled !== false;
  }
  function ruleApplies(rule, providerName, request, url, activationIds = []) {
    if (list(rule.preprocessors).length > MAX_PREPROCESSORS) return false;
    if (!ruleEnabled(rule, providerName, activationIds)) return false;
    request = request || {};
    if (!historyApplies(rule, request)) return false;
    const allowed = list(rule.resourceTypes).map(toWebType);
    if (allowed.length && !allowed.includes(toWebType(request.type || 'main_frame'))) return false;
    return !list(rule.exceptions).some(exception => urlExceptionMatches(String(exception), url));
  }
  // Base64 or base64url text (CLN 1.0 §Rule objects), as UTF-8.
  function base64Text(value, urlSafe) {
    let text = String(value).replace(/\s+/g, '');
    if (urlSafe) text = text.replace(/-/g, '+').replace(/_/g, '/');
    text += '='.repeat((4 - (text.length % 4)) % 4);
    return decodeURIComponent(escape(atob(text)));
  }
  function preprocess(values, steps) {
    const output = values.slice();
    for (const step of list(steps).slice(0, MAX_PREPROCESSORS)) {
      const indices =
        step.inputs === undefined
          ? output.map((_, index) => index)
          : list(step.inputs)
              .map(index => Number(index) - 1)
              .filter(index => Number.isInteger(index) && index >= 0 && index < output.length);
      for (const index of indices) {
        try {
          const value = output[index];
          if (step.type === 'urlEncode') output[index] = encodeURIComponent(value);
          else if (step.type === 'urlDecode') output[index] = decodeURIComponent(value);
          else if (step.type === 'doubleUrlEncode') output[index] = encodeURIComponent(encodeURIComponent(value));
          else if (step.type === 'doubleUrlDecode') output[index] = decodeURIComponent(decodeURIComponent(value));
          else if (step.type === 'base64Encode') output[index] = btoa(unescape(encodeURIComponent(value)));
          else if (step.type === 'base64Decode') output[index] = base64Text(value, false);
          else if (step.type === 'base64UrlDecode') output[index] = base64Text(value, true);
          else if (step.type === 'formDecode') output[index] = decodeURIComponent(value.replace(/\+/g, ' '));
        } catch (_) {}
      }
    }
    return output;
  }
  function replaceTemplate(template, captures, rule = {}) {
    const values = preprocess(
      captures.map(value => String(value ?? '')),
      rule.preprocessors
    );
    return String(template).replace(/§(\d+)§/g, (_, number) => values[Number(number) - 1] || '');
  }
  function asciiHost(value) {
    const host = String(value || '')
      .trim()
      .toLowerCase();
    if (!host) return '';
    if (/^[\x00-\x7F]+$/.test(host)) return host.replace(/\.$/, '');
    try {
      return new URL(`http://${host}`).hostname.toLowerCase().replace(/\.$/, '');
    } catch (_) {
      return host.replace(/\.$/, '');
    }
  }
  function hostOf(url) {
    try {
      return asciiHost(new URL(url).hostname);
    } catch (_) {
      return '';
    }
  }
  function contextHosts(request) {
    return (root.requestContextManager?.getContextURLs(request || {}) || [])
      .concat([request?.documentUrl, request?.originUrl, request?.initiator, request?.referrer])
      .filter(value => /^https?:\/\//i.test(String(value || '')))
      .map(hostOf)
      .filter(Boolean)
      .filter((host, index, all) => all.indexOf(host) === index);
  }
  function registrableDomain(host) {
    try {
      const parser = root.linkumoriPsl;
      if (parser?.status === 'ready') {
        const result = parser.parseNormalizedHostname?.(asciiHost(host));
        if (result?.domain) return result.domain;
      }
    } catch (_) {}
    return asciiHost(host);
  }
  function hostMatches(host, pattern) {
    if (root.LinkumoriHostPatterns?.matches) return root.LinkumoriHostPatterns.matches(host, pattern);
    const value = asciiHost(String(pattern || '').replace(/^\*\./, ''));
    return !!value && (host === value || host.endsWith(`.${value}`));
  }
  // Host list options (domain=, to=): plain hosts, ~negations and /regex/.
  function hostListMatches(rawValue, hosts) {
    const include = [],
      exclude = [];
    for (const part of root.LinkumoriRemoveParam.splitLinkumoriDelimitedValues(rawValue)) {
      const negated = part.startsWith('~');
      const value = (negated ? part.slice(1) : part).trim();
      if (!value) continue;
      const regex = root.LinkumoriRemoveParam.parseLinkumoriRegexLiteral(value);
      const test = host => (regex ? ((regex.lastIndex = 0), regex.test(host)) : hostMatches(host, value));
      (negated ? exclude : include).push(test);
    }
    if (include.length && !include.some(test => hosts.some(test))) return false;
    return !exclude.some(test => hosts.some(test));
  }
  const CONTENT_TYPES = { document: 'main_frame', subdocument: 'sub_frame' };
  function modifierMatch(filter, url, request, scopeUrl = url) {
    request = request || {};
    const targetHost = hostOf(url);
    if (!targetHost) return false;
    const requestType = String(request.type || 'main_frame').toLowerCase();
    const isException = filter.exception === true;
    const includeTypes = [],
      excludeTypes = [];
    for (const modifier of filter.modifiers || []) {
      const equal = modifier.indexOf('=');
      const name = (equal < 0 ? modifier : modifier.slice(0, equal)).trim().toLowerCase();
      const value = equal < 0 ? '' : modifier.slice(equal + 1).trim();
      if (name === 'match-case') continue;
      if (name === 'clean-history') {
        if (request.type === 'history' && /^(false|0|no)$/i.test(value)) return false;
        continue;
      }
      if (name === 'domain') {
        let hosts = [targetHost];
        if (isException) {
          const context = contextHosts(request);
          if (context.length) hosts = context;
        }
        if (!hostListMatches(value, hosts)) return false;
        continue;
      }
      if (name === 'to') {
        if (!hostListMatches(value, [targetHost])) return false;
        continue;
      }
      if (name === 'method') {
        const method = String(request.method || '').toUpperCase();
        const choices = root.LinkumoriRemoveParam.splitLinkumoriDelimitedValues(value).map(item =>
          item.trim().toUpperCase()
        );
        const include = choices.filter(item => !item.startsWith('~')),
          exclude = choices.filter(item => item.startsWith('~')).map(item => item.slice(1));
        if (include.length && !include.includes(method)) return false;
        if (exclude.includes(method)) return false;
        continue;
      }
      if (['first-party', 'third-party', 'strict-first-party', 'strict-third-party'].includes(name)) {
        const documentHost = contextHosts(request)[0] || '';
        if (!documentHost) {
          if (name.endsWith('third-party')) return false;
          continue;
        }
        const sameHost = documentHost === targetHost;
        const sameSite = registrableDomain(documentHost) === registrableDomain(targetHost);
        if (name === 'strict-first-party' && !sameHost) return false;
        if (name === 'strict-third-party' && sameHost) return false;
        if (name === 'first-party' && !sameSite) return false;
        if (name === 'third-party' && sameSite) return false;
        continue;
      }
      const negated = name.startsWith('~');
      const typeName = negated ? name.slice(1) : name;
      const mapped = CONTENT_TYPES[typeName] || typeName;
      (negated ? excludeTypes : includeTypes).push(mapped);
    }
    const type = requestType === 'history' ? 'main_frame' : requestType;
    if (excludeTypes.includes(type)) return false;
    if (includeTypes.length && !includeTypes.includes(type)) return false;
    return true;
  }
  function filterMatches(filter, name, values = [], part = 'query') {
    const mode = filter.value;
    const list = Array.isArray(values) ? values : [values];
    const matchCase = (filter.modifiers || []).some(item => item.toLowerCase() === 'match-case');
    const compare = text => (matchCase ? String(text) : String(text).toLowerCase());
    if (!name) return false;
    if (mode.kind === 'all') return true;
    if (mode.kind === 'except') return compare(name) !== compare(mode.name);
    let matched;
    if (mode.kind === 'prefix') matched = compare(name).startsWith(compare(mode.name));
    else if (mode.kind === 'regex') {
      matched =
        !!mode.regex &&
        [name, ...pairsOf(name, list, part)].some(candidate => {
          mode.regex.lastIndex = 0;
          return mode.regex.test(candidate);
        });
    } else matched = compare(name) === compare(mode.name || '');
    return mode.negate ? !matched : matched;
  }
  function filterApplies(filter, url, request, scopeUrl = url, options = {}) {
    if (filter.pattern && filter.pattern !== '*') {
      const compiled = patternForFilter(filter);
      const matchesPattern = candidate => !!candidate && compiled.match(candidate);
      let matched = matchesPattern(scopeUrl) || (!options.patternScopeOnly && matchesPattern(url));
      // An "@@" filter also holds where the request's page matches it.
      if (!matched && filter.exception && request) {
        matched = (root.requestContextManager?.getContextURLs(request) || [])
          .concat([request.documentUrl, request.originUrl, request.initiator, request.referrer])
          .some(candidate => /^https?:\/\//i.test(String(candidate || '')) && matchesPattern(candidate));
      }
      if (!matched) return false;
    }
    return modifierMatch(filter, url, request, scopeUrl);
  }
  function parseFilter(text) {
    try {
      return root.LinkumoriRemoveParam.parseLinkumoriRemoveParamRule(text);
    } catch (_) {
      return null;
    }
  }
  function isRawException(rule) {
    return textOf(rule).startsWith('@@') && !!root.LinkumoriRemoveParam.splitScopedRawRule(textOf(rule));
  }
  function rawRuleExceptionMatches(exception, rawEntry, providerName, before, request) {
    const scoped = root.LinkumoriRemoveParam.splitScopedRawRule(textOf(exception));
    if (!scoped?.exception) return false;
    const pattern = scoped.pattern.replace(/^@@/, '');
    const patternMatches = !pattern || pattern === '*' || root.LinkumoriUrlPatterns.matches(pattern, before);
    if (!patternMatches) return false;
    if (!modifierMatch({ modifiers: scoped.options, exception: true }, before, request, before)) return false;
    const exceptionRule = asRule(exception),
      targetId = exceptionRule.targetId;
    const raw = asRule(rawEntry),
      rawId = raw.id || '';
    const rawIds = [
      rawId,
      ...list(raw.aliases),
      ...list(raw._linkumoriActivationIds).map(id => String(id).split('::').pop())
    ];
    if (targetId) return rawIds.includes(targetId);
    const rawScoped = root.LinkumoriRemoveParam.splitScopedRawRule(textOf(rawEntry));
    const rawText = rawScoped ? rawScoped.regex : textOf(rawEntry);
    return !scoped.regex || scoped.regex === rawText;
  }
  function rawExcepted(rawEntry, allRawRules, providerName, before, request) {
    return allRawRules.some(
      exception =>
        isRawException(exception) &&
        ruleApplies(asRule(exception), providerName, request, before) &&
        rawRuleExceptionMatches(exception, rawEntry, providerName, before, request)
    );
  }
  // Deleting "?a=1" from "?a=1&b=2" leaves "?b=2", not "&b=2".
  function removePreservingQueryBoundary(value, regex) {
    return value.replace(regex, (match, ...args) => {
      const named = args.length >= 3 && typeof args[args.length - 1] === 'object' && args[args.length - 1] !== null;
      const offset = args[named ? args.length - 3 : args.length - 2];
      return match.startsWith('?') && value[offset + match.length] === '&' ? '?' : '';
    });
  }
  function originOf(value) {
    try {
      const url = new URL(value);
      return `${url.protocol}//${url.host}`;
    } catch (_) {
      return null;
    }
  }
  // A raw rule result with another origin is a redirect: it needs a valid
  // target, and a remote file without the redirect capability may not.
  function rawMayChangeOrigin(before, after, rule) {
    if (originOf(after) === originOf(before)) return true;
    if (!redirectTarget(after)) return false;
    return rule?._linkumoriNoRedirect !== true;
  }
  function applyRaw(rule, url, providerName, step, request, before) {
    if (!ruleApplies(rule, providerName, request, url, step.activationIds)) return { url, changed: false };
    const scoped = root.LinkumoriRemoveParam.splitScopedRawRule(textOf(rule));
    if (scoped?.exception) return { url, changed: false };
    const rawScope = scoped?.pattern || '';
    if (rawScope && rawScope !== '*' && !root.LinkumoriUrlPatterns.matches(rawScope, url))
      return { url, changed: false };
    if (scoped && !modifierMatch({ modifiers: scoped.options }, url, request, url)) return { url, changed: false };
    const expression = scoped ? scoped.regex : textOf(rule);
    if (!expression) return { url, changed: false };
    const rawFlags =
      typeof rule.flags === 'string'
        ? rule.flags
        : scoped?.options.some(option => option.toLowerCase() === 'match-case')
          ? 'g'
          : 'gi';
    const regex = ruleRegex(expression, rule, rawFlags);
    if (!regex) return { url, changed: false };
    regex.lastIndex = 0;
    let next;
    const hasReplace = typeof rule.replacePattern === 'string';
    const rewriteKey = `${providerName}::rewrite::${rule.id || textOf(rule)}`;
    if (hasReplace) {
      if (request?._linkumoriAppliedRewrites?.has(rewriteKey)) return { url, changed: false };
      next = url.replace(regex, (...args) => {
        const named = args.length >= 3 && typeof args[args.length - 1] === 'object' && args[args.length - 1] !== null;
        const captures = args
          .slice(1, named ? args.length - 3 : args.length - 2)
          .map(value => (value === undefined ? '' : String(value)));
        if (captures.some(hasControlCharacter)) return args[0];
        return replaceTemplate(rule.replacePattern, captures, rule);
      });
    } else {
      next = removePreservingQueryBoundary(url, regex);
    }
    if (next === url || !rawMayChangeOrigin(url, next, rule)) return { url, changed: false };
    if (hasReplace) request?._linkumoriAppliedRewrites?.add(rewriteKey);
    return { url: next, changed: true, redirected: originOf(next) !== originOf(url), rule: rule.id || textOf(rule) };
  }
  function looksEncoded(value) {
    return /%[0-9a-f]{2}/i.test(value);
  }
  // A target without a scheme, completed with `scheme` ("https" or "http"):
  // "//host/path" and "host.example/path". Anything else is returned as is.
  function withDefaultScheme(target, scheme) {
    if (scheme !== 'https' && scheme !== 'http') return target;
    if (target.startsWith('//')) return `${scheme}:${target}`;
    // A scheme of its own ("javascript:", "mailto:"), but not a port.
    if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(target) || target.startsWith('/')) return target;
    const host = target.split(/[/?#]/, 1)[0].replace(/:\d+$/, '');
    if (!/^[^\s@]+\.[^\s@.]+$/.test(host) && !/^\[[0-9a-f:.]+\]$/i.test(host)) return target;
    return `${scheme}://${target}`;
  }
  // A redirect target, decoded, or null when it is not an absolute http(s)
  // URL with a host. decodeOnce: 'form' for a query value ("+" is a space),
  // true for path or fragment text. Decoding stops at an absolute URL so
  // escapes inside a real target stay. defaultScheme completes a target that
  // has no scheme. decodeTarget: false uses the target as assembled, with no
  // decoding at all. A target holding a raw control character is invalid.
  function redirectTarget(value, options = {}) {
    if (typeof value !== 'string' || !value.trim()) return null;
    let target = value.trim();
    const absolute = text => /^https?:\/\//i.test(withDefaultScheme(text.trim(), options.defaultScheme));
    if (options.decodeTarget !== false)
      try {
        if (options.decodeOnce === 'form') target = decodeURIComponent(target.replace(/\+/g, ' '));
        else if (options.decodeOnce) target = decodeURIComponent(target);
        for (let i = 0; i < 10 && !absolute(target) && looksEncoded(target); i++) target = decodeURIComponent(target);
      } catch (_) {}
    target = withDefaultScheme(target.trim(), options.defaultScheme);
    if (hasControlCharacter(target)) return null;
    let parsed;
    try {
      parsed = new URL(target);
    } catch (_) {
      return null;
    }
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return null;
    return target;
  }
  function inQuery(url, start, end) {
    const hash = url.indexOf('#'),
      query = url.indexOf('?');
    if (query === -1 || (hash !== -1 && hash < query)) return false;
    return start > query && (hash === -1 || end <= hash);
  }
  function ruleRegex(pattern, rule, defaultFlags) {
    const literal = root.LinkumoriRemoveParam.parseLinkumoriRegexLiteral(pattern, defaultFlags);
    // A rule's own "flags", even "", always win (CLN 1.0 §Rule objects).
    const flags = typeof rule?.flags === 'string' ? rule.flags : literal?.flags || defaultFlags;
    return safeRegExp(literal ? literal.source : pattern, flags);
  }
  function applyRedirects(provider, url, request) {
    if (root.liveSettings?.redirectionEnabled !== true) return null;
    const domainRules = [];
    for (const entry of list(provider.data.redirections)) {
      const rule = asRule(entry),
        text = textOf(entry).trim();
      if (!text) continue;
      if (text.startsWith('|')) {
        domainRules.push({ rule, text });
        continue;
      }
      if (!ruleApplies(rule, provider.name, request, url)) continue;
      const regex = ruleRegex(text, rule, 'i');
      if (!regex) continue;
      regex.lastIndex = 0;
      const match = regex.exec(url);
      if (!match || match.slice(1).some(value => value !== undefined && hasControlCharacter(value))) continue;
      const hasReplace = typeof rule.replacePattern === 'string' && rule.replacePattern !== '';
      const captures = preprocess(
        match.slice(1).map(value => (value === undefined ? '' : String(value))),
        rule.preprocessors
      );
      let target = null,
        decodeOnce = true;
      if (hasReplace)
        target = replaceTemplate(
          rule.replacePattern,
          match.slice(1).map(value => value ?? ''),
          rule
        );
      else if (match[1] !== undefined) {
        target = captures[0];
        try {
          const indexed = new RegExp(regex.source, regex.flags.replace(/[gy]/g, '') + 'd').exec(url);
          const span = indexed?.indices?.[1];
          if (span && inQuery(url, span[0], span[1])) decodeOnce = 'form';
        } catch (_) {}
      }
      const safe = redirectTarget(target, {
        decodeOnce,
        defaultScheme: rule.defaultScheme,
        decodeTarget: rule.decodeTarget
      });
      if (safe && safe !== url)
        return {
          url: safe,
          changed: true,
          redirected: true,
          redirectTab: provider.redirectTab,
          rule: rule.id || text,
          match: describeMatch(provider, rule, 'redirections', 'redirect', url)
        };
    }
    for (const { rule, text } of domainRules) {
      if (!text.includes('$redirect=') || rule.active === false) continue;
      if (!historyApplies(rule, request)) continue;
      if (!ruleEnabled(rule, provider.name, [])) continue;
      const at = text.indexOf('$redirect=');
      const pattern = text.slice(0, at).trim(),
        target = text.slice(at + '$redirect='.length);
      if (!root.LinkumoriUrlPatterns.matches(pattern, url)) continue;
      const safe = redirectTarget(target);
      if (safe && safe !== url)
        return {
          url: safe,
          changed: true,
          redirected: true,
          redirectTab: provider.redirectTab,
          rule: rule.id || text,
          match: describeMatch(provider, rule, 'redirections', 'redirect', url)
        };
    }
    return null;
  }
  function applyParamRedirect(provider, url, request) {
    if (root.liveSettings?.redirectionEnabled !== true) return null;
    const applicable = [];
    for (const entry of list(provider.data.paramRedirects)) {
      const rule = asRule(entry),
        text = textOf(entry),
        filter = parseFilter(text);
      if (!text || !ruleApplies(rule, provider.name, request, url)) continue;
      if (filter && (filter.exception || !filterApplies(filter, url, request, url))) continue;
      applicable.push({ rule, text, filter });
    }
    if (!applicable.length) return null;
    let store;
    try {
      store = new ParamStore(url);
    } catch (_) {
      return null;
    }
    const params = store.query.map(entry => [entry.name, entry.value, false]);
    for (const [key, values] of store.fragment)
      for (const value of values) params.push([key, value === null ? '' : value, true]);
    for (const [key, value, fromFragment] of params) {
      if (!value) continue;
      for (const { rule, text, filter } of applicable) {
        const matched = filter
          ? filterMatches(filter, key, [value], fromFragment ? 'fragment' : 'query')
          : matchesName(text, key, value, rule);
        if (!matched || hasControlCharacter(value)) continue;
        const captures = preprocess([value], rule.preprocessors);
        const target =
          typeof rule.replacePattern === 'string' && rule.replacePattern !== ''
            ? replaceTemplate(rule.replacePattern, captures, { ...rule, preprocessors: [] })
            : captures[0];
        const safe = redirectTarget(target, {
          decodeOnce: fromFragment,
          defaultScheme: rule.defaultScheme,
          decodeTarget: rule.decodeTarget
        });
        if (safe && safe !== url)
          return {
            url: safe,
            changed: true,
            redirected: true,
            redirectTab: provider.redirectTab,
            rule: rule.id || text,
            match: describeMatch(provider, rule, 'paramRedirects', 'redirect', url)
          };
      }
    }
    return null;
  }
  function collectFilters(provider, request = {}, initialUrl = '') {
    return programFor(provider).filters.filter(
      item =>
        !(root.liveSettings?.allowReferralMarketing && item.referral) &&
        ruleApplies(item.rule, item.providerName, request, initialUrl)
    );
  }
  // The $removeparam decision for one parameter name: an exception (keep),
  // a removal, a rewrite, or null when no filter names it.
  function removeParamDecider(provider, program, request, initialUrl, stateUrl, globalExceptions = []) {
    const eligible = new Map();
    let hostKeys;
    const matchesHost = item => {
      if (!item.hostKey) return true;
      if (!hostKeys) {
        hostKeys = new Set();
        const urls = [
          initialUrl,
          stateUrl,
          request.documentUrl,
          request.originUrl,
          request.initiator,
          request.referrer
        ].concat(root.requestContextManager?.getContextURLs(request) || []);
        for (const url of urls)
          if (typeof url === 'string' && /^https?:\/\//i.test(url))
            for (const key of root.LinkumoriUrlPatterns.hostKeys(url)) hostKeys.add(key);
      }
      return hostKeys.has(item.hostKey);
    };
    const applies = (item, url, scope, options) => {
      if (!eligible.has(item)) eligible.set(item, filterApplies(item.filter, url, request, scope, options));
      return eligible.get(item);
    };
    const localApplies = (item, url, options) => {
      if (!eligible.has(item))
        eligible.set(
          item,
          !(root.liveSettings?.allowReferralMarketing && item.referral) &&
            ruleApplies(item.rule, provider.name, request, initialUrl) &&
            filterApplies(item.filter, url, request, initialUrl, options)
        );
      return eligible.get(item);
    };
    return (name, values, part) => {
      const exception =
        globalExceptions.find(
          item =>
            filterMatches(item.filter, name, values, part) &&
            (item.preapproved === true ||
              applies(item, initialUrl, item.scopeUrl || initialUrl, {
                patternScopeOnly: item.patternScopeOnly === true
              }))
        ) ||
        filterCandidates(program.exceptionIndex, name).find(
          item =>
            matchesHost(item) &&
            filterMatches(item.filter, name, values, part) &&
            localApplies(item, initialUrl, { patternScopeOnly: true })
        );
      if (exception) return { keep: true, rule: exception.text, item: exception };
      const matched = filterCandidates(program.removalIndex, name).find(
        item => matchesHost(item) && filterMatches(item.filter, name, values, part) && localApplies(item, stateUrl)
      );
      if (!matched) return null;
      const rule = matched.rule || {};
      if (typeof rule.replacePattern === 'string') {
        const id = rule.id || matched.text;
        return {
          rule: rule.id || matched.text,
          item: matched,
          rewrite: value => replaceTemplate(rule.replacePattern, [value], rule),
          dedupe: (key, scope) => `${provider.name}::removeparam-${scope}::${key}::${id}`
        };
      }
      return { remove: true, rule: rule.id || matched.text, item: matched };
    };
  }
  // What the troubleshooter, log and rule test lab show for a rule that
  // acted: its section, runtime id ("provider::id") and the id that
  // switches it off for the pattern it ran under.
  function describeMatch(provider, rule, section, action, url) {
    rule = asRule(rule);
    const id = typeof rule.id === 'string' && rule.id ? rule.id : '';
    const patternType = provider.regexPattern
      ? 'regexPattern'
      : (provider.patterns || []).length
        ? 'domainPatterns'
        : null;
    const patternValue = provider.getAppliedPatternForUrl?.(url) || null;
    let disableId = id ? `${provider.name}::${id}` : null;
    if (id && patternValue) {
      const scoped = `${patternType === 'regexPattern' ? 'regexPattern' : 'domainPattern'}:${patternValue}::${id}`;
      if (list(rule._linkumoriActivationIds).includes(scoped)) disableId = scoped;
    }
    return {
      providerName: provider.name,
      matchedRule: id || textOf(rule),
      matchedRuleId: id ? `${provider.name}::${id}` : null,
      matchedRuleDisableId: disableId,
      matchedRuleSection: section,
      action,
      patternType,
      patternValue
    };
  }
  function recordSimulationStep(request, step) {
    const recorder = request?._linkumoriStepRecorder;
    if (typeof recorder !== 'function') return;
    try {
      recorder({ ...step, changed: step.before !== step.after });
    } catch (_) {}
  }
  function cleanProviderURL(provider, input, request = {}) {
    const initialUrl = String(input || '');
    let url = initialUrl;
    const data = provider.data || {};
    request = { ...request, _linkumoriProviderCleanHistory: provider.cleanHistory };
    if (!provider.matchURL(url) || provider.isExcepted(url, request)) return { url, changed: false };
    if (request._linkumoriIgnoreProviderRequest !== true) {
      if (!provider.matchMethod(request.method)) return { url, changed: false };
      if (!provider.matchResourceType(toWebType(request.type)) && !provider.matchResourceType(request.type))
        return { url, changed: false };
    }
    const pattern = provider.getAppliedPatternForUrl?.(initialUrl) || '';

    const redirect = applyRedirects(provider, url, request);
    if (redirect) return { ...redirect, provider: provider.name, pattern };
    const paramRedirect = applyParamRedirect(provider, url, request);
    if (paramRedirect) return { ...paramRedirect, provider: provider.name, pattern };
    if (
      provider.block &&
      root.liveSettings?.providerBlockingEnabled !== false &&
      !(request.type === 'history' && provider.cleanHistory === false)
    ) {
      return {
        url,
        changed: true,
        blocked: true,
        rule: `provider:${provider.name}`,
        provider: provider.name,
        pattern,
        match: {
          ...describeMatch(provider, {}, 'block', 'cancel', url),
          matchedRule: `provider:${provider.name}`
        }
      };
    }

    const rewrites = request._linkumoriAppliedRewrites instanceof Set ? request._linkumoriAppliedRewrites : new Set();
    const program = programFor(provider);
    if (
      program.paramsOnly &&
      !url.includes('?') &&
      !url.includes('#') &&
      typeof request._linkumoriStepRecorder !== 'function'
    )
      return { url, changed: false };
    const allRaw = list(data.rawRules);
    const ordered = root.liveSettings?.allowReferralMarketing
      ? program.orderedWithoutReferral
      : program.orderedWithReferral;
    let globalExceptions;
    const getGlobalExceptions = () =>
      globalExceptions ||
      (globalExceptions =
        typeof request._linkumoriGlobalRemoveParamExceptions === 'function'
          ? request._linkumoriGlobalRemoveParamExceptions()
          : Array.isArray(request.globalRemoveParamExceptions)
            ? request.globalRemoveParamExceptions
            : []);
    let store = null,
      dirty = false,
      hadParams = false,
      decider = null,
      matchedRule = '',
      redirected = false,
      match = null;
    const parse = () => {
      if (store) return;
      store = new ParamStore(url);
      dirty = false;
      hadParams = store.hasParams();
      decider = null;
    };
    const unparse = () => {
      if (!store) return;
      if (dirty) url = store.toString();
      store = null;
    };
    const current = () => (store && dirty ? store.toString() : url);
    const getDecider = () =>
      decider ||
      (decider = removeParamDecider(provider, program, request, initialUrl, current(), getGlobalExceptions()));

    for (const step of ordered) {
      const before = current();
      if (step.stage === 0) {
        unparse();
        const entry = step.rule;
        if (!isRawException(entry) && !rawExcepted(entry, allRaw, provider.name, initialUrl, request)) {
          const result = applyRaw(
            entry,
            url,
            provider.name,
            step,
            { ...request, _linkumoriAppliedRewrites: rewrites },
            initialUrl
          );
          if (result.changed) {
            url = result.url;
            matchedRule ||= result.rule || '';
            redirected ||= result.redirected === true;
            match ||= describeMatch(provider, entry, step.section || 'rawRules', 'raw_rule', initialUrl);
          }
        }
      } else {
        parse();
        const rule = step.rule;
        const hasReplace = typeof rule.replacePattern === 'string';
        const ruleKey = `${provider.name}::rewrite::${rule.id || step.text}`;
        if (
          store.hasParams() &&
          !(hasReplace && rewrites.has(ruleKey)) &&
          ruleApplies(rule, provider.name, request, current(), step.activationIds)
        ) {
          const decideRemoveParam = getDecider();
          const result = applyDecisions(
            store,
            (name, values, part) => {
              const claimed = decideRemoveParam(name, values, part);
              if (claimed && (claimed.remove || claimed.rewrite)) return null;
              if (!matchesName(step.text, name, '', rule)) return null;
              const id = rule.id || step.text;
              if (hasReplace)
                return {
                  rule: id,
                  rewrite: value => replaceTemplate(rule.replacePattern, [value === null ? '' : value], rule),
                  dedupe: (key, scope) => `${provider.name}::${scope}::${key}::${step.text}`
                };
              return { remove: true, rule: id };
            },
            rewrites
          );
          if (result.changed) {
            dirty = true;
            matchedRule ||= result.rule;
            if (hasReplace) rewrites.add(ruleKey);
            match ||= describeMatch(provider, rule, step.section || 'rules', 'rule', initialUrl);
          }
        }
      }
      recordSimulationStep(request, {
        stage: step.stage === 0 ? 'raw' : 'field',
        matchPattern: step.text,
        id: step.rule?.id || step.id || '',
        before,
        after: current()
      });
    }
    const beforeFilters = current();
    try {
      parse();
    } catch (_) {
      return { url: initialUrl, changed: false };
    }
    if (hadParams) {
      if (program.filters.length || getGlobalExceptions().length) {
        const decide = getDecider();
        const rewrittenBefore = new Set(rewrites);
        const result = applyDecisions(
          store,
          (name, values, part) => {
            const decision = decide(name, values, part);
            if (!decision || decision.keep) return decision;
            if (
              decision.rewrite &&
              rewrittenBefore.has(decision.dedupe(name, part === 'query' ? 'search' : 'fragment'))
            )
              return { keep: true };
            return decision;
          },
          rewrites
        );
        if (result.changed) {
          dirty = true;
          matchedRule ||= result.rule;
          const item = result.first?.item;
          match ||= describeMatch(
            provider,
            item?.rule || item?.text || '',
            item?.section || 'rules',
            'removeparam',
            initialUrl
          );
        }
      }
      if (dirty || url !== initialUrl) url = store.toString();
    }
    store = null;
    if (typeof request._linkumoriStepRecorder === 'function')
      recordSimulationStep(request, {
        stage: 'removeparam',
        matchPattern:
          collectFilters(provider, request, initialUrl)
            .map(item => item.text)
            .join(' · ') || '$removeparam filters',
        id: '',
        before: beforeFilters,
        after: url
      });
    const changed = url !== initialUrl;
    return {
      url,
      changed,
      redirected: changed && redirected && originOf(url) !== originOf(initialUrl),
      rule: changed ? matchedRule || 'provider-rules' : '',
      provider: provider.name,
      pattern,
      match: changed ? match : null
    };
  }
  // A provider's "@@" filters that hold on one of `pages` (the pattern is
  // matched against that page; party and to= against the resource), kept
  // so they protect parameter names wherever the request goes.
  function globalRemoveParamExceptions(provider, pages, request = {}, targetUrl = '') {
    const list = (Array.isArray(pages) ? pages : [pages]).filter(Boolean);
    const target = targetUrl || list[0] || '';
    const out = [];
    let pageHostKeys;
    for (const item of programFor(provider).exceptions) {
      if (root.liveSettings?.allowReferralMarketing && item.referral) continue;
      if (item.hostKey) {
        if (!pageHostKeys) {
          pageHostKeys = new Set();
          for (const page of list) for (const key of root.LinkumoriUrlPatterns.hostKeys(page)) pageHostKeys.add(key);
        }
        if (!pageHostKeys.has(item.hostKey)) continue;
      }
      if (!ruleApplies(item.rule, item.providerName, request, list[0] || target)) continue;
      const compiled = patternForFilter(item.filter);
      const holds = list.some(page =>
        item.filter.pattern === '*' || !item.filter.pattern
          ? modifierMatch(item.filter, target, request, page)
          : compiled.match(page) && modifierMatch(item.filter, target, request, page)
      );
      if (holds) out.push({ ...item, scopeUrl: list[0], preapproved: true });
    }
    return out;
  }
  root.LinkumoriProviderCleaner = Object.freeze({
    cleanProviderURL,
    matchesName,
    nameRegex,
    globalRemoveParamExceptions,
    collectFilters,
    filterMatches,
    filterApplies,
    ruleApplies,
    urlExceptionMatches
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
