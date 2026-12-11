/*
 * Linkumori — CLI, upload selection and locale regression checks
 * Copyright (c) 2026 Subham Mahesh
 * License-Identifier: Open-Permissive-1.0
 *
 * Licensed under the Open Permissive License, Version 1.0
 * (the "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License in the
 * license file accompanying this work.
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');

const ROOT = path.resolve(__dirname, '..');

function temporaryDirectory(t) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'linkumori-tooling-test-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  return directory;
}
function cli(...args) {
  return spawnSync(process.execPath, [path.join(ROOT, 'linkumori.js'), ...args], { cwd: ROOT, encoding: 'utf8' });
}

function licenseBuildFixture(t, template) {
  const directory = temporaryDirectory(t);
  const script = path.join(directory, 'scripts/build-license.mjs');
  fs.mkdirSync(path.dirname(script));
  fs.copyFileSync(path.join(ROOT, 'scripts/build-license.js'), script);
  fs.mkdirSync(path.join(directory, 'licenses'));
  fs.writeFileSync(path.join(directory, 'Template.txt'), template);
  return {
    directory,
    build: () => spawnSync(process.execPath, [script], { cwd: directory, encoding: 'utf8' })
  };
}

test('license builder embeds licenses without altering their text', t => {
  const { directory, build } = licenseBuildFixture(t, 'License:\n{{LICENSE:ISC}}\nAgain:\n{{LICENSE:ISC}}');
  const license = 'Licence terms: $& $1 $$\nLiteral example: {{LICENSE:ISC}}\n';
  fs.writeFileSync(path.join(directory, 'licenses/ISC.txt'), license);
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    fs.readFileSync(path.join(directory, 'License.txt'), 'utf8'),
    `License:\n${license}\nAgain:\n${license}`
  );
});

test('license builder preserves existing output when a licence file is missing', t => {
  const { directory, build } = licenseBuildFixture(t, '{{LICENSE:ISC}}');
  const output = path.join(directory, 'License.txt');
  fs.writeFileSync(output, 'Previously generated license\n');
  const result = build();
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /ENOENT.*ISC\.txt/);
  assert.equal(fs.readFileSync(output, 'utf8'), 'Previously generated license\n');
});

test('shared rule sets lint and convert into runtime entries, with collisions checked after expansion', t => {
  const directory = temporaryDirectory(t);
  const source = path.join(directory, 'source.json');
  const output = path.join(directory, 'expanded.json');
  const data = {
    cln: '1.0',
    ruleSets: { shared: [{ id: 'shared-rule', matchPattern: 'utm_source' }] },
    providers: { demo: { domainPatterns: ['||example.com^'], rules: [{ include: 'shared' }] } }
  };
  fs.writeFileSync(source, JSON.stringify(data));
  let result = cli('lint-rules', source);
  assert.equal(result.status, 0, result.stderr);
  result = cli('yaml-to-json', source, output);
  assert.equal(result.status, 0, result.stderr);
  const expanded = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(expanded.ruleSets, undefined);
  assert.equal(expanded.providers.demo.rules[0].matchPattern, 'utm_source');
  data.providers.demo.rules.push({ id: 'other-rule', matchPattern: 'utm_source', replacePattern: 'changed' });
  fs.writeFileSync(source, JSON.stringify(data));
  result = cli('lint-rules', source);
  assert.equal(result.status, 1, 'conflicting definitions introduced by an include must fail lint');
  data.providers.demo.rules = [{ include: 'missing' }];
  fs.writeFileSync(source, JSON.stringify(data));
  result = cli('lint-rules', source);
  assert.equal(result.status, 1, 'unknown includes must still fail lint');
});

test('fixed redirect lint accepts HTTP targets and rejects unsupported or relative targets', t => {
  const source = path.join(temporaryDirectory(t), 'redirect.json');
  for (const target of [
    'https://target.example/path?q=a%26b',
    'http://target.example/',
    encodeURIComponent('https://target.example/path')
  ]) {
    fs.writeFileSync(
      source,
      JSON.stringify({
        cln: '1.0',
        providers: { demo: { domainPatterns: ['||example.com^'], redirections: [`||example.com^$redirect=${target}`] } }
      })
    );
    const result = cli('lint-rules', source);
    assert.equal(result.status, 0, `${target}: ${result.stderr}`);
  }
  for (const target of ['javascript:alert(1)', 'ftp://target.example/', '//target.example/', '/path', '']) {
    fs.writeFileSync(
      source,
      JSON.stringify({
        cln: '1.0',
        providers: { demo: { domainPatterns: ['||example.com^'], redirections: [`||example.com^$redirect=${target}`] } }
      })
    );
    const result = cli('lint-rules', source);
    assert.equal(result.status, 1, `${target} must fail lint`);
    assert.match(result.stderr, /absolute HTTP or HTTPS/);
  }
});

test('lint checks rule preprocessors (types, 16-step limit) and defaultScheme', t => {
  const source = path.join(temporaryDirectory(t), 'preprocessors.json');
  const lint = (entry, list = 'redirections') => {
    fs.writeFileSync(
      source,
      JSON.stringify({ cln: '1.0', providers: { demo: { domainPatterns: ['||example.com^'], [list]: [entry] } } })
    );
    return cli('lint-rules', source);
  };
  const step = type => ({ type });
  const redirect = '^https?:\\/\\/example\\.com\\/r\\/([^/?#]+)';
  for (const type of ['base64UrlDecode', 'formDecode']) {
    const result = lint({ matchPattern: redirect, preprocessors: [step(type)], defaultScheme: 'https' });
    assert.equal(result.status, 0, `${type}: ${result.stderr}`);
  }
  let result = lint({ matchPattern: redirect, preprocessors: Array(16).fill(step('urlDecode')) });
  assert.equal(result.status, 0, result.stderr);
  result = lint({ matchPattern: redirect, preprocessors: Array(17).fill(step('urlDecode')) });
  assert.equal(result.status, 1, 'seventeen preprocessors must fail lint');
  assert.match(result.stderr, /at most 16 steps/);
  result = lint({ matchPattern: redirect, preprocessors: [step('rot13')] });
  assert.equal(result.status, 1, 'an unknown preprocessor type must fail lint');
  result = lint({ matchPattern: redirect, defaultScheme: 'ftp' });
  assert.equal(result.status, 1, 'defaultScheme other than https or http must fail lint');
  result = lint({ matchPattern: 'utm_source', defaultScheme: 'https' }, 'rules');
  assert.equal(result.status, 1, 'defaultScheme outside the redirect lists must fail lint');
  result = lint({ matchPattern: 'u', defaultScheme: 'http' }, 'paramRedirects');
  assert.equal(result.status, 0, result.stderr);
  fs.writeFileSync(
    source,
    JSON.stringify({
      cln: '1.0',
      defaults: { preprocessors: Array(17).fill(step('urlDecode')) },
      providers: { demo: { domainPatterns: ['||example.com^'], rules: ['utm_source'] } }
    })
  );
  result = cli('lint-rules', source);
  assert.equal(result.status, 1, 'seventeen default preprocessors must fail lint');
});

test('lint reports provider fields the engine reads but never applies', t => {
  const source = path.join(temporaryDirectory(t), 'provider-problems.json');
  const lint = provider => {
    fs.writeFileSync(source, JSON.stringify({ cln: '1.0', providers: { demo: provider } }));
    return cli('lint-rules', source);
  };
  const base = { domainPatterns: ['||example.com^'], rules: ['utm_source'] };
  let result = lint(base);
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stderr, /warning/);
  for (const [provider, message] of [
    [{ ...base, block: 'yes' }, /demo\.block must be true or false/],
    [{ ...base, resourceTypes: ['all'] }, /leave it out for every type/],
    [{ ...base, methods: [''] }, /methods\[0\] must be non-empty text/],
    [{ ...base, rules: [''] }, /rules\[0\] needs non-empty text/],
    [{ ...base, rules: ['utm_('] }, /not a valid parameter name expression/],
    [{ ...base, rules: ['$removeparam=/utm_(/'] }, /invalid \$removeparam value/],
    [{ ...base, exceptions: ['/ab(/i'] }, /not a valid URL regular expression/],
    [{ domainPatterns: ['/ab(/'], rules: ['x'] }, /domainPatterns\[0\] is not a valid \/regex\//]
  ]) {
    result = lint(provider);
    assert.equal(result.status, 1, `${JSON.stringify(provider)} must fail lint`);
    assert.match(result.stderr, message);
  }
  for (const [provider, message] of [
    [{ ...base, methods: ['FETCH'] }, /"FETCH" is not an HTTP method/],
    [{ ...base, resourceTypes: ['mainframe'] }, /"mainframe" is not a request type/],
    [{ ...base, rules: [{ matchPattern: 'x', resourceTypes: ['mainframe'] }] }, /rules\[0\]\.resourceTypes\[0\]/],
    [{ ...base, hostHints: ['||example.com^'] }, /hostHints only works with regexPattern/],
    [{ regexPattern: '^https://a\\.example/', hostHints: ['a.example'], rules: ['x'] }, /names no host/],
    [{ domainPatterns: ['||example.com^'] }, /changes nothing/],
    [{ ...base, block: true }, /so its rules never run/],
    [{ ...base, redirectTab: true }, /redirectTab does nothing/]
  ]) {
    result = lint(provider);
    assert.equal(result.status, 0, `${JSON.stringify(provider)}: ${result.stderr}`);
    assert.match(result.stderr, message);
  }
  for (const provider of [
    { ...base, methods: ['get'], resourceTypes: ['main_frame', 'document', 'xmlhttprequest'] },
    { domainPatterns: ['||example.com^'], active: false }
  ]) {
    result = lint(provider);
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stderr, /warning/);
  }
});

test('lint-rules accepts only the written form, and --remote only a written-out file', t => {
  const directory = temporaryDirectory(t);
  const source = path.join(directory, 'form.json');
  const provider = { domainPatterns: ['||example.com^'], rules: ['utm_source'] };
  const lint = (data, ...flags) => {
    fs.writeFileSync(source, JSON.stringify(data));
    return cli('lint-rules', source, ...flags);
  };
  const file = (extra = {}, overrides = {}) => ({
    cln: '1.0',
    providers: { demo: { ...provider, ...overrides } },
    ...extra
  });
  let result = lint(file());
  assert.equal(result.status, 0, result.stderr);
  for (const [label, data, message] of [
    ['a file without "cln"', { providers: { demo: provider } }, 'needs "cln"'],
    ['a single domain pattern', file({}, { domainPatterns: '||example.com^' }), 'must be a list'],
    [
      'a single host hint',
      file({}, { domainPatterns: undefined, regexPattern: '^https', hostHints: '||a.example^' }),
      'must be a list'
    ],
    ['an unknown provider field', file({}, { unknownField: [] }), 'unknown provider field "unknownField"'],
    ['"resourceTypes": "all"', file({}, { rules: [{ matchPattern: 'a', resourceTypes: 'all' }] }), 'resourceTypes'],
    ['["all"] as request types', file({}, { rules: [{ matchPattern: 'a', resourceTypes: ['all'] }] }), 'resourceTypes'],
    [
      '"inputs": "all"',
      file(
        {},
        {
          redirections: [
            {
              matchPattern: '^https?:\\/\\/t\\.example\\/\\?u=(.+)',
              preprocessors: [{ type: 'urlDecode', inputs: 'all' }]
            }
          ]
        }
      ),
      'inputs'
    ],
    ['"all" in default request types', file({ defaults: { resourceTypes: 'all' } }), 'resourceTypes']
  ]) {
    result = lint(data);
    assert.equal(result.status, 1, `${label} must fail lint`);
    assert.match(result.stderr, new RegExp(message.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), label);
  }
  result = lint(file({}, { resourceTypes: ['main_frame'] }));
  assert.equal(result.status, 0, result.stderr);

  const authoring = file(
    { defaults: { resourceTypes: ['main_frame'] }, ruleSets: { s: ['fbclid'] } },
    { rules: ['utm_source', { include: 's' }] }
  );
  result = lint(authoring);
  assert.equal(result.status, 0, result.stderr);
  result = lint(authoring, '--remote');
  assert.equal(result.status, 1, 'a remote file with defaults and ruleSets must fail lint --remote');
  assert.match(result.stderr, /cannot have "defaults"/);
  assert.match(result.stderr, /cannot have "ruleSets"/);
  const output = path.join(directory, 'written.json');
  result = cli('yaml-to-json', source, output);
  assert.equal(result.status, 0, result.stderr);
  result = cli('lint-rules', output, '--remote');
  assert.equal(result.status, 0, result.stderr);
  const written = JSON.parse(fs.readFileSync(output, 'utf8'));
  assert.equal(written.defaults, undefined);
  assert.equal(written.ruleSets, undefined);
  assert.deepEqual(
    written.providers.demo.rules.map(rule => rule.matchPattern),
    ['utm_source', 'fbclid']
  );
});

const NOT_IN_NOTICE = [
  'CODE_OF_CONDUCT.md',
  'License.txt',
  'NOTICE.html',
  'NOTICE.txt',
  'data/public_suffix_list.dat',
  'licenses/CC0-1.0.txt',
  'licenses/ISC.txt',
  'licenses/MPL-2.0.txt',
  'licenses/Open-Permissive-1.0.html',
  'licenses/Open-Permissive-1.0.txt',
  'tools/rules-editor/yaml-src/LICENSE-yaml',
  'tools/rules-editor/yaml.js',
  'ui/fonts/MFB-Oldstyle/COPYING',
  'ui/fonts/MFB-Oldstyle/MFBOldstyle-Bold.woff2',
  'ui/fonts/MFB-Oldstyle/MFBOldstyle-BoldItalic.woff2',
  'ui/fonts/MFB-Oldstyle/MFBOldstyle-Italic.woff2',
  'ui/fonts/MFB-Oldstyle/MFBOldstyle-Regular.woff2'
];

test('NOTICE.txt lists every own tracked file exactly once, and only files that exist', t => {
  const tracked = spawnSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' });
  if (tracked.status !== 0) return t.skip('git is not available');
  const files = tracked.stdout
    .trim()
    .split('\n')
    .filter(file => !NOT_IN_NOTICE.includes(file));
  const lines = fs.readFileSync(path.join(ROOT, 'NOTICE.txt'), 'utf8').split('\n');
  const listed = [];
  let section = 0;
  for (const line of lines) {
    const heading = line.match(/^(\d)\. [A-Z]/);
    if (heading) section = Number(heading[1]);
    const entry = line.match(/^ {2}(\S+)$/);
    const locale = line.match(/^ {2}([a-z]{2,3}(?:_[A-Za-z0-9]+)?) {2,}\S/);
    if (section === 2 && locale) listed.push(`_locales/${locale[1]}/messages.json`);
    else if (section >= 1 && entry) listed.push(entry[1]);
  }
  const duplicates = listed.filter((file, i) => listed.indexOf(file) !== i);
  assert.deepEqual(duplicates, [], 'files listed more than once in NOTICE.txt');
  assert.deepEqual(
    listed.filter(file => !files.includes(file)),
    [],
    'files listed in NOTICE.txt that are not in the repository'
  );
  assert.deepEqual(
    files.filter(file => !listed.includes(file)),
    [],
    'files missing from NOTICE.txt (add them, or to NOT_IN_NOTICE if not own material)'
  );
});

test('upload selects only a ZIP for the current manifest version before attempting submission', t => {
  const directory = temporaryDirectory(t);
  fs.mkdirSync(path.join(directory, 'web-ext-artifacts'));
  fs.writeFileSync(
    path.join(directory, 'manifest.json'),
    JSON.stringify({
      version: '1.2.3',
      browser_specific_settings: { gecko: { id: 'test@example.invalid' } }
    })
  );
  fs.writeFileSync(path.join(directory, 'CHANGELOG.md'), '## [v0.0.1]\n');
  const run = () =>
    spawnSync(process.execPath, [path.join(ROOT, 'scripts/amo-upload.js')], {
      cwd: directory,
      encoding: 'utf8',
      env: { ...process.env, WEB_EXT_API_KEY: 'test', WEB_EXT_API_SECRET: 'test', WEB_EXT_CHANNEL: 'unlisted' }
    });
  fs.writeFileSync(path.join(directory, 'web-ext-artifacts', 'linkumori-1.2.30.zip'), 'fixture');
  fs.writeFileSync(path.join(directory, 'web-ext-artifacts', 'linkumori-1.2.3.xpi'), 'fixture');
  let result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /No .zip artifact found for manifest version 1\.2\.3/);
  fs.writeFileSync(path.join(directory, 'web-ext-artifacts', 'linkumori-1.2.3.zip'), 'fixture');
  result = run();
  assert.equal(result.status, 1);
  assert.match(result.stdout, /Artifact: web-ext-artifacts[/\\]linkumori-1\.2\.3\.zip/);
  assert.match(result.stderr, /No changelog section/);
});

test('local locale preferences resolve regional tags, honor saved choices and persist language changes', async () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/shared/linkumori-i18n.js'), 'utf8');
  const locales = new Set(['en', 'en_GB', 'en_US', 'pt_BR', 'pt_PT', 'zh_CN', 'zh_TW']);
  for (const [browserLanguage, saved, expected] of [
    ['zh-TW', null, 'zh_TW'],
    ['pt-PT', null, 'pt_PT'],
    ['en-GB', null, 'en_GB'],
    ['PT-pt', null, 'pt_PT'],
    ['en-AU', null, 'en'],
    ['zz-XX', null, 'en'],
    ['zh-TW', 'en_GB', 'en_GB']
  ]) {
    const storage = saved ? { linkumori_language: saved } : {};
    let syncAccesses = 0;
    const context = {
      AbortController,
      setTimeout,
      clearTimeout,
      document: { readyState: 'loading', addEventListener() {}, getElementById: () => null },
      browser: {
        runtime: { getURL: value => value },
        storage: {
          local: { get: async () => storage, set: async value => Object.assign(storage, value) },
          get sync() {
            syncAccesses += 1;
            throw new Error('Locale preferences must use local storage');
          }
        },
        i18n: { getUILanguage: () => browserLanguage }
      },
      fetch: async url => {
        const locale = url.split('/')[1];
        const messages = { label: { message: locale } };
        return { ok: locales.has(locale), text: async () => JSON.stringify(messages), json: async () => messages };
      }
    };
    vm.createContext(context);
    vm.runInContext(source, context);
    await vm.runInContext('LinkumoriI18n.init()', context);
    assert.equal(vm.runInContext('LinkumoriI18n.getCurrentLanguage().code', context), expected, browserLanguage);
    assert.equal(storage.linkumori_language, expected);
    await vm.runInContext("LinkumoriI18n.changeLanguage('pt_PT')", context);
    assert.equal(storage.linkumori_language, 'pt_PT');
    assert.equal(syncAccesses, 0, 'Locale preferences must never access sync storage');
  }
});
