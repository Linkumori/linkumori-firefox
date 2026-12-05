/*
 * Linkumori — src/background/linkumori_runtime.js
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
 * Small background helpers: translated text, restarting the add-on,
 * hashing, and keeping the event page awake while it works. Published as
 * globalThis.LinkumoriRuntime.
 *
 * Also the watchdog: once a minute, check that cleaning still works on a
 * known tracking URL, and reload the add-on (at most twice in a row) when it
 * does not. Started by globalThis.watchdogStart().
 */
(function (root) {
  'use strict';
  // Linkumori's own catalogue once it is ready, the browser's before that,
  // and the key itself when neither has the message.
  function message(key, ...substitutions) {
    const found = value => (typeof value === 'string' && value && value !== key ? value : null);
    try {
      const ownCatalogue = root.LinkumoriI18n;
      const own = ownCatalogue?.isReady?.() ? found(ownCatalogue.getMessage(key, substitutions)) : null;
      return own || found(root.browser.i18n.getMessage(key, substitutions)) || key;
    } catch (_) {
      return key;
    }
  }

  function restart() {
    return root.browser.runtime.reload();
  }

  async function sha256Hex(text) {
    const bytes = new TextEncoder().encode(String(text));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    let hex = '';
    for (const byte of digest) hex += byte.toString(16).padStart(2, '0');
    return hex;
  }

  // A periodic no-op API call keeps the event page from being unloaded in
  // the middle of a cleaning burst.
  const AWAKE_INTERVAL_MS = 20 * 1000;
  let awakeTimer = null;
  function stayAwake() {
    const ping = root.browser?.runtime?.getPlatformInfo;
    if (awakeTimer || !ping) return;
    awakeTimer = setInterval(() => ping().catch(() => {}), AWAKE_INTERVAL_MS);
  }

  root.LinkumoriRuntime = Object.freeze({ message, restart, sha256Hex });
  stayAwake();

  // ---- Watchdog ----
  // The checks use modules loaded after this one; the alarm only fires
  // once every background module has loaded.

  const ALARM = 'watchdog';
  const DIRTY = 'https://linkumori.com?utm_source=addon';
  const CLEAN = new URL('https://linkumori.com').href;
  let started = false;
  async function check() {
    if (!root.LinkumoriSettings?.isAvailable?.() || !root.liveSettings || root.liveSettings.cleaningEnabled === false)
      return;
    if (!root.isCleaningStarted?.() || !root.hasPopupConsentForStartup?.() || root.isTemporarilyPaused?.()) return;
    let cleaned = DIRTY;
    try {
      // The user's sources may intentionally leave this URL alone. Test
      // an isolated rule instead of assuming their rules include ours.
      const provider = new root.Provider('linkumori-watchdog', {
        domainPatterns: ['||linkumori.com^'],
        rules: [{ id: 'watchdog-probe', matchPattern: 'utm_source' }]
      });
      const result = root.LinkumoriProviderCleaner.cleanProviderURL(provider, DIRTY, {
        type: 'main_frame',
        method: 'GET'
      });
      cleaned = new URL(typeof result === 'string' ? result : result?.url || DIRTY).href;
    } catch (_) {}
    if (cleaned !== CLEAN) {
      root.liveSettings.selfTestFailureCount = (Number(root.liveSettings.selfTestFailureCount) || 0) + 1;
      await root.LinkumoriSettings.saveEverything();
      if (root.liveSettings.selfTestFailureCount < 3) root.LinkumoriRuntime.restart();
    } else if (Number(root.liveSettings.selfTestFailureCount) > 0) {
      root.liveSettings.selfTestFailureCount = 0;
      await root.LinkumoriSettings.saveEverything();
    }
  }
  function watchdogStart() {
    if (started) return;
    started = true;
    try {
      root.browser.alarms.create(ALARM, { periodInMinutes: 1 });
    } catch (_) {}
  }
  root.browser?.alarms?.onAlarm?.addListener(alarm => {
    if (alarm?.name === ALARM) void check();
  });
  root.watchdogStart = watchdogStart;
})(typeof globalThis !== 'undefined' ? globalThis : this);
