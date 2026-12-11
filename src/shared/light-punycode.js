/*
 * Linkumori — src/shared/light-punycode.js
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
 *
 * Punycode for internationalised domain names (RFC 3492), written for
 * Linkumori from the RFC's description of the algorithm.
 *
 * Exposes `punycode.toASCII(domain)` and `punycode.toUnicode(domain)` as a
 * global for the background, the popup and the custom rules editor, plus the
 * label-level `encode` and `decode`. An e-mail address keeps its local part;
 * only the domain after the last "@" is converted.
 */
(function (root) {
  'use strict';

  const BASE = 36;
  const T_MIN = 1;
  const T_MAX = 26;
  const SKEW = 38;
  const DAMP = 700;
  const INITIAL_BIAS = 72;
  const INITIAL_N = 0x80;
  const DELIMITER = '-';
  const MAX_INT = 0x7fffffff;
  const ACE_PREFIX = 'xn--';

  const LABEL_SEPARATORS = /[.。．｡]/g;
  const NON_ASCII = /[^\0-\x7F]/;

  function fail(reason) {
    throw new RangeError(`Punycode: ${reason}`);
  }

  function digitToChar(digit) {
    return String.fromCharCode(digit < 26 ? 0x61 + digit : 0x30 + digit - 26);
  }

  function charToDigit(code) {
    if (code >= 0x30 && code <= 0x39) return code - 0x30 + 26;
    if (code >= 0x41 && code <= 0x5a) return code - 0x41;
    if (code >= 0x61 && code <= 0x7a) return code - 0x61;
    return BASE;
  }

  function adapt(delta, pointCount, firstTime) {
    let value = firstTime ? Math.floor(delta / DAMP) : delta >> 1;
    value += Math.floor(value / pointCount);
    let k = 0;
    const limit = ((BASE - T_MIN) * T_MAX) >> 1;
    while (value > limit) {
      value = Math.floor(value / (BASE - T_MIN));
      k += BASE;
    }
    return k + Math.floor(((BASE - T_MIN + 1) * value) / (value + SKEW));
  }

  function threshold(k, bias) {
    if (k <= bias) return T_MIN;
    if (k >= bias + T_MAX) return T_MAX;
    return k - bias;
  }

  function encode(label) {
    const codePoints = Array.from(String(label), char => char.codePointAt(0));
    let output = codePoints
      .filter(code => code < INITIAL_N)
      .map(code => String.fromCharCode(code))
      .join('');
    const basicCount = output.length;
    let handled = basicCount;
    if (basicCount > 0) output += DELIMITER;

    let n = INITIAL_N;
    let delta = 0;
    let bias = INITIAL_BIAS;
    while (handled < codePoints.length) {
      let next = MAX_INT;
      for (const code of codePoints) if (code >= n && code < next) next = code;
      if (next - n > Math.floor((MAX_INT - delta) / (handled + 1))) fail('overflow');
      delta += (next - n) * (handled + 1);
      n = next;

      for (const code of codePoints) {
        if (code < n && ++delta > MAX_INT) fail('overflow');
        if (code !== n) continue;
        let q = delta;
        for (let k = BASE; ; k += BASE) {
          const t = threshold(k, bias);
          if (q < t) break;
          output += digitToChar(t + ((q - t) % (BASE - t)));
          q = Math.floor((q - t) / (BASE - t));
        }
        output += digitToChar(q);
        bias = adapt(delta, handled + 1, handled === basicCount);
        delta = 0;
        handled++;
      }
      delta++;
      n++;
    }
    return output;
  }

  function decode(label) {
    const input = String(label);
    const split = input.lastIndexOf(DELIMITER);
    const output = [];
    if (split > 0) {
      for (let index = 0; index < split; index++) {
        const code = input.charCodeAt(index);
        if (code >= INITIAL_N) fail('not a basic code point');
        output.push(code);
      }
    }

    let n = INITIAL_N;
    let i = 0;
    let bias = INITIAL_BIAS;
    let position = split > 0 ? split + 1 : 0;
    while (position < input.length) {
      const previous = i;
      let weight = 1;
      for (let k = BASE; ; k += BASE) {
        if (position >= input.length) fail('truncated input');
        const digit = charToDigit(input.charCodeAt(position++));
        if (digit >= BASE) fail('invalid character');
        if (digit > Math.floor((MAX_INT - i) / weight)) fail('overflow');
        i += digit * weight;
        const t = threshold(k, bias);
        if (digit < t) break;
        if (weight > Math.floor(MAX_INT / (BASE - t))) fail('overflow');
        weight *= BASE - t;
      }
      const length = output.length + 1;
      bias = adapt(i - previous, length, previous === 0);
      if (Math.floor(i / length) > MAX_INT - n) fail('overflow');
      n += Math.floor(i / length);
      i %= length;
      if (n > 0x10ffff) fail('code point out of range');
      output.splice(i, 0, n);
      i++;
    }
    return String.fromCodePoint(...output);
  }

  function convertDomain(input, convertLabel) {
    const text = String(input);
    const at = text.lastIndexOf('@');
    const local = at >= 0 ? text.slice(0, at + 1) : '';
    const domain = (at >= 0 ? text.slice(at + 1) : text).replace(LABEL_SEPARATORS, '.');
    return local + domain.split('.').map(convertLabel).join('.');
  }

  function toASCII(input) {
    return convertDomain(input, label => (NON_ASCII.test(label) ? ACE_PREFIX + encode(label) : label));
  }

  function toUnicode(input) {
    return convertDomain(input, label =>
      label.startsWith(ACE_PREFIX) ? decode(label.slice(ACE_PREFIX.length).toLowerCase()) : label
    );
  }

  const api = Object.freeze({ toASCII, toUnicode, encode, decode });
  root.punycode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
