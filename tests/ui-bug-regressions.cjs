/*
 * Linkumori — focused UI regression checks.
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
    browser: { i18n: { getMessage: key => key } }
  });
  vm.runInContext(read('src/pages/linkumori_page_utils.js'), context);
  return context;
}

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
  const { tryRuleEntrySyntax } = await load('rule-syntax.js');

  const pipeProblem = pattern => tryRuleEntrySyntax({ domainPatterns: ['||example.com^'], exceptions: [pattern] }, 'P');
  for (const pattern of ['|https://example.com/', '|http*://*/-/refs/switch*?*ref=.', '|http*://git.*?*ref=*/', '|*/x'])
    assert.equal(pipeProblem(pattern), null, `${pattern} must not be reported as a single "|" typo`);
  assert.match(pipeProblem('|example.com^'), /syntax_single_pipe/, '"|example.com^" is still a typo for "||"');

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
      activeTabUrl = `moz-extension://test/ui/html/site-blocked.html?url=${encodeURIComponent(url)}`;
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

// Custom themes (theme_bootstrap.js): the derived colours stay readable
// whatever the user picks, bad saved data is dropped, a theme's colours are
// set on <html>, and the background keeps the theme and its list.
function checkCustomThemes() {
  const storage = new Map();
  const style = new Map();
  const root = {
    dataset: {},
    classList: { add() {}, remove() {}, [Symbol.iterator]: function* () {} },
    style: { setProperty: (name, value) => style.set(name, value), removeProperty: name => style.delete(name) },
    attributes: {},
    getAttribute(name) {
      return this.attributes[name] ?? null;
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
  const context = vm.createContext({
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    document: { documentElement: root },
    setTimeout,
    clearTimeout
  });
  vm.runInContext(read('src/pages/theme_bootstrap.js'), context);
  const theme = context.LinkumoriTheme;
  const ratio = (vars, a, b) => theme.contrast(vars[a], vars[b]);
  for (const colors of [
    { page: '#0f1f1a', surface: '#15302a', text: '#d8efe4', accent: '#f2a65a' },
    { page: '#ffffff', surface: '#fafafa', text: '#dddddd', accent: '#ffff00' },
    { page: '#808080', surface: '#888888', text: '#999999', accent: '#777777' },
    {
      page: '#1a1a1a',
      surface: '#222222',
      text: '#eeeeee',
      accent: '#f5d547',
      line: '#f0f0f0',
      button: '#f5d547',
      blocked: '#330000',
      allowed: '#ccffcc',
      danger: '#ff8a80',
      warning: '#fff3b0'
    }
  ]) {
    const { vars } = theme.derivePalette(colors);
    for (const name of [
      '--lg-text',
      '--lg-text-2',
      '--lg-text-3',
      '--lg-accent',
      '--lg-danger',
      '--lg-allowed',
      '--lg-warning'
    ])
      assert.ok(ratio(vars, name, '--lg-surface') >= 4.5, `${name} must be readable for ${JSON.stringify(colors)}`);
    for (const [fill, on] of [
      ['--lg-solid', '--lg-on-solid'],
      ['--lg-neutral-solid', '--lg-on-solid'],
      ['--lg-danger-solid', '--lg-on-danger'],
      ['--lg-warning-solid', '--lg-on-warning']
    ])
      assert.ok(ratio(vars, fill, on) >= 4.5, `Text on ${fill} must be readable for ${JSON.stringify(colors)}`);
  }
  // A chosen colour is used as it is when it is already readable.
  const chosen = theme.derivePalette({
    page: '#1a1a1a',
    surface: '#222222',
    text: '#eeeeee',
    accent: '#8fb8e0',
    button: '#f5d547',
    line: '#444444'
  }).vars;
  assert.equal(chosen['--lg-solid'], '#f5d547');
  assert.equal(chosen['--lg-on-solid'], '#111111');
  assert.equal(chosen['--lg-line'], '#444444');
  assert.equal(
    theme.derivePalette({ page: '#101010', surface: '#202020', text: '#eeeeee', accent: '#88aaff' }).base,
    'dark'
  );
  assert.equal(
    theme.derivePalette({ page: '#fafafa', surface: '#ffffff', text: '#111111', accent: '#224488' }).base,
    'light'
  );

  // Optional colours are kept when valid and dropped when not, without
  // losing the theme.
  const [optional] = theme.sanitizeCustomThemes([
    {
      id: 'opt',
      name: 'Optional',
      colors: {
        page: '#101010',
        surface: '#202020',
        text: '#eeeeee',
        accent: '#88aaff',
        button: '#AA0000',
        line: 'red'
      }
    }
  ]);
  assert.equal(optional.colors.button, '#aa0000');
  assert.equal(optional.colors.line, undefined);

  const list = theme.sanitizeCustomThemes([
    {
      id: 'ok',
      name: '  Night   sky ',
      colors: { page: '#101010', surface: '#202020', text: '#EEEEEE', accent: '#88aaff' }
    },
    {
      id: 'ok',
      name: 'duplicate',
      colors: { page: '#101010', surface: '#202020', text: '#eeeeee', accent: '#88aaff' }
    },
    { id: 'Bad id!', colors: { page: '#101010', surface: '#202020', text: '#eeeeee', accent: '#88aaff' } },
    { id: 'short', colors: { page: '#fff', surface: '#202020', text: '#eeeeee', accent: '#88aaff' } },
    { id: 'css', colors: { page: 'red;x', surface: '#202020', text: '#eeeeee', accent: '#88aaff' } }
  ]);
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Night sky');
  assert.equal(list[0].colors.text, '#eeeeee');

  theme.storeCustomThemes(list, true);
  theme.syncBootstrapTheme('custom:ok');
  assert.equal(root.attributes['data-theme'], 'dark');
  assert.equal(root.dataset.customTheme, 'ok');
  assert.equal(style.get('--lg-page'), '#101010');
  theme.syncBootstrapTheme('light');
  assert.equal(root.attributes['data-theme'], 'light');
  assert.equal(root.dataset.customTheme, undefined);
  assert.equal(style.has('--lg-page'), false, 'A built-in theme must clear the custom colours');
  assert.equal(theme.resolveTheme('custom:missing'), 'dark', 'A deleted theme falls back to the system theme');

  const state = vm.createContext({ globalThis: {} });
  vm.runInContext(read('src/background/linkumori_storage_state.js'), state);
  const { normalize } = state.globalThis.LinkumoriStorageState;
  assert.equal(normalize('linkumori-theme', 'custom:ok'), 'custom:ok');
  assert.equal(normalize('linkumori-theme', 'custom:<x>'), 'system');
  assert.equal(normalize('linkumori-custom-themes', list).length, 1);
  assert.equal(normalize('linkumori-custom-themes', [{ id: 'x', colors: {} }]).length, 0);
  assert.equal(normalize('linkumori-custom-themes', 'nonsense').length, 0);
}

(async () => {
  checkCustomThemes();
  await checkProviderEditing();
  await checkWhitelist();
  await checkBrowserRegressionRunner();
  console.log('UI bug regression checks passed.');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
