/*
 * Linkumori — src/pages/linkumori_regression_page.js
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
 * Regression page (ui/html/regression.html): runs a regression suite handed over
 * from the settings page against the add-on and shows the results.
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2026-05-15   Subham Mahesh   File created
 *
 * Note: Due to inline constraints, subsequent modifications may
 * not appear here. To view the full history, run:
 *
 *   node linkumori.js commit-history
 *
 * This writes COMMIT_HISTORY.md, listing all modifications by file,
 * author, and date.
 *
 * IMPORTANT NOTES
 * ---------------
 * - The commit-history command reads the git log, so it needs a
 *   git clone with full history; it does not work without .git.
 * - Older modifications may not appear in the generated
 *   COMMIT_HISTORY.md.
 * - If a file's inline notice is limited, check for a separate
 *   file-specific notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the inline notice as the final modification record.
 * - If a separate file-specific notice is provided, check the
 *   file's inline notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the separate notice as the final modification record.
 * - Review individual modified source files for earlier notices.
 * - Some files may not contain notices within the file itself or
 *   may not be listed in COMMIT_HISTORY.md; a separate notice
 *   file may be provided instead.
 * - Not all source files have been modified, but review notices
 *   in all source files and any separate notice files (.md or .txt).
 * ============================================================
 */
(async function () {
  'use strict';

  const status = document.getElementById('status');
  const summary = document.getElementById('summary');
  const resultsEl = document.getElementById('results');
  const runButton = document.getElementById('run');
  const exportButton = document.getElementById('export');
  let suite = null;
  let latestReport = null;

  const ciMode = new URLSearchParams(window.location.search).get('ci') === '1';

  await LinkumoriI18n.ready();
  const t = (key, substitutions = []) => LinkumoriI18n.getMessage(key, substitutions);
  document.title = t('linkumori_regression_page_title');
  document.getElementById('page-title').textContent = t('linkumori_regression_page_title');
  document.getElementById('page-heading').textContent = t('linkumori_regression_heading');
  document.querySelectorAll('[data-i18n]').forEach(element => {
    element.textContent = t(element.getAttribute('data-i18n'));
  });
  runButton.textContent = t('linkumori_regression_run_again');
  exportButton.textContent = t('linkumori_regression_export_results');
  status.textContent = t('linkumori_regression_loading_suite');

  const call = (operation, args = []) => globalThis.LinkumoriBackground.call(operation, ...args);
  const setSetting = (key, value) => call('setSetting', [key, value]);
  const getSetting = key => call('getSetting', [key]);

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

  let _lastRulesKey = null;

  // Settings a case may set for itself in its "storage" block. The person's
  // own values are used for cases that don't set them, and put back when the
  // run ends.
  const CASE_STORAGE_KEYS = ['userWhitelist', 'historyApiWhitelist'];
  let _appliedCaseStorage = {};

  async function applyStorageForCase(testCase, ownValues) {
    const caseStorage = testCase.storage && typeof testCase.storage === 'object' ? testCase.storage : {};
    for (const key of CASE_STORAGE_KEYS) {
      const value = Object.prototype.hasOwnProperty.call(caseStorage, key) ? caseStorage[key] : ownValues[key];
      const serialized = JSON.stringify(value === undefined ? null : value);
      if (_appliedCaseStorage[key] === serialized) continue;
      await setSetting(key, value);
      _appliedCaseStorage[key] = serialized;
    }
  }
  async function applyRulesForCase(testCase) {
    const ruleData = {
      activationState: testCase.activationState || suite.activationState || undefined,
      providers: testCase.providers || suite.providers || {}
    };
    const key = JSON.stringify(ruleData);
    if (key === _lastRulesKey) return;
    const applied = await call('applyRegressionRuleData', [ruleData]);
    _lastRulesKey = key;
    await sleep(ciMode ? 20 : 75);
    return applied;
  }

  function isBlockedNavigation(url) {
    if (typeof url !== 'string') return false;
    try {
      const parsed = new URL(url);
      return (
        parsed.pathname.endsWith('/ui/html/site-blocked-alert.html') &&
        (parsed.searchParams.has('url') || parsed.searchParams.has('source'))
      );
    } catch (_) {
      return false;
    }
  }

  function waitForTab(tabId, expectedBlocked = false) {
    return new Promise(resolve => {
      let finished = false;
      const timer = setTimeout(() => finish('timeout'), 10000);
      const readCurrentUrl = async () => {
        try {
          return (await browser.tabs.get(tabId)).url || null;
        } catch (_) {
          return null;
        }
      };
      const finish = async statusValue => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        browser.tabs.onUpdated.removeListener(onUpdated);
        resolve({ status: statusValue, url: await readCurrentUrl() });
      };
      const maybeFinish = async statusValue => {
        const currentUrl = await readCurrentUrl();
        if (!currentUrl || currentUrl === 'about:blank') return;
        if (expectedBlocked && !isBlockedNavigation(currentUrl)) return;
        setTimeout(() => finish(statusValue), expectedBlocked ? 150 : 0);
      };
      const onUpdated = (id, info) => {
        if (id !== tabId) return;
        if (info.url && expectedBlocked && isBlockedNavigation(info.url)) {
          maybeFinish('complete');
          return;
        }
        if (info.status === 'complete') maybeFinish('complete');
      };
      browser.tabs.onUpdated.addListener(onUpdated);
    });
  }

  async function visit(url, expectedBlocked = false) {
    let tab = null;
    try {
      tab = await browser.tabs.create({ active: false, url: 'about:blank' });
      const loaded = waitForTab(tab.id, expectedBlocked);
      await browser.tabs.update(tab.id, { url });
      return await loaded;
    } catch (_) {
      return { status: 'failed', url: null };
    } finally {
      if (tab && tab.id) {
        try {
          await browser.tabs.remove(tab.id);
        } catch (_) {}
      }
    }
  }

  function updateSummary(results, total) {
    const passed = results.filter(result => result.classification === 'pass').length;
    const failed = results.filter(result => result.classification === 'fail').length;
    const skipped = results.filter(result => result.classification === 'skipped_preference').length;
    summary.textContent = t('linkumori_regression_summary', [results.length, total, passed, failed, skipped]);
  }

  function evaluatePreferences(testCase, extensionSettings) {
    const requirements = testCase.preferences && typeof testCase.preferences === 'object' ? testCase.preferences : {};
    const mismatches = Object.entries(requirements)
      .filter(([key, expected]) => {
        return extensionSettings[key] !== expected;
      })
      .map(([key, expected]) => ({
        key,
        expected,
        actual: extensionSettings[key]
      }));
    return { requirements, mismatches };
  }

  function appendResult(result) {
    const row = document.createElement('article');
    const label = result.classification === 'skipped_preference' ? 'SKIP' : result.passed ? 'PASS' : 'FAIL';
    row.className = `regression-result ${result.classification === 'fail' ? 'fail' : 'pass'}`;
    const labelEl = document.createElement('strong');
    labelEl.textContent = label;
    row.appendChild(labelEl);
    row.appendChild(document.createTextNode(` — ${result.loadStatus} — ${result.dialect} — ${result.id}`));
    if (result.classification === 'skipped_preference') {
      const note = document.createElement('div');
      note.className = 'regression-urls';
      note.textContent = result.preferenceMismatches
        .map(item => t('linkumori_regression_preference_mismatch', [item.key, item.expected, item.actual]))
        .join('\n');
      row.appendChild(note);
    }
    if (result.classification === 'fail') {
      const urls = document.createElement('div');
      urls.className = 'regression-urls';
      urls.textContent = result.expectedBlocked
        ? `${t('linkumori_regression_expected_label')}: blocked page\n${t('linkumori_regression_actual_label')}:   ${result.actualNavigation || result.actualOutput}`
        : `${t('linkumori_regression_expected_label')}: ${result.expectedOutput}\n${t('linkumori_regression_actual_label')}:   ${result.actualOutput}`;
      row.appendChild(urls);
    }
    resultsEl.appendChild(row);
  }

  async function exportResults() {
    if (!latestReport) return;
    const blob = new Blob([JSON.stringify(latestReport, null, 2)], { type: 'application/json' });
    await browser.downloads.download({
      url: URL.createObjectURL(blob),
      filename: `Linkumori-Regression-${new Date().toISOString().slice(0, 19).replace(/:/g, '-')}.json`,
      saveAs: true
    });
  }

  async function run() {
    if (!suite) return;
    _lastRulesKey = null;
    const startedAt = new Date().toISOString();
    runButton.disabled = true;
    exportButton.disabled = true;
    latestReport = null;
    resultsEl.innerHTML = '';
    updateSummary([], suite.cases.length);

    let extensionSettings = {};
    const snapshot = {};
    const results = [];
    try {
      const exportedSettings = await call('exportSettingsBackup');
      extensionSettings = exportedSettings ? { ...exportedSettings } : {};
      delete extensionSettings.LinkumoriRulesData;
      snapshot.builtInRulesEnabled = await getSetting('builtInRulesEnabled');
      snapshot.remoteRulesEnabled = await getSetting('remoteRulesEnabled');
      snapshot.allowReferralMarketing = await getSetting('allowReferralMarketing');
      snapshot.linkumoriRulesData = await getSetting('LinkumoriRulesData');
      snapshot.disabledProviderRuleIds = await getSetting('linkumori_disabled_rule_ids');
      snapshot.providerRuleIdPins = await getSetting('linkumori_rule_id_pins');
      snapshot.caseStorage = {};
      for (const key of CASE_STORAGE_KEYS) snapshot.caseStorage[key] = await getSetting(key);
      _appliedCaseStorage = Object.fromEntries(
        CASE_STORAGE_KEYS.map(key => [
          key,
          JSON.stringify(snapshot.caseStorage[key] === undefined ? null : snapshot.caseStorage[key])
        ])
      );
      await call('startCleaning');
      await setSetting('builtInRulesEnabled', false);
      await setSetting('remoteRulesEnabled', false);
      await setSetting('allowReferralMarketing', false);

      for (let index = 0; index < suite.cases.length; index++) {
        const testCase = suite.cases[index];
        status.textContent = `${t('linkumori_regression_running')} ${index + 1} / ${suite.cases.length}: ${testCase.id}`;
        await applyRulesForCase(testCase);
        await applyStorageForCase(testCase, snapshot.caseStorage);
        const skipNav = ciMode && testCase.expectedBlocked !== true;
        const visitResult = skipNav
          ? { status: 'skipped', url: null }
          : await visit(testCase.input, testCase.expectedBlocked === true);
        const loadStatus = visitResult.status;
        let fn = 'runRuleTestLab';
        let params = [testCase.input, '', testCase.request || {}];
        if (testCase.dialect === 'providerWebRequest') {
          fn = 'traceLinkumoriWebRequestTest';
          params = [{ ...(testCase.request || {}), url: testCase.input }];
        }
        // A case the background cannot run fails on its own; the run goes on.
        const output = (await call(fn, params).catch(() => null)) || {};
        const actualOutput = output.output || output.after || testCase.input;
        const actualNavigation = visitResult.url;
        const preferenceState = evaluatePreferences(testCase, extensionSettings);
        const behaviorPassed =
          testCase.expectedBlocked === true
            ? isBlockedNavigation(actualNavigation)
            : actualOutput === testCase.expectedOutput;
        const classification =
          preferenceState.mismatches.length > 0 ? 'skipped_preference' : behaviorPassed ? 'pass' : 'fail';
        const result = {
          id: testCase.id,
          dialect: testCase.dialect,
          loadStatus,
          expectedOutput: testCase.expectedOutput,
          actualOutput,
          expectedBlocked: testCase.expectedBlocked === true,
          actualNavigation,
          passed: classification !== 'fail',
          behaviorPassed,
          classification,
          preferenceRequirements: preferenceState.requirements,
          preferenceMismatches: preferenceState.mismatches
        };
        results.push(result);
        latestReport = {
          startedAt,
          finishedAt: null,
          extensionSettings,
          total: suite.cases.length,
          executed: results.length,
          passed: results.filter(entry => entry.classification === 'pass').length,
          failed: results.filter(entry => entry.classification === 'fail').length,
          skippedByPreference: results.filter(entry => entry.classification === 'skipped_preference').length,
          results: results.slice()
        };
        exportButton.disabled = false;
        appendResult(result);
        updateSummary(results, suite.cases.length);
        const statusLabel = result.classification === 'skipped_preference' ? 'SKIP' : result.passed ? 'PASS' : 'FAIL';
        status.textContent = `${statusLabel} ${index + 1} / ${suite.cases.length}: ${testCase.id}`;
        if (!ciMode) await sleep(25);
      }
      latestReport = {
        startedAt,
        finishedAt: new Date().toISOString(),
        extensionSettings,
        total: suite.cases.length,
        executed: results.length,
        passed: results.filter(entry => entry.classification === 'pass').length,
        failed: results.filter(entry => entry.classification === 'fail').length,
        skippedByPreference: results.filter(entry => entry.classification === 'skipped_preference').length,
        results
      };
      window.linkumoriRegressionReport = latestReport;
      exportButton.disabled = false;
      status.textContent = t('linkumori_regression_finished');
    } catch (error) {
      status.textContent = `${t('linkumori_regression_run_failed')}: ${error && error.message ? error.message : String(error)}`;
    } finally {
      const restoreOps = [];
      if ('builtInRulesEnabled' in snapshot)
        restoreOps.push(setSetting('builtInRulesEnabled', snapshot.builtInRulesEnabled));
      if ('remoteRulesEnabled' in snapshot)
        restoreOps.push(setSetting('remoteRulesEnabled', snapshot.remoteRulesEnabled));
      if ('allowReferralMarketing' in snapshot)
        restoreOps.push(setSetting('allowReferralMarketing', snapshot.allowReferralMarketing));
      if ('providerRuleIdPins' in snapshot)
        restoreOps.push(setSetting('linkumori_rule_id_pins', snapshot.providerRuleIdPins || []));
      if ('linkumoriRulesData' in snapshot)
        restoreOps.push(call('applyRegressionRuleData', [snapshot.linkumoriRulesData]));
      if ('disabledProviderRuleIds' in snapshot)
        restoreOps.push(setSetting('linkumori_disabled_rule_ids', snapshot.disabledProviderRuleIds || []));
      if (snapshot.caseStorage) {
        CASE_STORAGE_KEYS.forEach(key => restoreOps.push(setSetting(key, snapshot.caseStorage[key])));
      }
      await Promise.allSettled(restoreOps);
      runButton.disabled = false;
    }
  }

  suite = (await call('getPendingRegressionSuite')) || null;
  if (!suite || !Array.isArray(suite.cases)) {
    status.textContent = t('linkumori_regression_no_suite');
    runButton.disabled = true;
    return;
  }
  runButton.addEventListener('click', run);
  exportButton.addEventListener('click', exportResults);
  run();
})();
