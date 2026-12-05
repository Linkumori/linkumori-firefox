/*
 * Linkumori — src/pages/custom-rules/json-highlight.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Syntax highlighting for the provider JSON editor: a coloured copy of the
 * text, drawn under the transparent textarea and scrolled with it. Tokens
 * carry TextMate-style JSON scope names (data-tm-scope) and a class per
 * kind of token.
 */

import { byId, escapeHtml } from './utils.js';

const SCOPE = Object.freeze({
  key: 'entity.name.tag.json',
  string: 'string.quoted.double.json',
  escape: 'constant.character.escape.json',
  number: 'constant.numeric.json',
  constant: 'constant.language.json',
  quoteBegin: 'punctuation.definition.string.begin.json',
  quoteEnd: 'punctuation.definition.string.end.json',
  punctuation: 'punctuation.separator.dictionary.pair.json',
  invalid: 'invalid.illegal.unexpected-token.json'
});

const CLASS_FOR_SCOPE = Object.freeze({
  [SCOPE.key]: 'tm-json-key',
  [SCOPE.string]: 'tm-json-string',
  [SCOPE.escape]: 'tm-json-escape',
  [SCOPE.number]: 'tm-json-number',
  [SCOPE.constant]: 'tm-json-constant',
  [SCOPE.quoteBegin]: 'tm-json-punctuation',
  [SCOPE.quoteEnd]: 'tm-json-punctuation',
  [SCOPE.punctuation]: 'tm-json-punctuation',
  [SCOPE.invalid]: 'tm-json-invalid'
});

const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/;
const CONSTANT = /^\b(?:true|false|null)\b/;
const PUNCTUATION = /^[{}[\]:,]$/;
const SPACE = /\s/;

const span = (scope, html) => `<span class="tm-json ${CLASS_FOR_SCOPE[scope]}" data-tm-scope="${scope}">${html}</span>`;
const token = (scope, text) => span(scope, escapeHtml(text));

// Index just past the string starting at `start` (or the end of the text
// when it is not closed).
function stringEnd(text, start) {
  let index = start + 1;
  while (index < text.length) {
    if (text[index] === '\\') index += 2;
    else if (text[index++] === '"') return index;
  }
  return index;
}

// A string followed by ":" is a property name.
function isPropertyName(text, end) {
  let index = end;
  while (index < text.length && SPACE.test(text[index])) index++;
  return text[index] === ':';
}

function renderString(value, contentScope) {
  const closed = value.length > 1 && value[value.length - 1] === '"';
  const content = value.slice(1, closed ? -1 : value.length);
  let html = token(SCOPE.quoteBegin, value[0]);
  if (content) {
    let inner = '';
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '\\' && i + 1 < content.length) {
        inner += token(SCOPE.escape, content.slice(i, i + 2));
        i++;
      } else {
        inner += escapeHtml(content[i]);
      }
    }
    html += span(contentScope, inner);
  }
  return closed ? html + token(SCOPE.quoteEnd, '"') : html;
}

function highlightJson(text) {
  if (!text) return ' ';
  let html = '';
  let index = 0;
  while (index < text.length) {
    const character = text[index];
    if (SPACE.test(character)) {
      html += escapeHtml(character);
      index++;
      continue;
    }
    if (character === '"') {
      const end = stringEnd(text, index);
      html += renderString(text.slice(index, end), isPropertyName(text, end) ? SCOPE.key : SCOPE.string);
      index = end;
      continue;
    }
    const rest = text.slice(index);
    const match = rest.match(NUMBER) || rest.match(CONSTANT);
    if (match) {
      html += token(NUMBER.test(match[0]) ? SCOPE.number : SCOPE.constant, match[0]);
      index += match[0].length;
      continue;
    }
    html += token(PUNCTUATION.test(character) ? SCOPE.punctuation : SCOPE.invalid, character);
    index++;
  }
  return html;
}

export function syncJsonTextMateScroll(jsonEditor) {
  const layer = byId('json-editor-highlight');
  if (!jsonEditor || !layer) return;
  layer.style.transform = `translate(${-jsonEditor.scrollLeft}px, ${-jsonEditor.scrollTop}px)`;
}

export function updateJsonTextMateHighlighting(jsonEditor = byId('json-editor')) {
  const layer = byId('json-editor-highlight');
  if (!jsonEditor || !layer) return;
  const parsed = new DOMParser().parseFromString(`<pre>${highlightJson(jsonEditor.value)}</pre>`, 'text/html');
  layer.replaceChildren(...parsed.body.firstElementChild.childNodes);
  syncJsonTextMateScroll(jsonEditor);
}
