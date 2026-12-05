/*
 * Linkumori — src/background/linkumori_tab_recorder.js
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
 * Per-tab troubleshooter recordings: what Linkumori changed in a tab and
 * which of its requests failed, kept in session storage so a recording
 * survives the event page being unloaded and the popup closing.
 */
(function (root) {
  'use strict';
  const captures = new Map();
  let captureSessionLoaded = true;
  const translate = key => root.LinkumoriRuntime.message(key);
  const CAPTURE_TTL_MS = 15 * 60 * 1000;
  const MAX_CAPTURE_ENTRIES = 250;
  const MAX_CAPTURE_FAILURES = 100;
  const SESSION_KEY_PREFIX = 'linkumori_troubleshooter_capture_';
  const captureWrites = new Map();
  const captureStorageFailures = new Set();
  const sessionArea = () => root.browser?.storage?.session || null;
  function persistTroubleshooterCapture(tabId) {
    const id = Number(tabId);
    const area = sessionArea();
    if (!Number.isInteger(id) || !area?.set || !area?.remove) return Promise.resolve(false);
    const capture = captures.get(id);
    const snapshot = capture
      ? {
          active: capture.active !== false,
          startedAt: capture.startedAt,
          endedAt: capture.endedAt || null,
          expiresAt: capture.expiresAt,
          entries: capture.entries.slice(-MAX_CAPTURE_ENTRIES),
          failures: (capture.failures || []).slice(-MAX_CAPTURE_FAILURES)
        }
      : null;
    const key = `${SESSION_KEY_PREFIX}${id}`;
    const write = (captureWrites.get(id) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        if (snapshot) await area.set({ [key]: snapshot });
        else await area.remove(key);
        captureStorageFailures.delete(id);
        return true;
      })
      .catch(() => {
        if (snapshot) captureStorageFailures.add(id);
        return false;
      });
    captureWrites.set(id, write);
    write.finally(() => {
      if (captureWrites.get(id) === write) captureWrites.delete(id);
    });
    return write;
  }
  captureSessionLoaded = false;
  const captureSessionReady = (async () => {
    const area = sessionArea();
    try {
      if (!area?.get) return false;
      const saved = await area.get(null);
      for (const [key, value] of Object.entries(saved || {})) {
        if (!key.startsWith(SESSION_KEY_PREFIX) || !value || typeof value !== 'object') continue;
        const tabId = Number(key.slice(SESSION_KEY_PREFIX.length));
        if (!Number.isInteger(tabId) || captures.has(tabId)) continue;
        captures.set(tabId, {
          active: value.active !== false,
          startedAt: value.startedAt,
          endedAt: value.endedAt || null,
          expiresAt: Number(value.expiresAt) || 0,
          entries: Array.isArray(value.entries) ? value.entries : [],
          failures: Array.isArray(value.failures) ? value.failures : []
        });
      }
      return true;
    } catch (_) {
      return false;
    } finally {
      captureSessionLoaded = true;
    }
  })();
  function isTabTroubleshooterCaptureActive(tabId) {
    const capture = captures.get(Number(tabId));
    return !!(capture && capture.active !== false && Date.now() <= capture.expiresAt);
  }
  function invalidTab() {
    return { success: false, error: translate('linkumori_troubleshooter_error_invalid_tab') || 'Invalid tab' };
  }
  async function startTabTroubleshooterCapture(tabId) {
    await captureSessionReady;
    const id = Number(tabId);
    if (!Number.isInteger(id) || id < 0) return invalidTab();
    const now = Date.now();
    captures.delete(id);
    captures.set(id, {
      active: true,
      startedAt: now,
      endedAt: null,
      expiresAt: now + CAPTURE_TTL_MS,
      entries: [],
      failures: []
    });
    const evicted = [];
    while (captures.size > 8) {
      const oldest = captures.keys().next().value;
      captures.delete(oldest);
      evicted.push(oldest);
    }
    await Promise.all(evicted.map(persistTroubleshooterCapture));
    if (sessionArea() && !(await persistTroubleshooterCapture(id))) {
      captures.delete(id);
      await persistTroubleshooterCapture(id);
      return {
        success: false,
        error:
          translate('linkumori_troubleshooter_error_capture_save_failed') ||
          'Could not save the recording in session storage'
      };
    }
    return { success: true, storedInSession: !!sessionArea(), startedAt: now, expiresAt: now + CAPTURE_TTL_MS };
  }
  async function clearTabTroubleshooterCapture(tabId) {
    await captureSessionReady;
    const id = Number(tabId);
    if (!Number.isInteger(id) || id < 0) return invalidTab();
    captures.delete(id);
    captureStorageFailures.delete(id);
    await persistTroubleshooterCapture(id);
    return { success: true };
  }
  async function stopTabTroubleshooterCapture(tabId) {
    await captureSessionReady;
    const id = Number(tabId);
    const capture = captures.get(id);
    if (!capture || capture.active === false) return { success: false, error: 'No active recording for this tab' };
    capture.active = false;
    capture.endedAt = Date.now();
    const saved = await persistTroubleshooterCapture(id);
    return { success: true, storedInSession: saved, endedAt: capture.endedAt, entries: capture.entries.length };
  }
  async function getTabTroubleshooterCapture(tabId) {
    await captureSessionReady;
    const id = Number(tabId);
    const capture = captures.get(id);
    if (!capture) return { active: false, startedAt: null, entries: [], failures: [] };
    if (Date.now() > capture.expiresAt && capture.active !== false) {
      capture.active = false;
      capture.endedAt = capture.endedAt || capture.expiresAt;
    }
    const saved = await persistTroubleshooterCapture(id);
    return {
      active: capture.active !== false,
      startedAt: capture.startedAt,
      endedAt: capture.endedAt || null,
      expiresAt: capture.expiresAt,
      storedInSession: saved && !captureStorageFailures.has(id),
      entries: capture.entries.slice(),
      failures: (capture.failures || []).slice()
    };
  }
  // Requests the browser cancels on purpose are not failures of the page.
  const IGNORED_ERRORS = new Set([
    'NS_BINDING_ABORTED',
    'NS_BINDING_REDIRECTED',
    'NS_ERROR_ABORT',
    'net::ERR_ABORTED',
    'net::ERR_BLOCKED_BY_CLIENT'
  ]);
  // A request of a recorded tab that failed: a network error or HTTP 400+.
  function recordTroubleshooterFailure(details, kind) {
    if (!details || !isTabTroubleshooterCaptureActive(details.tabId)) return false;
    const capture = captures.get(Number(details.tabId));
    let reason = '';
    if (kind === 'error') {
      const error = String(details.error || '');
      if (!error || IGNORED_ERRORS.has(error)) return false;
      reason = error;
    } else {
      const statusCode = Number(details.statusCode);
      if (!Number.isFinite(statusCode) || statusCode < 400) return false;
      reason = `HTTP ${statusCode}`;
    }
    capture.failures.push({
      url: String(details.url || ''),
      reason,
      requestType: typeof details.type === 'string' ? details.type : '',
      timestamp: Date.now()
    });
    if (capture.failures.length > MAX_CAPTURE_FAILURES)
      capture.failures.splice(0, capture.failures.length - MAX_CAPTURE_FAILURES);
    void persistTroubleshooterCapture(details.tabId);
    return true;
  }
  root.browser?.webRequest?.onErrorOccurred?.addListener(details => recordTroubleshooterFailure(details, 'error'), {
    urls: ['<all_urls>']
  });
  root.browser?.webRequest?.onCompleted?.addListener(details => recordTroubleshooterFailure(details, 'http'), {
    urls: ['<all_urls>']
  });
  root.browser?.tabs?.onRemoved?.addListener(tabId => {
    captures.delete(tabId);
    void persistTroubleshooterCapture(tabId);
  });
  // One change in the tab's recording; LinkumoriActivity.record calls it.
  function recordTroubleshooterEntry(entry) {
    const capture = captures.get(Number(entry?.tabId));
    if (!capture || !isTabTroubleshooterCaptureActive(entry.tabId)) return false;
    capture.entries.push({ timestamp: Date.now(), ...entry });
    if (capture.entries.length > MAX_CAPTURE_ENTRIES)
      capture.entries.splice(0, capture.entries.length - MAX_CAPTURE_ENTRIES);
    void persistTroubleshooterCapture(entry.tabId);
    return true;
  }
  Object.assign(root, {
    isTabTroubleshooterCaptureActive,
    persistTroubleshooterCapture,
    startTabTroubleshooterCapture,
    clearTabTroubleshooterCapture,
    stopTabTroubleshooterCapture,
    getTabTroubleshooterCapture,
    recordTroubleshooterFailure,
    recordTroubleshooterEntry
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
