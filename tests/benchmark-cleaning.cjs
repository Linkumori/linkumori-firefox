/*
 * Linkumori — repeatable cleaning-core benchmark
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
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const { ROOT, loadAddon } = require('./helpers/addon.cjs');

function options(argv) {
  const result = {};
  for (let i = 0; i < argv.length; i++) {
    if (!['--rules', '--compare', '--output'].includes(argv[i]) || !argv[i + 1])
      throw new Error('Usage: npm run benchmark -- [--rules FILE] [--compare BASELINE.json] [--output FILE]');
    result[argv[i].slice(2)] = path.resolve(argv[++i]);
  }
  return result;
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

function workloads() {
  const hosts = [
    'www.amazon.com',
    'www.google.com',
    'www.youtube.com',
    'www.reddit.com',
    'www.facebook.com',
    'www.ebay.com',
    'www.bing.com',
    'www.linkedin.com',
    'medium.com',
    'www.nytimes.com',
    'www.wikipedia.org',
    'github.com',
    'store.steampowered.com',
    'www.imdb.com',
    'www.aliexpress.com',
    'www.booking.com',
    'news.ycombinator.com',
    'example.com',
    'unmatched.example',
    'www.mozilla.org'
  ];
  const clean = hosts.flatMap(host =>
    ['/article/123', '/assets/app.js', '/search?q=tea&id=123'].map(suffix => `https://${host}${suffix}`)
  );
  const tracked = hosts.flatMap(host =>
    [
      '/article/123?id=123&utm_source=newsletter&utm_medium=email&utm_campaign=december',
      '/search?q=tea&fbclid=test123&gclid=test456&msclkid=test789&ref=homepage',
      '/watch?v=abc123&si=share123&feature=shared&pp=tracking',
      '/product/123?keep=a%2Fb&cid=campaign&spm=abc&tag=affiliate-20&utm_term=tea#details'
    ].map(suffix => `https://${host}${suffix}`)
  );
  return [
    { name: 'request-clean', type: 'main_frame', urls: clean },
    { name: 'request-tracked', type: 'main_frame', urls: tracked },
    { name: 'request-subresources', type: 'xmlhttprequest', urls: tracked },
    {
      name: 'request-host-churn',
      type: 'main_frame',
      urls: Array.from(
        { length: 1024 },
        (_, i) => `https://host${i}.example/article/${i}?id=${i}&utm_source=email&fbclid=value`
      )
    },
    { name: 'batch-cleaner', type: 'main_frame', urls: [...clean, ...tracked] }
  ];
}

async function main() {
  const args = options(process.argv.slice(2));
  const consent = {};
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'src/shared/linkumori_consent_config.js'), 'utf8'), consent);
  const addon = await loadAddon({
    storage: {
      popupConsentAccepted: true,
      popupConsentPolicyVersionAccepted: consent.Linkumoriversion,
      popupConsentAdultAccepted: true
    }
  });
  Object.assign(addon.liveSettings, {
    cleaningEnabled: true,
    loggingEnabled: false,
    statisticsEnabled: false,
    badgeEnabled: false,
    linkumoriCNAMEUncloakEnabled: false,
    redirectionEnabled: false,
    allowReferralMarketing: false,
    skipLocalNetwork: true,
    userWhitelist: [],
    historyApiWhitelist: []
  });
  if (args.rules) {
    addon.__benchmarkRuleText = fs.readFileSync(args.rules, 'utf8');
    vm.runInContext('applyRegressionRuleData(JSON.parse(__benchmarkRuleText))', addon);
  }
  addon.__benchmarkRequest = [...addon.browser.webRequest.onBeforeRequest.listeners].find(
    listener => listener.name === 'requestHandler'
  );
  if (!addon.__benchmarkRequest) throw new Error('The request handler was not registered');
  const inputs = workloads();
  addon.__benchmarkInputs = JSON.stringify(inputs);
  const bench = vm.runInContext(
    `
    globalThis.__benchmarkWorkloads = JSON.parse(__benchmarkInputs).map(w => ({
      ...w, requests: w.urls.map(url => ({
        url, method: 'GET', type: w.type, tabId: -1, frameId: 0, parentFrameId: -1,
        documentUrl: w.type === 'main_frame' ? '' : 'https://www.publisher.example/article',
        originUrl: w.type === 'main_frame' ? '' : 'https://www.publisher.example'
      }))
    }));
    async (index, repeats, collect = false) => {
      const w = __benchmarkWorkloads[index], outputs = [];
      let sink = 0;
      const start = performance.now();
      for (let rep = 0; rep < repeats; rep++) for (let i = 0; i < w.urls.length; i++) {
        const r = w.name === 'batch-cleaner'
          ? await cleanLink(w.urls[i]) : await __benchmarkRequest(w.requests[i]);
        const output = {url: r?.redirectUrl || r?.url || w.urls[i], blocked: r?.cancel === true || r?.blocked === true};
        sink += output.url.length + Number(output.blocked);
        if (collect) outputs.push(output);
      }
      return {ms: performance.now() - start, count: w.urls.length * repeats, sink, outputs: collect ? outputs : undefined};
    }
  `,
    addon
  );
  const result = {
    node: process.version,
    cpu: os.cpus()[0].model,
    architecture: process.arch,
    providerCount: addon.providers.length,
    rules: args.rules || 'bundled',
    method: 'Median of seven warmed batches; Node VM with mocked browser APIs; DNS/logging/statistics/badge off',
    results: []
  };
  const baseline = args.compare ? JSON.parse(fs.readFileSync(args.compare, 'utf8')) : null;
  let mismatches = 0;
  for (let index = 0; index < inputs.length; index++) {
    const outputs = (await bench(index, 1, true)).outputs;
    const warm = await bench(index, 1);
    const repeats = Math.max(1, Math.min(100, Math.ceil(150 / Math.max(0.1, warm.ms))));
    await bench(index, repeats);
    const samples = [];
    for (let sample = 0; sample < 7; sample++) {
      const r = await bench(index, repeats);
      samples.push({ ms: r.ms, count: r.count, usPerOp: (r.ms * 1000) / r.count, sink: r.sink });
    }
    const name = inputs[index].name;
    const row = {
      name,
      uniqueUrls: outputs.length,
      repeats,
      samples,
      outputs,
      medianUs: median(samples.map(s => s.usPerOp))
    };
    const previous = baseline?.results.find(r => r.name === name);
    if (baseline && !previous) throw new Error(`Missing baseline workload: ${name}`);
    if (previous) {
      const baselineMedianUs = median(previous.samples.map(s => s.usPerOp));
      const outputDifferences =
        outputs.filter((o, i) => JSON.stringify(o) !== JSON.stringify(previous.outputs[i])).length +
        Math.max(0, previous.outputs.length - outputs.length);
      row.comparison = { baselineMedianUs, speedup: baselineMedianUs / row.medianUs, outputDifferences };
      mismatches += outputDifferences;
    }
    result.results.push(row);
    console.log(
      `${name}: ${row.medianUs.toFixed(1)} µs/URL${previous ? `, ${row.comparison.speedup.toFixed(2)}x faster, ${row.comparison.outputDifferences} output differences` : ''}`
    );
  }
  if (args.output) fs.writeFileSync(args.output, JSON.stringify(result, null, 2) + '\n');
  if (mismatches) throw new Error(`${mismatches} outputs differ from the baseline`);
}
main().then(
  () => process.exit(0),
  error => {
    console.error(error);
    process.exit(1);
  }
);
