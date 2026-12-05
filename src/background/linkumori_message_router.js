/*
 * Linkumori — src/background/linkumori_message_router.js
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
 * The operations extension pages may ask the background for. A page sends
 * { linkumori: <operation>, args: [...] } (see linkumori_background_client.js)
 * and gets back { value } or { error }. Only operations listed here run.
 */
(function (root) {
  'use strict';
  const settings = () => root.LinkumoriSettings;
  // Operations implemented by a background function of the same name.
  const BY_NAME = [
    'reloadCustomRules',
    'getCustomRulesStats',
    'getProviderSnapshot',
    'getBundledRulesOnly',
    'getProviderRunOrder',
    'simulateProviderRunOrder',
    'generateProviderTestUrl',
    'runRuleTestLab',
    'getMergeStatistics',
    'getRemoteRulesHealth',
    'refreshRemoteRulesNow',
    'acceptRemoteRuleCapabilities',
    'getRuleDefaultsStatus',
    'addToWhitelist',
    'removeFromWhitelist',
    'addToHistoryApiWhitelist',
    'removeFromHistoryApiWhitelist',
    'getHistoryApiWhitelist',
    'addToTemporaryTabWhitelist',
    'removeFromTemporaryTabWhitelist',
    'getTemporaryTabWhitelistForTab',
    'pauseCleaningTemporarily',
    'pauseCleaningUntilRestart',
    'resumeCleaningNow',
    'startTabTroubleshooterCapture',
    'stopTabTroubleshooterCapture',
    'getTabTroubleshooterCapture',
    'clearTabTroubleshooterCapture',
    'getTroubleshooterRuleState',
    'setTroubleshooterRuleEnabled',
    'getTroubleshooterDiagnosis',
    'startTroubleshooterPauseCheck',
    'answerTroubleshooterPauseCheck',
    'startTroubleshooterBisect',
    'answerTroubleshooterBisect',
    'cancelTroubleshooterDiagnosis',
    'continueTroubleshooterBisect',
    'countTroubleshooterBisectRules',
    'countTroubleshooterExtraRules',
    'exportTroubleshooterRecording',
    'getPendingRegressionSuite',
    'setPendingRegressionSuite',
    'applyRegressionRuleData',
    'traceLinkumoriWebRequestTest'
  ];
  const OPERATIONS = {
    getSetting: key => {
      if (typeof key !== 'string') throw new Error('Invalid setting key');
      return settings().get(key);
    },
    setSetting: (key, value) => settings().set(key, value),
    exportSettingsBackup: () => settings().exportAll(),
    saveAllSettings: () => settings().saveEverything(),
    cleanLink: (url, request) => root.cleanLink(url, request),
    startCleaning: () => root.startCleaning(),
    restartAddon: () => root.LinkumoriRuntime.restart(),
    refreshBadge: tabId => root.LinkumoriToolbar.refreshBadge(tabId)
  };
  for (const name of BY_NAME) OPERATIONS[name] = (...args) => root[name](...args);

  async function answer(message) {
    const operation = message && typeof message === 'object' ? message.linkumori : undefined;
    if (typeof operation !== 'string' || !Object.prototype.hasOwnProperty.call(OPERATIONS, operation))
      return { error: 'Unsupported background operation' };
    const args = Array.isArray(message.args) ? message.args : [];
    try {
      // The event page may still be reading its settings; never answer from
      // the defaults.
      await settings().ready();
      return { value: await OPERATIONS[operation](...args) };
    } catch (error) {
      return { error: error?.message || 'Background operation failed' };
    }
  }

  root.browser.runtime.onMessage.addListener(message => {
    // Other messages (the History API cleaner, content scripts) are not ours.
    if (!message || typeof message !== 'object' || typeof message.linkumori !== 'string') return undefined;
    return answer(message);
  });
  root.LinkumoriMessageRouter = Object.freeze({ answer, operations: () => Object.keys(OPERATIONS) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
