/*
 * Linkumori — src/background/linkumori_settings_store.js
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
 * The settings the background works with: one in-memory copy
 * (globalThis.liveSettings) read from browser.storage.local once, and the ways
 * changes reach the disk again. Published as globalThis.LinkumoriSettings.
 *
 *   ready()            the settings, once they have been read
 *   get(key)           one setting
 *   set(key, value)    change a known setting and write it
 *   save(keys)         write these settings now
 *   saveLater(keys)    write these settings within a minute (counters, log)
 *   saveEverything()   write every setting, including pending ones
 *   exportAll()        the settings backup a user downloads
 *   isAvailable()      whether extension storage exists at all
 */
(function (root) {
  'use strict';
  const STATE = root.LinkumoriStorageState;
  const known = key => Object.prototype.hasOwnProperty.call(STATE.defaults, key);
  const copy = value => (value == null ? value : JSON.parse(JSON.stringify(value)));
  const area = () => root.browser.storage.local;

  root.liveSettings = copy(STATE.defaults);
  let loaded = false;
  let loading = null;

  async function readFromDisk() {
    const stored = (await area().get(null)) || {};
    const settings = copy(STATE.defaults);
    for (const [key, value] of Object.entries(stored)) if (known(key)) settings[key] = STATE.normalize(key, value);
    root.liveSettings = settings;
    loaded = true;
    return settings;
  }
  // Pages can ask before the event page has read its settings; they must
  // never be answered from the defaults.
  function ready() {
    if (loaded) return Promise.resolve(root.liveSettings);
    loading ||= readFromDisk().catch(error => {
      loading = null;
      throw error;
    });
    return loading;
  }

  async function save(keys) {
    const values = {};
    for (const key of [keys].flat())
      if (typeof key === 'string' && key in root.liveSettings) values[key] = copy(root.liveSettings[key]);
    if (Object.keys(values).length) await area().set(values);
    return true;
  }

  // Busy values (counters, the log) are written in batches. A timer does it
  // while the event page lives; an alarm does it if the page was unloaded.
  const BATCH_ALARM = 'linkumori-deferred-storage-save';
  const BATCH_DELAY_MS = 60 * 1000;
  const waiting = new Set();
  let batchTimer = null;
  let writingBatch = null;
  function cancelBatchTimers() {
    clearTimeout(batchTimer);
    batchTimer = null;
    Promise.resolve(root.browser?.alarms?.clear?.(BATCH_ALARM)).catch(() => {});
  }
  function writeBatch() {
    if (writingBatch) return writingBatch;
    if (!waiting.size) return Promise.resolve(true);
    const keys = [...waiting];
    waiting.clear();
    cancelBatchTimers();
    writingBatch = save(keys)
      .catch(error => console.error('Linkumori: batched settings write failed', error))
      .finally(() => {
        writingBatch = null;
        if (waiting.size) scheduleBatch();
      });
    return writingBatch;
  }
  function scheduleBatch() {
    if (batchTimer) return;
    batchTimer = setTimeout(writeBatch, BATCH_DELAY_MS);
    const when = Date.now() + BATCH_DELAY_MS;
    Promise.resolve(root.browser?.alarms?.create?.(BATCH_ALARM, { when })).catch(() => {});
  }
  function saveLater(keys) {
    for (const key of [keys].flat()) if (typeof key === 'string' && key) waiting.add(key);
    if (waiting.size) scheduleBatch();
    return Promise.resolve(true);
  }
  function saveEverything() {
    cancelBatchTimers();
    const keys = new Set([...waiting, ...Object.keys(root.liveSettings || {})]);
    waiting.clear();
    return save([...keys]);
  }
  root.browser?.alarms?.onAlarm?.addListener(alarm => {
    if (alarm?.name === BATCH_ALARM) void writeBatch();
  });

  async function get(key) {
    return root.liveSettings[key];
  }
  async function set(key, value) {
    if (typeof key !== 'string' || !key) throw new Error('Invalid setting key');
    if (!known(key)) throw new Error(`Unknown setting key: ${key}`);
    root.liveSettings[key] = STATE.normalize(key, value);
    await save(key);
    return root.liveSettings[key];
  }

  // The backup format: JSON-valued settings as JSON text, values that only
  // make sense on this device left out, and a header naming the add-on and
  // rules it came from.
  const NOT_EXPORTED = new Set(['linkumori-theme', 'rulesHash', 'postReloadOpenUrl', 'ruleLoadError']);
  const EXPORTED_AS_TEXT = {
    LinkumoriRulesData: { providers: {} },
    custom_rules: { providers: {} },
    activityLog: [],
    userWhitelist: [],
    historyApiWhitelist: [],
    remoteRulescache: null,
    userRuleDefaults: {},
    sourceRuleDefaults: {}
  };
  function exportAll() {
    const manifest = root.browser.runtime.getManifest();
    const rules = root.liveSettings.rulesMetadata || {};
    const backup = {
      exportMetadata: {
        ExtensionName: manifest.name,
        extensionVersion: manifest.version,
        exportDate: new Date().toISOString(),
        rulesName: rules.name || 'Unknown',
        rulesVersion: rules.version || 'Unknown',
        rulesLicense: rules.license || 'Unknown'
      }
    };
    for (const [key, value] of Object.entries(root.liveSettings)) {
      if (NOT_EXPORTED.has(key)) continue;
      if (!(key in EXPORTED_AS_TEXT)) backup[key] = copy(value);
      else backup[key] = typeof value === 'string' ? value : JSON.stringify(value ?? EXPORTED_AS_TEXT[key]);
    }
    return backup;
  }

  function isAvailable() {
    return !!root.browser?.storage?.local;
  }

  root.LinkumoriSettings = Object.freeze({
    ready,
    get,
    set,
    save,
    saveLater,
    saveEverything,
    exportAll,
    isAvailable
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
