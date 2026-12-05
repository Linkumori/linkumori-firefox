/*
 * Linkumori — src/background/linkumori_startup.js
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
 * Bringing the add-on up when the event page starts, and keeping the
 * running parts in step with settings changed elsewhere (a page, another
 * window, an import). Published as globalThis.LinkumoriStartup.
 */
(function (root) {
  'use strict';
  const CONSENT_KEYS = ['popupConsentAccepted', 'popupConsentPolicyVersionAccepted', 'popupConsentAdultAccepted'];
  const RULE_KEYS = ['LinkumoriRulesData', 'linkumori_disabled_rule_ids', 'linkumori_rule_id_pins'];
  let running = null;

  // ||host.* patterns, party options and registrable domains need the
  // Public Suffix List. Without it they fall back to plain host names.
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

  // Cleaning runs only once the user has accepted the policies.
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
    if (changed('cleaningEnabled') || changed('linkumori-theme')) root.LinkumoriToolbar?.refreshIcon();
    if (changed('copyLinkMenuEnabled')) root.syncLinkMenu?.();
    if (changed('historyCleaningEnabled')) root.syncHistoryCleaner?.();
    if (changed('cleaningEnabled') || changed('searchLinkFixEnabled')) root.syncManagedContentScripts?.();
    if (RULE_KEYS.some(changed)) root.updateProviderData?.();
  }

  root.browser?.storage?.onChanged?.addListener(followSettingChanges);
  root.browser?.runtime?.onInstalled?.addListener(details => {
    if (details.reason !== 'install') return;
    const welcome = root.browser.runtime.getURL('ui/html/legal.html?source=first_install');
    Promise.resolve(root.browser.tabs.create({ url: welcome })).catch(() => {});
  });
  root.browser?.runtime?.onStartup?.addListener(() => run());
  root.browser?.runtime?.onSuspend?.addListener(() => root.LinkumoriSettings.saveEverything());

  root.LinkumoriStartup = Object.freeze({ run });
  run();
})(typeof globalThis !== 'undefined' ? globalThis : this);
