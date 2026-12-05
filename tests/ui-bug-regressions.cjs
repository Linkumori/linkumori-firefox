/*
 * Linkumori — focused UI regression checks.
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
 * Run with: node tests/ui-bug-regressions.cjs
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const ROOT = path.resolve(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

function element(value = '') {
  const listeners = new Map();
  return {
    value,
    checked: false,
    disabled: false,
    style: {},
    dataset: {},
    textContent: '',
    listeners,
    addEventListener(type, callback) {
      listeners.set(type, callback);
    },
    appendChild() {},
    focus() {}
  };
}

function contextFor(nodes = {}) {
  const context = vm.createContext({
    console,
    URL,
    URLSearchParams,
    setTimeout,
    clearTimeout,
    document: {
      getElementById: id => nodes[id] || null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener() {},
      createElement: () => element(),
      createTextNode: text => ({ textContent: text })
    },
    LinkumoriTheme: { initializeThemeToggle() {} },
    LinkumoriI18n: { ready: async () => {}, getMessage: key => key },
    browser: { i18n: { getMessage: key => key } }
  });
  vm.runInContext(read('src/pages/linkumori_page_utils.js'), context);
  return context;
}

// The custom rules editor is a set of ES modules (src/pages/custom-rules/).
// They are imported for real here, with a small stand-in DOM and background,
// so the check runs the same code the page does.
async function checkProviderEditing() {
  const nodes = {
    'provider-name': element('B'),
    'regex-pattern': element('^https://a\\.example/'),
    'host-hints': element(),
    'domain-patterns': element(),
    'provider-block': element(),
    'redirect-tab': element(),
    'json-editor': element('{"rules": ["utm_source"]'),
    'json-validation': element()
  };
  const alerts = [];
  let saves = 0;
  Object.assign(globalThis, {
    window: globalThis,
    document: {
      documentElement: { setAttribute() {} },
      getElementById: id => nodes[id] || null,
      querySelectorAll: () => [],
      querySelector: () => null,
      addEventListener() {},
      createElement: () => element(),
      createTextNode: text => ({ textContent: text })
    },
    LinkumoriTheme: { initializeThemeToggle() {}, THEME_STORAGE_KEY: 'linkumori-theme' },
    LinkumoriI18n: { ready: async () => {}, getMessage: key => key },
    LinkumoriModal: { alert: async message => alerts.push(message), confirm: async () => true },
    LinkumoriBackground: {
      call: async (operation, key) => {
        if (operation === 'setSetting' && key === 'custom_rules') saves += 1;
        return null;
      }
    },
    browser: { i18n: { getMessage: key => key } },
    FormData: class {
      get(key) {
        return { 'provider-name': nodes['provider-name'].value, 'pattern-type': 'regexPattern' }[key];
      }
    }
  });
  vm.runInThisContext(read('src/pages/linkumori_page_utils.js'));
  vm.runInThisContext(read('src/shared/linkumori_cln.js'));
  const load = relative => import(pathToFileURL(path.join(ROOT, 'src/pages/custom-rules', relative)).href);
  const { state } = await load('state.js');
  const { handleProviderSubmit } = await load('provider-actions.js');
  const { validateAndUpdateJSON } = await load('json-fields.js');

  nodes['provider-modal'] = { classList: { remove() {} } };
  nodes['provider-form'] = { dataset: { editProvider: 'A' }, reset() {} };
  state.customRules = {
    providers: {
      A: { regexPattern: '^https://a\\.example/', rules: ['utm_source'] },
      B: { regexPattern: '^https://b\\.example/', rules: ['utm_medium'] }
    }
  };
  const before = JSON.stringify(state.customRules);
  await handleProviderSubmit({ preventDefault() {} });
  assert.equal(JSON.stringify(state.customRules), before, 'A -> existing B must preserve both providers');
  assert.equal(saves, 0, 'A conflicting rename must not persist anything');
  assert.equal(alerts.length, 1);

  nodes['provider-name'].value = 'A';
  nodes['provider-form'].dataset.editProvider = 'A';
  await handleProviderSubmit({ preventDefault() {} });
  assert.equal(saves, 1, 'Editing without renaming must remain allowed');
  nodes['provider-name'].value = 'C';
  nodes['provider-form'].dataset.editProvider = 'A';
  await handleProviderSubmit({ preventDefault() {} });
  assert.equal(saves, 2, 'A -> unused C must remain allowed');
  assert.deepEqual(Object.keys(state.customRules.providers).sort().join(','), 'B,C');

  state.hasUnsavedChanges = false;
  validateAndUpdateJSON();
  assert.equal(state.hasUnsavedChanges, true, 'An invalid first edit must trigger unsaved-change protection');
  assert.equal(nodes['json-validation'].style.display, 'block');
}

async function checkWhitelist() {
  const nodes = {
    'popup-whitelist-input': element(),
    'popup-whitelist-add': element(),
    'popup-whitelist-form': element()
  };
  const context = contextFor(nodes);
  vm.runInContext(read('src/shared/light-punycode.js'), context);
  context.userWhitelist = [];
  context.historyApiWhitelist = [];
  const added = [];
  context.LinkumoriBackground = {
    call: async (operation, value) => {
      if (operation === 'addToWhitelist') {
        added.push(value);
        return true;
      }
      if (operation === 'getSetting') return [];
      throw new Error(`Unexpected operation: ${operation}`);
    }
  };
  vm.runInContext(read('src/pages/linkumori_popup_whitelist.js'), context);
  const submit = nodes['popup-whitelist-form'].listeners.get('submit');
  for (const domain of ['x.com', 'a.example.com', '*.x.com']) {
    nodes['popup-whitelist-input'].value = domain;
    await submit({ preventDefault() {} });
  }
  assert.deepEqual(added, ['x.com', 'a.example.com', '*.x.com']);
  for (const domain of ['-x.com', 'x-.com', 'a..com', `${'a'.repeat(64)}.com`]) {
    nodes['popup-whitelist-input'].value = domain;
    await submit({ preventDefault() {} });
  }
  assert.equal(added.length, 3, 'Invalid DNS labels must still be rejected');
}

async function checkBrowserRegressionRunner() {
  const nodes = Object.fromEntries(
    ['status', 'summary', 'results', 'run', 'export', 'page-title', 'page-heading'].map(id => [id, element()])
  );
  const context = contextFor(nodes);
  context.window = { location: { search: '?ci=1' } };
  // Shorten only UI waits; the fallback timeout still allows successful navigation events first.
  context.setTimeout = (fn, milliseconds) => setTimeout(fn, milliseconds >= 10000 ? 300 : 0);
  const input = 'https://example.com/?utm_source=test';
  const output = 'https://example.com/';
  const testRules = { providers: { regression: { regexPattern: '^https://', rules: ['utm_source'] } } };
  const originalRules = { providers: { original: { regexPattern: '^https://original.example/', rules: [] } } };
  const settings = {
    builtInRulesEnabled: true,
    remoteRulesEnabled: false,
    allowReferralMarketing: false,
    LinkumoriRulesData: originalRules,
    linkumori_disabled_rule_ids: [],
    linkumori_rule_id_pins: [],
    userWhitelist: [],
    historyApiWhitelist: []
  };
  const suite = {
    ...testRules,
    cases: [
      { id: 'clean', dialect: 'provider', input, expectedOutput: output },
      { id: 'blocked', dialect: 'providerWebRequest', input: 'https://blocked.example/', expectedBlocked: true }
    ]
  };
  const updateListeners = new Set();
  let activeTabUrl = 'about:blank';
  let testApplications = 0;
  context.browser.tabs = {
    onUpdated: { addListener: fn => updateListeners.add(fn), removeListener: fn => updateListeners.delete(fn) },
    create: async () => ({ id: 1 }),
    get: async () => ({ id: 1, url: activeTabUrl }),
    update: async (id, { url }) => {
      activeTabUrl = `moz-extension://test/ui/html/site-blocked-alert.html?url=${encodeURIComponent(url)}`;
      for (const fn of updateListeners) fn(id, { url: activeTabUrl, status: 'complete' });
    },
    remove: async () => {}
  };
  context.LinkumoriBackground = {
    call: async (operation, ...args) => {
      switch (operation) {
        case 'getPendingRegressionSuite':
          return suite;
        case 'exportSettingsBackup':
          return { ...settings };
        case 'getSetting':
          return settings[args[0]];
        case 'setSetting':
          settings[args[0]] = args[1];
          return true;
        case 'startCleaning':
          return true;
        case 'applyRegressionRuleData':
          settings.LinkumoriRulesData = args[0];
          if (args[0].providers.regression) testApplications += 1;
          return true;
        case 'runRuleTestLab':
          return { output: settings.LinkumoriRulesData.providers.regression ? output : input };
        case 'traceLinkumoriWebRequestTest':
          return { cancel: true };
        default:
          throw new Error(`Unexpected operation: ${operation}`);
      }
    }
  };
  await vm.runInContext(read('src/pages/linkumori_regression_page.js'), context);
  for (let attempt = 0; nodes.run.disabled && attempt < 100; attempt++) await delay(10);
  assert.equal(nodes.run.disabled, false, 'Initial browser regression run must finish');
  assert.equal(context.window.linkumoriRegressionReport.failed, 0, 'Current ?url= blocked-page navigation must pass');
  assert.equal(settings.LinkumoriRulesData, originalRules, 'The runner must restore original rules');
  await nodes.run.listeners.get('click')();
  assert.equal(context.window.linkumoriRegressionReport.failed, 0, 'Run again must use suite rules after restoration');
  assert.equal(testApplications, 2, 'Each run must load its rules once');
  assert.equal(settings.LinkumoriRulesData, originalRules);
}

(async () => {
  await checkProviderEditing();
  await checkWhitelist();
  await checkBrowserRegressionRunner();
  console.log('UI bug regression checks passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
