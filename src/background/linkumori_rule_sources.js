/*
 * Linkumori — src/background/linkumori_rule_sources.js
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
 * Rule loading, capability checks and source merging from the CLN/runtime docs.
 */
(function (root) {
  'use strict';

  const clone = value => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const fileURL = path => root.browser.runtime.getURL(path);
  const { RULE_LISTS } = root.LinkumoriCLN;
  // Providers and rules as written in rule files, before providers with
  // several patterns are split into one runtime provider per pattern group.
  // A provider's own "exceptions" list is not counted as rules.
  function writtenCounts(files) {
    let providers = 0;
    let rules = 0;
    for (const file of files || [])
      for (const provider of Object.values(file?.providers || {})) {
        if (!isObject(provider) || provider.active === false) continue;
        providers++;
        for (const section of RULE_LISTS)
          if (section !== 'exceptions' && Array.isArray(provider[section])) rules += provider[section].length;
      }
    return { providers, rules };
  }
  const TOP_LEVEL_KEYS = new Set(root.LinkumoriCLN.TOP_LEVEL_KEYS);
  const SOURCE_DEFAULTS_KEY = 'sourceRuleDefaults';
  let lastRawFiles = { builtIn: null, remote: [] };
  let lastMergeCounts = { disabledProviders: 0, overriddenProviders: 0 };

  function isObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }
  function canonical(value) {
    if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
    if (!isObject(value)) return JSON.stringify(value);
    return `{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }
  function unique(values) {
    return [...new Set((values || []).filter(value => typeof value === 'string' && value))];
  }
  function sourceOverrides() {
    return isObject(root.liveSettings?.[SOURCE_DEFAULTS_KEY]) ? root.liveSettings[SOURCE_DEFAULTS_KEY] : {};
  }
  function sourceDefaultOverride(kind, id) {
    const overrides = sourceOverrides();
    if (kind === 'builtIn') return overrides.builtIn;
    if (kind === 'remote') return overrides.remote?.[id];
    return undefined;
  }
  function prepareFileDefaults(file, kind, id) {
    const ownDefaults = sourceDefaultOverride(kind, id) ?? file.defaults;
    const chosen = root.LinkumoriRuleDefaults.pickRuleDefaults(
      root.liveSettings?.ruleDefaultsMode,
      kind,
      ownDefaults,
      root.liveSettings?.userRuleDefaults
    );
    return {
      ownDefaults: clone(ownDefaults || {}),
      chosenDefaults: clone(chosen || {}),
      applied: root.LinkumoriRuleDefaults.applyRuleFileDefaults(file, chosen)
    };
  }
  function parseFile(raw, options = {}) {
    const data = typeof raw === 'string' ? JSON.parse(raw) : clone(raw);
    if (!isObject(data)) throw new Error('Rule file must be an object');
    for (const key of Object.keys(data))
      if (!TOP_LEVEL_KEYS.has(key)) throw new Error(`Rule file has unknown top-level key "${key}"`);
    const hasProviders = isObject(data.providers);
    const patchesOnly =
      options.allowPatchesOnly === true &&
      !Object.prototype.hasOwnProperty.call(data, 'providers') &&
      Array.isArray(data.patches);
    if (!hasProviders && !patchesOnly) throw new Error('Rule file must contain a providers object');
    if (Object.prototype.hasOwnProperty.call(data, 'providers') && !hasProviders)
      throw new Error('"providers" must be an object');
    const versionProblem = root.LinkumoriRuleIds.findClnVersionProblem(data);
    if (versionProblem) throw new Error(versionProblem);
    // The file must already be in the form the extension reads; custom
    // rules are not a file (no "cln") and keep their defaults and sets.
    const kind = options.sourceKind || 'custom';
    const formProblems = root.LinkumoriCLN.findWrittenFormProblems(data, {
      file: kind !== 'custom',
      remote: kind === 'remote'
    });
    if (formProblems.length) throw new Error(formProblems.join('; '));
    const defaultProblems = root.LinkumoriRuleDefaults.findRuleDefaultsProblems(data.defaults);
    if (defaultProblems.length) throw new Error(defaultProblems.join('; '));
    const patchProblems = root.LinkumoriRulePatches.findRulePatchProblems(data.patches);
    if (patchProblems.length) throw new Error(patchProblems.join('; '));
    const setProblems = root.LinkumoriRuleSets.findRuleSetProblems(data);
    if (setProblems.errors.length) throw new Error(setProblems.errors.join('; '));
    const expanded = root.LinkumoriRuleSets.expandRuleSets({ ...data, providers: data.providers || {} });
    const prepared = prepareFileDefaults(expanded, options.sourceKind || 'custom', options.sourceId || 'custom');
    // _linkumoriSourceDefaults: the file's own defaults (shown in the editor).
    // _linkumoriAppliedDefaults: the ones its rules got under the defaults
    // mode, which its patches' replacement rules get too.
    return {
      ...prepared.applied,
      _linkumoriSourceDefaults: prepared.ownDefaults,
      _linkumoriAppliedDefaults: prepared.chosenDefaults
    };
  }
  function isValidRemoteURL(value) {
    try {
      const url = new URL(String(value || ''));
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password;
    } catch (_) {
      return false;
    }
  }
  function pairList() {
    const pairs = Array.isArray(root.liveSettings?.remoteRuleSets) ? root.liveSettings.remoteRuleSets : [];
    const normalized = pairs
      .map(pair => ({ ruleURL: String(pair?.ruleURL || '').trim(), hashURL: String(pair?.hashURL || '').trim() }))
      .filter(pair => pair.ruleURL || pair.hashURL);
    if (normalized.length) return normalized;
    const settings = root.liveSettings || {};
    return settings.primaryRuleURL && settings.primaryHashURL
      ? [{ ruleURL: String(settings.primaryRuleURL).trim(), hashURL: String(settings.primaryHashURL).trim() }]
      : [];
  }
  // Remote rules off means no connection at all: this is the only place the
  // background reaches the network, and it refuses while the setting is off,
  // whoever calls it.
  const remoteRulesOn = () => root.liveSettings?.remoteRulesEnabled === true;
  const noRemoteRules = () => ({ rules: { providers: {} }, patchSets: [], loaded: [], health: { sources: [] } });
  async function fetchNoStore(url) {
    if (!remoteRulesOn()) throw new Error('Remote rules are off');
    if (!isValidRemoteURL(url)) throw new Error('Rule address must be an HTTP or HTTPS URL without credentials');
    const response = await fetch(url, { cache: 'no-store', credentials: 'omit', redirect: 'error' });
    if (!response.ok) throw new Error(`Request failed (${response.status})`);
    return response.text();
  }
  async function fetchVerifiedPair(pair) {
    const [hashText, raw] = await Promise.all([fetchNoStore(pair.hashURL), fetchNoStore(pair.ruleURL)]);
    const expected = hashText.trim();
    if (!/^[a-f0-9]{32,128}$/i.test(expected)) throw new Error('Hash file must contain a hexadecimal SHA-256 digest');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw)));
    const actual = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
    if (actual.toLowerCase() !== expected.toLowerCase()) throw new Error('Rule file hash does not match');
    const file = parseFile(raw, { sourceKind: 'remote', sourceId: pair.ruleURL, allowPatchesOnly: true });
    return { raw, file };
  }
  async function bundledFile() {
    const response = await fetch(fileURL('data/linkumori-rules-min.json.lz4'));
    if (!response.ok) throw new Error('Bundled rules are unavailable');
    const bytes = new Uint8Array(await response.arrayBuffer());
    return parseFile(root.LinkumoriLZ4.decompressToString(bytes), { sourceKind: 'builtIn', sourceId: 'built-in' });
  }

  function providerPatterns(provider) {
    if (typeof provider?.regexPattern === 'string' && provider.regexPattern.trim()) {
      return [
        {
          regexPattern: provider.regexPattern,
          ...(provider.hostHints ? { hostHints: clone(provider.hostHints) } : {})
        }
      ];
    }
    const patterns = Array.isArray(provider?.domainPatterns) ? provider.domainPatterns : [];
    return unique(patterns.map(value => String(value || '').trim()).filter(Boolean)).map(domainPattern => ({
      domainPatterns: [domainPattern]
    }));
  }
  function patternOnlyKey(provider) {
    if (provider.regexPattern) return `url:${provider.regexPattern}`;
    return `domain:${(provider.domainPatterns || []).map(String).sort().join('\u0000')}`;
  }
  function providerGroupKey(provider) {
    const pattern = patternOnlyKey(provider);
    const settings = {
      methods: Array.isArray(provider.methods) ? provider.methods.map(value => String(value).toUpperCase()).sort() : [],
      resourceTypes: Array.isArray(provider.resourceTypes) ? provider.resourceTypes.map(String).sort() : [],
      block: provider.block === true,
      redirectTab: provider.redirectTab === true,
      // A blocking provider blocks before its rules run, so its History
      // API setting cannot be moved onto the individual rules.
      ...(provider.block === true ? { cleanHistory: provider.cleanHistory !== false } : {})
    };
    return `${pattern}\u0001${canonical(settings)}`;
  }
  function ruleEntriesWithIds(provider, section) {
    const entries = Array.isArray(provider?.[section]) ? provider[section] : [];
    const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(provider || {})[section] || [];
    return entries.map((entry, index) => {
      const rule =
        typeof entry === 'string'
          ? { matchPattern: entry, ...(assigned[index]?.id ? { id: assigned[index].id } : {}) }
          : isObject(entry)
            ? { ...clone(entry), ...(entry.id || !assigned[index]?.id ? {} : { id: assigned[index].id }) }
            : entry;
      if (isObject(rule) && typeof rule.cleanHistory !== 'boolean' && typeof provider.cleanHistory === 'boolean')
        rule.cleanHistory = provider.cleanHistory;
      return rule;
    });
  }
  function mergeRuleList(targetProvider, incomingProvider, section) {
    const target = ruleEntriesWithIds(targetProvider, section);
    const incoming = ruleEntriesWithIds(incomingProvider, section);
    const index = new Map();
    target.forEach((entry, position) =>
      index.set(
        canonical(
          Object.fromEntries(
            Object.entries(entry).filter(
              ([key]) => !['id', 'aliases', 'description', '_linkumoriActivationIds'].includes(key)
            )
          )
        ),
        position
      )
    );
    for (const entry of incoming) {
      const signature = canonical(
        Object.fromEntries(
          Object.entries(entry).filter(
            ([key]) => !['id', 'aliases', 'description', '_linkumoriActivationIds'].includes(key)
          )
        )
      );
      const position = index.get(signature);
      if (position === undefined) {
        index.set(signature, target.length);
        target.push(entry);
        continue;
      }
      const existing = target[position];
      const aliases = unique([
        ...(Array.isArray(existing.aliases) ? existing.aliases : []),
        ...(existing.id ? [existing.id] : []),
        ...(Array.isArray(entry.aliases) ? entry.aliases : []),
        ...(entry.id ? [entry.id] : [])
      ]).filter(id => id !== existing.id);
      if (aliases.length) existing.aliases = aliases;
      existing._linkumoriActivationIds = unique([
        ...(existing._linkumoriActivationIds || []),
        ...(entry._linkumoriActivationIds || [])
      ]);
    }
    targetProvider[section] = target;
  }
  function uniqueProviderName(providers, preferred) {
    if (!Object.prototype.hasOwnProperty.call(providers, preferred)) return preferred;
    let index = 1;
    while (Object.prototype.hasOwnProperty.call(providers, `${preferred}_${index}`)) index++;
    return `${preferred}_${index}`;
  }
  function addProviderGroups(output, source, options = {}) {
    const grouped = options.group !== false;
    for (const [sourceName, rawProvider] of Object.entries(source?.providers || {})) {
      if (!isObject(rawProvider) || rawProvider.active === false) continue;
      for (const pattern of providerPatterns(rawProvider)) {
        const provider = { ...clone(rawProvider), ...pattern };
        delete provider.domainPatterns;
        if (pattern.domainPatterns) provider.domainPatterns = pattern.domainPatterns;
        if (pattern.regexPattern) provider.regexPattern = pattern.regexPattern;
        if (pattern.hostHints) provider.hostHints = pattern.hostHints;
        else if (pattern.regexPattern) delete provider.hostHints;
        delete provider.active;
        const key = providerGroupKey(provider);
        const existingName = grouped ? Object.keys(output).find(name => output[name]._linkumoriGroupKey === key) : null;
        if (existingName) {
          if (provider.regexPattern) {
            const current = output[existingName].hostHints;
            if (!current || !provider.hostHints) delete output[existingName].hostHints;
            else
              output[existingName].hostHints = unique([
                ...(Array.isArray(current) ? current : [current]),
                ...(Array.isArray(provider.hostHints) ? provider.hostHints : [provider.hostHints])
              ]);
          }
          for (const section of RULE_LISTS)
            if (Array.isArray(provider[section])) mergeRuleList(output[existingName], provider, section);
          continue;
        }
        const preferred = sourceName;
        const name = uniqueProviderName(output, preferred);
        const copy = { ...provider };
        const scopes = [
          sourceName,
          ...providerPatterns(provider).map(item =>
            item.domainPatterns ? `domainPattern:${item.domainPatterns[0]}` : `regexPattern:${item.regexPattern}`
          )
        ];
        for (const section of RULE_LISTS)
          if (Array.isArray(copy[section])) {
            const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(provider)[section] || [];
            copy[section] = ruleEntriesWithIds(provider, section).map((entry, index) => {
              if (!isObject(entry)) return entry;
              const id = entry.id || assigned[index]?.id;
              entry._linkumoriActivationIds = unique([
                ...(entry._linkumoriActivationIds || []),
                ...scopes.filter(Boolean).map(scope => `${scope}::${id}`)
              ]);
              return entry;
            });
          }
        // Every rule now carries its original provider's choice. A
        // merged provider must not impose its first source's choice on
        // rules added by later sources.
        if (grouped && !copy.block) delete copy.cleanHistory;
        if (grouped)
          Object.defineProperty(copy, '_linkumoriGroupKey', { value: key, enumerable: false, configurable: true });
        output[name] = copy;
      }
    }
    return output;
  }
  function mergeRuleFiles(files) {
    const providers = {};
    for (const file of files || []) addProviderGroups(providers, file, { group: true });
    const metadata = [...(files || [])].reverse().find(file => file?.metadata)?.metadata || null;
    return { providers, ...(metadata ? { metadata: clone(metadata) } : {}) };
  }
  function stripRuleOrders(file) {
    const copy = clone(file || { providers: {} });
    for (const provider of Object.values(copy.providers || {}))
      for (const section of RULE_LISTS) {
        for (const entry of Array.isArray(provider?.[section]) ? provider[section] : [])
          if (isObject(entry)) delete entry.order;
      }
    return copy;
  }
  function disabledProviderPatterns() {
    const value = root.liveSettings?.customrules_import_exclusions;
    if (Array.isArray(value)) return new Set(value.map(String));
    if (isObject(value)) return new Set(Object.keys(value).filter(key => value[key]));
    return new Set();
  }
  function mergeCustomRules(baseRules, customRules = root.liveSettings?.custom_rules) {
    const base = {};
    addProviderGroups(base, baseRules, { group: false });
    const exclusions = disabledProviderPatterns();
    for (const name of Object.keys(base)) delete base[name]._linkumoriGroupKey;
    const custom = parseFile(customRules || { providers: {} }, { sourceKind: 'custom', sourceId: 'custom' });
    const customProviders = {};
    addProviderGroups(customProviders, custom, { group: false });
    const customPatternKeys = new Set();
    for (const provider of Object.values(customProviders))
      for (const pattern of providerPatterns(provider)) customPatternKeys.add(patternOnlyKey(pattern));
    const providers = {};
    let disabledProviders = 0,
      overriddenProviders = 0;
    for (const [name, provider] of Object.entries(base)) {
      const signature = patternOnlyKey(provider);
      const excluded = exclusions.has(signature) || exclusions.has(name);
      if (excluded) disabledProviders++;
      else if (customPatternKeys.has(signature)) overriddenProviders++;
      else providers[uniqueProviderName(providers, name)] = provider;
    }
    lastMergeCounts = { disabledProviders, overriddenProviders };
    for (const [name, provider] of Object.entries(customProviders)) {
      if (exclusions.has(patternOnlyKey(provider)) || exclusions.has(name)) continue;
      providers[uniqueProviderName(providers, name)] = provider;
    }
    return { providers, metadata: baseRules?.metadata || custom?.metadata || null };
  }
  function deriveCapabilities(file) {
    const found = new Set(root.LinkumoriRuleIds.deriveRuleFileCapabilities(file));
    const patchFile = root.LinkumoriRulePatches.patchesAsProviders(file?.patches);
    for (const capability of root.LinkumoriRuleIds.deriveRuleFileCapabilities(patchFile)) found.add(capability);
    return root.LinkumoriRuleIds.RULE_FILE_CAPABILITIES.filter(capability => found.has(capability));
  }
  function acceptedCapabilities(ruleURL) {
    const accepted = root.liveSettings?.remoteRuleCapabilities?.files?.[ruleURL]?.accepted;
    return [
      'strip',
      'rewrite',
      'except',
      ...(accepted?.includes('redirect') ? ['redirect'] : []),
      ...(accepted?.includes('block') ? ['block'] : [])
    ];
  }
  function legacyCacheRules(cache) {
    return cache && isObject(cache.rules) && isObject(cache.rules.providers) ? cache.rules : null;
  }
  async function loadRemoteSources() {
    if (!remoteRulesOn()) return noRemoteRules();
    const pairs = pairList();
    const previousCache = isObject(root.liveSettings?.remoteRulescache) ? root.liveSettings.remoteRulescache : {};
    const cacheSources = isObject(previousCache.sources) ? { ...previousCache.sources } : {};
    const health = {
      lastFetchAttemptAt: Date.now(),
      lastFetchSuccessAt: null,
      lastFailureReason: null,
      sources: [],
      collisions: [],
      rulePatches: []
    };
    const results = await Promise.all(
      pairs.map(async pair => {
        if (!isValidRemoteURL(pair.ruleURL) || !isValidRemoteURL(pair.hashURL)) {
          return { pair, error: 'Invalid address' };
        }
        try {
          const result = await fetchVerifiedPair(pair);
          const derived = deriveCapabilities(result.file);
          const accepted = acceptedCapabilities(pair.ruleURL);
          // Keep verified source text so a later offline load can apply
          // the user's current defaults, rather than yesterday's ones.
          cacheSources[pair.ruleURL] = { savedAt: Date.now(), raw: result.raw, file: result.file, derived };
          return { pair, file: result.file, derived, accepted, fresh: true };
        } catch (error) {
          const cachedSource = cacheSources[pair.ruleURL];
          let cached = cachedSource?.file;
          if (typeof cachedSource?.raw === 'string') {
            try {
              cached = parseFile(cachedSource.raw, {
                sourceKind: 'remote',
                sourceId: pair.ruleURL,
                allowPatchesOnly: true
              });
            } catch (_) {
              cached = null;
            }
          }
          if (cached) {
            const derived = cacheSources[pair.ruleURL].derived || deriveCapabilities(cached);
            return {
              pair,
              file: cached,
              derived,
              accepted: acceptedCapabilities(pair.ruleURL),
              fresh: false,
              cache: true,
              error: error.message
            };
          }
          return { pair, error: error.message || String(error) };
        }
      })
    );
    const loaded = [];
    const patchSets = [];
    for (const result of results) {
      const { pair } = result;
      if (!result.file) {
        health.sources.push({
          ruleURL: pair.ruleURL,
          hashURL: pair.hashURL,
          ok: false,
          error: result.error || 'No verified rule file or cache is available'
        });
        continue;
      }
      const accepted = result.accepted || acceptedCapabilities(pair.ruleURL);
      const restricted = root.LinkumoriRuleIds.restrictRuleFileCapabilities(result.file, accepted);
      loaded.push({
        ruleURL: pair.ruleURL,
        file: restricted,
        rawFile: result.file,
        derived: result.derived,
        accepted,
        cache: result.cache === true
      });
      if (Array.isArray(result.file.patches) && result.file.patches.length) {
        patchSets.push({
          source: pair.ruleURL,
          patches: result.file.patches,
          // The defaults the mode chose for this file, so a replacement rule
          // matches the file's other rules ("final"/"unified": the user's).
          defaults: result.file._linkumoriAppliedDefaults || result.file._linkumoriSourceDefaults || {},
          capabilities: accepted
        });
      }
      health.sources.push({
        ruleURL: pair.ruleURL,
        hashURL: pair.hashURL,
        ok: true,
        fromCache: result.cache === true,
        error: result.error || null,
        capabilities: result.derived,
        accepted
      });
      if (result.fresh) health.lastFetchSuccessAt = Date.now();
    }
    if (!health.lastFetchSuccessAt && health.sources.some(source => source.ok))
      health.lastFetchSuccessAt = previousCache.lastFetchSuccessAt || null;
    if (!health.sources.some(source => source.ok) && pairs.length)
      health.lastFailureReason =
        health.sources
          .map(source => source.error)
          .filter(Boolean)
          .join('; ') || 'No remote source loaded';
    const remoteRules = mergeRuleFiles(loaded.map(item => item.file));
    const legacyRules = !loaded.length ? legacyCacheRules(previousCache) : null;
    if (legacyRules) {
      const accepted = ['strip', 'rewrite', 'except'];
      if (pairs.length > 0 && pairs.every(pair => acceptedCapabilities(pair.ruleURL).includes('redirect')))
        accepted.push('redirect');
      if (pairs.length > 0 && pairs.every(pair => acceptedCapabilities(pair.ruleURL).includes('block')))
        accepted.push('block');
      const limited = root.LinkumoriRuleIds.restrictRuleFileCapabilities(legacyRules, accepted);
      for (const [name, provider] of Object.entries(limited.providers || {}))
        if (!remoteRules.providers[name]) remoteRules.providers[name] = provider;
    }
    if (loaded.some(item => !item.cache)) {
      root.liveSettings.remoteRulescache = {
        savedAt: Date.now(),
        lastFetchSuccessAt: health.lastFetchSuccessAt,
        sources: cacheSources,
        rules: remoteRules
      };
    }
    root.liveSettings.remoteRulesHealth = health;
    const patchResults = loaded.map(item => item);
    return { rules: remoteRules, patchSets, loaded, health, legacyCache: !!legacyRules, patchResults };
  }
  function collisionReport(file, label) {
    const result = [];
    for (const [name, provider] of Object.entries(file?.providers || {})) {
      const keyed = text => root.LinkumoriRulePipeline.isFilter(text);
      for (const issue of root.LinkumoriRuleIds.findRuleCollisions(provider, keyed, { ids: false }))
        result.push({ source: label, provider: name, ...issue });
      for (const issue of root.LinkumoriRuleIds.findReferralTextCollisions(provider, keyed))
        result.push({ source: label, provider: name, ...issue });
    }
    return result;
  }
  function applyPatches(rules, patchSets, health) {
    const result = root.LinkumoriRulePatches.applyRulePatches(rules, patchSets, {
      getScopeIds: (name, provider) => [
        name,
        ...providerPatterns(provider).map(pattern =>
          pattern.domainPatterns ? `domainPattern:${pattern.domainPatterns[0]}` : `regexPattern:${pattern.regexPattern}`
        )
      ],
      attachActivationIds: (name, provider) => attachActivationIds(name, provider)
    });
    if (health) health.rulePatches = result.results;
    return result.rules;
  }
  function skippedPatches(patchSets, reason) {
    return (patchSets || []).flatMap(set =>
      (set.patches || []).map(patch => ({
        source: set.source || null,
        target: patch.target,
        section: patch.section,
        providers: [],
        status: 'skipped',
        message: reason
      }))
    );
  }
  function attachActivationIds(name, provider) {
    const copy = clone(provider);
    const pins = (root.liveSettings?.linkumori_rule_id_pins || []).filter(pin => pin?.provider === name);
    const pinnedIds = root.LinkumoriRulePins?.resolveProviderPins?.(copy, pins)?.overrides || new Map();
    const scopes = [
      name,
      ...providerPatterns(copy).map(pattern =>
        pattern.domainPatterns ? `domainPattern:${pattern.domainPatterns[0]}` : `regexPattern:${pattern.regexPattern}`
      )
    ];
    for (const section of RULE_LISTS) {
      const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(copy)[section] || [];
      copy[section] = (Array.isArray(copy[section]) ? copy[section] : []).map((entry, index) => {
        const rule = typeof entry === 'string' ? { matchPattern: entry } : isObject(entry) ? { ...entry } : entry;
        if (!isObject(rule)) return rule;
        const text = String(rule.matchPattern || '');
        const pinned = pinnedIds.get(`${section}\u0000${text}`);
        if (!rule.id && (pinned || assigned[index]?.id)) rule.id = pinned || assigned[index].id;
        const ids = unique([
          ...(Array.isArray(rule._linkumoriActivationIds) ? rule._linkumoriActivationIds : []),
          ...scopes.filter(Boolean).map(scope => `${scope}::${rule.id}`)
        ]);
        rule._linkumoriActivationIds = ids;
        return rule;
      });
    }
    return copy;
  }
  function setRulesLoadState(value) {
    root.liveSettings.rulesLoadState = value;
  }
  function fallbackRules() {
    return {
      providers: {
        'fallback-google': {
          domainPatterns: ['||google.*^'],
          rules: ['utm_source', 'utm_medium', 'utm_campaign', 'gclid']
        },
        'fallback-meta': { domainPatterns: ['||facebook.com^', '||instagram.com^'], rules: ['fbclid', 'igshid'] },
        'fallback-twitter': { domainPatterns: ['||twitter.com^', '||x.com^'], rules: ['s', 't'] }
      }
    };
  }
  async function loadBundledRules() {
    let builtIn = { providers: {} },
      remote = noRemoteRules();
    let builtInLoaded = false;
    if (root.liveSettings.builtInRulesEnabled) {
      try {
        builtIn = await bundledFile();
        builtInLoaded = true;
      } catch (error) {
        root.liveSettings.ruleLoadError = error.message || String(error);
      }
    }
    if (remoteRulesOn()) {
      remote = await loadRemoteSources();
      // Turned off while the files were downloading: use none of them.
      if (!remoteRulesOn()) remote = noRemoteRules();
    }

    const hasRemoteProviders = Object.keys(remote.rules?.providers || {}).length > 0;
    const hasRemoteSources = remote.loaded.length > 0 || remote.legacyCache === true;
    const everyRemoteIsPatchOnly =
      remote.loaded.length > 0 &&
      remote.loaded.every(item => Object.keys(item.file.providers || {}).length === 0 && item.file.patches?.length);
    let selected = { providers: {} };
    let appliedPatchSets = [];
    // The written files the selection is made from, for the counts pages show.
    let sourceFiles = [];
    const remoteFiles = remote.loaded.map(item => item.file);
    if (root.liveSettings.remoteRulesEnabled && hasRemoteSources) {
      if (everyRemoteIsPatchOnly) {
        selected = builtInLoaded ? builtIn : { providers: {} };
        sourceFiles = builtInLoaded ? [builtIn] : [];
        appliedPatchSets = remote.patchSets;
        setRulesLoadState(builtInLoaded ? 'remote_patch_only_built_in' : 'remote_patch_only_no_built_in');
      } else if (!root.liveSettings.overloadModeEnabled) {
        selected = remote.rules;
        sourceFiles = remoteFiles.length ? remoteFiles : [remote.rules];
        appliedPatchSets = remote.patchSets;
        setRulesLoadState(
          remote.health.sources.some(source => source.ok && !source.fromCache)
            ? 'remote_verified'
            : 'cache_remote_rules_after_remote_failure'
        );
      } else if (root.liveSettings.overloadModeStrategy === 'patch-only') {
        selected = builtInLoaded ? builtIn : { providers: {} };
        sourceFiles = builtInLoaded ? [builtIn] : [];
        appliedPatchSets = remote.patchSets;
        setRulesLoadState('remote_built_in_patched');
      } else if (root.liveSettings.overloadModeStrategy === 'merge-only') {
        selected = mergeRuleFiles([
          ...(builtInLoaded ? [root.liveSettings.overloadModeStripRuleOrder ? stripRuleOrders(builtIn) : builtIn] : []),
          ...(root.liveSettings.overloadModeStripRuleOrder ? [stripRuleOrders(remote.rules)] : [remote.rules])
        ]);
        sourceFiles = [...(builtInLoaded ? [builtIn] : []), ...(remoteFiles.length ? remoteFiles : [remote.rules])];
        remote.health.rulePatches = skippedPatches(remote.patchSets, 'patches are disabled by the merge-only strategy');
        setRulesLoadState('remote_built_in_merged');
      } else {
        selected = mergeRuleFiles([
          ...(builtInLoaded ? [root.liveSettings.overloadModeStripRuleOrder ? stripRuleOrders(builtIn) : builtIn] : []),
          ...(root.liveSettings.overloadModeStripRuleOrder ? [stripRuleOrders(remote.rules)] : [remote.rules])
        ]);
        sourceFiles = [...(builtInLoaded ? [builtIn] : []), ...(remoteFiles.length ? remoteFiles : [remote.rules])];
        appliedPatchSets = remote.patchSets;
        setRulesLoadState('remote_built_in_merged');
      }
    } else if (builtInLoaded) {
      selected = builtIn;
      sourceFiles = [builtIn];
      setRulesLoadState(
        root.liveSettings.remoteRulesEnabled && pairList().length ? 'remote_failed' : 'bundled_rules_loaded'
      );
    } else if (root.liveSettings.remoteRulesEnabled && legacyCacheRules(root.liveSettings.remoteRulescache)) {
      selected = legacyCacheRules(root.liveSettings.remoteRulescache);
      sourceFiles = [selected];
      setRulesLoadState('cache_remote_rules_after_bundled_failure');
    } else if (root.liveSettings.builtInRulesEnabled) {
      selected = fallbackRules();
      sourceFiles = [selected];
      setRulesLoadState('fallback_rules_used');
    } else {
      setRulesLoadState('custom_only_no_rules');
    }

    if (appliedPatchSets.length)
      selected = applyPatches(selected, appliedPatchSets, root.liveSettings.remoteRulesHealth);
    const collisionResults = [
      ...(builtInLoaded ? collisionReport(builtIn, 'built-in') : []),
      ...remote.loaded.flatMap(item => collisionReport(item.file, item.ruleURL)),
      ...collisionReport(selected, 'merged')
    ];
    if (root.liveSettings.remoteRulesHealth) root.liveSettings.remoteRulesHealth.collisions = collisionResults;
    const hasCustomProviders = Object.keys(root.liveSettings.custom_rules?.providers || {}).length > 0;
    lastMergeCounts = { disabledProviders: 0, overriddenProviders: 0 };
    selected = mergeCustomRules(selected, root.liveSettings.custom_rules);
    if (hasCustomProviders) {
      const baseStatus = root.liveSettings.rulesLoadState;
      if (baseStatus === 'remote_built_in_merged') root.liveSettings.rulesLoadState = 'remote_built_in_merged_custom';
      else if (baseStatus === 'cache_remote_built_in_merged')
        root.liveSettings.rulesLoadState = 'cache_remote_built_in_merged_custom';
      else if (baseStatus === 'cache_remote_rules_after_remote_failure')
        root.liveSettings.rulesLoadState = 'cache_remote_custom_rules_after_remote_failure';
      else if (baseStatus === 'cache_remote_rules_after_bundled_failure')
        root.liveSettings.rulesLoadState = 'cache_remote_custom_rules_after_bundled_failure';
      else if (baseStatus === 'remote_verified') root.liveSettings.rulesLoadState = 'remote_custom_rules_merged';
      else if (baseStatus === 'custom_only_no_rules') root.liveSettings.rulesLoadState = 'custom_only_loaded';
      else if (baseStatus === 'remote_failed' || baseStatus === 'bundled_rules_loaded')
        root.liveSettings.rulesLoadState = 'custom_rules_merged';
    }
    selected = { ...selected, metadata: selected.metadata || builtIn.metadata || remote.rules.metadata || null };
    root.liveSettings.LinkumoriRulesData = selected;
    root.liveSettings.rulesMetadata = selected.metadata;
    root.liveSettings.rulesHash = await root.LinkumoriRuntime.sha256Hex(canonical(selected)).catch(() => '');
    const written = writtenCounts(sourceFiles);
    const writtenCustom = writtenCounts([root.liveSettings.custom_rules]);
    root.liveSettings.mergeStats = {
      // Providers and rules as written in the files in use plus custom rules;
      // providerCount is the runtime count after pattern splitting.
      writtenProviders: written.providers + writtenCustom.providers,
      writtenRules: written.rules + writtenCustom.rules,
      customRules: writtenCustom.rules,
      source: hasRemoteProviders ? 'remote' : builtInLoaded ? 'built-in' : hasCustomProviders ? 'custom' : 'built-in',
      providerCount: Object.keys(selected.providers || {}).length,
      builtInProviders: builtInLoaded ? Object.keys(builtIn.providers || {}).length : 0,
      remoteProviders: Object.keys(remote.rules?.providers || {}).length,
      customProviders: Object.keys(root.liveSettings.custom_rules?.providers || {}).length,
      collisions: collisionResults.length,
      disabledProviders: lastMergeCounts.disabledProviders,
      overriddenProviders: lastMergeCounts.overriddenProviders,
      hasCustomRules: Object.keys(root.liveSettings.custom_rules?.providers || {}).length > 0,
      rulesLoadState: root.liveSettings.rulesLoadState
    };
    lastRawFiles = {
      builtIn: builtInLoaded ? clone(builtIn._linkumoriSourceDefaults || {}) : null,
      remote: remote.loaded.map(item => ({
        ruleURL: item.ruleURL,
        defaults: clone(item.rawFile._linkumoriSourceDefaults || {})
      }))
    };
    root.updateProviderData?.();
    await root.LinkumoriSettings.save([
      'LinkumoriRulesData',
      'remoteRulescache',
      'remoteRulesHealth',
      'rulesLoadState',
      'rulesMetadata',
      'rulesHash',
      'mergeStats'
    ]);
    return selected;
  }
  async function reloadCustomRules() {
    return loadBundledRules();
  }
  async function refreshRemoteRulesNow() {
    return loadBundledRules();
  }
  function getRemoteRulesHealth() {
    return clone(root.liveSettings.remoteRulesHealth || {});
  }
  function getRuleDefaultsStatus() {
    const overrides = sourceOverrides();
    return {
      mode: root.LinkumoriRuleDefaults.normalizeRuleDefaultsMode(root.liveSettings.ruleDefaultsMode),
      userDefaults: clone(root.liveSettings.userRuleDefaults || {}),
      sourceOverrides: clone(overrides),
      overloadModeEnabled: root.liveSettings.overloadModeEnabled === true,
      builtIn: lastRawFiles.builtIn === null ? null : clone(lastRawFiles.builtIn),
      remote: clone(lastRawFiles.remote || [])
    };
  }
  async function acceptRemoteRuleCapabilities(ruleURL, capabilities) {
    if (!isValidRemoteURL(ruleURL)) throw new Error('Invalid remote rule address');
    const files = clone(root.liveSettings.remoteRuleCapabilities?.files || {});
    const accepted = unique(capabilities).filter(value => ['redirect', 'block'].includes(value));
    files[ruleURL] = { accepted };
    root.liveSettings.remoteRuleCapabilities = { files };
    await root.LinkumoriSettings.save('remoteRuleCapabilities');
    return refreshRemoteRulesNow();
  }

  Object.assign(root, {
    loadBundledRules,
    reloadCustomRules,
    refreshRemoteRulesNow,
    getRemoteRulesHealth,
    getRuleDefaultsStatus,
    acceptRemoteRuleCapabilities,
    mergeCustomRules,
    getBundledRulesOnly: bundledFile
  });
  root.LinkumoriRuleSources = Object.freeze({
    loadBundledRules,
    reloadCustomRules,
    refreshRemoteRulesNow,
    getRemoteRulesHealth,
    getRuleDefaultsStatus,
    acceptRemoteRuleCapabilities,
    mergeCustomRules,
    parseFile,
    merge: (a, b) => mergeRuleFiles([a, b]),
    loadRemoteSources,
    isValidRemoteURL,
    attachActivationIds
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
