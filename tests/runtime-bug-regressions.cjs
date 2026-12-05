/*
 * Linkumori — background source and watchdog regression checks.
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
 */
'use strict';

const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { ROOT, loadAddon, waitFor } = require('./helpers/addon.cjs');

async function main() {
  const consent = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/shared/linkumori_consent_config.js'), 'utf8'), consent);
  const addon = await loadAddon({
    storage: {
      popupConsentAccepted: true,
      popupConsentPolicyVersionAccepted: consent.Linkumoriversion,
      popupConsentAdultAccepted: true
    }
  });
  let passed = 0;
  async function check(name, run) {
    await run();
    passed++;
    console.log(`PASS ${name}`);
  }
  const clean = async (url, type = 'main_frame') => (await addon.cleanLink(url, { type, method: 'GET' })).url;
  const set = (key, value) => addon.LinkumoriSettings.set(key, value);

  await check('disabling both sources removes their previously loaded rules', async () => {
    assert.ok(Object.keys(addon.liveSettings.LinkumoriRulesData.providers).length > 0);
    await set('builtInRulesEnabled', false);
    await set('remoteRulesEnabled', false);
    await addon.loadBundledRules();
    assert.equal(Object.keys(addon.liveSettings.LinkumoriRulesData.providers).length, 0);
    assert.equal(await clean('https://example.com/?utm_source=x'), 'https://example.com/?utm_source=x');
  });

  await check('deleting a custom-only provider does not restore its previous merged copy', async () => {
    await set('custom_rules', {
      providers: { custom: { domainPatterns: ['||custom.example^'], rules: ['marker'] } }
    });
    await addon.reloadCustomRules();
    assert.equal(await clean('https://custom.example/?marker=x'), 'https://custom.example/');
    await set('custom_rules', { providers: {} });
    await addon.reloadCustomRules();
    assert.equal(await clean('https://custom.example/?marker=x'), 'https://custom.example/?marker=x');
  });

  await check('merged providers keep each source History API setting in either source order', async () => {
    const enabled = {
      providers: { enabled: { domainPatterns: ['||example.com^'], cleanHistory: true, rules: ['one'] } }
    };
    const disabled = {
      providers: { disabled: { domainPatterns: ['||example.com^'], cleanHistory: false, rules: ['two'] } }
    };
    for (const files of [
      [enabled, disabled],
      [disabled, enabled]
    ]) {
      addon.liveSettings.LinkumoriRulesData = addon.LinkumoriRuleSources.merge(...files);
      addon.updateProviderData();
      assert.equal(await clean('https://example.com/?one=a&two=b', 'history'), 'https://example.com/?two=b');
      assert.equal(await clean('https://example.com/?one=a&two=b'), 'https://example.com/');
    }
  });

  await check('blocking providers with different History API settings remain separate', async () => {
    const merged = addon.LinkumoriRuleSources.merge(
      { providers: { enabled: { domainPatterns: ['||block.example^'], block: true } } },
      {
        providers: {
          disabled: { domainPatterns: ['||block.example^'], block: true, cleanHistory: false }
        }
      }
    );
    assert.equal(Object.keys(merged.providers).length, 2);
  });

  const ruleURL = 'https://rules.example/source.json';
  const hashURL = 'https://rules.example/source.sha256';
  // A remote file is written out (no "defaults"); the defaults the user sets
  // for it play the part of a file's own.
  const raw = JSON.stringify({
    cln: '1.0',
    providers: {
      remote: {
        domainPatterns: ['||cache.example^'],
        rules: ['inherited', { matchPattern: 'explicit', active: false }]
      }
    }
  });
  await check('offline remote cache reapplies current defaults and preserves explicit rule choices', async () => {
    const hash = createHash('sha256').update(raw).digest('hex');
    addon.fetch = async url => ({ ok: true, text: async () => (String(url) === hashURL ? hash : raw) });
    await set('remoteRulesEnabled', true);
    await set('remoteRuleSets', [{ ruleURL, hashURL }]);
    await set('sourceRuleDefaults', { remote: { [ruleURL]: { active: false } } });
    await addon.loadBundledRules();
    assert.equal(addon.liveSettings.remoteRulescache.sources[ruleURL].raw, raw);
    assert.equal(
      await clean('https://cache.example/?inherited=x&explicit=y'),
      'https://cache.example/?inherited=x&explicit=y'
    );

    addon.fetch = async () => {
      throw new Error('offline');
    };
    await set('ruleDefaultsMode', 'final');
    await set('userRuleDefaults', {});
    await addon.loadBundledRules();
    assert.equal(addon.liveSettings.remoteRulesHealth.sources[0].fromCache, true);
    assert.equal(await clean('https://cache.example/?inherited=x&explicit=y'), 'https://cache.example/?explicit=y');

    await set('ruleDefaultsMode', 'source');
    await set('sourceRuleDefaults', { remote: { [ruleURL]: { active: true } } });
    await addon.loadBundledRules();
    assert.equal(await clean('https://cache.example/?inherited=x&explicit=y'), 'https://cache.example/?explicit=y');
  });

  await check('a remote file that is not in the written form is rejected', async () => {
    const parse = text => addon.LinkumoriRuleSources.parseFile(text, { sourceKind: 'remote', sourceId: ruleURL });
    const file = extra =>
      JSON.stringify({ cln: '1.0', providers: { p: { domainPatterns: ['||p.example^'] } }, ...extra });
    assert.doesNotThrow(() => parse(file({})));
    assert.throws(() => parse(file({ defaults: { active: false } })), /cannot have "defaults"/);
    assert.throws(() => parse(file({ ruleSets: { s: ['x'] } })), /cannot have "ruleSets"/);
    assert.throws(() => parse(JSON.stringify({ providers: {} })), /needs "cln"/);
    assert.throws(
      () => parse(JSON.stringify({ cln: '1.0', providers: { p: { domainPatterns: '||p.example^' } } })),
      /must be a list/
    );
    assert.throws(
      () =>
        parse(JSON.stringify({ cln: '1.0', providers: { p: { domainPatterns: ['||p.example^'], unknownField: [] } } })),
      /unknown provider field "unknownField"/
    );
  });

  await check('legacy parsed-only remote caches remain readable', async () => {
    delete addon.liveSettings.remoteRulescache.sources[ruleURL].raw;
    await addon.loadBundledRules();
    assert.equal(addon.liveSettings.remoteRulesHealth.sources[0].fromCache, true);
  });

  // Alarm listeners intentionally discard their promises. Flush the
  // microtask queue after firing the alarm to observe completed writes.
  const fireWatchdog = async () => {
    for (const listener of addon.browser.alarms.onAlarm.listeners) listener({ name: 'watchdog' });
    await new Promise(resolve => setImmediate(resolve));
  };
  const runtime = addon.LinkumoriRuntime;
  let reloads = 0;
  addon.LinkumoriRuntime = { ...runtime, restart: () => reloads++ };
  await check('watchdog accepts a healthy remote ruleset that intentionally leaves its URL unchanged', async () => {
    assert.equal(await clean('https://linkumori.com?utm_source=addon'), 'https://linkumori.com?utm_source=addon');
    await fireWatchdog();
    assert.equal(addon.liveSettings.selfTestFailureCount, 0);
    assert.equal(reloads, 0);
  });

  await check('watchdog still detects a broken cleaner and limits automatic reloads', async () => {
    const cleaner = addon.LinkumoriProviderCleaner;
    addon.LinkumoriProviderCleaner = { ...cleaner, cleanProviderURL: (_provider, url) => ({ url, changed: false }) };
    try {
      await fireWatchdog();
      await waitFor(() => reloads === 1, 'the first watchdog reload');
      await fireWatchdog();
      await waitFor(() => reloads === 2, 'the second watchdog reload');
      await fireWatchdog();
      assert.equal(addon.liveSettings.selfTestFailureCount, 3);
      assert.equal(reloads, 2);
    } finally {
      addon.LinkumoriProviderCleaner = cleaner;
    }
    await fireWatchdog();
    assert.equal(addon.liveSettings.selfTestFailureCount, 0);
  });
  addon.LinkumoriRuntime = runtime;

  await check('warm rule programs follow referral settings and disabled rule changes', async () => {
    addon.applyRegressionRuleData({
      providers: {
        cached: {
          domainPatterns: ['||cache.example^'],
          rules: [{ id: 'tracking', matchPattern: '$removeparam=track' }],
          referral: [{ id: 'affiliate', matchPattern: '$removeparam=ref' }]
        }
      }
    });
    const url = 'https://cache.example/?track=x&ref=y&keep=z';
    await set('allowReferralMarketing', false);
    assert.equal(await clean(url), 'https://cache.example/?keep=z');
    await set('allowReferralMarketing', true);
    assert.equal(await clean(url), 'https://cache.example/?ref=y&keep=z');
    await set('linkumori_disabled_rule_ids', ['cached::tracking']);
    assert.equal(await clean(url), url);
    await set('linkumori_disabled_rule_ids', []);
    assert.equal(await clean(url), 'https://cache.example/?ref=y&keep=z');
    await set('allowReferralMarketing', false);
  });

  await check('replacing rules refreshes warm programs and hostname candidates', async () => {
    const rules = field => ({
      providers: { cached: { domainPatterns: ['||cache.example^'], rules: [`$removeparam=${field}`] } }
    });
    const url = 'https://cache.example/?old=x&new=y';
    addon.applyRegressionRuleData(rules('old'));
    assert.equal(await clean(url), 'https://cache.example/?new=y');
    addon.applyRegressionRuleData(rules('new'));
    assert.equal(await clean(url), 'https://cache.example/?old=x');
    addon.applyRegressionRuleData({ providers: {} });
    assert.equal(await clean(url), url);
  });

  await check('hostname candidates preserve source order and still match each URL path', async () => {
    addon.applyRegressionRuleData({
      providers: {
        first: { domainPatterns: ['||cache.example/a'], rules: ['$removeparam=one'] },
        global: { domainPatterns: ['*'], rules: ['$removeparam=global'] },
        last: { domainPatterns: ['||cache.example/b'], rules: ['$removeparam=two'] },
        other: { domainPatterns: ['||other.example^'], rules: ['$removeparam=other'] }
      }
    });
    const registry = addon.LinkumoriProviderRegistry.build(addon.providers);
    for (const url of ['https://cache.example/a', 'http://cache.example/b', 'https://cache.example/c']) {
      assert.deepEqual(
        Array.from(addon.LinkumoriProviderRegistry.candidates(registry, url), p => p.name),
        ['first', 'global', 'last']
      );
    }
    assert.equal(await clean('https://cache.example/a?one=x&two=y&global=z'), 'https://cache.example/a?two=y');
    assert.equal(await clean('https://cache.example/b?one=x&two=y&global=z'), 'https://cache.example/b?one=x');
  });

  await check('indexed exact filters preserve precedence against regex filters and match-case', async () => {
    for (const first of ['$removeparam=/^token$/', '$removeparam=token']) {
      const second = first.includes('/^') ? '$removeparam=token' : '$removeparam=/^token$/';
      addon.applyRegressionRuleData({
        providers: {
          cached: {
            domainPatterns: ['||cache.example^'],
            rules: [
              { matchPattern: first, replacePattern: 'first-§1§' },
              { matchPattern: second, replacePattern: 'second-§1§' },
              '$removeparam=Case,match-case'
            ]
          }
        }
      });
      const url = 'https://cache.example/?token=x&Case=upper&case=lower';
      for (let warm = 0; warm < 2; warm++)
        assert.equal(await clean(url), 'https://cache.example/?case=lower&token=first-x');
    }
  });

  await check('warm page exceptions are scoped to the current page, method and rule state', async () => {
    addon.applyRegressionRuleData({
      providers: {
        page: {
          domainPatterns: ['||page.example^'],
          rules: [{ id: 'keep', matchPattern: '@@||page.example/allow$removeparam=track,method=GET' }]
        },
        resource: { domainPatterns: ['||resource.example^'], rules: ['$removeparam=track'] }
      }
    });
    const run = (page, method = 'GET') =>
      addon.traceLinkumoriWebRequestTest({
        url: 'https://resource.example/?track=x',
        type: 'xmlhttprequest',
        method,
        documentUrl: `https://page.example/${page}`,
        tabId: -1
      }).output;
    assert.equal(run('allow'), 'https://resource.example/?track=x');
    assert.equal(run('deny'), 'https://resource.example/');
    assert.equal(run('allow', 'POST'), 'https://resource.example/');
    await set('linkumori_disabled_rule_ids', ['page::keep']);
    assert.equal(run('allow'), 'https://resource.example/');
    await set('linkumori_disabled_rule_ids', []);
    assert.equal(run('allow'), 'https://resource.example/?track=x');
  });

  await check('parameter-free URLs still run raw rewrites and retain simulation steps', async () => {
    const provider = {
      domainPatterns: ['||cache.example^'],
      rawRules: [{ matchPattern: '/start$', replacePattern: '/finish?track=x' }],
      rules: ['$removeparam=track']
    };
    addon.applyRegressionRuleData({ providers: { cached: provider } });
    assert.equal(await clean('https://cache.example/start'), 'https://cache.example/finish');
    const simulation = addon.simulateProviderRunOrder(
      'cached',
      { domainPatterns: ['*'], rules: ['track'] },
      {},
      'https://cache.example/'
    );
    assert.ok(simulation.passes[0].steps.length > 0);
  });
  await check('cached global regex exceptions restart matching and still honor request types', async () => {
    addon.applyRegressionRuleData({
      providers: {
        cached: {
          domainPatterns: ['||cache.example^'],
          exceptions: [{ matchPattern: '/cache\\.example/g', resourceTypes: ['main_frame'] }],
          rules: ['$removeparam=track']
        }
      }
    });
    const url = 'https://cache.example/?track=x';
    for (let warm = 0; warm < 3; warm++) {
      assert.equal(await clean(url), url);
      assert.equal(await clean(url, 'xmlhttprequest'), 'https://cache.example/');
    }
  });
  await check('provider exception indexes retain path, scheme, request type and live rule gates', async () => {
    addon.applyRegressionRuleData({
      providers: {
        cached: {
          domainPatterns: ['*'],
          exceptions: [
            { id: 'path', matchPattern: '||only.example/allowed', resourceTypes: ['main_frame'] },
            '|http://only.example/plain'
          ],
          rules: ['$removeparam=track']
        }
      }
    });
    const allowed = 'https://only.example/allowed?track=x';
    assert.equal(await clean(allowed), allowed);
    assert.equal(await clean(allowed, 'xmlhttprequest'), 'https://only.example/allowed');
    assert.equal(await clean('https://only.example/other?track=x'), 'https://only.example/other');
    assert.equal(await clean('https://other.example/allowed?track=x'), 'https://other.example/allowed');
    assert.equal(await clean('https://only.example.evil/allowed?track=x'), 'https://only.example.evil/allowed');
    assert.equal(await clean('http://only.example/plain?track=x'), 'http://only.example/plain?track=x');
    assert.equal(await clean('https://only.example/plain?track=x'), 'https://only.example/plain');
    await set('linkumori_disabled_rule_ids', ['cached::path']);
    assert.equal(await clean(allowed), 'https://only.example/allowed');
    await set('linkumori_disabled_rule_ids', []);
    assert.equal(await clean(allowed), allowed);
  });

  await check('indexed page exceptions follow tracked tab context when explicit page URLs are absent', async () => {
    addon.applyRegressionRuleData({
      providers: {
        page: {
          domainPatterns: ['||page.example^'],
          rules: ['@@||page.example/allow$removeparam=track,to=resource.example']
        },
        resource: { domainPatterns: ['||resource.example^'], rules: ['$removeparam=track'] }
      }
    });
    const run = () =>
      addon.traceLinkumoriWebRequestTest({
        url: 'https://resource.example/?track=x',
        type: 'xmlhttprequest',
        method: 'GET',
        tabId: 42,
        frameId: 0
      }).output;
    addon.requestContextManager.setTabURL(42, 'https://page.example/allow');
    assert.equal(run(), 'https://resource.example/?track=x');
    addon.requestContextManager.setTabURL(42, 'https://other.example/allow');
    assert.equal(run(), 'https://resource.example/');
    addon.requestContextManager.setTabURL(42, 'https://page.example/allow');
    assert.equal(run(), 'https://resource.example/?track=x');
  });
  console.log(`${passed} runtime bug regression checks passed`);
}

main().then(
  () => process.exit(0),
  error => {
    console.error(error);
    process.exit(1);
  }
);
