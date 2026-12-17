/*
 * Linkumori — scripts/build-license-html.js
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
 *
 * Builds the HTML copy of licenses/Apache-2.0.txt, next to it.
 * The page uses one stylesheet (STYLE below) and the Linkumori header
 * of the extension's pages, and follow the theme set in the extension
 * (theme_bootstrap.js; linkumori_document_page.js runs the
 * toggle and the Copy buttons). The licence is laid out
 * as sections, definitions and clauses, keeping its line breaks (hidden on
 * narrow screens); every section and clause gets an anchor, such as
 * #section-4-c or #appendix-b, references to Sections and Appendix parts
 * become links, and the boxed notices get a Copy button.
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
    source: 'licenses/Apache-2.0.txt',
    title: 'Apache License, Version 2.0',
    description: 'Full text of the Apache License, Version 2.0 (Apache-2.0).',
    render: renderLicense
  }
];

const escapeHtml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const BR = '<br class="l">\n';

// MFB Oldstyle is proportional, so columns laid out with spaces would not
// line up. Each column that is followed by another starts at its own
// column (counted in ch); the spaces stay in the text, hidden, so that
// copying a block gives back the plain text.
function alignColumns(line) {
  const parts = [];
  const re = / {2,}|^ +/g;
  let last = 0;
  let col = 0;
  let m;
  while ((m = re.exec(line))) {
    if (m.index + m[0].length === line.length) break;
    const cell = line.slice(last, m.index);
    const end = m.index + m[0].length;
    parts.push(
      `<span class="col" style="min-width:${end - col}ch">${escapeHtml(cell)}</span>` +
        `<span class="gap">${m[0]}</span>`
    );
    last = col = end;
  }
  parts.push(`<span class="rest">${escapeHtml(line.slice(last))}</span>`);
  return parts.join('');
}

// A preformatted block: each line is a row, so that a long last column
// wraps within its own column; the newlines stay in the text, hidden.
const preLines = lines =>
  lines
    .map(
      (l, i) =>
        `<span class="row">${alignColumns(l)}${i < lines.length - 1 ? '<span class="gap">\n</span>' : ''}</span>`
    )
    .join('');

/* ---------- Licence ---------- */

const SECTION_RE = /^ {2,3}(\d+)\. (.*)$/;
const APPENDIX_RE = /^ +APPENDIX$/;
const LABEL_RE = /^( +)\(([a-z]+)\) +(.*)$/;
const RULE_RE = /^( *)\+-+\+$/;
const BOX_RE = /^ *\| (.*) \|$/;
const ROMAN_RE = /^(?:i|ii|iii|iv|v|vi|vii|viii|ix|x)$/;
const SMALL_WORDS = new Set(['a', 'an', 'and', 'of', 'with', 'in', 'to', 'the', 'for', 'on', 'or', 'by']);

// "Correcting Inaccuracies." at the start of a clause is its title.
function splitTitle(first) {
  const m = first.match(/^(.+?\.)(?: |$)/);
  if (!m || m[1].length > 60) return null;
  const words = m[1].slice(0, -1).split(/\s+/);
  const ok = words.every(
    (w, i) => /^[A-Z]/.test(w.replace(/^[("]/, '')) || (i > 0 && SMALL_WORDS.has(w.replace(/,$/, '')))
  );
  return ok ? m[1] : null;
}

function linkRefs(html, ids) {
  const ref = (n, letters) => {
    const id = ['section', n, ...(letters.match(/[a-z]+/g) || [])].join('-');
    return ids.has(id) ? `<a class="xref" href="#${id}">${n}${letters}</a>` : `${n}${letters}`;
  };
  return html
    .replace(
      /\b(Sections?)([ \n]+)(\d+(?:\([a-z]+\))*(?:(?:,[ \n]+|,?[ \n]+(?:and|or|through)[ \n]+)\d+(?:\([a-z]+\))*)*)/g,
      (_, word, gap, list) => word + gap + list.replace(/(\d+)((?:\([a-z]+\))*)/g, (__, n, l) => ref(n, l))
    )
    .replace(/\bAppendix([ \n]+)\(([a-h])\)/g, (all, gap, x) =>
      ids.has(`appendix-${x}`) ? `<a class="xref" href="#appendix-${x}">Appendix${gap}(${x})</a>` : all
    );
}

function paragraphs(lines) {
  const out = [];
  let cur = null;
  for (const line of lines) {
    if (line.trim() === '') {
      cur = null;
      continue;
    }
    if (!cur) out.push((cur = []));
    cur.push(line);
  }
  return out;
}

function renderLicense(text) {
  const lines = text.split('\n');
  const [title, version] = [lines[0].trim(), lines[1].trim()];
  const blocks = paragraphs(lines.slice(2));

  // First pass: every anchor, so that only real targets are linked.
  const ids = new Set();
  let base = null;
  for (const line of lines) {
    const sec = line.match(SECTION_RE);
    const lab = line.match(LABEL_RE);
    if (sec) ids.add((base = `section-${sec[1]}`));
    else if (APPENDIX_RE.test(line)) ids.add((base = 'appendix'));
    else if (lab && base && lab[1].length === 6) ids.add(`${base}-${lab[2]}`);
  }

  const text2 = (ls, ids) =>
    linkRefs(escapeHtml(ls.map(l => l.trim()).join('\n')), ids)
      .split('\n')
      .join(BR);
  const anchor = (id, label) => `<a class="anchor" href="#${id}" aria-label="Link to ${label}">#</a>`;

  const out = [];
  let section = null; // id of the open section
  let item = null; // id of the open item
  let roman = false;
  let sectionStart = -1; // index in out of the open section's first element
  const closeRoman = () => {
    if (roman) out[out.length - 1] += '</div>';
    roman = false;
  };
  const closeItem = () => {
    closeRoman();
    if (item) out[out.length - 1] += '</div>';
    item = null;
  };
  const closeSection = () => {
    closeItem();
    if (section)
      out[out.length - 1] +=
        sectionStart === out.length - 1 && section.endsWith('runin') ? '\n</section>' : '</section>';
    section = null;
  };

  for (const block of blocks) {
    const first = block[0];
    const sec = first.match(SECTION_RE);
    const lab = first.match(LABEL_RE);

    if (/^ +TERMS AND CONDITIONS/.test(first)) {
      out.push(`<p class="terms-head">${escapeHtml(first.trim())}</p>\n`);
    } else if (/^ +END OF TERMS AND CONDITIONS$/.test(first)) {
      closeSection();
      out.push(`\n    <p class="terms-head end">${escapeHtml(first.trim())}</p>`);
    } else if (APPENDIX_RE.test(first)) {
      closeSection();
      out.push(
        `\n<section id="appendix" class="clause appendix"><h2>${anchor('appendix', 'appendix')}APPENDIX</h2>` +
          (block[1] ? `<p class="subtitle">${escapeHtml(block[1].trim())}</p>` : '')
      );
      section = 'appendix';
      sectionStart = out.length - 1;
    } else if (sec) {
      closeSection();
      const id = `section-${sec[1]}`;
      const n = `<span class="n">${sec[1]}.</span>`;
      if (block.length === 1 && /\.$/.test(sec[2])) {
        out.push(
          `<section id="${id}" class="clause"><h2>${anchor(id, `section ${sec[1]}`)}${n} ${escapeHtml(sec[2])}</h2>`
        );
        section = id;
        sectionStart = out.length - 1;
      } else {
        const t = sec[2].match(/^(.+?\.) (.*)$/);
        const rest = text2([t[2], ...block.slice(1)], ids);
        out.push(
          `<section id="${id}" class="clause"><p class="runin-p">${anchor(id, `section ${sec[1]}`)}` +
            `<span class="runin" role="heading" aria-level="2">${n} ${escapeHtml(t[1])}</span> ${rest}</p>`
        );
        section = `${id} runin`;
        sectionStart = out.length - 1;
      }
    } else if (RULE_RE.test(first)) {
      const rows = preLines(block.slice(1, -1).map(l => l.match(BOX_RE)[1].trimEnd()));
      out.push(
        `<figure class="notice"><button type="button" class="copy" aria-label="Copy notice">Copy</button><pre>${rows}</pre></figure>`
      );
    } else if (lab && lab[1].length === 6) {
      closeItem();
      const sid = section.split(' ')[0];
      item = `${sid}-${lab[2]}`;
      const t = splitTitle(lab[3]);
      const head = t ? `<strong class="item-title">${escapeHtml(t)}</strong> ` : '';
      const body = text2([t ? lab[3].slice(t.length).trimStart() : lab[3], ...block.slice(1)], ids);
      out.push(`<div class="item" id="${item}"><p><span class="label">(${lab[2]})</span> ${head}${body}</p>`);
    } else if (lab && ROMAN_RE.test(lab[2]) && item) {
      closeRoman();
      out.push(
        `<div class="roman" id="${item}-${lab[2]}"><p><span class="label">(${lab[2]})</span> ${text2([lab[3], ...block.slice(1)], ids)}</p>`
      );
      roman = true;
    } else if (section === 'section-1' && /^ +"/.test(first)) {
      closeItem();
      const body = text2(block, ids);
      out.push(`<p class="def">${body.replace(/^("[^"]+")/, '<dfn>$1</dfn>')}</p>`);
    } else {
      const indent = first.match(/^ */)[0].length;
      if (indent <= 6) closeItem();
      else closeRoman();
      out.push(`<p>${text2(block, ids)}</p>`);
    }
  }
  closeSection();
  return {
    head: `<h1>${escapeHtml(title.replace(/,? Version.*$/, ''))}</h1>\n    <p class="version">${escapeHtml(version)}</p>`,
    main: out.join('\n')
  };
}

/* ---------- Page ---------- */

const STYLE = `
  :root {
    --paper: #fbfaf7;
    --ink: #1d1c1a;
    --muted: #6b6760;
    --rule: #e4e0d8;
    --accent: #1f4e79;
    --accent-soft: #e8eef5;
    --box: #f3f1ec;
    /* MFB Oldstyle, the font of every Linkumori page (ui/css/linkumori-fonts.css). */
    --serif: "MFB Oldstyle", serif;
    --sans: "MFB Oldstyle", serif;
    --mono: "MFB Oldstyle", serif;
  }
  /* Theme: theme_bootstrap.js sets data-theme to "light" or "dark" from the
     extension's setting; before it runs, the system colour scheme decides. */
  :root { color-scheme: light; --logo-bg: #1f4e79; --logo-accent: #fbfaf7; }
  :root[data-theme="dark"] {
    --paper: #161616;
    --ink: #e8e5df;
    --muted: #9d988f;
    --rule: #2e2d2a;
    --accent: #8fb8e0;
    --accent-soft: #1f2a36;
    --box: #1f1f1e;
    color-scheme: dark; --logo-bg: #ffffff; --logo-accent: #2e2d2a;
  }
  /* A custom theme from the settings: theme_bootstrap.js sets its colours
     (--lg-*) on <html> and marks it with data-custom-theme. */
  :root[data-custom-theme] {
    --paper: var(--lg-page);
    --ink: var(--lg-text);
    --muted: var(--lg-text-3);
    --rule: var(--lg-line);
    --accent: var(--lg-accent);
    --accent-soft: var(--lg-accent-soft);
    --box: var(--lg-raised);
    --logo-bg: var(--lg-logo-bg);
    --logo-accent: var(--lg-logo-accent);
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme]) {
      --paper: #161616;
      --ink: #e8e5df;
      --muted: #9d988f;
      --rule: #2e2d2a;
      --accent: #8fb8e0;
      --accent-soft: #1f2a36;
      --box: #1f1f1e;
      color-scheme: dark; --logo-bg: #ffffff; --logo-accent: #2e2d2a;
    }
  }
  * { box-sizing: border-box; }
  button { font-family: inherit; }
  html { scroll-behavior: smooth; scroll-padding-top: 1.5rem; }
  body {
    margin: 0;
    background: var(--paper);
    color: var(--ink);
    font: 17px/1.65 var(--serif);
    -webkit-text-size-adjust: 100%;
  }
  a { color: var(--accent); }
  .layout {
    margin: 0 auto;
    padding: 3rem 1.5rem 5rem;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 2.5rem;
    max-width: 860px;
  }
  header.doc-head { grid-column: 1 / -1; border-bottom: 1px solid var(--rule); padding-bottom: 2rem; text-align: center; }
  .eyebrow {
    font: 400 0.75rem/1 var(--sans);
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--muted);
    margin: 0 0 0.9rem;
  }
  h1 { font-size: clamp(2rem, 5vw, 2.9rem); line-height: 1.1; margin: 0 0 0.6rem; font-weight: 400; letter-spacing: -0.01em; }
  .version { margin: 0; color: var(--muted); font-size: 1.05rem; }
  .meta { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1.25rem; font: 0.8rem/1 var(--sans); }
  .meta span { border: 1px solid var(--rule); border-radius: 999px; padding: 0.4rem 0.75rem; color: var(--muted); }
  .meta code { font-family: var(--mono); color: var(--ink); }

  .app-header {
    position: sticky; top: 0; z-index: 10;
    display: flex; align-items: center; justify-content: space-between; gap: 16px;
    padding: 0.6rem 1.5rem; background: var(--paper); border-bottom: 1px solid var(--rule);
    font-family: var(--sans);
  }
  .app-header .brand { display: flex; align-items: center; gap: 10px; min-width: 0; color: inherit; text-decoration: none; }
  .app-header .logo { width: 34px; height: 34px; flex-shrink: 0; }
  .app-header .brand-text { display: flex; flex-direction: column; min-width: 0; }
  .app-header .brand-name { font-size: 1.05rem; font-weight: 400; line-height: 1.2; }
  .app-header .brand-version { font-size: 0.75rem; color: var(--muted); line-height: 1.3; }
  .app-header .brand-version:empty { display: none; }
  .theme-toggle-btn {
    display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px;
    padding: 0; border: 0; border-radius: 6px; background: transparent; color: var(--muted); cursor: pointer;
  }
  .theme-toggle-btn:hover { background: var(--box); color: var(--ink); }
  .theme-toggle-btn:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
  .theme-toggle-btn svg { width: 20px; height: 20px; }
  .theme-toggle-btn .moon-icon, :root[data-theme="light"] .theme-toggle-btn .sun-icon { display: none; }
  :root[data-theme="light"] .theme-toggle-btn .moon-icon { display: block; }
  :root:not([data-theme]) .theme-toggle-btn { display: none; }
  html { scroll-padding-top: 4.5rem; }

  main { max-width: 74ch; }
  .terms-head {
    font: inherit;
    color: var(--ink);
    margin: 0 0 2rem;
  }
  section.clause { padding: 0.25rem 0 1.25rem; border-bottom: 1px solid var(--rule); margin-bottom: 1.75rem; }
  section.clause:last-of-type { border-bottom: 0; }
  h2 { position: relative; font-size: 1.3rem; line-height: 1.3; margin: 0 0 0.9rem; font-weight: 400; }
  h2 .n { color: var(--accent); margin-right: 0.35rem; font-variant-numeric: tabular-nums; }
  .anchor {
    position: absolute; left: -1.3em; opacity: 0; text-decoration: none; color: var(--muted);
    font-weight: 400; transition: opacity .15s;
  }
  h2:hover .anchor, .runin-p:hover .anchor, .anchor:focus { opacity: 1; }
  .runin-p { position: relative; }
  .runin { font-weight: 400; font-size: 1.12em; }
  .runin .n { color: var(--accent); margin-right: 0.2rem; font-variant-numeric: tabular-nums; }
  p { margin: 0 0 0.9rem; hyphens: manual; overflow-wrap: break-word; }
  p.def { padding-left: 1rem; border-left: 2px solid var(--rule); }
  dfn { font-style: normal; font-weight: 400; }
  .item, .roman { margin: 0 0 0.4rem; padding-left: 2.1rem; position: relative; }
  .item > p:first-child .label, .roman > p:first-child .label {
    position: absolute; left: 0; width: 1.9rem; color: var(--muted); font-variant-numeric: tabular-nums;
  }
  .roman { padding-left: 2.3rem; }
  .roman > p:first-child .label { width: 2.1rem; font-style: normal; }
  .item-title { font-weight: 400; }
  a.xref { text-decoration: none; border-bottom: 1px dotted currentColor; }
  a.xref:hover { border-bottom-style: solid; }
  :target { animation: flash 1.6s ease-out; }
  @keyframes flash { from { background: var(--accent-soft); } to { background: transparent; } }
  .subtitle { color: var(--muted); font-style: normal; margin-top: -0.4rem; }

  figure.notice { position: relative; margin: 0.4rem 0 1.25rem; }
  figure.notice pre {
    margin: 0; padding: 1rem 1.1rem; background: var(--box); border: 1px solid var(--rule);
    border-radius: 8px; font: 0.82rem/1.55 var(--mono); overflow-x: auto; white-space: pre;
  }
  figure.notice:has(button.copy) pre {
    padding-right: 4.5rem;
  }
  pre .row { display: flex; min-height: 1.55em; }
  pre .col { flex: none; white-space: pre; }
  pre .rest { flex: 1 1 auto; min-width: 0; }
  pre .gap { display: none; }
  button.copy {
    position: absolute; top: 0.5rem; right: 0.5rem; font: 400 0.72rem/1 var(--sans);
    padding: 0.4rem 0.6rem; border-radius: 6px; border: 1px solid var(--rule);
    background: var(--paper); color: var(--muted); cursor: pointer; opacity: 0; transition: opacity .15s;
  }
  figure.notice:hover button.copy, button.copy:focus-visible { opacity: 1; }
  button.copy.done { color: var(--accent); border-color: var(--accent); }
  .terms-head.end { margin: 2.5rem 0 0; }

  @media (max-width: 860px) {
    .layout { gap: 1.5rem; padding-top: 2rem; }
    .anchor { display: none; }
    button.copy { opacity: 1; }
    figure.notice pre { white-space: pre-wrap; padding: 0.9rem; font-size: 0.78rem; }
    figure.notice:has(button.copy) pre { padding: 2.6rem 0.9rem 0.9rem; }
    figure.notice { margin-left: -0.4rem; }
    body { font-size: 16.5px; }
    br.l { display: none; }
    .item, .roman { padding-left: 1.9rem; }
  }
  @media print {
    body { background: #fff; color: #000; font-size: 11pt; }
    .layout { display: block; padding: 0; max-width: none; }
    .anchor, button.copy, .app-header { display: none !important; }
    a { color: inherit; }
    a.xref { border: 0; }
    section.clause { break-inside: auto; border: 0; }
    h2 { break-after: avoid; }
    figure.notice { break-inside: avoid; }
    figure.notice pre { white-space: pre-wrap; background: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    html { scroll-behavior: auto; }
    :target { animation: none; }
  }
`;

// The Linkumori header of the extension's pages: logo, name, version and
// the light/dark toggle.
const LOGO = `<svg class="logo" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
      <circle cx="50" cy="50" r="45" fill="var(--logo-bg)"/>
      <path d="M35 50 Q35 35, 50 35 L65 35 Q80 35, 80 50 Q80 65, 65 65 L60 65" fill="none" stroke="var(--logo-accent)" stroke-width="8" stroke-linecap="round"/>
      <path d="M65 50 Q65 65, 50 65 L35 65 Q20 65, 20 50 Q20 35, 35 35 L40 35" fill="none" stroke="var(--logo-accent)" stroke-width="8" stroke-linecap="round"/>
      <polygon points="75,20 78,28 86,31 78,34 75,42 72,34 64,31 72,28" fill="var(--logo-accent)"/>
    </svg>`;
const ICON = () =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"`;
const SUN =
  ICON() +
  ` class="sun-icon"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2"/><path d="M12 19.5v2"/><path d="M2.5 12h2"/><path d="M19.5 12h2"/><path d="M5.3 5.3l1.4 1.4"/><path d="M17.3 17.3l1.4 1.4"/><path d="M5.3 18.7l1.4-1.4"/><path d="M17.3 6.7l1.4-1.4"/></svg>`;
const MOON = ICON() + ` class="moon-icon"><path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.25 6.25 0 0 0 10 10z"/></svg>`;
const HEADER = `<header class="app-header">
  <div class="brand">
    ${LOGO}
    <div class="brand-text"><span class="brand-name">Linkumori</span><span class="brand-version" id="version"></span></div>
  </div>
  <button type="button" class="theme-toggle-btn" id="theme-toggle" aria-label="Toggle theme" title="Toggle theme">
    ${SUN}
    ${MOON}
  </button>
</header>`;

export function buildHtml({ source, title, description, render }) {
  const text = fs.readFileSync(path.join(root, source), 'utf8').replace(/\r\n/g, '\n').replace(/\n+$/, '');
  const { head, main } = render(text);
  // Scripts are relative to the page, which sits next to its text file.
  const up = path.posix.relative(path.posix.dirname(source), '.');
  const asset = file => `${up ? `${up}/` : ''}${file}`;
  const src = file => asset(`src/pages/${file}`);
  return `<!DOCTYPE html>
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
<meta name="description" content="${escapeHtml(description)}">
<style>${STYLE}</style>
<link rel="stylesheet" href="${asset('ui/css/linkumori-fonts.css')}">
<script src="${asset('src/pages/theme_bootstrap.js')}"></script>
</head>
<body>
${HEADER}
<div class="layout">
  <header class="doc-head">
    ${head}
  </header>


  <main>

${main}
  </main>
</div>
<script src="${src('theme_favicon.js')}"></script>
<script src="${src('linkumori_document_page.js')}"></script>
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
