/*
 * Linkumori — background source and watchdog regression checks.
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

  await check('bundled Google ad redirects keep their parameters before and after provider import', async () => {
    const bundled = await addon.getBundledRulesOnly();
    const query =
      'ai=sample&co=1&gclid=sample&sa=L&ved=abc&client=firefox&ei=token&oq=shop' +
      '&uact=5&aqs=chrome&fg=1&visit_id=sample&utm_source=google' +
      '&adurl=https%3A%2F%2Fshop.example%2F%3Futm_source%3Dgoogle';
    const urls = ['www.google.com', 'www.google.co.in', 'www.google.co.uk', 'ipv6.google.com'].flatMap(host =>
      ['/aclk', '/aclk/'].map(pathname => `https://${host}${pathname}?${query}`)
    );
    const verify = async () => {
      for (const url of urls) {
        for (const type of ['main_frame', 'sub_frame', 'xmlhttprequest', 'history']) {
          assert.equal(await clean(url, type), url, `${type}: ${url}`);
          if (type !== 'history')
            assert.equal(
              addon.traceLinkumoriWebRequestTest({ url, type, method: 'GET', tabId: -1 }).output,
              url,
              `request ${type}: ${url}`
            );
        }
      }
    };
    const verifySearchCleaning = async () => {
      assert.equal(
        await clean('https://www.google.com/search?q=shop&client=firefox&sa=L&ved=abc&ei=token&utm_source=google'),
        'https://www.google.com/search?q=shop'
      );
      assert.equal(
        await clean('https://www.google.com/aclk-other?client=firefox&sa=L&ei=token'),
        'https://www.google.com/aclk-other'
      );
    };
    await verify();
    await verifySearchCleaning();
    await set('custom_rules', { providers: { 'linkumori-google.*': bundled.providers['linkumori-google.*'] } });
    await addon.reloadCustomRules();
    try {
      await verify();
      await verifySearchCleaning();
      const editURL = 'https://www.google.com/search?q=shop&gfe_test=1&client=firefox';
      assert.equal(await clean(editURL), 'https://www.google.com/search?q=shop');
      await set('custom_rules', {
        providers: { 'linkumori-google.*': { ...bundled.providers['linkumori-google.*'], rules: [] } }
      });
      await addon.reloadCustomRules();
      assert.equal(await clean(editURL), 'https://www.google.com/search?q=shop&gfe_test=1');
    } finally {
      await set('custom_rules', { providers: {} });
      await addon.reloadCustomRules();
    }
    await verify();
    await verifySearchCleaning();
  });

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

  await check('custom providers replace only the same name and preserve providers sharing their pattern', async () => {
    const base = {
      providers: {
        edited: { domainPatterns: ['||shared.example^', '||old.example^'], rules: ['old'] },
        sibling: { domainPatterns: ['||shared.example^'], rules: ['sibling'] }
      }
    };
    const apply = custom => {
      addon.liveSettings.LinkumoriRulesData = addon.mergeCustomRules(base, custom);
      addon.updateProviderData();
    };
    const url = 'https://shared.example/?old=1&sibling=1&custom=1';
    apply({ providers: { edited: { domainPatterns: ['||shared.example^'], rules: ['custom'] } } });
    assert.equal(await clean(url), 'https://shared.example/?old=1');
    assert.equal(await clean('https://old.example/?old=1'), 'https://old.example/?old=1');
    apply({ providers: { added: { domainPatterns: ['||shared.example^'], rules: ['custom'] } } });
    assert.equal(await clean(url), 'https://shared.example/');
    apply({ providers: { edited: { domainPatterns: ['||shared.example^'], active: false, rules: ['custom'] } } });
    assert.equal(await clean(url), 'https://shared.example/?old=1&custom=1');
    apply({ providers: {} });
    assert.equal(await clean(url), 'https://shared.example/?custom=1');
  });

  await check(
    'named custom overrides preserve siblings through remote merges, overload strategies and patches',
    async () => {
      const originalFetch = addon.fetch;
      const keys = [
        'builtInRulesEnabled',
        'remoteRulesEnabled',
        'remoteRuleSets',
        'remoteRulescache',
        'overloadModeEnabled',
        'overloadModeStrategy',
        'custom_rules'
      ];
      const original = Object.fromEntries(keys.map(key => [key, addon.liveSettings[key]]));
      const provider = rules => ({ domainPatterns: ['||shared.example^'], rules });
      const builtIn = {
        cln: '1.0',
        providers: {
          edited: provider(['old']),
          sibling: provider(['sibling']),
          multi: { domainPatterns: ['||shared.example^', '||other.example^'], rules: ['multi'] },
          multi_1: { domainPatterns: ['||unrelated.example^'], rules: ['oldNamed'] }
        }
      };
      const sources = [
        { cln: '1.0', providers: { edited: provider(['remoteOld']), sibling: provider(['sibling']) } },
        {
          cln: '1.0',
          providers: { remotePeer: provider(['remote']) },
          patches: [
            { target: 'domainPattern:||shared.example^::field-sibling', section: 'rules', replace: 'patched' },
            { target: 'domainPattern:||shared.example^::field-custom', section: 'rules', replace: 'custom-patched' }
          ]
        }
      ];
      const responses = new Map();
      const pairs = sources.map((source, index) => {
        const ruleURL = `https://rules.example/override-${index}.json`;
        const hashURL = `${ruleURL}.sha256`;
        const raw = JSON.stringify(source);
        responses.set(ruleURL, raw);
        responses.set(hashURL, createHash('sha256').update(raw).digest('hex'));
        return { ruleURL, hashURL };
      });
      addon.fetch = async url => {
        if (String(url).endsWith('data/linkumori-rules-min.json.lz4')) {
          const bytes = addon.LinkumoriLZ4.compress(JSON.stringify(builtIn));
          return {
            ok: true,
            arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
          };
        }
        assert.ok(responses.has(String(url)), `unexpected fetch: ${url}`);
        return { ok: true, text: async () => responses.get(String(url)) };
      };
      try {
        await set('remoteRulesEnabled', true);
        await set('remoteRuleSets', pairs);
        for (const strategy of ['remote-only', 'merge-only', 'patch-and-merge', 'patch-only']) {
          await set('builtInRulesEnabled', strategy !== 'remote-only');
          await set('overloadModeEnabled', strategy !== 'remote-only');
          await set('overloadModeStrategy', strategy === 'remote-only' ? 'patch-and-merge' : strategy);
          await set('custom_rules', { providers: { edited: provider(['custom']) } });
          await addon.loadBundledRules();
          const remaining = ['old=1', 'remoteOld=1'];
          if (strategy !== 'merge-only') remaining.push('sibling=1');
          if (strategy === 'patch-only') remaining.push('remote=1');
          if (strategy === 'merge-only') remaining.push('patched=1');
          assert.equal(
            await clean('https://shared.example/?old=1&remoteOld=1&sibling=1&remote=1&custom=1&patched=1'),
            `https://shared.example/?${remaining.join('&')}`,
            strategy
          );
          assert.equal(
            addon.liveSettings.mergeStats.overriddenProviders,
            strategy === 'merge-only' || strategy === 'patch-and-merge' ? 2 : 1
          );
          await set('custom_rules', { providers: {} });
          await addon.reloadCustomRules();
          const restored =
            strategy === 'remote-only'
              ? 'old=1&custom=1'
              : strategy === 'patch-only'
                ? 'remoteOld=1&custom=1'
                : 'custom=1';
          assert.equal(
            await clean('https://shared.example/?old=1&remoteOld=1&custom=1'),
            `https://shared.example/?${restored}`,
            strategy
          );
        }
        await set('overloadModeStrategy', 'merge-only');
        await set('custom_rules', {
          providers: { multi_1: { domainPatterns: ['||unrelated.example^'], rules: ['newNamed'] } }
        });
        await addon.loadBundledRules();
        assert.equal(await clean('https://other.example/?multi=1'), 'https://other.example/');
        assert.equal(
          await clean('https://unrelated.example/?oldNamed=1&newNamed=1'),
          'https://unrelated.example/?oldNamed=1'
        );
      } finally {
        addon.fetch = originalFetch;
        for (const key of keys) await set(key, original[key]);
        await addon.loadBundledRules();
      }
    }
  );

  const ruleURL = 'https://rules.example/source.json';
  const hashURL = 'https://rules.example/source.sha256';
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
  await check('ETag replacement keeps the entity-tag form and randomises only the opaque part', async () => {
    const anonymize = addon.LinkumoriEntityTag.anonymize;
    const shape = /^(W\/)?"([0-9A-Za-z]*)"$/;
    for (const [sent, weak, size] of [
      ['"33a64df551425fcc55e4d42a148795d9f25f89d4"', false, 40],
      ['W/"0815"', true, 4],
      ['""', false, 0],
      ['  "abc"  ', false, 3]
    ]) {
      const result = anonymize(sent);
      const parts = shape.exec(result);
      assert.ok(parts, `${sent} keeps the entity-tag form: ${result}`);
      assert.equal(Boolean(parts[1]), weak, `${sent} keeps its weak marker`);
      assert.equal(parts[2].length, size, `${sent} keeps its opaque length`);
      if (size >= 4) assert.notEqual(result, sent.trim(), `${sent} is replaced`);
    }
    assert.match(
      anonymize('no-quotes'),
      /^"[0-9A-Za-z]{9}"$/,
      'an unquoted value becomes a strong tag of the same size'
    );
    assert.notEqual(anonymize('"abcdefghijkl"'), anonymize('"abcdefghijkl"'), 'each replacement is random');
  });
  await check('cleaning needs only the current privacy policy and the age confirmation', async () => {
    const context = {};
    context.globalThis = context;
    for (const file of ['src/shared/linkumori_consent_config.js', 'src/shared/linkumori_consent_state.js'])
      vm.runInNewContext(fs.readFileSync(path.join(ROOT, file), 'utf8'), context);
    const state = context.LinkumoriConsentState;
    const { policyVersion } = state.currentVersions();
    const accepted = (acceptedPolicyVersion, adultAccepted) =>
      state.isCurrentAcceptance({ acceptedPolicyVersion, adultAccepted });
    assert.equal(accepted(undefined, true), false, 'never accepted');
    assert.equal(accepted(policyVersion - 1, true), false, 'an older policy');
    assert.equal(accepted(policyVersion, false), false, 'without the age confirmation');
    assert.equal(accepted(policyVersion, true), true, 'the current policy');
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
