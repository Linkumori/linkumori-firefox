/*
 * Linkumori — src/shared/linkumori_regex_sample.js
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
 * Example strings that a regular expression matches, for the rule tester.
 *
 * The source is read as a JavaScript regex: literals and escapes, ".",
 * \d \w \s and their negations, [classes] with ranges and "^", groups
 * ((...), (?:...), (?<name>...)), "|", quantifiers (* + ? {n} {n,} {n,m},
 * lazy or not) and back references (\1, \k<name>). Anchors, \b and
 * lookarounds add nothing to a sample.
 *
 * Samples are made from a fixed seed, so the same source always gives the
 * same samples. Only samples the regex accepts are returned.
 *
 * Exposes globalThis.LinkumoriRegexSample = { sample, parse }.
 */
(function (root) {
  'use strict';

  const DIGITS = '0123456789';
  const LOWER = 'abcdefghijklmnopqrstuvwxyz';
  const WORD = `${LOWER}${LOWER.toUpperCase()}${DIGITS}_`;
  const SPACE = ' \t\n\r\f\v';
  // What "." and negated classes pick from: readable URL-safe text first.
  const READABLE = `${LOWER}${DIGITS}-_.~`;
  const ANY_BMP = 0xffff;

  // ---------------------------------------------------------------
  // Character sets: lists of [from, to] code point ranges
  // ---------------------------------------------------------------
  const range = text => [...text].map(c => [c.codePointAt(0), c.codePointAt(0)]);
  const SETS = {
    d: range(DIGITS),
    w: range(WORD),
    s: range(SPACE)
  };

  function contains(ranges, code) {
    return ranges.some(([from, to]) => code >= from && code <= to);
  }

  // Characters in a set, readable ones first, at most `max` of them.
  function members(ranges, negated, max = 48) {
    const found = [];
    const take = code => {
      if (contains(ranges, code) !== negated && !found.includes(code)) found.push(code);
    };
    for (const c of READABLE) take(c.codePointAt(0));
    for (const c of WORD) take(c.codePointAt(0));
    for (const [from, to] of negated ? [[0x20, 0x7e]] : ranges) {
      for (let code = from; code <= to && found.length < max; code++) take(code);
    }
    if (!found.length && negated) {
      for (let code = 0xa1; code <= ANY_BMP && !found.length; code++) take(code);
    }
    return found.slice(0, max);
  }

  // ---------------------------------------------------------------
  // Parser
  // ---------------------------------------------------------------
  // Nodes: { type: 'alt', options: [seq] }, { type: 'seq', items: [] },
  // { type: 'set', ranges, negated }, { type: 'text', value },
  // { type: 'group', body, index, name, look }, { type: 'repeat', node,
  // min, max }, { type: 'backref', index | name }, { type: 'empty' }.
  function parse(source) {
    const text = String(source);
    let pos = 0;
    let groups = 0;

    const peek = () => text[pos];
    const eat = c => (text[pos] === c ? (pos++, true) : false);

    function readHex(length) {
      const hex = text.slice(pos, pos + length);
      if (hex.length !== length || !/^[0-9a-f]+$/i.test(hex)) return null;
      pos += length;
      return parseInt(hex, 16);
    }

    // An escape after "\": a code point, a set, or a special node.
    function readEscape(inClass) {
      const c = text[pos++];
      if (c === undefined) return { code: 0x5c };
      const lower = c.toLowerCase();
      if (SETS[lower]) return { set: { type: 'set', ranges: SETS[lower], negated: c !== lower } };
      if (c === 'p' || c === 'P') {
        // \p{...}: a Unicode property; letters stand in for it.
        if (text[pos] === '{') pos = text.indexOf('}', pos) + 1 || text.length;
        return { set: { type: 'set', ranges: range(LOWER), negated: c === 'P' } };
      }
      if (!inClass) {
        if (c === 'b' || c === 'B') return { node: { type: 'empty' } };
        if (/[1-9]/.test(c)) {
          let digits = c;
          while (/[0-9]/.test(text[pos] || '')) digits += text[pos++];
          return { node: { type: 'backref', index: Number(digits) } };
        }
        if (c === 'k' && text[pos] === '<') {
          const end = text.indexOf('>', pos);
          if (end !== -1) {
            const name = text.slice(pos + 1, end);
            pos = end + 1;
            return { node: { type: 'backref', name } };
          }
        }
      } else if (c === 'b') return { code: 0x08 };
      const simple = { n: 10, r: 13, t: 9, f: 12, v: 11, 0: 0 }[c];
      if (simple !== undefined) return { code: simple };
      if (c === 'x') {
        const code = readHex(2);
        return { code: code ?? 0x78 };
      }
      if (c === 'u') {
        if (text[pos] === '{') {
          const end = text.indexOf('}', pos);
          const code = end === -1 ? NaN : parseInt(text.slice(pos + 1, end), 16);
          if (Number.isFinite(code)) {
            pos = end + 1;
            return { code };
          }
          return { code: 0x75 };
        }
        const code = readHex(4);
        return { code: code ?? 0x75 };
      }
      if (c === 'c' && /[a-z]/i.test(text[pos] || '')) return { code: text.charCodeAt(pos++) % 32 };
      return { code: c.codePointAt(0) };
    }

    function readClass() {
      const negated = eat('^');
      const ranges = [];
      while (pos < text.length && text[pos] !== ']') {
        let from;
        if (eat('\\')) {
          const escaped = readEscape(true);
          if (escaped.set) {
            const set = escaped.set;
            if (set.negated) ranges.push(...complement(set.ranges));
            else ranges.push(...set.ranges);
            continue;
          }
          from = escaped.code;
        } else {
          from = text.codePointAt(pos);
          pos += from > 0xffff ? 2 : 1;
        }
        if (text[pos] === '-' && text[pos + 1] !== undefined && text[pos + 1] !== ']') {
          pos++;
          let to;
          if (eat('\\')) {
            const escaped = readEscape(true);
            to = escaped.code ?? from;
          } else {
            to = text.codePointAt(pos);
            pos += to > 0xffff ? 2 : 1;
          }
          ranges.push(from <= to ? [from, to] : [to, from]);
        } else ranges.push([from, from]);
      }
      eat(']');
      return { type: 'set', ranges, negated };
    }

    function readQuantifier(node) {
      let min, max;
      const c = peek();
      if (c === '*') [min, max] = [0, Infinity];
      else if (c === '+') [min, max] = [1, Infinity];
      else if (c === '?') [min, max] = [0, 1];
      else if (c === '{') {
        const match = /^\{(\d+)(,(\d*))?\}/.exec(text.slice(pos));
        if (!match) return node;
        min = Number(match[1]);
        max = match[2] ? (match[3] ? Number(match[3]) : Infinity) : min;
        pos += match[0].length - 1;
      } else return node;
      pos++;
      eat('?'); // lazy: the same strings match
      return { type: 'repeat', node, min, max: Math.max(min, max) };
    }

    function readAtom() {
      const c = text[pos++];
      if (c === '.') return { type: 'set', ranges: range('\n\r'), negated: true };
      if (c === '^' || c === '$') return { type: 'empty' };
      if (c === '[') return readClass();
      if (c === '\\') {
        const escaped = readEscape(false);
        if (escaped.set) return escaped.set;
        if (escaped.node) return escaped.node;
        return { type: 'text', value: String.fromCodePoint(escaped.code) };
      }
      if (c === '(') {
        let index = null,
          name = null,
          look = null;
        if (eat('?')) {
          if (eat(':')) {
            // non-capturing
          } else if (eat('=') || eat('!')) look = 'ahead';
          else if (text.startsWith('<=', pos) || text.startsWith('<!', pos)) {
            pos += 2;
            look = 'behind';
          } else if (eat('<')) {
            const end = text.indexOf('>', pos);
            name = text.slice(pos, end === -1 ? pos : end);
            pos = end === -1 ? pos : end + 1;
            index = ++groups;
          } else {
            // Inline modifiers such as (?i:...): read as a plain group.
            while (/[a-z-]/i.test(text[pos] || '')) pos++;
            eat(':');
          }
        } else index = ++groups;
        const body = readAlternation();
        eat(')');
        return { type: 'group', body, index, name, look };
      }
      const code = text.codePointAt(pos - 1);
      if (code > 0xffff) pos++;
      return { type: 'text', value: String.fromCodePoint(code) };
    }

    function readSequence() {
      const items = [];
      while (pos < text.length && peek() !== '|' && peek() !== ')') {
        items.push(readQuantifier(readAtom()));
      }
      return { type: 'seq', items };
    }

    function readAlternation() {
      const options = [readSequence()];
      while (eat('|')) options.push(readSequence());
      return options.length === 1 ? options[0] : { type: 'alt', options };
    }

    const parts = [readAlternation()];
    while (pos < text.length) {
      // A stray ")": skip it and keep reading what follows.
      pos++;
      parts.push(readAlternation());
    }
    return parts.length === 1 ? parts[0] : { type: 'seq', items: parts };
  }

  function complement(ranges) {
    const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
    const out = [];
    let next = 0;
    for (const [from, to] of sorted) {
      if (from > next) out.push([next, from - 1]);
      next = Math.max(next, to + 1);
    }
    if (next <= ANY_BMP) out.push([next, ANY_BMP]);
    return out;
  }

  // ---------------------------------------------------------------
  // Generator
  // ---------------------------------------------------------------
  // A small seeded generator (mulberry32), so samples are repeatable.
  function random(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // One sample. Run 0 takes the first option of every "|" and the first
  // readable character of every set; later runs choose at random.
  function generate(tree, maxLength, run) {
    const next = random(run * 7919 + 1);
    const pick = count => (run === 0 ? 0 : Math.floor(next() * count));
    const captures = new Map();
    let length = 0;

    function walk(node) {
      switch (node.type) {
        case 'seq':
          return node.items.map(walk).join('');
        case 'alt':
          return walk(node.options[pick(node.options.length)]);
        case 'text':
          length += node.value.length;
          return node.value;
        case 'set': {
          const choices = members(node.ranges, node.negated);
          if (!choices.length) return '';
          length += 1;
          return String.fromCodePoint(choices[pick(Math.min(choices.length, 12))]);
        }
        case 'group': {
          if (node.look) return '';
          const value = walk(node.body);
          if (node.index !== null) captures.set(node.index, value);
          if (node.name) captures.set(node.name, value);
          return value;
        }
        case 'backref': {
          const value = captures.get(node.name ?? node.index) || '';
          length += value.length;
          return value;
        }
        case 'repeat': {
          let count = node.min;
          if (length < maxLength && node.max > node.min) {
            // At least one of an optional part, and a few more at random.
            const extra = run === 0 ? (node.min === 0 ? 1 : 0) : Math.floor(next() * 4);
            count = Math.min(node.max, node.min + extra);
          }
          let out = '';
          for (let i = 0; i < count; i++) {
            if (i >= node.min && length >= maxLength) break;
            out += walk(node.node);
          }
          return out;
        }
        default:
          return '';
      }
    }
    return walk(tree);
  }

  // Up to `count` different strings the regex `source` matches, each
  // stopping its optional repeats once it reaches `maxLength` characters.
  function sample(source, maxLength = 32, count = 6) {
    let tree, check;
    try {
      tree = parse(source);
    } catch (_) {
      return [];
    }
    try {
      check = new RegExp(String(source), 'u');
    } catch (_) {
      try {
        check = new RegExp(String(source));
      } catch (_) {
        check = null;
      }
    }
    const found = [];
    for (let run = 0; run < count * 4 && found.length < count; run++) {
      let value;
      try {
        value = generate(tree, maxLength, run);
      } catch (_) {
        continue;
      }
      if (!value || found.includes(value)) continue;
      if (check && !check.test(value)) continue;
      found.push(value);
    }
    return found;
  }

  root.LinkumoriRegexSample = { sample, parse };
})(globalThis);
