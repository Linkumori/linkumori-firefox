/*
 * Linkumori — src/background/linkumori_activity_log.js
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
 * What Linkumori did, for the user to see: entries in the log (when
 * logging is on) and in a tab's troubleshooter recording (while one runs),
 * and the "checked" and "cleaned" statistics. Published as
 * globalThis.LinkumoriActivity.
 *
 *   record(before, after, rule, match, request)   one change; returns the entry
 *   countChecked(parameters)                      parameters looked at
 *   countCleaned()                                one URL changed
 */
(function (root) {
  'use strict';
  const LOG_PORT = 'linkumori-logger';
  const LOG_CEILING = 5000;
  const openLogPages = new Set();
  const settings = () => root.liveSettings;

  // The log page keeps a port open and shows entries as they happen.
  root.browser?.runtime?.onConnect?.addListener(port => {
    if (port.name !== LOG_PORT) return;
    openLogPages.add(port);
    port.onDisconnect.addListener(() => openLogPages.delete(port));
  });
  function showOnLogPages(entry) {
    for (const port of [...openLogPages]) {
      try {
        port.postMessage({ entry });
      } catch (_) {
        openLogPages.delete(port);
      }
    }
  }

  const textOrNull = value => (typeof value === 'string' && value ? value : null);
  const stringsOrNull = value => (Array.isArray(value) ? value.filter(item => typeof item === 'string') : null);
  const integerOr = (fallback, ...values) => values.find(Number.isInteger) ?? fallback;

  // `match` describes the provider and rule (or, as a string, just the
  // provider); `request` is the webRequest details. The entry carries both
  // the current field names and the ones the log page reads.
  function buildEntry(before, after, rule, match, request) {
    const time = Date.now();
    const providerName = textOrNull(match.providerName) || textOrNull(match.name);
    const patternValue = textOrNull(match.patternValue) || textOrNull(match.pattern);
    const requestType = textOrNull(match.requestType) || textOrNull(request.type) || textOrNull(request.requestType);
    const requestMethod =
      textOrNull(match.requestMethod) || textOrNull(request.method) || textOrNull(request.requestMethod);
    return {
      before,
      after,
      rule: String(rule || ''),
      providerName,
      patternType: textOrNull(match.patternType),
      patternValue,
      logCategory: textOrNull(match.logCategory) || (providerName ? 'provider' : null),
      requestMethod,
      method: requestMethod,
      providerMethods: stringsOrNull(match.providerMethods),
      requestType,
      resourceType: requestType,
      providerResourceTypes: stringsOrNull(match.providerResourceTypes),
      aliasURL: textOrNull(match.aliasURL),
      cname: textOrNull(match.cname),
      resourceURL: textOrNull(match.resourceURL) || textOrNull(request.url) || before,
      tabId: integerOr(-1, match.tabId, request.tabId),
      frameId: integerOr(null, match.frameId, request.frameId),
      matchedRuleId: textOrNull(match.matchedRuleId),
      matchedRuleDisableId: textOrNull(match.matchedRuleDisableId),
      matchedRuleSection: textOrNull(match.matchedRuleSection),
      action: textOrNull(request.action) || textOrNull(match.action) || (before === after ? 'allowed' : 'modified'),
      timestamp: time,
      time,
      provider: providerName || '',
      pattern: patternValue || '',
      type: requestType || ''
    };
  }

  function appendToLog(entry, limit) {
    const kept = Array.isArray(settings().activityLog) ? settings().activityLog : [];
    kept.push(entry);
    const size = limit > 0 ? Math.min(limit, LOG_CEILING) : LOG_CEILING;
    settings().activityLog = kept.slice(-size);
    root.LinkumoriSettings.saveLater('activityLog');
    showOnLogPages(entry);
  }

  function record(before, after, rule, match = null, request = {}) {
    const info = match && typeof match === 'object' ? match : { providerName: typeof match === 'string' ? match : '' };
    const details = request && typeof request === 'object' ? request : {};
    const tabId = integerOr(-1, info.tabId, details.tabId);
    const limit = Number(settings().activityLogLimit);
    const logging = settings().loggingEnabled === true && Number.isFinite(limit) && limit !== 0;
    const recording = tabId >= 0 && root.isTabTroubleshooterCaptureActive?.(tabId) === true;
    if (!logging && !recording) return null;
    const entry = buildEntry(before, after, rule, info, details);
    if (logging) appendToLog(entry, limit);
    if (recording) root.recordTroubleshooterEntry(entry);
    return entry;
  }

  function addToCounter(key, amount) {
    if (settings().statisticsEnabled === false) return;
    settings()[key] = (Number(settings()[key]) || 0) + amount;
    root.LinkumoriSettings.saveLater(key);
  }
  const countChecked = (parameters = 1) => addToCounter('checkedParameterCount', Number(parameters) || 0);
  const countCleaned = () => addToCounter('cleanedUrlCount', 1);

  root.LinkumoriActivity = Object.freeze({ record, countChecked, countCleaned });
})(typeof globalThis !== 'undefined' ? globalThis : this);
