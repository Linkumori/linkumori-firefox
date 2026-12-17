/*
 * Linkumori — src/background/linkumori_startup.js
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
 * Bringing the add-on up when the event page starts, and keeping the
 * running parts in step with settings changed elsewhere (a page, another
 * window, an import). Published as globalThis.LinkumoriStartup.
 */
(function (root) {
  'use strict';
  const CONSENT_KEYS = [
    'popupConsentAccepted',
    'popupConsentPolicyVersionAccepted',
    'popupConsentAdultAccepted'
  ];
  const RULE_KEYS = ['LinkumoriRulesData', 'linkumori_disabled_rule_ids', 'linkumori_rule_id_pins'];
  let running = null;

  async function loadPublicSuffixList() {
    const list = root.linkumoriPsl;
    if (typeof list?.init !== 'function') return false;
    try {
      await list.init({ dataPath: 'data/public_suffix_list.dat', runtimeAPI: root.browser.runtime });
      root.LinkumoriUrlPatterns?.clearCaches?.();
      return true;
    } catch (error) {
      console.warn('Linkumori: public suffix list unavailable', error);
      return false;
    }
  }

  function applyConsent() {
    if (root.hasPopupConsentForStartup()) return root.startCleaning();
    root.stopCleaning();
    return false;
  }

  function run() {
    running ||= (async () => {
      await Promise.all([root.LinkumoriSettings.ready(), loadPublicSuffixList()]);
      root.consumePostReloadOpenUrl?.();
      await root.loadBundledRules();
      await root.syncManagedContentScripts?.();
      await applyConsent();
      root.LinkumoriToolbar?.refreshIcon();
      root.syncLinkMenu?.();
      root.syncHistoryCleaner?.();
      root.watchdogStart?.();
      return root.liveSettings;
    })().catch(error => {
      console.error('Linkumori startup failed', error);
      running = null;
      throw error;
    });
    return running;
  }

  function followSettingChanges(changes, areaName) {
    if (areaName !== 'local') return;
    const keys = Object.keys(changes);
    const state = root.LinkumoriStorageState;
    for (const key of keys)
      if (Object.prototype.hasOwnProperty.call(state.defaults, key))
        root.liveSettings[key] = state.normalize(key, changes[key].newValue);
    const changed = key => keys.includes(key);

    if (CONSENT_KEYS.some(changed)) {
      applyConsent();
      root.syncManagedContentScripts?.();
    }
    if (changed('cleaningEnabled') || changed('linkumori-theme') || changed('linkumori-custom-themes'))
      root.LinkumoriToolbar?.refreshIcon();
    if (changed('copyLinkMenuEnabled')) root.syncLinkMenu?.();
    if (changed('historyCleaningEnabled')) root.syncHistoryCleaner?.();
    if (changed('cleaningEnabled') || changed('searchLinkFixEnabled')) root.syncManagedContentScripts?.();
    if (RULE_KEYS.some(changed)) root.updateProviderData?.();
  }

  root.browser?.storage?.onChanged?.addListener(followSettingChanges);
  root.browser?.runtime?.onInstalled?.addListener(details => {
    if (details.reason !== 'install') return;
    const welcome = root.browser.runtime.getURL('ui/html/settings.html?source=first_install#legal');
    Promise.resolve(root.browser.tabs.create({ url: welcome })).catch(() => {});
  });
  root.browser?.runtime?.onStartup?.addListener(() => run());
  root.browser?.runtime?.onSuspend?.addListener(() => root.LinkumoriSettings.saveEverything());

  root.LinkumoriStartup = Object.freeze({ run });
  run();
})(typeof globalThis !== 'undefined' ? globalThis : this);
