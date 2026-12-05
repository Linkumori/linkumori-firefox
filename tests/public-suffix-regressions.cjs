/*
 * Linkumori — public suffix extraction regression checks.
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
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const root = path.resolve(__dirname, '..');
const bundledList = fs.readFileSync(path.join(root, 'data/public_suffix_list.dat'), 'utf8');

function makeParser(list = bundledList) {
  const context = vm.createContext({ URL });
  for (const file of [
    'src/shared/light-punycode.js',
    'src/background/linkumori_public_suffix.js',
    'src/background/linkumori_url_matcher.js'
  ]) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
  }
  if (list !== null) context.linkumoriPsl.loadText(list);
  return context;
}

// Results originate in a separate VM realm.
const plain = value => JSON.parse(JSON.stringify(value));

test('bundled PSL uses the longest complete suffix, including wildcard exceptions and private rules', () => {
  const { linkumoriPsl: psl } = makeParser();
  const cases = [
    ['www.example.com', 'com', 'example.com', 'www'],
    ['forums.bbc.co.uk', 'co.uk', 'bbc.co.uk', 'forums'],
    ['www.example.com.au', 'com.au', 'example.com.au', 'www'],
    ['www.example.k12.ak.us', 'k12.ak.us', 'example.k12.ak.us', 'www'],
    ['a.b.ck', 'b.ck', 'a.b.ck', null],
    ['b.ck', 'b.ck', null, null],
    ['www.ck', 'ck', 'www.ck', null],
    ['test.www.ck', 'ck', 'www.ck', 'test'],
    ['www.city.kawasaki.jp', 'kawasaki.jp', 'city.kawasaki.jp', 'www'],
    ['www.test.kawasaki.jp', 'test.kawasaki.jp', 'www.test.kawasaki.jp', null],
    ['alice.blogspot.com', 'blogspot.com', 'alice.blogspot.com', null],
    ['www.alice.github.io', 'github.io', 'alice.github.io', 'www'],
    ['r.appspot.com', 'appspot.com', 'r.appspot.com', null],
    ['com', 'com', null, null],
    ['co.uk', 'co.uk', null, null],
    ['blogspot.com', 'blogspot.com', null, null]
  ];
  for (const [hostname, tld, domain, subdomain] of cases) {
    assert.deepEqual(plain(psl.parse(hostname)), { hostname, tld, domain, subdomain, listed: true }, hostname);
  }
});

test('unknown endings do not invent a public suffix or registrable domain', () => {
  const { linkumoriPsl: psl, LinkumoriUrlMatcher: matcher } = makeParser();
  for (const hostname of ['localhost', 'intranet', 'host.internal', 'a.host.internal', 'example.invalid']) {
    const result = { hostname, tld: null, domain: null, subdomain: null, listed: false };
    assert.deepEqual(plain(psl.parse(hostname)), result);
    assert.deepEqual(plain(psl.parseNormalizedHostname(hostname)), result);
    assert.equal(psl.lookup(hostname), null);
    assert.deepEqual(plain(matcher.parseDomain(hostname)), {
      hostname,
      publicSuffix: null,
      domain: null,
      subdomain: null,
      isIp: false
    });
  }
});

test('Unicode and Punycode URLs and bare hosts produce the same ASCII components', () => {
  const { linkumoriPsl: psl, LinkumoriUrlMatcher: matcher } = makeParser();
  const hostname = 'www.xn--85x722f.xn--55qx5d.cn';
  const expected = {
    hostname,
    tld: 'xn--55qx5d.cn',
    domain: 'xn--85x722f.xn--55qx5d.cn',
    subdomain: 'www',
    listed: true
  };
  for (const input of [
    'www.食狮.公司.cn',
    'https://www.食狮.公司.cn/path',
    'www.xn--85x722f.xn--55qx5d.cn',
    ' WWW。食狮．公司｡CN。。。 ',
    '//www.食狮.公司.cn:8443/path'
  ]) {
    assert.deepEqual(plain(psl.parse(input)), expected, input);
    assert.equal(matcher.parseDomain(input).domain, expected.domain, input);
  }
  assert.deepEqual(plain(psl.parseNormalizedHostname('WWW.食狮.公司.CN.')), expected);
  assert.equal(psl.normalizeHostname('E\u0301XAMPLE.COM'), psl.normalizeHostname('ÉXAMPLE.COM'));
});

test('authority parsing removes schemes, credentials, ports and paths', () => {
  const { linkumoriPsl: psl } = makeParser();
  for (const input of [
    'example.com:8443',
    'example.com:8443/path?query#fragment',
    'user:password@example.com:8443/path',
    '//user:password@example.com:8443/path',
    'https://user:password@example.com:8443/path',
    'https://example.com:invalid/path',
    '//example.com:invalid/path',
    'EXAMPLE.COM...'
  ]) {
    const result = psl.parse(input);
    assert.equal(result.hostname, 'example.com', input);
    assert.equal(result.domain, 'example.com', input);
    assert.equal(result.tld, 'com', input);
  }
  assert.equal(psl.parse('example.com:8443', { extractHostname: false }).listed, false);
  assert.equal(psl.parse('https://example.com/path', { mixedInputs: false }).domain, 'example.com');
});

test('IPv4 and IPv6 addresses have no public suffix, including IPv4-mapped IPv6', () => {
  const { linkumoriPsl: psl, LinkumoriUrlMatcher: matcher } = makeParser();
  for (const input of [
    '127.0.0.1',
    'http://127.0.0.1:8080/path',
    '::1',
    '[2001:db8::1]',
    'https://[2001:db8::1]:8443/path',
    '::ffff:192.0.2.1',
    '[::ffff:192.0.2.1]'
  ]) {
    const parsed = psl.parse(input);
    assert.equal(psl.isIp(parsed.hostname), true, input);
    assert.equal(parsed.tld, null, input);
    assert.equal(parsed.domain, null, input);
    assert.equal(parsed.listed, false, input);
    assert.equal(matcher.parseDomain(input).isIp, true, input);
  }
  for (const input of ['256.0.0.1', '1.2.03.4', '1:::2', '1:2:3:4:5:6:7:8:9']) {
    assert.equal(psl.isIp(input), false, input);
  }
});

test('malformed or absent hostnames do not produce registrable domains', () => {
  const { linkumoriPsl: psl } = makeParser();
  for (const input of [
    null,
    '',
    '.example.com',
    'a..com',
    '-bad.com',
    'bad-.com',
    'bad host.com',
    'a'.repeat(64) + '.com'
  ]) {
    assert.equal(psl.parse(input, { extractHostname: false }).listed, false, input);
  }
  assert.equal(psl.parse('under_score.com', { validateHostname: false }).domain, 'under_score.com');
});

test('partial rules do not mask a shorter match and reloads clear cached hits and misses', () => {
  const { linkumoriPsl: psl } = makeParser('com\nexample.com\nservice.region.example.com\n');
  assert.equal(psl.parse('tenant.region.example.com').tld, 'example.com');
  assert.equal(psl.parse('tenant.region.example.com').domain, 'region.example.com');
  assert.equal(psl.parse('host.custom').listed, false);
  psl.loadText('custom\n');
  assert.equal(psl.parse('tenant.region.example.com').listed, false);
  assert.equal(psl.parse('host.custom').domain, 'host.custom');
  psl.loadText('');
  assert.equal(psl.parse('host.custom').listed, false);
});

test('wildcards still match when a longer exact rule only partially matches', () => {
  const { linkumoriPsl: psl } = makeParser('test\n*.test\nservice.branch.test\n');
  assert.equal(psl.parse('tenant.branch.test').tld, 'branch.test');
  assert.equal(psl.parse('tenant.branch.test').domain, 'tenant.branch.test');
  assert.equal(psl.parse('branch.test').domain, null);
  assert.equal(psl.parse('test').tld, 'test');
});

test('exceptions override longer exact matches and wildcard bases need an additional label', () => {
  const { linkumoriPsl: psl } = makeParser('test\n*.test\n!city.test\nservice.city.test\n');
  assert.equal(psl.parse('service.city.test').tld, 'test');
  assert.equal(psl.parse('service.city.test').domain, 'city.test');
  psl.loadText('*.custom\n');
  assert.equal(psl.parse('custom').listed, false);
  assert.equal(psl.parse('one.custom').tld, 'one.custom');
  assert.equal(psl.parse('two.one.custom').domain, 'two.one.custom');
});

test('Unicode exception labels are normalized separately from the exception marker', () => {
  const { linkumoriPsl: psl } = makeParser('cn\n*.cn\n!食狮.cn\n');
  assert.equal(psl.parse('www.食狮.cn').tld, 'cn');
  assert.equal(psl.parse('www.食狮.cn').domain, 'xn--85x722f.cn');
  assert.equal(psl.parse('www.公司.cn').tld, 'xn--55qx5d.cn');
});

test('packaged initialization shares one fetch and becomes ready only after loading the list', async () => {
  const context = makeParser(null);
  const psl = context.linkumoriPsl;
  let fetches = 0;
  context.fetch = async url => {
    assert.equal(url, 'extension://data/public_suffix_list.dat');
    fetches++;
    return { ok: true, text: async () => bundledList };
  };
  const options = { runtimeAPI: { getURL: file => 'extension://' + file } };
  assert.equal(psl.parse('example.com').listed, false);
  const loading = psl.init(options);
  assert.equal(psl.status, 'loading');
  await Promise.all([loading, psl.init(options)]);
  assert.equal(fetches, 1);
  assert.equal(psl.status, 'ready');
  assert.equal(psl.parse('example.com').domain, 'example.com');
});
