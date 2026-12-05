/*
 * Linkumori — src/background/linkumori_storage_state.js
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
 * Documented preference defaults and input normalization.
 */
(function (root) {
  'use strict';
  const defaults = Object.freeze({
    LinkumoriRulesData: { providers: {} },
    builtInRulesEnabled: true,
    remoteRulesEnabled: false,
    linkumoriCNAMEUncloakEnabled: true,
    cnameIgnoreRootDocument: true,
    cnameReplayFullURL: false,
    overloadModeEnabled: false,
    overloadModeStrategy: 'patch-and-merge',
    overloadModeStripRuleOrder: false,
    unboundedCyclesEnabled: false,
    ruleDefaultsMode: 'source',
    userRuleDefaults: {},
    sourceRuleDefaults: {},
    rulesMetadata: null,
    mergeStats: { providerCount: 0 },
    rulesHash: '',
    ruleLoadError: '',
    badgeEnabled: true,
    cleaningEnabled: true,
    checkedParameterCount: 0,
    cleanedUrlCount: 0,
    rulesLoadState: 'bundled_rules_pending',
    loggingEnabled: false,
    activityLog: [],
    statisticsEnabled: true,
    badgeColor: '#2563eb',
    remoteRulescache: null,
    remoteRulesHealth: {},
    remoteRuleSets: [],
    remoteRuleCapabilities: { files: {} },
    temporaryPauseUntil: 0,
    primaryHashURL: '',
    primaryRuleURL: '',
    disableGatekeeper: false,
    copyLinkMenuEnabled: true,
    historyCleaningEnabled: true,
    searchLinkFixEnabled: false,
    skipLocalNetwork: true,
    allowReferralMarketing: false,
    activityLogLimit: 100,
    providerBlockingEnabled: true,
    pingBlockingEnabled: true,
    redirectionEnabled: false,
    etagReplacementEnabled: false,
    selfTestFailureCount: 0,
    userWhitelist: [],
    historyApiWhitelist: [],
    custom_rules: { providers: {} },
    customrules_import_exclusions: [],
    linkumori_disabled_rule_ids: [],
    linkumori_rule_id_pins: [],
    popupConsentAccepted: false,
    popupConsentPolicyVersionAccepted: 0,
    popupConsentAdultAccepted: false,
    postReloadOpenUrl: '',
    'linkumori-theme': 'dark',
    'linkumori-light-mode-theme': 'light',
    'linkumori-dark-mode-theme': 'dark',
    'linkumori-last-dark-theme': 'dark'
  });
  const cloneValue = value => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const jsonKeys = new Set([
    'LinkumoriRulesData',
    'activityLog',
    'custom_rules',
    'remoteRulescache',
    'remoteRulesHealth',
    'remoteRuleSets',
    'remoteRuleCapabilities',
    'userWhitelist',
    'historyApiWhitelist',
    'customrules_import_exclusions',
    'linkumori_disabled_rule_ids',
    'linkumori_rule_id_pins',
    'userRuleDefaults',
    'sourceRuleDefaults',
    'mergeStats'
  ]);
  const booleanKeys = new Set([
    'builtInRulesEnabled',
    'remoteRulesEnabled',
    'disableGatekeeper',
    'linkumoriCNAMEUncloakEnabled',
    'cnameIgnoreRootDocument',
    'cnameReplayFullURL',
    'overloadModeEnabled',
    'overloadModeStripRuleOrder',
    'unboundedCyclesEnabled',
    'badgeEnabled',
    'cleaningEnabled',
    'loggingEnabled',
    'statisticsEnabled',
    'copyLinkMenuEnabled',
    'historyCleaningEnabled',
    'searchLinkFixEnabled',
    'skipLocalNetwork',
    'allowReferralMarketing',
    'providerBlockingEnabled',
    'pingBlockingEnabled',
    'redirectionEnabled',
    'etagReplacementEnabled',
    'popupConsentAccepted',
    'popupConsentAdultAccepted'
  ]);
  function normalize(key, value) {
    if (jsonKeys.has(key) && typeof value === 'string') {
      try {
        value = JSON.parse(value);
      } catch (_) {
        value = defaults[key];
      }
    }
    if (booleanKeys.has(key)) return value === true || value === 'true';
    if (key === 'activityLogLimit') {
      const limit = Number(value);
      return Number.isFinite(limit) ? Math.max(0, limit) : 100;
    }
    if (
      key === 'checkedParameterCount' ||
      key === 'cleanedUrlCount' ||
      key === 'temporaryPauseUntil' ||
      key === 'selfTestFailureCount'
    )
      return Math.max(0, Number(value) || 0);
    if (key === 'primaryRuleURL' || key === 'primaryHashURL') return String(value || '').trim();
    if (key === 'remoteRuleSets')
      return Array.isArray(value)
        ? value
            .filter(item => item && typeof item === 'object' && !Array.isArray(item))
            .map(item => ({ ruleURL: String(item.ruleURL || '').trim(), hashURL: String(item.hashURL || '').trim() }))
            .filter(item => item.ruleURL || item.hashURL)
        : [];
    if (
      key === 'activityLog' ||
      key === 'userWhitelist' ||
      key === 'historyApiWhitelist' ||
      key === 'customrules_import_exclusions' ||
      key === 'linkumori_disabled_rule_ids' ||
      key === 'linkumori_rule_id_pins'
    )
      return Array.isArray(value) ? value : defaults[key].slice();
    if (key === 'LinkumoriRulesData' || key === 'custom_rules')
      return value && typeof value === 'object' && !Array.isArray(value) ? value : cloneValue(defaults[key]);
    if (key === 'remoteRuleCapabilities')
      return value && typeof value === 'object' && value.files && typeof value.files === 'object'
        ? value
        : { files: {} };
    if (key === 'linkumori-theme')
      return ['light', 'midnight', 'dark', 'icecold', 'sunset'].includes(value) ? value : 'dark';
    if (key === 'overloadModeStrategy')
      return ['patch-only', 'patch-and-merge', 'merge-only'].includes(value) ? value : 'patch-and-merge';
    if (key === 'ruleDefaultsMode') return ['source', 'final', 'unified'].includes(value) ? value : 'source';
    return value;
  }
  // Ping blocking cancels these request types only. Which types rules
  // clean comes from the rules themselves (a rule's resourceTypes, a
  // provider's resourceTypes and methods, or a rules file's "defaults").
  const PING_REQUEST_TYPES = Object.freeze(['ping', 'beacon']);
  root.LinkumoriStorageState = Object.freeze({
    defaults,
    normalize,
    PING_REQUEST_TYPES
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
