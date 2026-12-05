/*
 * Linkumori — src/background/linkumori_engine.js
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
 * Linkumori request engine, following docs/runtime-architecture.md and CLN 1.0.
 */
(function (root) {
  'use strict';
  let providers = [];
  let registry = null;
  let requestListenerAttached = false;
  const temporaryTabWhitelist = new Map();
  root.providerSnapshotState = [];

  function buildProviders(data) {
    const source = data?.providers && typeof data.providers === 'object' ? data.providers : {};
    const runtimeDefinitions = Object.fromEntries(
      Object.entries(source).map(([name, definition]) => [
        name,
        root.LinkumoriRuleSources?.attachActivationIds?.(name, definition || {}) || definition || {}
      ])
    );
    providers = Object.entries(runtimeDefinitions).map(([name, definition]) => new root.Provider(name, definition));
    registry = root.LinkumoriProviderRegistry.build(providers);
    const ruleIds = {};
    for (const [providerName, definition] of Object.entries(runtimeDefinitions)) {
      const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(definition || {});
      for (const section of root.LinkumoriRuleIds.RULE_ID_SECTIONS) {
        const entries = Array.isArray(definition?.[section]) ? definition[section] : [];
        entries.forEach((entry, index) => {
          const assignment = assigned[section]?.[index];
          if (!assignment?.id) return;
          const match = typeof entry === 'string' ? entry : entry?.matchPattern || '';
          const runtimeRuleId = `${providerName}::${assignment.id}`;
          ruleIds[runtimeRuleId] = {
            providerName,
            id: assignment.id,
            runtimeRuleId,
            generated: assignment.generated,
            section,
            kind: section,
            match,
            activationIds: [runtimeRuleId]
          };
        });
      }
    }
    const disabledRules = {};
    for (const runtimeRuleId of root.liveSettings?.linkumori_disabled_rule_ids || []) {
      const rule = ruleIds[runtimeRuleId];
      if (rule) disabledRules[runtimeRuleId] = { ...rule, disabledActivationIds: rule.activationIds };
    }
    root.providerSnapshotState = { ruleIds, disabledRules, rulePins: { orphaned: [] } };
    root.providers = providers;
    return providers;
  }
  function updateProviderData() {
    buildProviders(root.liveSettings?.LinkumoriRulesData || { providers: {} });
  }
  const hostPatterns = () => root.LinkumoriHostPatterns;
  function normalizeHost(value) {
    return hostPatterns()?.normalizeEntry(value) || '';
  }
  function hostOfUrl(value) {
    try {
      return new URL(String(value || '')).hostname;
    } catch (_) {
      return '';
    }
  }
  function listHasHost(entries, host) {
    return !!host && !!hostPatterns()?.listMatches(entries, host);
  }
  function requestPageURLs(request) {
    const supplied = [request.documentUrl, request.originUrl, request.initiator, request.referrer];
    const tracked = root.requestContextManager?.getContextURLs(request) || [];
    return Array.from(
      new Set([...supplied, ...tracked].filter(value => /^https?:\/\//i.test(String(value || ''))).map(String))
    );
  }
  function urlWhitelisted(url, tabId) {
    const host = hostOfUrl(url);
    if (!host) return false;
    if (listHasHost(root.liveSettings?.userWhitelist, host)) return true;
    return Number.isInteger(tabId) && tabId >= 0 && listHasHost(temporaryTabWhitelist.get(tabId), host);
  }
  // A request is whitelisted by its own host, and a subresource also by the
  // pages it belongs to. A top-level navigation ignores where it came from.
  function isWhitelisted(urlOrRequest, details = null) {
    const request = typeof urlOrRequest === 'string' ? { ...(details || {}), url: urlOrRequest } : urlOrRequest || {};
    const tabId = Number.isInteger(request.tabId) ? request.tabId : -1;
    if (urlWhitelisted(request.url, tabId)) return true;
    if (!request.type || request.type === 'main_frame' || request.type === 'history') return false;
    return requestPageURLs(request).some(url => urlWhitelisted(url, tabId));
  }
  function addToWhitelist(value) {
    const host = normalizeHost(value);
    if (!host) return false;
    const entries = Array.isArray(root.liveSettings.userWhitelist) ? root.liveSettings.userWhitelist.slice() : [];
    if (
      entries.some(item => normalizeHost(typeof item === 'string' ? item : item?.domain || item?.host || '') === host)
    )
      return false;
    entries.push(host);
    root.liveSettings.userWhitelist = entries;
    return Promise.resolve(root.LinkumoriSettings.save('userWhitelist')).then(() => true);
  }
  function removeFromWhitelist(value) {
    const host = normalizeHost(value);
    const before = Array.isArray(root.liveSettings.userWhitelist) ? root.liveSettings.userWhitelist : [];
    root.liveSettings.userWhitelist = before.filter(item => {
      const text = typeof item === 'string' ? item : item?.domain || item?.host || '';
      return text !== value && normalizeHost(text) !== host;
    });
    return Promise.resolve(root.LinkumoriSettings.save('userWhitelist')).then(() => true);
  }
  // Accepts (domain, tabId) and the popup's (tabId, domain).
  function tabArgs(a, b) {
    return typeof a === 'number' || (/^\d+$/.test(String(a)) && typeof b === 'string')
      ? [Number(a), b]
      : [Number(b), a];
  }
  function addToTemporaryTabWhitelist(a, b) {
    const [tabId, value] = tabArgs(a, b);
    const host = normalizeHost(value);
    if (!Number.isInteger(tabId) || tabId < 0 || !host) return false;
    const entries = temporaryTabWhitelist.get(tabId) || [];
    if (!entries.includes(host)) entries.push(host);
    temporaryTabWhitelist.set(tabId, entries);
    return true;
  }
  function removeFromTemporaryTabWhitelist(a, b) {
    const [tabId, value] = tabArgs(a, b);
    if (!Number.isInteger(tabId) || tabId < 0) return false;
    const host = normalizeHost(value),
      entries = temporaryTabWhitelist.get(tabId) || [];
    const next = entries.filter(item => item !== host);
    if (next.length) temporaryTabWhitelist.set(tabId, next);
    else temporaryTabWhitelist.delete(tabId);
    return true;
  }
  function getTemporaryTabWhitelistForTab(tabId) {
    return (temporaryTabWhitelist.get(Number(tabId)) || []).slice();
  }
  root.browser?.tabs?.onRemoved?.addListener(tabId => temporaryTabWhitelist.delete(tabId));

  function isTemporarilyPaused() {
    const until = Number(root.liveSettings.temporaryPauseUntil || 0);
    if (until > 0 && Date.now() >= until) {
      root.liveSettings.temporaryPauseUntil = 0;
      root.LinkumoriSettings.save('temporaryPauseUntil');
    }
    return until > Date.now() || root.liveSettings.pauseUntilRestart === true;
  }
  function getTemporaryPauseState() {
    const until = Number(root.liveSettings.temporaryPauseUntil || 0);
    return {
      isPaused: isTemporarilyPaused(),
      until: until || null,
      remainingMs: Math.max(0, until - Date.now()),
      mode: root.liveSettings.pauseUntilRestart ? 'restart' : until > Date.now() ? 'until' : 'none'
    };
  }
  async function pauseCleaningTemporarily(minutes = 5) {
    const duration = Math.max(1, Math.min(1440, Number(minutes) || 5));
    root.liveSettings.temporaryPauseUntil = Date.now() + duration * 60000;
    root.liveSettings.pauseUntilRestart = false;
    await root.LinkumoriSettings.save(['temporaryPauseUntil', 'pauseUntilRestart']);
    return getTemporaryPauseState();
  }
  async function pauseCleaningUntilRestart() {
    root.liveSettings.pauseUntilRestart = true;
    root.liveSettings.temporaryPauseUntil = 0;
    await root.LinkumoriSettings.save(['pauseUntilRestart', 'temporaryPauseUntil']);
    return getTemporaryPauseState();
  }
  async function resumeCleaningNow() {
    root.liveSettings.pauseUntilRestart = false;
    root.liveSettings.temporaryPauseUntil = 0;
    await root.LinkumoriSettings.save(['pauseUntilRestart', 'temporaryPauseUntil']);
    return getTemporaryPauseState();
  }

  // The @@$removeparam filters of every provider whose patterns match a page
  // this subresource belongs to (CLN 1.0 §Page exceptions). A top-level
  // navigation has no page of its own yet.
  function getGlobalRemoveParamExceptions(url, request) {
    if (!request.type || request.type === 'main_frame' || request.type === 'history') return [];
    const pages = requestPageURLs(request);
    if (!pages.length) return [];
    const seen = new Set(),
      exceptions = [];
    for (const page of pages) {
      for (const provider of root.LinkumoriProviderRegistry.candidates(registry, page)) {
        if (seen.has(provider)) continue;
        seen.add(provider);
        const matching = pages.filter(candidate => provider.matchURL(candidate));
        if (!matching.length) continue;
        exceptions.push(...root.LinkumoriProviderCleaner.globalRemoveParamExceptions(provider, matching, request, url));
      }
    }
    return exceptions;
  }
  function cleanPass(url, request, options = {}) {
    const candidates = root.LinkumoriProviderRegistry.candidates(registry, url);
    let globalExceptions;
    const scopedRequest = {
      ...request,
      _linkumoriGlobalRemoveParamExceptions: () =>
        globalExceptions || (globalExceptions = getGlobalRemoveParamExceptions(url, request))
    };
    let current = url,
      last = null;
    for (const provider of candidates) {
      if (!provider.matchRequestURL({ ...scopedRequest, url: current })) continue;
      const result = root.LinkumoriProviderCleaner.cleanProviderURL(provider, current, scopedRequest);
      if (result.blocked && root.liveSettings.providerBlockingEnabled === false) continue;
      if (result.blocked || result.changed) {
        const match = result.match || {};
        options.trace?.push({
          providerName: provider.name,
          patternType: match.patternType || null,
          patternValue: match.patternValue || result.pattern || null,
          matchedRuleSection: match.matchedRuleSection || null,
          matchedRule: match.matchedRule || result.rule || null,
          matchedRuleId: match.matchedRuleId || null,
          matchedRuleDisableId: match.matchedRuleDisableId || null,
          action: result.blocked ? 'cancel' : result.redirected ? 'redirect' : match.action || 'rule',
          iteration: options.iteration || 1,
          before: current,
          after: result.blocked ? current : result.url || current,
          // Older names, still read by the editor.
          provider: provider.name,
          rule: result.rule || '',
          pattern: result.pattern || ''
        });
      }
      if (result.blocked) return { ...result, url: current, provider: provider.name };
      if (!result.changed) continue;
      last = { ...result, provider: provider.name };
      current = result.url;
      if (result.redirected || !options.allProviders) return last;
    }
    return last ? { ...last, url: current, changed: current !== url } : { url, changed: false };
  }
  function cleaningGated(url, request) {
    if (!root.isCleaningStarted?.()) return true;
    if (root.liveSettings.cleaningEnabled === false || isTemporarilyPaused()) return true;
    if (root.liveSettings.skipLocalNetwork && root.LinkumoriUrlFacts.isLocalNetwork(url)) return true;
    return isWhitelisted({ ...request, url });
  }
  function cleanUrl(input, request = {}, options = {}) {
    let current = String(input || '');
    if (!/^https?:\/\//i.test(current)) return { url: current, changed: false };
    try {
      new URL(current);
    } catch (_) {
      return { url: current, changed: false };
    }
    if (root.liveSettings.skipLocalNetwork && root.LinkumoriUrlFacts.isLocalNetwork(current))
      return { url: current, changed: false };
    if (!options.ignoreGates && cleaningGated(current, request)) return { url: current, changed: false };
    request = {
      ...request,
      type: request.type || 'main_frame',
      _linkumoriAppliedRewrites:
        request._linkumoriAppliedRewrites instanceof Set ? request._linkumoriAppliedRewrites : new Set()
    };
    const passOptions = { allProviders: options.allProviders ?? options.ignoreGates === true, trace: options.trace };
    const seen = new Set([current]);
    const unbounded = root.liveSettings.unboundedCyclesEnabled === true;
    const limit = root.LinkumoriCleaningCycles?.LIMIT || 10;
    let redirected = false,
      redirectTab = false,
      rule = '',
      provider = '',
      pattern = '',
      match = null;
    for (let cycle = 0; unbounded || cycle < limit; cycle++) {
      // A redirect can enter a site that the original request did not name.
      // Keep its local-network and whitelist protections on later passes too.
      if (root.liveSettings.skipLocalNetwork && root.LinkumoriUrlFacts.isLocalNetwork(current)) break;
      if ((!options.ignoreGates || options.respectDestinationGates) && isWhitelisted({ ...request, url: current }))
        break;
      passOptions.iteration = cycle + 1;
      const decision = cleanPass(current, { ...request, url: current }, passOptions);
      if (decision.blocked) return { ...decision, url: input, originalUrl: input, changed: false, blocked: true };
      if (!decision.changed || decision.url === current) break;
      if (decision.redirected) {
        redirected = true;
        redirectTab = redirectTab || decision.redirectTab === true;
      }
      rule ||= decision.rule || '';
      provider ||= decision.provider || '';
      pattern ||= decision.pattern || '';
      match ||= decision.match || null;
      const loop = seen.has(decision.url);
      current = decision.url;
      if (loop) break;
      seen.add(current);
    }
    return { url: current, changed: current !== input, redirected, redirectTab, rule, provider, pattern, match };
  }
  // Cleaning outside a browser request (cleaning tool, copied links, History
  // API updates): every provider in turn, whatever the on/off settings, as
  // the callers check those themselves where they apply.
  async function cleanLink(url, request = {}) {
    const details = request && typeof request === 'object' ? request : {};
    return cleanUrl(url, { method: 'GET', type: 'main_frame', ...details }, { ignoreGates: true, allProviders: true });
  }
  function blockedPageURL(url) {
    return root.browser.runtime.getURL(`ui/html/site-blocked-alert.html?url=${encodeURIComponent(url)}`);
  }
  function logMatch(details, result, category = 'provider') {
    const provider = providers.find(item => item.name === (result.match?.providerName || result.provider));
    return {
      ...(result.match || {}),
      providerName: result.match?.providerName || result.provider || null,
      patternValue: result.match?.patternValue || result.pattern || null,
      logCategory: category,
      requestMethod: details.method || null,
      requestType: details.type || null,
      providerMethods: provider ? provider.getMethods() : null,
      providerResourceTypes: provider ? provider.getResourceTypes() : null,
      tabId: Number.isInteger(details.tabId) ? details.tabId : -1,
      frameId: Number.isInteger(details.frameId) ? details.frameId : null,
      resourceURL: details.url,
      aliasURL: details.linkumoriAliasURL || null,
      cname: details.linkumoriCNAME || null
    };
  }
  function applyRequestDecision(details, result, options = {}) {
    const quiet = options.quiet === true;
    if (result.blocked) {
      if (!quiet) {
        root.LinkumoriActivity.countCleaned();
        root.LinkumoriToolbar.countTabCleaning(details.tabId);
        root.LinkumoriToolbar.refreshBadge(details.tabId);
        root.LinkumoriActivity.record(
          details.url,
          details.url,
          root.LinkumoriRuntime.message('linkumori_log_domain_blocked') || result.rule || 'blocked',
          logMatch(details, result),
          { ...details, action: 'blocked' }
        );
      }
      if (details.type === 'main_frame' && details.tabId >= 0 && !quiet) {
        Promise.resolve(root.browser.tabs.update(details.tabId, { url: blockedPageURL(details.url) })).catch(() => {});
      }
      return { cancel: true };
    }
    if (!result.changed) return undefined;
    if (!quiet) {
      root.LinkumoriActivity.countCleaned();
      root.LinkumoriToolbar.countTabCleaning(details.tabId);
      root.LinkumoriToolbar.refreshBadge(details.tabId);
      root.LinkumoriActivity.record(
        details.url,
        result.url,
        result.match?.matchedRule || result.rule || 'cleaned',
        logMatch(details, result),
        { ...details, action: result.redirected ? 'redirected' : 'modified' }
      );
      if (result.redirectTab && details.type === 'main_frame' && details.tabId >= 0) {
        Promise.resolve(root.browser.tabs.update(details.tabId, { url: result.url })).catch(() => {});
        return { cancel: true };
      }
    }
    return { redirectUrl: result.url };
  }
  // Ping blocking is a feature, not a rule: it cancels these types only.
  // Which types rules clean comes from the rules (see linkumori_storage_state.js).
  function pingTypes() {
    return root.LinkumoriStorageState?.PING_REQUEST_TYPES || ['ping', 'beacon'];
  }
  // Cleaning state of each request across its redirects (webRequest keeps
  // the requestId): which rewrites applied and the URL it settled on, so a
  // rewrite is not applied again to its own output and the final URL the
  // browser requests is not cleaned twice (CLN 1.0 §Termination).
  const requestStates = new Map();
  const MAX_REQUEST_STATES = 2000;
  function requestState(details) {
    const id = details?.requestId;
    if (id === undefined || id === null || id === '') return { rewrites: new Set(), settledUrl: undefined };
    let state = requestStates.get(id);
    if (!state) {
      if (requestStates.size >= MAX_REQUEST_STATES) requestStates.delete(requestStates.keys().next().value);
      state = { rewrites: new Set(), settledUrl: undefined };
      requestStates.set(id, state);
    }
    return state;
  }
  function forgetRequest(details) {
    if (details?.requestId !== undefined) requestStates.delete(details.requestId);
  }
  // One request, with no CNAME replay: what the browser would get.
  function evaluateRequest(details, options = {}) {
    if (!details || typeof details.url !== 'string' || !/^https?:\/\//i.test(details.url)) return undefined;
    if (!options.quiet && !root.isCleaningStarted?.()) return undefined;
    if (isTemporarilyPaused() || root.liveSettings.cleaningEnabled === false) return undefined;
    if (root.liveSettings.skipLocalNetwork && root.LinkumoriUrlFacts.isLocalNetwork(details.url)) return undefined;
    if (isWhitelisted(details)) {
      // The Linkumori add-on records each request a whitelist entry let through.
      if (!options.quiet)
        root.LinkumoriActivity.record(
          details.url,
          details.url,
          root.LinkumoriRuntime.message('linkumori_log_whitelist_bypass') || 'whitelist-bypass',
          logMatch(details, {}, 'feature'),
          { ...details, action: 'allowed' }
        );
      return undefined;
    }
    if (!options.quiet) root.LinkumoriActivity.countChecked(root.LinkumoriUrlFacts.parameterCount(details.url) || 0);
    if (root.liveSettings.pingBlockingEnabled && pingTypes().includes(details.type)) {
      if (!options.quiet) {
        root.LinkumoriActivity.record(
          details.url,
          details.url,
          root.LinkumoriRuntime.message('linkumori_log_ping_blocked') || 'ping-blocking',
          logMatch(details, {}, 'feature'),
          { ...details, action: 'blocked' }
        );
        root.LinkumoriToolbar.countTabCleaning(details.tabId);
        root.LinkumoriToolbar.refreshBadge(details.tabId);
      }
      return { cancel: true };
    }
    const state = requestState(details);
    if (state.settledUrl !== undefined) {
      const settled = state.settledUrl;
      state.settledUrl = undefined;
      if (settled === details.url) return undefined;
    }
    const context = {
      ...details,
      documentUrl: details.documentUrl || '',
      originUrl: details.originUrl || '',
      _linkumoriAppliedRewrites: state.rewrites
    };
    const result = cleanUrl(details.url, context, {
      ignoreGates: true,
      allProviders: false,
      respectDestinationGates: true
    });
    if (result.changed && !result.blocked && !result.redirectTab) state.settledUrl = result.url;
    return applyRequestDecision(details, result, options);
  }
  function rememberRequestContext(details) {
    if (!details || !(details.tabId >= 0)) return;
    if (details.type === 'main_frame') root.requestContextManager?.setTabURL(details.tabId, details.url);
    else if (details.type === 'sub_frame')
      root.requestContextManager?.remember?.(details.tabId, details.frameId, details.url, details.parentFrameId);
  }
  function requestHandler(details) {
    if (!root.isCleaningStarted()) return undefined;
    rememberRequestContext(details);
    const decision = evaluateRequest(details);
    if (decision && (decision.cancel === true || typeof decision.redirectUrl === 'string')) return decision;
    if (!root.liveSettings.linkumoriCNAMEUncloakEnabled || !root.LinkumoriDNS?.replayCNAMEIfNeeded) return decision;
    if (isTemporarilyPaused() || root.liveSettings.cleaningEnabled === false || isWhitelisted(details)) return decision;
    return root.LinkumoriDNS.replayCNAMEIfNeeded(details, alias => {
      const result = cleanUrl(alias.url, alias, { ignoreGates: true, respectDestinationGates: true });
      if (result.blocked) return { cancel: true };
      return result.changed ? { redirectUrl: result.url } : {};
    }).then(
      replay => {
        if (replay?.cancel) return applyRequestDecision(details, { blocked: true, rule: 'cname-provider' });
        if (replay?.redirectUrl) {
          root.LinkumoriActivity.countCleaned();
          root.LinkumoriToolbar.countTabCleaning(details.tabId);
          root.LinkumoriToolbar.refreshBadge(details.tabId);
          root.LinkumoriActivity.record(
            details.url,
            replay.redirectUrl,
            'cname-cleaning',
            { ...logMatch(details, {}), cname: replay.cname || null },
            details
          );
          return { redirectUrl: replay.redirectUrl };
        }
        return decision;
      },
      () => decision
    );
  }
  function startCleaning() {
    if (!root.hasPopupConsentForStartup()) return false;
    updateProviderData();
    root.requestContextManager?.init();
    root.linkumoriStarted = true;
    if (!requestListenerAttached) {
      // Every type is listened to: rules limit themselves with resourceTypes
      // and so do providers.
      root.browser.webRequest.onBeforeRequest.addListener(requestHandler, { urls: ['http://*/*', 'https://*/*'] }, [
        'blocking'
      ]);
      root.browser.webRequest.onCompleted?.addListener(forgetRequest, { urls: ['http://*/*', 'https://*/*'] });
      root.browser.webRequest.onErrorOccurred?.addListener(forgetRequest, { urls: ['http://*/*', 'https://*/*'] });
      requestListenerAttached = true;
    }
    root.LinkumoriToolbar.refreshBadge();
    return true;
  }
  function stopCleaning() {
    root.linkumoriStarted = false;
    if (requestListenerAttached) {
      root.browser.webRequest.onBeforeRequest.removeListener(requestHandler);
      root.browser.webRequest.onCompleted?.removeListener(forgetRequest);
      root.browser.webRequest.onErrorOccurred?.removeListener(forgetRequest);
      requestListenerAttached = false;
    }
    requestStates.clear();
  }
  function buildEditorProvider(name, provider, defaults) {
    let data = JSON.parse(JSON.stringify(provider && typeof provider === 'object' ? provider : {}));
    if (root.LinkumoriRuleDefaults?.applyRuleDefaults) {
      data = root.LinkumoriRuleDefaults.applyRuleDefaults({ [name]: data }, defaults)[name] || data;
    }
    // Which ids the file leaves to be generated, before they are written in.
    const generated = root.LinkumoriRuleIds.assignProviderRuleIds(data);
    data = root.LinkumoriRuleSources?.attachActivationIds?.(name, data) || data;
    const built = new root.Provider(name || 'test', data);
    built.generatedRuleIds = generated;
    return built;
  }
  function disabledStepState(name, rule, step) {
    if (rule?.active === false) return 'all';
    const disabled = new Set(
      Array.isArray(root.liveSettings?.linkumori_disabled_rule_ids) ? root.liveSettings.linkumori_disabled_rule_ids : []
    );
    const aliases = Array.isArray(rule?.aliases) ? rule.aliases : [];
    const activation = [...(step?.activationIds || []), ...(rule?._linkumoriActivationIds || [])];
    const identifiers = [rule?.id, step?.id, ...aliases].filter(Boolean);
    for (const id of identifiers) activation.push(`${name}::${id}`);
    return activation.some(id => disabled.has(id)) ? 'all' : null;
  }
  function getProviderRunOrder(name, provider, defaults) {
    const providerName = String(name || 'provider');
    const source = provider || root.liveSettings.custom_rules?.providers?.[providerName] || {};
    const test = buildEditorProvider(providerName, source, defaults);
    const data = test.data;
    const assigned = test.generatedRuleIds || root.LinkumoriRuleIds.assignProviderRuleIds(data);
    const ordered = root.LinkumoriRulePipeline.entries(data, true).map((entry, index) => {
      const rule = entry.rule || {};
      const winnerIndex = Number.isInteger(entry.winnerIndex) ? entry.winnerIndex : entry.index;
      const generated = assigned[entry.section]?.[winnerIndex];
      return {
        stage: entry.section === 'rawRules' ? 'raw' : 'field',
        list: entry.section,
        // The entry that defines this step, so the editor can give it an order.
        source: { list: entry.section, index: winnerIndex },
        matchPattern: entry.text,
        id: rule.id || entry.id || '',
        idGenerated: generated?.generated === true,
        rewrite: typeof rule.replacePattern === 'string',
        referral: entry.referral === true,
        order: Number.isFinite(entry.order) ? entry.order : null,
        sortKey: entry.sortKey,
        replacedIds: entry.replacedIds || [],
        off: disabledStepState(providerName, rule, entry),
        stepIndex: index
      };
    });
    const withoutReferral = ordered.filter(step => !step.referral);
    const filters = root.LinkumoriRulePipeline.removeParamEntries(data).map(item => ({
      text: item.text,
      exception: item.text.startsWith('@@'),
      referral: item.referral === true,
      id: item.rule?.id || '',
      off: disabledStepState(providerName, item.rule, item)
    }));
    return {
      block: data.block === true,
      referralAllowed: root.liveSettings.allowReferralMarketing === true,
      withReferral: ordered,
      withoutReferral,
      removeParam: filters.filter(item => !item.text.startsWith('@@')),
      removeParamExceptions: filters.filter(item => item.text.startsWith('@@')),
      rawRuleExceptions: (data.rawRules || []).filter(entry =>
        String(typeof entry === 'string' ? entry : entry?.matchPattern || '').startsWith('@@')
      ).length
    };
  }
  function simulateProviderRunOrder(name, provider, defaults, url, referralAllowed = false) {
    let parsed;
    try {
      parsed = new URL(String(url || '').trim());
    } catch (_) {
      return {
        matched: false,
        reason: 'invalidUrl',
        error: 'invalidUrl',
        url: String(url || ''),
        passes: [],
        result: 'invalid URL'
      };
    }
    if (!['http:', 'https:'].includes(parsed.protocol))
      return {
        matched: false,
        reason: 'invalidUrl',
        error: 'invalidUrl',
        url: String(url || ''),
        passes: [],
        result: 'invalid URL'
      };
    const providerName = String(name || 'provider');
    const test = buildEditorProvider(providerName, provider || {}, defaults);
    // Like the original editor: no request, so the provider's methods and
    // resource types do not hide its rules; rules see a top-level document.
    const request = {
      type: 'main_frame',
      method: 'GET',
      _linkumoriAppliedRewrites: new Set(),
      _linkumoriIgnoreProviderRequest: true
    };
    if (!test.matchURL(parsed.href))
      return { matched: false, reason: 'pattern', url: parsed.href, passes: [], result: parsed.href };
    if (test.isExcepted(parsed.href, request))
      return { matched: false, reason: 'exception', excepted: true, url: parsed.href, passes: [], result: parsed.href };

    const previousReferral = root.liveSettings.allowReferralMarketing;
    root.liveSettings.allowReferralMarketing = referralAllowed === true;
    const passes = [];
    let current = parsed.href;
    const seen = new Set([current]);
    let cycles = 0,
      result = { url: current, changed: false };
    try {
      const max = root.liveSettings.unboundedCyclesEnabled ? Infinity : root.LinkumoriCleaningCycles?.LIMIT || 10;
      while (cycles < max) {
        const before = current,
          steps = [];
        request._linkumoriStepRecorder = step => steps.push(step);
        request.globalRemoveParamExceptions = [];
        result = root.LinkumoriProviderCleaner.cleanProviderURL(test, before, request);
        if (result.blocked && root.liveSettings.providerBlockingEnabled === false)
          result = { url: before, changed: false };
        cycles++;
        const after = result.url || before;
        const pass = { before, after, steps };
        if (result.blocked) pass.cancel = true;
        else if (result.redirected) pass.redirect = true;
        passes.push(pass);
        if (result.blocked || result.redirected || !result.changed || after === before) break;
        if (
          seen.has(after) ||
          !root.LinkumoriCleaningCycles?.shouldContinue(
            before,
            after,
            cycles,
            seen,
            root.liveSettings.unboundedCyclesEnabled
          )
        )
          break;
        current = after;
        seen.add(current);
        if (!test.matchURL(current) || test.isExcepted(current, request)) break;
      }
    } catch (error) {
      return {
        matched: true,
        url: parsed.href,
        passes: [],
        result: parsed.href,
        error: 'failed',
        message: error.message || String(error)
      };
    } finally {
      root.liveSettings.allowReferralMarketing = previousReferral;
      delete request._linkumoriStepRecorder;
    }
    const finalUrl = passes.at(-1)?.after || current;
    const outcome = result.blocked
      ? 'blocked'
      : result.redirected
        ? 'redirected'
        : finalUrl !== parsed.href
          ? 'cleaned'
          : 'unchanged';
    return {
      matched: true,
      url: parsed.href,
      passes,
      result: finalUrl,
      output: finalUrl,
      outcome,
      cycleLimit: root.liveSettings.unboundedCyclesEnabled === true ? null : root.LinkumoriCleaningCycles?.LIMIT || 10
    };
  }
  function sampleRegex(source, limit = 32) {
    const text = String(source || '');
    const samples = root.LinkumoriRegexSample?.sample(text, limit, 6) || [];
    if (samples.length) return samples;
    return [
      text
        .replace(/^\^|\$$/g, '')
        .replace(/\\([.*+?^${}()|[\]\\])/g, '$1')
        .replace(/\.\*/g, 'sample')
        .replace(/\[.*?\][*+?]?/g, 'a')
        .replace(/[()*+?{}|]/g, '')
    ].filter(Boolean);
  }
  function providerTestHost(provider) {
    for (const pattern of Array.isArray(provider.domainPatterns) ? provider.domainPatterns : []) {
      const text = String(pattern || '');
      const adblock = text.match(/^\|\|\*?\.?(?:([^/^*]+))/);
      if (adblock) {
        const host = adblock[1].replace(/^\*\./, '').replace(/^\./, '');
        if (/^[a-z0-9.-]+$/i.test(host)) return host;
      }
      const host = root.LinkumoriUrlPatterns?.hostKey?.(text);
      if (host && /^[a-z0-9.-]+$/i.test(host)) return host;
    }
    return 'example.com';
  }
  function providerTestBase(provider, data) {
    if (data.regexPattern) {
      const sample = sampleRegex(data.regexPattern, 120).find(value => {
        try {
          return /^https?:\/\//i.test(value) && provider.matchURL(value);
        } catch (_) {
          return false;
        }
      });
      if (sample) return sample;
    }
    return `https://${providerTestHost(data)}/`;
  }
  function compileSampleRegex(expression, flags) {
    const literal = root.LinkumoriRemoveParam.parseLinkumoriRegexLiteral(expression, flags);
    return literal || new RegExp(expression, String(flags || 'i').replace(/[gy]/g, ''));
  }
  function generateProviderTestUrl(
    name,
    provider,
    defaults,
    referralAllowed = root.liveSettings.allowReferralMarketing === true
  ) {
    const providerName = String(name || 'provider');
    const test = buildEditorProvider(providerName, provider, defaults);
    const data = test.data;
    const parts = [],
      skipped = [];
    const fieldCandidates = [];
    const ruleRequest = { type: 'main_frame', method: 'GET' };
    let base = providerTestBase(test, data);
    const rawParts = [];
    const tryRaw = (entry, index) => {
      const rule = typeof entry === 'string' ? { matchPattern: entry } : entry || {};
      const text = String(rule.matchPattern || '');
      if (!text || text.startsWith('@@') || rule.active === false) return;
      const scoped = root.LinkumoriRemoveParam.splitScopedRawRule(text);
      const expression = scoped ? scoped.regex : text;
      let regex;
      try {
        regex = compileSampleRegex(expression, rule.flags || (scoped ? 'gi' : 'i'));
      } catch (_) {
        skipped.push({ list: 'rawRules', index, text, reason: 'sample' });
        return;
      }
      regex.lastIndex = 0;
      if (
        regex.test(base) &&
        test.matchURL(base) &&
        !test.isExcepted(base, ruleRequest) &&
        root.LinkumoriProviderCleaner.ruleApplies(
          rule,
          providerName,
          ruleRequest,
          base,
          rule._linkumoriActivationIds || []
        )
      ) {
        rawParts.push({ list: 'rawRules', index, text, regex, rule });
        return;
      }
      let hit = '',
        hitException = false;
      for (const candidate of sampleRegex(expression, 96)) {
        let value;
        try {
          value = /^https?:\/\//i.test(candidate)
            ? new URL(candidate).href
            : new URL(candidate.startsWith('/') ? candidate : `/${candidate}`, base).href;
        } catch (_) {
          continue;
        }
        if (!test.matchURL(value)) continue;
        if (test.isExcepted(value, ruleRequest)) {
          hitException = true;
          continue;
        }
        if (
          !root.LinkumoriProviderCleaner.ruleApplies(
            rule,
            providerName,
            ruleRequest,
            value,
            rule._linkumoriActivationIds || []
          )
        )
          continue;
        regex.lastIndex = 0;
        if (regex.test(value)) {
          hit = value;
          break;
        }
      }
      if (hit) {
        base = hit;
        rawParts.push({ list: 'rawRules', index, text, regex, rule });
      } else {
        skipped.push({ list: 'rawRules', index, text, reason: hitException ? 'exception' : 'sample' });
      }
    };
    (Array.isArray(data.rawRules) ? data.rawRules : []).forEach(tryRaw);
    for (const item of rawParts) {
      item.regex.lastIndex = 0;
      if (
        item.regex.test(base) &&
        test.matchURL(base) &&
        !test.isExcepted(base, ruleRequest) &&
        root.LinkumoriProviderCleaner.ruleApplies(
          item.rule,
          providerName,
          ruleRequest,
          base,
          item.rule._linkumoriActivationIds || []
        )
      ) {
        parts.push({ list: item.list, index: item.index, text: item.text });
      } else skipped.push({ list: item.list, index: item.index, text: item.text, reason: 'sample' });
    }
    const query = [];
    const appendName = (list, index, raw, isReferral = false) => {
      const rule = typeof raw === 'string' ? { matchPattern: raw } : raw || {};
      const text = String(rule.matchPattern || '');
      if (!text || rule.active === false || (isReferral && !referralAllowed)) return;
      let name = '';
      const filter = root.LinkumoriRemoveParam.parseLinkumoriRemoveParamRule(text);
      if (filter && !filter.exception) {
        if (filter.value.kind === 'exact') name = filter.value.name;
        else if (filter.value.kind === 'prefix') name = `${filter.value.name}sample`;
        else if (filter.value.kind === 'regex') name = sampleRegex(filter.value.regex.source, 40)[0] || '';
        else name = 'sample';
      } else if (!text.includes('$removeparam')) {
        name =
          sampleRegex(text, 40).find(candidate =>
            root.LinkumoriProviderCleaner.matchesName(text, candidate, 'sample', rule)
          ) || '';
      }
      if (!name) {
        skipped.push({ list, index, text, reason: filter?.exception ? 'exception' : 'sample' });
        return;
      }
      query.push([name, 'sample']);
      fieldCandidates.push({ list, index, text, name, rule, filter });
      if (filter && filter.value.kind === 'all') skipped.push({ list, index, text, reason: 'removeAll' });
    };
    (Array.isArray(data.rules) ? data.rules : []).forEach((entry, index) =>
      appendName('rules', index, entry, entry?.referral === true)
    );
    (Array.isArray(data.referral) ? data.referral : []).forEach((entry, index) =>
      appendName('referral', index, entry, true)
    );
    let parsed;
    try {
      parsed = new URL(base);
    } catch (_) {
      parsed = new URL('https://example.com/');
    }
    for (const [key, value] of query) parsed.searchParams.append(key, value);
    if (![...parsed.searchParams.keys()].includes('keep')) parsed.searchParams.append('keep', '1');
    const url = parsed.href;
    const matched = test.matchURL(url);
    const excepted = matched && test.isExcepted(url, { type: 'main_frame', method: 'GET' });
    for (const item of fieldCandidates) {
      const applies = root.LinkumoriProviderCleaner.ruleApplies(
        item.rule,
        providerName,
        ruleRequest,
        url,
        item.rule._linkumoriActivationIds || []
      );
      const matches = item.filter
        ? !item.filter.exception &&
          root.LinkumoriProviderCleaner.filterApplies(item.filter, url, ruleRequest, url) &&
          root.LinkumoriProviderCleaner.filterMatches(item.filter, item.name, 'sample')
        : root.LinkumoriProviderCleaner.matchesName(item.text, item.name, 'sample', item.rule);
      if (matched && !excepted && applies && matches)
        parts.push({ list: item.list, index: item.index, text: item.text });
      else
        skipped.push({
          list: item.list,
          index: item.index,
          text: item.text,
          reason: excepted ? 'exception' : 'sample'
        });
    }
    return { url, matched: matched && !excepted, excepted: !!excepted, parts, skipped };
  }
  function runRuleTestLab(input, testParam = '', requestOverrides = {}) {
    let url = String(input || '').trim();
    if (!url) return { success: false, error: 'URL is required' };
    if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = `https://${url}`;
    try {
      if (!['http:', 'https:'].includes(new URL(url).protocol)) throw new Error('Enter an HTTP or HTTPS URL');
    } catch (error) {
      return { success: false, error: error.message || 'Invalid URL format' };
    }
    const param = String(testParam || '').trim();
    if (param) {
      try {
        const parsed = new URL(url);
        const equals = param.indexOf('=');
        const name = (equals < 0 ? param : param.slice(0, equals)).trim();
        const value = (equals < 0 ? '1' : param.slice(equals + 1)).trim();
        if (name && !parsed.searchParams.has(name)) parsed.searchParams.append(name, value || '1');
        url = parsed.href;
      } catch (_) {}
    }
    const request = {
      url,
      method: 'GET',
      type: 'main_frame',
      tabId: -1,
      ...(requestOverrides && typeof requestOverrides === 'object' ? requestOverrides : {})
    };
    const steps = [];
    let result;
    try {
      result = cleanUrl(url, request, { ignoreGates: true, trace: steps });
    } catch (error) {
      return { success: false, error: error?.message || 'Rule test failed' };
    }
    const first = steps[0] || null;
    let provider = first ? providers.find(item => item.name === first.providerName) : null;
    if (!provider) provider = providers.find(item => item.matchURL(url)) || null;
    const output = result.blocked ? url : result.url || url;
    const action = first?.action || (provider ? 'pattern_match_only' : null);
    const by = kind => (first?.action === kind ? first.matchedRule : null);
    return {
      success: true,
      input: url,
      output,
      changed: output !== url,
      blocked: result.blocked === true,
      matchedProvider: provider?.name || null,
      matchedRule: first?.matchedRule || null,
      patternType:
        first?.patternType ||
        (provider?.regexPattern ? 'regexPattern' : provider?.patterns?.length ? 'domainPatterns' : null),
      patternValue: first?.patternValue || provider?.getAppliedPatternForUrl(url) || null,
      action,
      matchedException: null,
      matchedDomainException: null,
      matchedRedirection: null,
      matchedDomainRedirection: null,
      matchedRuleRegex: by('rule'),
      matchedRawRule: by('raw_rule'),
      matchedReferral: null,
      matchedRemoveParamRule: by('removeparam'),
      matchedRemoveParamException: null,
      testedParam: param || null,
      block: provider ? !!provider.block : null,
      steps
    };
  }
  async function getBundledRulesOnly() {
    return root.LinkumoriRuleSources.getBundledRulesOnly();
  }
  function getCustomRulesStats() {
    const merged = root.liveSettings.mergeStats || {};
    const customProviders = Object.keys(root.liveSettings.custom_rules?.providers || {}).length;
    const runtimeProviders = Object.keys(root.liveSettings.LinkumoriRulesData?.providers || {}).length;
    return {
      // Keep `providers` for compatibility; named counts are the editor contract.
      providers: customProviders,
      customProviders,
      builtInProviders: Number(merged.builtInProviders) || 0,
      remoteProviders: Number(merged.remoteProviders) || 0,
      disabledProviders: Number(merged.disabledProviders) || 0,
      // As written in the rule files and custom rules, not the runtime
      // providers they are split into.
      totalProviders: Number.isFinite(merged.writtenProviders) ? merged.writtenProviders : runtimeProviders,
      runtimeProviders,
      rulesLoadState: root.liveSettings.rulesLoadState || merged.rulesLoadState || ''
    };
  }
  function getProviderSnapshot() {
    const snapshot = root.providerSnapshotState;
    return snapshot && typeof snapshot === 'object' ? JSON.parse(JSON.stringify(snapshot)) : {};
  }
  function getRuleDefaultsStatus() {
    return root.LinkumoriRuleSources.getRuleDefaultsStatus();
  }
  function getMergeStatistics() {
    return (
      root.liveSettings.mergeStats || {
        providerCount: Object.keys(root.liveSettings.LinkumoriRulesData?.providers || {}).length
      }
    );
  }
  function getRemoteRulesHealth() {
    return root.LinkumoriRuleSources.getRemoteRulesHealth();
  }
  function acceptRemoteRuleCapabilities(url, capabilities) {
    return root.LinkumoriRuleSources.acceptRemoteRuleCapabilities(url, capabilities);
  }
  function getPendingRegressionSuite() {
    return root.pendingRegressionSuite || null;
  }
  function setPendingRegressionSuite(value) {
    root.pendingRegressionSuite = value;
    return true;
  }
  function applyRegressionRuleData(data) {
    const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
    let safe = isObject(data) ? JSON.parse(JSON.stringify(data)) : { providers: {} };
    if (root.LinkumoriRuleSets?.fileUsesRuleSets?.(safe)) {
      const problems = root.LinkumoriRuleSets.findRuleSetProblems(safe).errors;
      if (problems.length) throw new Error(`Invalid test rules: ${problems.join('; ')}`);
      safe = root.LinkumoriRuleSets.expandRuleSets(safe);
    }
    safe = root.LinkumoriRuleDefaults?.applyRuleFileDefaults
      ? root.LinkumoriRuleDefaults.applyRuleFileDefaults(safe)
      : safe;
    root.liveSettings.LinkumoriRulesData = { providers: isObject(safe.providers) ? safe.providers : {} };
    const activation = isObject(safe.activationState) ? safe.activationState : null;
    root.liveSettings.linkumori_disabled_rule_ids = Array.isArray(activation?.disabledRuleIds)
      ? activation.disabledRuleIds.map(id => String(id || '').trim()).filter(Boolean)
      : [];
    if (activation)
      root.liveSettings.linkumori_rule_id_pins = root.LinkumoriRulePins?.normalizePins?.(activation.rulePins) || [];
    buildProviders(root.liveSettings.LinkumoriRulesData);
    return { appliedLive: true };
  }
  function traceLinkumoriWebRequestTest(details) {
    const request = { method: 'GET', type: 'main_frame', tabId: -1, ...(details || {}) };
    const result = evaluateRequest(request, { quiet: true });
    const output = result?.redirectUrl || request.url;
    return {
      input: request.url,
      output,
      changed: output !== request.url,
      blocked: result?.cancel === true,
      raw: result || {}
    };
  }

  function providerRuleRecord(identity) {
    if (!identity || typeof identity !== 'object') return null;
    const providerName = String(identity.providerName || '');
    const definitions = root.liveSettings?.LinkumoriRulesData?.providers || {};
    const definition = definitions[providerName];
    if (!definition) return null;
    const assigned = root.LinkumoriRuleIds.assignProviderRuleIds(definition);
    const pins = (root.liveSettings.linkumori_rule_id_pins || []).filter(pin => pin.provider === providerName);
    const pinned = root.LinkumoriRulePins?.resolveProviderPins?.(definition, pins)?.overrides || new Map();
    const requested = String(identity.ruleId || identity.runtimeRuleId || '')
      .split('::')
      .pop();
    const textHint = String(identity.matchPattern || identity.rule || identity.patternValue || '');
    const sections = identity.section ? [identity.section] : root.LinkumoriRuleIds.RULE_ID_SECTIONS;
    for (const section of sections) {
      const entries = Array.isArray(definition[section]) ? definition[section] : [];
      for (let index = 0; index < entries.length; index++) {
        const entry = typeof entries[index] === 'string' ? { matchPattern: entries[index] } : entries[index] || {};
        const text = String(entry.matchPattern || '');
        const id = entry.id || pinned.get(`${section}\u0000${text}`) || assigned[section]?.[index]?.id || '';
        if (
          (requested && requested === id) ||
          (textHint && textHint === text) ||
          (!textHint && requested && requested === text)
        ) {
          const scopes = definition.regexPattern
            ? [`regexPattern:${definition.regexPattern}`]
            : (Array.isArray(definition.domainPatterns)
                ? definition.domainPatterns
                : definition.domainPatterns
                  ? [definition.domainPatterns]
                  : []
              ).map(pattern => `domainPattern:${pattern}`);
          const disableKeys = [...new Set([`${providerName}::${id}`, ...scopes.map(scope => `${scope}::${id}`)])];
          return {
            providerName,
            definition,
            section,
            index,
            entry,
            id,
            text,
            disableKeys,
            generated: !!assigned[section]?.[index]?.generated
          };
        }
      }
    }
    return null;
  }
  function getTroubleshooterRuleState(identity) {
    const found = providerRuleRecord(identity);
    if (!found) return { available: false, enabled: false, label: identity?.ruleId || '' };
    const disabled = new Set(root.liveSettings.linkumori_disabled_rule_ids || []);
    return {
      available: true,
      enabled: !found.disableKeys.some(key => disabled.has(key)),
      label: found.id,
      ruleId: found.id,
      runtimeRuleId: `${found.providerName}::${found.id}`,
      providerName: found.providerName,
      section: found.section
    };
  }
  async function setTroubleshooterRulesEnabledBatch(changes) {
    if (!Array.isArray(changes) || !changes.length) return { success: true, changed: 0 };
    const disabled = new Set(root.liveSettings.linkumori_disabled_rule_ids || []);
    const pins = root.LinkumoriRulePins?.normalizePins?.(root.liveSettings.linkumori_rule_id_pins || []) || [];
    let changed = 0;
    for (const change of changes) {
      const found = providerRuleRecord(change?.identity);
      if (!found) continue;
      for (const key of found.disableKeys) {
        if (change.enabled === true) {
          if (disabled.delete(key)) changed++;
        } else if (!disabled.has(key)) {
          disabled.add(key);
          changed++;
        }
      }
      if (change.enabled !== true && found.generated && root.LinkumoriRulePins?.createPin) {
        const pin = root.LinkumoriRulePins.createPin({
          provider: found.providerName,
          section: found.section,
          generatedId: found.id,
          text: found.text,
          sourceListId: 'built-in',
          disableKeys: found.disableKeys
        });
        if (pin) {
          const next = root.LinkumoriRulePins.upsertPin(pins, pin);
          pins.splice(0, pins.length, ...next);
        }
      }
    }
    root.liveSettings.linkumori_disabled_rule_ids = [...disabled];
    root.liveSettings.linkumori_rule_id_pins = pins;
    await root.LinkumoriSettings.save(['linkumori_disabled_rule_ids', 'linkumori_rule_id_pins']);
    root.updateProviderData();
    return { success: true, changed };
  }
  async function setTroubleshooterRuleEnabled(identity, enabled) {
    const state = getTroubleshooterRuleState(identity);
    if (!state.available) return { success: false, error: 'Rule is unavailable' };
    return setTroubleshooterRulesEnabledBatch([{ identity, enabled: enabled === true }]);
  }

  Object.assign(root, {
    buildProviders,
    updateProviderData,
    isWhitelisted,
    addToWhitelist,
    removeFromWhitelist,
    addToTemporaryTabWhitelist,
    removeFromTemporaryTabWhitelist,
    getTemporaryTabWhitelistForTab,
    isTemporarilyPaused,
    pauseCleaningTemporarily,
    pauseCleaningUntilRestart,
    resumeCleaningNow,
    cleanUrl,
    cleanLink,
    startCleaning,
    stopCleaning,
    getProviderRunOrder,
    simulateProviderRunOrder,
    generateProviderTestUrl,
    runRuleTestLab,
    getBundledRulesOnly,
    getCustomRulesStats,
    getProviderSnapshot,
    getRuleDefaultsStatus,
    getMergeStatistics,
    getRemoteRulesHealth,
    acceptRemoteRuleCapabilities,
    getPendingRegressionSuite,
    setPendingRegressionSuite,
    applyRegressionRuleData,
    traceLinkumoriWebRequestTest,
    getTroubleshooterRuleState,
    setTroubleshooterRuleEnabled,
    setTroubleshooterRulesEnabledBatch
  });
  root.updateProviderData = updateProviderData;
})(typeof globalThis !== 'undefined' ? globalThis : this);
