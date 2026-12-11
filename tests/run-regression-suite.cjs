#!/usr/bin/env node
/*
 * Linkumori — tests/run-regression-suite.cjs
 * Copyright (c) 2025–2026 Subham Mahesh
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
 *
 * Runs tests/regression-suite.json against the add-on in Node.
 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, loadAddon } = require('./helpers/addon.cjs');

const CASE_STORAGE_KEYS = ['userWhitelist', 'historyApiWhitelist'];
const FORCED_OFF = ['builtInRulesEnabled', 'remoteRulesEnabled', 'allowReferralMarketing'];

function parseArgs(argv) {
  const args = { suite: path.join(ROOT, 'tests', 'regression-suite.json'), filter: null, verbose: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--verbose' || arg === '-v') args.verbose = true;
    else if (arg === '--suite') args.suite = path.resolve(argv[++i]);
    else if (arg === '--help' || arg === '-h') args.help = true;
    else args.filter = arg;
  }
  return args;
}

function consentStorage() {
  const ctx = {};
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', 'shared', 'linkumori_consent_config.js'), 'utf8'), ctx);
  return {
    popupConsentAccepted: true,
    popupConsentPolicyVersionAccepted: ctx.Linkumoriversion,
    popupConsentAdultAccepted: true
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      fs
        .readFileSync(__filename, 'utf8')
        .split('\n')
        .slice(2, 18)
        .map(l => l.replace(/^\/\/ ?/, ''))
        .join('\n')
    );
    return 0;
  }
  const suite = JSON.parse(fs.readFileSync(args.suite, 'utf8'));
  const cases = suite.cases.filter(c => !args.filter || String(c.id).includes(args.filter));

  const addon = await loadAddon({ storage: consentStorage() });
  const call = (name, ...params) =>
    vm.runInContext(`(json) => ${name}(...JSON.parse(json))`, addon)(JSON.stringify(params));

  for (const key of FORCED_OFF) call('LinkumoriSettings.set', key, false);
  const baseStorage = Object.fromEntries(CASE_STORAGE_KEYS.map(key => [key, call('LinkumoriSettings.get', key)]));
  const settings = { ...call('LinkumoriSettings.exportAll') };
  delete settings.LinkumoriRulesData;

  let lastRules = null;
  const results = { pass: 0, fail: 0, skip: 0 };
  const failures = [];

  for (const testCase of cases) {
    const rules = JSON.stringify({
      activationState: testCase.activationState || suite.activationState || undefined,
      providers: testCase.providers || suite.providers || {}
    });
    if (rules !== lastRules) {
      call('applyRegressionRuleData', JSON.parse(rules));
      lastRules = rules;
    }
    const caseStorage = testCase.storage && typeof testCase.storage === 'object' ? testCase.storage : {};
    for (const key of CASE_STORAGE_KEYS) {
      call(
        'LinkumoriSettings.set',
        key,
        Object.prototype.hasOwnProperty.call(caseStorage, key) ? caseStorage[key] : baseStorage[key]
      );
    }

    const changedSettings = [];
    const mismatches = [];
    for (const [key, expected] of Object.entries(testCase.preferences || {})) {
      if (FORCED_OFF.includes(key) || settings[key] === expected) continue;
      if (!(key in settings)) {
        mismatches.push(`${key}: unknown setting`);
        continue;
      }
      call('LinkumoriSettings.set', key, expected);
      changedSettings.push(key);
    }

    let output = {};
    let error = null;
    try {
      output =
        testCase.dialect === 'providerWebRequest'
          ? call('traceLinkumoriWebRequestTest', { ...(testCase.request || {}), url: testCase.input })
          : call('runRuleTestLab', testCase.input, '', testCase.request || {});
      output = (await output) || {};
    } catch (e) {
      error = e;
    }
    const actual = output.output || output.after || testCase.input;
    const blocked =
      output.cancel === true ||
      output.blocked === true ||
      output.action === 'cancel' ||
      (output.result && output.result.cancel === true);
    const passed = !error && (testCase.expectedBlocked === true ? blocked : actual === testCase.expectedOutput);

    for (const key of changedSettings) call('LinkumoriSettings.set', key, settings[key]);

    let label;
    if (mismatches.length > 0) {
      results.skip++;
      label = 'SKIP';
    } else if (passed) {
      results.pass++;
      label = 'PASS';
    } else {
      results.fail++;
      label = 'FAIL';
    }

    if (label === 'FAIL') {
      const detail = error
        ? `  error:    ${(error && error.stack) || error}`
        : testCase.expectedBlocked === true
          ? `  expected: blocked\n  actual:   ${actual}`
          : `  input:    ${testCase.input}\n  expected: ${testCase.expectedOutput}\n  actual:   ${actual}`;
      failures.push(`FAIL ${testCase.dialect} — ${testCase.id}\n${detail}`);
    } else if (args.verbose || label === 'SKIP') {
      console.log(
        `${label} ${testCase.dialect} — ${testCase.id}${mismatches.length ? `\n  ${mismatches.join('\n  ')}` : ''}`
      );
    }
  }

  for (const failure of failures) console.log(failure);
  console.log(`\n${cases.length} cases: ${results.pass} passed, ${results.fail} failed, ${results.skip} skipped`);
  return results.fail > 0 ? 1 : 0;
}

main().then(
  code => process.exit(code),
  error => {
    console.error((error && error.stack) || error);
    process.exit(2);
  }
);
