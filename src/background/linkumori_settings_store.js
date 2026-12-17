/*
 * Linkumori — src/background/linkumori_settings_store.js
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
  // Several settings in one storage write, so listeners see one change.
  async function setMany(values) {
    if (!values || typeof values !== 'object' || Array.isArray(values)) throw new Error('Invalid settings');
    const keys = Object.keys(values);
    const unknown = keys.find(key => !known(key));
    if (unknown) throw new Error(`Unknown setting key: ${unknown}`);
    for (const key of keys) root.liveSettings[key] = STATE.normalize(key, values[key]);
    await save(keys);
    return true;
  }

  const NOT_EXPORTED = new Set([
    'linkumori-theme',
    'linkumori-custom-themes',
    'rulesHash',
    'postReloadOpenUrl',
    'ruleLoadError'
  ]);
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
    setMany,
    save,
    saveLater,
    saveEverything,
    exportAll,
    isAvailable
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
