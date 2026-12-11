/*
 * Linkumori — scripts/build-license-html.js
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
 * Builds HTML copies of these text files, next to each one:
 *   licenses/Open-Permissive-1.0.txt
 *   NOTICE.txt
 * The text is reproduced verbatim, with its line breaks and spacing, in a
 * <pre> block set in MFB Oldstyle. Spans fix the width of indents, labels,
 * and spaced-out columns so the layout lines up in that proportional font;
 * they add no characters. Boxes drawn with "+---+" and "|" become bordered
 * blocks sized to their text, since those edges cannot line up in it.
 * NOTICE.html opens with a statement that it is the content of the NOTICE
 * file. The licence gets
 * invisible anchors on section and clause lines, such as #section-4-c and
 * #appendix-b, so that clauses can be linked to.
 *
 *   node scripts/build-license-html.js           write the HTML files
 *   node scripts/build-license-html.js --check   fail if any is out of date
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOCUMENTS = [
  {
    source: 'licenses/Open-Permissive-1.0.txt',
    title: 'Open Permissive License 1.0',
    anchors: true
  },
  {
    source: 'NOTICE.txt',
    title: 'Linkumori NOTICE',
    anchors: false,
    statement: 'The following is the content of the NOTICE file of Linkumori:'
  }
];
const FONT = path.join(root, 'ui', 'fonts', 'MFB-Oldstyle', 'MFBOldstyle-Regular.woff2');

const SECTION_RE = /^ {3}(\d+)\. /;
const APPENDIX_RE = /^ +APPENDIX(?: ([A-Z]))?$/;
const LABEL_RE = /^( +)\(([a-z]+|[A-Z])\) /;
const DEPTH_BY_INDENT = { 6: 1, 10: 2, 15: 3, 16: 3 };

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function layoutLine(line, index, centred, widths) {
  const col = n => {
    widths.add(n);
    return `c${n}`;
  };
  if (line.trim() === '') return '';
  if (centred.has(index)) {
    const lead = line.match(/^ */)[0];
    return `<span class="centre"><span class="gone">${lead}</span>${escapeHtml(line.slice(lead.length))}</span>`;
  }
  const [prefix, indent] = line.match(/^( *)(?:(?:\([a-zA-Z0-9]+\)|\d+\.|-) +)?/);
  const label = prefix.slice(indent.length);
  let out = indent ? `<span class="${col(indent.length)}">${indent}</span>` : '';
  if (label) out += `<span class="${col(label.length)}">${escapeHtml(label)}</span>`;
  const parts = line.slice(prefix.length).split(/( {2,})/);
  for (let i = 0; i < parts.length; i += 2) {
    const cell = parts[i] + (parts[i + 1] || '');
    out += parts[i + 1] ? `<span class="${col(cell.length)}">${escapeHtml(cell)}</span>` : escapeHtml(cell);
  }
  return out;
}

const RULE_RE = /^( *)\+-+\+$/;
const BOX_RE = /^( *)\| (.*) \|$/;

function findBoxes(lines) {
  const boxes = new Map();
  for (let i = 0; i < lines.length; i++) {
    if (!RULE_RE.test(lines[i])) continue;
    let j = i + 1;
    while (j < lines.length && BOX_RE.test(lines[j])) j++;
    if (j > i + 1 && j < lines.length && RULE_RE.test(lines[j])) {
      boxes.set(i, j);
      i = j;
    }
  }
  return boxes;
}

function layoutBox(lines, widths) {
  const col = n => {
    widths.add(n);
    return `c${n}`;
  };
  const indent = lines[0].match(RULE_RE)[1];
  const rows = lines.slice(1, -1).map(line => {
    const text = line.match(BOX_RE)[2].trimEnd();
    const lead = text.match(/^ */)[0];
    return (lead ? `<span class="${col(lead.length)}">${lead}</span>` : '') + escapeHtml(text.slice(lead.length));
  });
  return `<span class="${col(indent.length)}">${indent}</span><span class="frame">${rows.join('\n')}</span>`;
}

function render(text, anchors) {
  const lines = text.split('\n');
  const centred = new Set(anchors ? [0, 1] : []);
  lines.forEach((line, i) => {
    if (anchors && APPENDIX_RE.test(line)) centred.add(i).add(i + 1);
  });
  const boxes = findBoxes(lines);
  let boxEnd = -1;
  const trail = [];
  const ids = new Set();
  const widths = new Set();
  const html = lines
    .map((line, i) => {
      if (i <= boxEnd) return null;
      if (boxes.has(i)) {
        boxEnd = boxes.get(i);
        return layoutBox(lines.slice(i, boxEnd + 1), widths);
      }
      let id = null;
      if (!anchors) return layoutLine(line, i, centred, widths);
      const section = line.match(SECTION_RE);
      const appendix = line.match(APPENDIX_RE);
      const label = line.match(LABEL_RE);
      if (section) {
        trail.splice(0, trail.length, `section-${section[1]}`);
        id = trail[0];
      } else if (appendix) {
        trail.splice(0, trail.length, appendix[1] ? `appendix-${appendix[1].toLowerCase()}` : 'appendix');
        id = trail[0];
      } else if (label && trail.length && DEPTH_BY_INDENT[label[1].length]) {
        trail.splice(DEPTH_BY_INDENT[label[1].length], trail.length, label[2]);
        id = trail.join('-');
      }
      const out = layoutLine(line, i, centred, widths);
      if (!id || ids.has(id)) return out;
      ids.add(id);
      return `<span id="${id}">${out}</span>`;
    })
    .filter(out => out !== null)
    .join('\n');
  const css = [...widths]
    .sort((a, b) => a - b)
    .map(n => `.c${n} { width: calc(${n} * var(--col)); }`)
    .join('\n');
  return { html, css };
}

const STYLE = `
@font-face {
  font-family: "MFB Oldstyle"; font-weight: normal; font-style: normal;
  font-display: swap; src: url("__FONT__") format("woff2");
}
/* The popup's theme colours (copied in at build time, see popupThemes)
   decide these, so the pages look like the popup in every theme. */
__THEMES__
:root {
  color-scheme: dark;
  --page: var(--bg-primary); --sheet: var(--bg-secondary);
  --ink: var(--text-primary); --edge: var(--border-color);
  --shadow: 0 1px 2px var(--shadow-color), 0 12px 32px var(--shadow-color);
  --mark: var(--button-primary-toogle); --mark-edge: var(--input-focus);
  --select: var(--button-primary-toogle);
}
:root[data-theme="light"], :root[data-theme="icecold"],
:root[data-theme="sunset"] { color-scheme: light; }
* { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; scroll-behavior: smooth; }
body {
  margin: 0; min-height: 100vh; background: var(--page); color: var(--ink);
  padding: clamp(12px, 4vw, 48px) clamp(8px, 3vw, 32px);
}
::selection { background: var(--select); }
/* The sheet sizes the text so that the longest lines fit the screen,
   down to 11px; below that the sheet scrolls sideways instead. */
pre {
  margin: 0 auto; width: max-content; max-width: 100%;
  padding: clamp(20px, 5vw, 56px) clamp(14px, 4vw, 52px);
  background: var(--sheet); border: 1px solid var(--edge);
  border-radius: 10px; box-shadow: var(--shadow);
  overflow-x: auto; white-space: pre; tab-size: 4;
  font-family: "MFB Oldstyle", Georgia, "Times New Roman", serif;
  font-size: clamp(11px, calc((100vw - 140px) / 44), 18px);
  line-height: 1.6; font-variant-ligatures: none; font-kerning: none;
  scrollbar-width: thin; scrollbar-color: var(--edge) transparent;
}
/* Layout helpers: fixed-width indents, centred headings, and boxes. */
pre { --col: .5em; }
pre [class^="c"] { display: inline-block; white-space: pre; }
.centre { display: inline-block; width: 100%; text-align: center; }
.gone { font-size: 0; }
.frame {
  display: inline-block; vertical-align: top; white-space: pre;
  padding: .35em .9em; border: 1px solid var(--ink); border-radius: 4px;
}
.statement { display: inline-block; width: 100%; padding-bottom: .6em; border-bottom: 1px solid var(--edge); }
pre span[id] { scroll-margin-top: 2rem; border-radius: 3px; }
pre span[id]:target {
  background: var(--mark); box-shadow: -6px 0 0 var(--mark), 6px 0 0 var(--mark),
    -9px 0 0 var(--mark-edge);
}
@media (prefers-reduced-motion: reduce) { html { scroll-behavior: auto; } }
@media print {
  body { background: #fff; color: #000; padding: 0; }
  pre {
    border: 0; box-shadow: none; padding: 0; width: auto;
    font-size: 9.5pt; line-height: 1.4; overflow: visible;
  }
}`;

const POPUP_CSS = path.join(root, 'ui', 'css', 'linkumori-themes.css');
function popupThemes() {
  const css = fs.readFileSync(POPUP_CSS, 'utf8');
  const start = css.indexOf(':root {');
  const end = css.slice(start).search(/\n\s*\*\s*\{/);
  if (start < 0 || end < 0) throw new Error('theme blocks not found in ui/css/linkumori-themes.css');
  return css.slice(start, start + end).trim();
}
const THEME_SCRIPTS = ['src/pages/theme_bootstrap.js', 'src/pages/theme_sync.js'];

export function buildHtml({ source, title, anchors, statement }) {
  const text = fs.readFileSync(path.join(root, source), 'utf8').replace(/\r\n/g, '\n').replace(/\n$/, '');
  const { html, css } = render(text, anchors);
  return `<!doctype html>
<!--
  Generated from ${source} by scripts/build-license-html.js.
  Do not edit by hand; edit the text file and run:
  node scripts/build-license-html.js
-->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${THEME_SCRIPTS.map(script => `<script src="${path.posix.relative(path.posix.dirname(source), script)}"></script>`).join('\n')}
<style>${STYLE.replace('__THEMES__', () => popupThemes()).replace('__FONT__', `data:font/woff2;base64,${fs.readFileSync(FONT).toString('base64')}`)}
${css}
</style>
</head>
<body>
<pre>${statement ? `<span class="statement">${escapeHtml(statement)}</span>\n\n` : ''}${html}</pre>
</body>
</html>
`;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const check = process.argv.includes('--check');
  let stale = false;
  for (const doc of DOCUMENTS) {
    const target = path.join(root, doc.source.replace(/\.txt$/, '.html'));
    const name = path.relative(root, target);
    const html = buildHtml(doc);
    if (!check) {
      fs.writeFileSync(target, html);
      console.log(`Wrote ${name}`);
    } else if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== html) {
      console.error(`${name} is out of date; run node scripts/build-license-html.js`);
      stale = true;
    } else {
      console.log(`${name} is up to date.`);
    }
  }
  if (stale) process.exit(1);
}
