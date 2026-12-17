/*
 * Linkumori — src/background/linkumori_message_router.js
 * Copyright (c) 2026 Subham Mahesh
 * License-Identifier: Apache-2.0
 *
 * Licensed under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 *     licenses/Apache-2.0.txt
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 *
 * The operations extension pages may ask the background for. A page sends
 * { linkumori: <operation>, args: [...] } (see linkumori_background_client.js)
 * and gets back { value } or { error }. Only operations listed here run.
 */
(function (root) {
  'use strict';
  const settings = () => root.LinkumoriSettings;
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
    getSettings: async keys => {
      if (!Array.isArray(keys) || keys.some(key => typeof key !== 'string')) throw new Error('Invalid setting keys');
      const values = await Promise.all(keys.map(key => settings().get(key)));
      return Object.fromEntries(keys.map((key, index) => [key, values[index]]));
    },
    setSetting: (key, value) => settings().set(key, value),
    setSettings: values => settings().setMany(values),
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
      await settings().ready();
      return { value: await OPERATIONS[operation](...args) };
    } catch (error) {
      return { error: error?.message || 'Background operation failed' };
    }
  }

  root.browser.runtime.onMessage.addListener(message => {
    if (!message || typeof message !== 'object' || typeof message.linkumori !== 'string') return undefined;
    return answer(message);
  });
  root.LinkumoriMessageRouter = Object.freeze({ answer, operations: () => Object.keys(OPERATIONS) });
})(typeof globalThis !== 'undefined' ? globalThis : this);
