/*
 * Linkumori — src/pages/linkumori-markdown.js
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
 * Linkumori Markdown renderer.
 *
 * Turns the add-on's own document (privacy.md) into
 * HTML for the legal page and the settings pop-ups:
 *
 *   LinkumoriMarkdown.render(markdownText) -> HTML string
 *
 * Supported: ATX and setext headings (with GitHub-style ids), paragraphs,
 * hard and soft line breaks, block quotes, nested bullet and ordered lists,
 * fenced and indented code, thematic breaks, GitHub tables, emphasis,
 * strong, strikethrough, code spans, backslash escapes, entities, links,
 * images, <autolinks> and bare URLs.
 *
 * Raw HTML is shown as text, except <br>, so a placeholder such as <year>
 * stays visible. Links and images only keep http(s), mailto and relative
 * addresses; external links open in a new tab.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- helpers

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  const escapeHtml = text => String(text).replace(/[&<>"]/g, char => ESCAPES[char]);
  const PUNCTUATION = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~¡-¿‐-‧‰-⁞　-〿]$/;
  const isPunctuation = char => !!char && PUNCTUATION.test(char);
  const isSpace = char => !char || /\s/.test(char);

  function safeUrl(raw) {
    const url = String(raw || '').trim();
    if (!url) return '';
    const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(url);
    if (scheme && !/^(https?|mailto)$/i.test(scheme[1])) return '';
    return url;
  }

  function linkAttributes(href) {
    const external = /^https?:/i.test(href);
    return `href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}`;
  }

  // Leading tabs count as four spaces so indentation can be compared.
  function expandTabs(line) {
    return line.replace(/^[ \t]+/, lead => lead.replace(/\t/g, '    '));
  }

  const indentOf = line => /^ */.exec(line)[0].length;
  const isBlank = line => /^\s*$/.test(line);

  // ------------------------------------------------------------ block rules

  const FENCE = /^( {0,3})(`{3,}|~{3,})[ \t]*([^\s`]*)[^`]*$/;
  const ATX = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?(?:[ \t]+#+)?[ \t]*$/;
  const BREAK = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
  const QUOTE = /^ {0,3}> ?/;
  const BULLET = /^( {0,3})([-*+])( +|$)(.*)$/;
  const ORDERED = /^( {0,3})(\d{1,9})([.)])( +|$)(.*)$/;
  const SETEXT = /^ {0,3}(=+|-+)[ \t]*$/;
  const TABLE_DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

  function listMarker(line) {
    let match = BULLET.exec(line);
    if (match)
      return {
        ordered: false,
        indent: match[1].length,
        marker: match[2],
        width: 1,
        gap: match[3].length,
        rest: match[4]
      };
    match = ORDERED.exec(line);
    if (match)
      return {
        ordered: true,
        indent: match[1].length,
        start: Number(match[2]),
        marker: match[3],
        width: match[2].length + 1,
        gap: match[4].length,
        rest: match[5]
      };
    return null;
  }

  // Whether a line begins a block that ends a paragraph above it.
  function interruptsParagraph(line) {
    if (FENCE.test(line) || ATX.test(line) || BREAK.test(line) || QUOTE.test(line)) return true;
    const marker = listMarker(line);
    return !!marker && marker.rest.trim() !== '' && (!marker.ordered || marker.start === 1);
  }

  function splitRow(line) {
    let text = line.trim();
    if (text.startsWith('|')) text = text.slice(1);
    if (text.endsWith('|') && !text.endsWith('\\|')) text = text.slice(0, -1);
    const cells = [];
    let cell = '',
      inCode = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '\\' && text[i + 1] === '|') {
        cell += '|';
        i++;
        continue;
      }
      if (char === '`') {
        let run = 1;
        while (text[i + run] === '`') run++;
        inCode = inCode === run ? 0 : inCode || run;
        cell += '`'.repeat(run);
        i += run - 1;
        continue;
      }
      if (char === '|' && !inCode) {
        cells.push(cell.trim());
        cell = '';
        continue;
      }
      cell += char;
    }
    cells.push(cell.trim());
    return cells;
  }

  function tableAt(lines, index) {
    const header = lines[index];
    const delimiter = lines[index + 1];
    if (delimiter === undefined || !header.includes('|') || !TABLE_DELIMITER.test(delimiter)) return null;
    const columns = splitRow(header);
    const aligns = splitRow(delimiter).map(cell => {
      const left = cell.startsWith(':'),
        right = cell.endsWith(':');
      return left && right ? 'center' : right ? 'right' : left ? 'left' : '';
    });
    if (columns.length !== aligns.length) return null;
    return { columns, aligns };
  }

  // Splits lines into block nodes; containers are parsed recursively.
  function parseBlocks(lines) {
    const blocks = [];
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (isBlank(line)) {
        i++;
        continue;
      }

      let match = FENCE.exec(line);
      if (match) {
        const [, indent, fence, info] = match;
        const body = [];
        i++;
        while (i < lines.length) {
          const close = new RegExp(`^ {0,3}${fence[0] === '`' ? '`' : '~'}{${fence.length},}[ \\t]*$`);
          if (close.test(lines[i])) {
            i++;
            break;
          }
          body.push(lines[i].replace(new RegExp(`^ {0,${indent.length}}`), ''));
          i++;
        }
        blocks.push({ type: 'code', lang: info, text: body.join('\n') });
        continue;
      }

      match = ATX.exec(line);
      if (match) {
        blocks.push({ type: 'heading', level: match[1].length, text: (match[2] || '').trim() });
        i++;
        continue;
      }

      if (BREAK.test(line)) {
        blocks.push({ type: 'break' });
        i++;
        continue;
      }

      if (QUOTE.test(line)) {
        const inner = [];
        while (i < lines.length) {
          const current = lines[i];
          if (QUOTE.test(current)) inner.push(current.replace(QUOTE, ''));
          else if (
            !isBlank(current) &&
            inner.length &&
            !isBlank(inner[inner.length - 1]) &&
            !interruptsParagraph(current)
          )
            inner.push(current);
          else break;
          i++;
        }
        blocks.push({ type: 'quote', children: parseBlocks(inner) });
        continue;
      }

      const marker = listMarker(line);
      if (marker) {
        const parsed = parseList(lines, i, marker);
        blocks.push(parsed.list);
        i = parsed.next;
        continue;
      }

      if (indentOf(line) >= 4) {
        const body = [];
        while (i < lines.length && (isBlank(lines[i]) || indentOf(lines[i]) >= 4)) body.push(lines[i++].slice(4));
        while (body.length && isBlank(body[body.length - 1])) body.pop();
        blocks.push({ type: 'code', lang: '', text: body.join('\n') });
        continue;
      }

      const table = tableAt(lines, i);
      if (table) {
        const rows = [];
        i += 2;
        while (i < lines.length && !isBlank(lines[i]) && !interruptsParagraph(lines[i])) {
          const cells = splitRow(lines[i]);
          rows.push(table.columns.map((_, column) => cells[column] || ''));
          i++;
        }
        blocks.push({ type: 'table', header: table.columns, aligns: table.aligns, rows });
        continue;
      }

      // Paragraph, which may turn into a setext heading.
      const text = [line.replace(/^[ \t]+/, '')];
      i++;
      let heading = 0;
      while (i < lines.length && !isBlank(lines[i])) {
        const setext = SETEXT.exec(lines[i]);
        if (setext) {
          heading = setext[1][0] === '=' ? 1 : 2;
          i++;
          break;
        }
        if (interruptsParagraph(lines[i]) || tableAt(lines, i)) break;
        text.push(lines[i].replace(/^[ \t]+/, ''));
        i++;
      }
      const content = text.join('\n').replace(/[ \t]+$/, '');
      blocks.push(
        heading ? { type: 'heading', level: heading, text: content.trim() } : { type: 'paragraph', text: content }
      );
    }
    return blocks;
  }

  // One list starting at lines[start]: its items, in order, until a line that
  // belongs to neither an item nor a sibling item.
  function parseList(lines, start, first) {
    const list = { type: 'list', ordered: first.ordered, start: first.start || 1, tight: true, items: [] };
    let i = start;
    let marker = first;
    let blankBeforeItem = false;
    while (marker && marker.ordered === first.ordered && marker.marker === first.marker) {
      const gap = marker.rest === '' ? 1 : marker.gap > 4 ? 1 : marker.gap;
      const contentIndent = marker.indent + marker.width + gap;
      const body = [marker.rest === '' ? '' : ' '.repeat(Math.max(0, marker.gap - gap)) + marker.rest];
      i++;
      while (i < lines.length) {
        const line = lines[i];
        if (isBlank(line)) {
          body.push('');
          i++;
          continue;
        }
        if (indentOf(line) >= contentIndent) {
          body.push(line.slice(contentIndent));
          i++;
          continue;
        }
        const previous = body[body.length - 1];
        if (!isBlank(previous) && !listMarker(line) && !interruptsParagraph(line)) {
          body.push(line.trim());
          i++;
          continue;
        }
        break;
      }
      let trailing = 0;
      while (body.length > 1 && isBlank(body[body.length - 1])) {
        body.pop();
        trailing++;
      }
      // A blank line between this item's blocks makes the list loose.
      if (body.some((line, index) => isBlank(line) && index > 0 && index < body.length - 1)) list.tight = false;
      if (blankBeforeItem) list.tight = false;
      list.items.push(parseBlocks(body));
      blankBeforeItem = trailing > 0;
      marker = i < lines.length ? listMarker(lines[i]) : null;
      if (marker && marker.indent >= contentIndent) marker = null;
    }
    // Blank lines after the last item do not make the list loose.
    let next = i;
    while (next > start && isBlank(lines[next - 1])) next--;
    return { list, next: Math.max(next, i) };
  }

  // ---------------------------------------------------------- inline parsing

  const ENTITY = /^&(?:#\d{1,7}|#[xX][0-9a-fA-F]{1,6}|[A-Za-z][A-Za-z0-9]{1,31});/;
  const BARE_URL = /^(?:https?:\/\/|www\.)[^\s<]+/i;
  const AUTOLINK =
    /^<((?:https?|mailto):[^\s<>]*|[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)>/i;
  const LINE_BREAK_TAG = /^<br\s*\/?>/i;
  const SPECIAL = /[\\`*_~[\]!<&\n]|https?:\/\/|www\./i;

  // Trims what looks like trailing punctuation off a bare URL, keeping a
  // closing parenthesis only when it balances one inside the URL.
  function trimBareUrl(url) {
    let end = url.length;
    while (end > 0) {
      const char = url[end - 1];
      if (/[?!.,:*_~'";]/.test(char)) {
        end--;
        continue;
      }
      if (char === ')') {
        const body = url.slice(0, end);
        if ((body.match(/\(/g) || []).length < (body.match(/\)/g) || []).length) {
          end--;
          continue;
        }
      }
      break;
    }
    return url.slice(0, end);
  }

  // Reads "(destination "title")" after a link's closing bracket.
  function readLinkTarget(src, at) {
    if (src[at] !== '(') return null;
    let i = at + 1;
    while (src[i] === ' ' || src[i] === '\n') i++;
    let destination = '';
    if (src[i] === '<') {
      const close = src.indexOf('>', i);
      if (close < 0 || src.slice(i, close).includes('\n')) return null;
      destination = src.slice(i + 1, close);
      i = close + 1;
    } else {
      let depth = 0;
      while (i < src.length && !/\s/.test(src[i])) {
        if (src[i] === '\\' && i + 1 < src.length) {
          destination += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i] === '(') depth++;
        if (src[i] === ')') {
          if (!depth) break;
          depth--;
        }
        destination += src[i++];
      }
    }
    while (src[i] === ' ' || src[i] === '\n') i++;
    let title = '';
    const opener = src[i];
    if (opener === '"' || opener === "'" || opener === '(') {
      const closer = opener === '(' ? ')' : opener;
      const close = src.indexOf(closer, i + 1);
      if (close < 0) return null;
      title = src.slice(i + 1, close);
      i = close + 1;
      while (src[i] === ' ' || src[i] === '\n') i++;
    }
    if (src[i] !== ')') return null;
    return { destination, title, end: i + 1 };
  }

  // Tokens: text, html (already rendered), url (bare link), delim (* _ ~).
  function tokenize(src) {
    const tokens = [];
    const brackets = [];
    const text = value => {
      const last = tokens[tokens.length - 1];
      if (last && last.type === 'text' && !last.bracket) last.value += value;
      else tokens.push({ type: 'text', value });
    };
    let i = 0;
    while (i < src.length) {
      const char = src[i];
      const rest = src.slice(i);

      if (char === '\\') {
        if (src[i + 1] === '\n') {
          tokens.push({ type: 'html', value: '<br>\n' });
          i += 2;
          continue;
        }
        if (isPunctuation(src[i + 1])) {
          text(src[i + 1]);
          i += 2;
          continue;
        }
        text('\\');
        i++;
        continue;
      }

      if (char === '`') {
        const run = /^`+/.exec(rest)[0];
        let close = i + run.length,
          found = -1;
        while ((close = src.indexOf(run, close)) >= 0) {
          if (src[close - 1] !== '`' && src[close + run.length] !== '`') {
            found = close;
            break;
          }
          close += run.length;
        }
        if (found < 0) {
          text(run);
          i += run.length;
          continue;
        }
        let code = src.slice(i + run.length, found).replace(/\n/g, ' ');
        if (/^ .*[^ ].* $|^ [^ ] $/.test(code)) code = code.slice(1, -1);
        tokens.push({ type: 'html', value: `<code>${escapeHtml(code)}</code>` });
        i = found + run.length;
        continue;
      }

      if (char === '<') {
        const autolink = AUTOLINK.exec(rest);
        if (autolink) {
          const target = autolink[1];
          const href = safeUrl(/^[a-z][a-z0-9+.-]*:/i.test(target) ? target : `mailto:${target}`);
          tokens.push({
            type: 'html',
            value: href ? `<a ${linkAttributes(href)}>${escapeHtml(target)}</a>` : escapeHtml(autolink[0])
          });
          i += autolink[0].length;
          continue;
        }
        const lineBreak = LINE_BREAK_TAG.exec(rest);
        if (lineBreak) {
          tokens.push({ type: 'html', value: '<br>' });
          i += lineBreak[0].length;
          continue;
        }
        text('<');
        i++;
        continue;
      }

      if (char === '&') {
        const entity = ENTITY.exec(rest);
        if (entity) {
          tokens.push({ type: 'html', value: entity[0] });
          i += entity[0].length;
          continue;
        }
        text('&');
        i++;
        continue;
      }

      if (char === '\n') {
        const last = tokens[tokens.length - 1];
        let hard = false;
        if (last && last.type === 'text') {
          const trimmed = last.value.replace(/ +$/, '');
          hard = last.value.length - trimmed.length >= 2;
          last.value = trimmed;
        }
        tokens.push({ type: 'html', value: hard ? '<br>\n' : '\n' });
        i++;
        while (src[i] === ' ') i++;
        continue;
      }

      // Bare URLs are linked outside link text only: inside [ ] the URL could
      // run into the "](" that ends the text.
      if (
        (char === 'h' || char === 'H' || char === 'w' || char === 'W') &&
        !brackets.length &&
        !/[A-Za-z0-9]/.test(src[i - 1] || '')
      ) {
        const bare = BARE_URL.exec(rest);
        if (bare) {
          const url = trimBareUrl(bare[0]);
          if (url && (url.includes('://') || url.includes('.', 4))) {
            tokens.push({ type: 'url', value: url });
            i += url.length;
            continue;
          }
        }
      }

      if (char === '*' || char === '_' || char === '~') {
        const run = new RegExp(`^\\${char}+`).exec(rest)[0];
        const before = src[i - 1] || '';
        const after = src[i + run.length] || '';
        const leftFlanking = !isSpace(after) && (!isPunctuation(after) || isSpace(before) || isPunctuation(before));
        const rightFlanking = !isSpace(before) && (!isPunctuation(before) || isSpace(after) || isPunctuation(after));
        let canOpen = leftFlanking,
          canClose = rightFlanking;
        if (char === '_') {
          canOpen = leftFlanking && (!rightFlanking || isPunctuation(before));
          canClose = rightFlanking && (!leftFlanking || isPunctuation(after));
        }
        tokens.push({
          type: 'delim',
          char,
          count: run.length,
          original: run.length,
          canOpen,
          canClose,
          active: true,
          open: '',
          close: ''
        });
        i += run.length;
        continue;
      }

      if (char === '!' && src[i + 1] === '[') {
        brackets.push({ index: tokens.length, image: true, active: true });
        tokens.push({ type: 'text', value: '![', bracket: true });
        i += 2;
        continue;
      }

      if (char === '[') {
        brackets.push({ index: tokens.length, image: false, active: true });
        tokens.push({ type: 'text', value: '[', bracket: true });
        i++;
        continue;
      }

      if (char === ']') {
        const opener = brackets.pop();
        const target = opener && opener.active ? readLinkTarget(src, i + 1) : null;
        if (!target) {
          text(']');
          i++;
          continue;
        }
        const inner = tokens.splice(opener.index);
        inner.shift();
        resolveEmphasis(inner);
        const href = safeUrl(target.destination);
        const title = target.title ? ` title="${escapeHtml(target.title)}"` : '';
        let value;
        if (opener.image) {
          const alt = escapeHtml(plainText(inner));
          value = href ? `<img src="${escapeHtml(href)}" alt="${alt}"${title}>` : alt;
        } else {
          const label = render(inner, false);
          value = href ? `<a ${linkAttributes(href)}${title}>${label}</a>` : label;
          // No links inside links.
          for (const earlier of brackets) if (!earlier.image) earlier.active = false;
        }
        tokens.push({ type: 'html', value });
        i = target.end;
        continue;
      }

      const next = rest.slice(1).search(SPECIAL);
      const length = next < 0 ? rest.length : next + 1;
      text(rest.slice(0, length));
      i += length;
    }
    return tokens;
  }

  // Pairs * _ ~ runs into <em>, <strong> and <del> (CommonMark's delimiter
  // rules, including the "multiple of three" rule).
  function resolveEmphasis(tokens) {
    for (let closer = 0; closer < tokens.length; closer++) {
      const close = tokens[closer];
      if (close.type !== 'delim' || !close.canClose) continue;
      while (close.count > 0) {
        let opener = -1;
        for (let index = closer - 1; index >= 0; index--) {
          const open = tokens[index];
          if (open.type !== 'delim' || !open.active || !open.canOpen || open.char !== close.char || open.count === 0)
            continue;
          if (
            close.char !== '~' &&
            (open.canClose || close.canOpen) &&
            (open.original + close.original) % 3 === 0 &&
            !(open.original % 3 === 0 && close.original % 3 === 0)
          )
            continue;
          if (close.char === '~' && (open.count < 2 || close.count < 2)) continue;
          opener = index;
          break;
        }
        if (opener < 0) break;
        const open = tokens[opener];
        const used = close.char === '~' ? 2 : open.count >= 2 && close.count >= 2 ? 2 : 1;
        const tag = close.char === '~' ? 'del' : used === 2 ? 'strong' : 'em';
        open.count -= used;
        close.count -= used;
        open.open = `<${tag}>${open.open}`;
        close.close += `</${tag}>`;
        for (let index = opener + 1; index < closer; index++)
          if (tokens[index].type === 'delim') tokens[index].active = false;
      }
    }
  }

  function plainText(tokens) {
    return tokens
      .map(token => {
        if (token.type === 'delim') return token.char.repeat(token.count);
        if (token.type === 'html') return token.value.replace(/<[^>]*>/g, '');
        return token.value;
      })
      .join('');
  }

  function render(tokens, linkUrls) {
    let html = '';
    for (const token of tokens) {
      if (token.type === 'text') html += escapeHtml(token.value);
      else if (token.type === 'html') html += token.value;
      else if (token.type === 'url') {
        const href = safeUrl(/^www\./i.test(token.value) ? `http://${token.value}` : token.value);
        html +=
          linkUrls && href ? `<a ${linkAttributes(href)}>${escapeHtml(token.value)}</a>` : escapeHtml(token.value);
      } else {
        const chars = escapeHtml(token.char.repeat(token.count));
        // Closing tags belong left of any leftover characters, opening tags right.
        html += token.close + chars + token.open;
      }
    }
    return html;
  }

  function inline(text) {
    const tokens = tokenize(text);
    resolveEmphasis(tokens);
    return render(tokens, true);
  }

  // ---------------------------------------------------------------- output

  function slugify(text, used) {
    const base =
      text
        .toLowerCase()
        .trim()
        .replace(/<[^>]*>/g, '')
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replace(/\s/g, '-') || 'section';
    let slug = base;
    for (let n = 1; used.has(slug); n++) slug = `${base}-${n}`;
    used.add(slug);
    return slug;
  }

  function renderBlocks(blocks, state, tight = false) {
    return blocks
      .map(block => {
        switch (block.type) {
          case 'heading': {
            const content = inline(block.text);
            const plain = content
              .replace(/<[^>]*>/g, '')
              .replace(/&amp;/g, '&')
              .replace(/&lt;/g, '<')
              .replace(/&gt;/g, '>')
              .replace(/&quot;/g, '"');
            return `<h${block.level} id="${escapeHtml(slugify(plain, state.ids))}">${content}</h${block.level}>\n`;
          }
          case 'paragraph':
            return tight ? `${inline(block.text)}\n` : `<p>${inline(block.text)}</p>\n`;
          case 'code': {
            const language = block.lang ? ` class="language-${escapeHtml(block.lang)}"` : '';
            return `<pre><code${language}>${escapeHtml(block.text)}${block.text ? '\n' : ''}</code></pre>\n`;
          }
          case 'break':
            return '<hr>\n';
          case 'quote':
            return `<blockquote>\n${renderBlocks(block.children, state)}</blockquote>\n`;
          case 'list': {
            const tag = block.ordered ? 'ol' : 'ul';
            const start = block.ordered && block.start !== 1 ? ` start="${block.start}"` : '';
            const items = block.items
              .map(item => `<li>${renderBlocks(item, state, block.tight).replace(/\n$/, '')}</li>\n`)
              .join('');
            return `<${tag}${start}>\n${items}</${tag}>\n`;
          }
          case 'table': {
            const cell = (tag, text, index) => {
              const align = block.aligns[index] ? ` style="text-align: ${block.aligns[index]}"` : '';
              return `<${tag}${align}>${inline(text)}</${tag}>`;
            };
            const head = `<tr>${block.header.map((text, index) => cell('th', text, index)).join('')}</tr>`;
            const body = block.rows
              .map(row => `<tr>${row.map((text, index) => cell('td', text, index)).join('')}</tr>`)
              .join('\n');
            return `<table>\n<thead>\n${head}\n</thead>\n${body ? `<tbody>\n${body}\n</tbody>\n` : ''}</table>\n`;
          }
          default:
            return '';
        }
      })
      .join('');
  }

  function renderMarkdown(markdown) {
    const lines = String(markdown ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(/\u0000/g, '�')
      .split('\n')
      .map(expandTabs);
    return renderBlocks(parseBlocks(lines), { ids: new Set() });
  }

  root.LinkumoriMarkdown = Object.freeze({ render: renderMarkdown, renderInline: inline });
})(typeof globalThis !== 'undefined' ? globalThis : this);
