/*
 * Linkumori — src/pages/linkumori_ui_icons.js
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
 * Shared SVG registry for every page icon: theme toggle, popup tools,
 * settings, custom rules, audit, log, report, rules editor, logger, and
 * accessibility controls.
 *
 * All artwork in this file is first-party and original to Linkumori, drawn
 * by Subham Mahesh. No third-party icon set (Google Material, Feather or
 * otherwise) is used, so no third-party attribution applies.
 *
 * Drawing grid: 24x24 (the cursor shape uses 38x38). The registry owns each
 * icon's viewBox; callers set size, class, colour, and accessibility
 * attributes only.
 *
 * Line icons are drawn with a 2-unit round stroke in currentColor. Icons with
 * a fixed colour set it through the root `color` attribute, which callers can
 * override.
 */
(function () {
  'use strict';

  // Wraps line-art geometry in the shared stroke style.
  const line = geometry =>
    '<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    geometry +
    '</g>';

  // A short zero-length segment drawn with a round cap renders as a dot.
  const dot = (x, y) => `<path d="M${x} ${y}h.01"/>`;

  const CLOSE = line('<path d="M7 7l10 10"/><path d="M17 7 7 17"/>');
  const SAVE = line(
    '<path d="M5 4h11l4 4v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z"/>' +
      '<path d="M8 4v4h7"/>' +
      '<path d="M8 20v-6h8v6"/>'
  );
  // Pencil with a seam near the tip.
  const PENCIL = line(
    '<path d="M4 20l1-4.5L15.5 5a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3L8.5 19z"/><path d="M13.5 7l3.5 3.5"/>'
  );
  const TRASH = line(
    '<path d="M4 7h16"/>' +
      '<path d="M9.5 7V4.5h5V7"/>' +
      '<path d="M6.5 7l1 12.5h9l1-12.5"/>' +
      '<path d="M10.5 11v5"/>' +
      '<path d="M13.5 11v5"/>'
  );

  const ICON_CONTENT = Object.freeze({
    // Circled question mark.
    help: line(
      '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.4 2.3 1.6 1.6 0 0 0-.9 1.5v.4"/>' +
        dot(12, 16.75)
    ),
    plus: line('<path d="M12 5v14"/><path d="M5 12h14"/>'),
    'close-rules': CLOSE,
    'close-audit': CLOSE,
    'save-rules': SAVE,
    'settings-save': SAVE,
    edit: PENCIL,
    'delete-rules': TRASH,
    'delete-log': TRASH,
    // Page with an arrow leaving to the right.
    export: line(
      '<path d="M15 9.5V8l-4.5-4.5H5.5a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1H14a1 1 0 0 0 1-1v-1"/>' +
        '<path d="M10.5 3.5V8H15"/>' +
        '<path d="M10 14h10.5"/>' +
        '<path d="M17.5 11l3 3-3 3"/>'
    ),
    // Arrow rising out of an open tray.
    upload: line(
      '<path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/><path d="M12 15.5V4"/><path d="M7.5 8.5 12 4l4.5 4.5"/>'
    ),
    // Arrow dropping into an open tray.
    download: line(
      '<path d="M4 15v3.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V15"/><path d="M12 4v11.5"/><path d="M7.5 11 12 15.5 16.5 11"/>'
    ),
    // Counter-clockwise loop arrow.
    reset: line('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4 9.5"/><path d="M4 4.5v5h5"/>'),
    // Page with a folded corner and text lines.
    description: line(
      '<path d="M6 3h8l5 5v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/>' +
        '<path d="M14 3v5h5"/>' +
        '<path d="M8.5 12.5h7"/>' +
        '<path d="M8.5 16.5h5"/>'
    ),
    // Opposed chevrons.
    'unfold-more': line('<path d="M8 9.5 12 5.5l4 4"/><path d="M8 14.5l4 4 4-4"/>'),
    // Two offset sheets.
    copy: line(
      '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'
    ),
    // Two offset sheets with a plus on the front one.
    duplicate: line(
      '<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2"/>' +
        '<path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>' +
        '<path d="M14.25 11.75v5"/><path d="M11.75 14.25h5"/>'
    ),
    // Solid downward wedge with softened corners.
    'arrow-drop':
      '<path d="M7.5 10h9l-4.5 5z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/>',
    'check-success': line('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    // Rounded triangle with an exclamation mark.
    'warning-triangle': line(
      '<path d="M10.3 4.5a2 2 0 0 1 3.4 0l7.4 12.75a2 2 0 0 1-1.7 3H4.6a2 2 0 0 1-1.7-3z"/><path d="M12 9.5v4"/>' +
        dot(12, 16.75)
    ),

    // Theme toggle: disc with eight short rays.
    'theme-sun': line(
      '<circle cx="12" cy="12" r="4"/>' +
        '<path d="M12 2.5v2"/><path d="M12 19.5v2"/><path d="M2.5 12h2"/><path d="M19.5 12h2"/>' +
        '<path d="M5.3 5.3l1.4 1.4"/><path d="M17.3 17.3l1.4 1.4"/><path d="M5.3 18.7l1.4-1.4"/><path d="M17.3 6.7l1.4-1.4"/>'
    ),
    // Theme toggle: crescent.
    'theme-moon': line('<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.25 6.25 0 0 0 10 10z"/>'),
    // Popup theme picker: brush handle over a bristle tuft.
    paintbrush: line(
      '<path d="M19.4 3.6a1.6 1.6 0 0 1 0 2.3L13 12.3l-2.3-2.3 6.4-6.4a1.6 1.6 0 0 1 2.3 0z"/>' +
        '<path d="M10.2 11.3c-2 0-3.6 1.6-3.6 3.6 0 1.6-1.1 2.7-2.6 3.1 3.4 1.8 8.6.9 8.6-3.6 0-1.3-.9-2.6-2.4-3.1z"/>'
    ),
    // Popup bug report: rounded body, head, and three pairs of legs.
    bug: line(
      '<rect x="8" y="8" width="8" height="12" rx="4"/>' +
        '<path d="M9.5 8a2.5 2.5 0 0 1 5 0"/>' +
        '<path d="M12 12v8"/>' +
        '<path d="M8 13H4.5"/><path d="M16 13h3.5"/>' +
        '<path d="M8.2 9.8 5.5 8"/><path d="M15.8 9.8 18.5 8"/>' +
        '<path d="M8.4 17.2 5.5 19"/><path d="M15.6 17.2l2.9 1.8"/>' +
        '<path d="M10 5 8.5 3.5"/><path d="M14 5l1.5-1.5"/>'
    ),

    // Log toolbar: three right-aligned bars (filled by the log page's CSS).
    sort: '<path d="M3 5h18v2H3V5zm4 6h14v2H7v-2zm4 6h10v2H11v-2z"/>',
    // Report checkbox tick (stroked by the report page's CSS).
    check: '<path d="M4.5 12.5l5 5L19.5 7"/>',
    // Rules editor search field (the caller sets the stroke style).
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',

    // Logger, rules editor, and accessibility controls (styled by callers' CSS).
    'logger-record': '<circle cx="12" cy="12" r="6"/>',
    'logger-stop': '<path d="M7 7h10v10H7z"/>',
    'rules-editor-edit': PENCIL,
    'a11y-accessibility':
      '<circle cx="12" cy="4.25" r="2.25"/><path d="M4 8.25h16"/><path d="M12 6.75v6.25"/><path d="M8.25 20l3.75-7 3.75 7"/>',
    // Circle with a solid right half.
    'a11y-contrast': '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
    'a11y-link':
      '<path d="M9.5 14.5 14.5 9.5"/><path d="M8.5 9h-1a4 4 0 0 0 0 8h4a4 4 0 0 0 3.75-2.62"/><path d="M15.5 15h1a4 4 0 0 0 0-8h-4a4 4 0 0 0-3.75 2.62"/>',
    // Rounded square split on the diagonal, lower half solid; the diagonal
    // meets the rounded corners at 45 degrees so the fill stays inside them.
    'a11y-invert':
      '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M19.12 4.88A3 3 0 0 1 20 7v10a3 3 0 0 1-3 3H7a3 3 0 0 1-2.12-.88z" fill="currentColor"/>',
    'a11y-saturation':
      '<path d="M12 3c4 4.5 6 7.75 6 10.25A6 6 0 0 1 6 13.25C6 10.75 8 7.5 12 3z"/><path d="M12 3v16"/>',
    'a11y-color-filter':
      '<circle cx="8.5" cy="9" r="3.5"/><circle cx="15.5" cy="9" r="3.5"/><circle cx="12" cy="15" r="3.5"/>',
    'a11y-text-align': '<path d="M5 6h14"/><path d="M5 10h10"/><path d="M5 14h14"/><path d="M5 18h10"/>',
    'a11y-text-spacing':
      '<path d="M7 5h10"/><path d="M12 5v12"/><path d="M9 17h6"/><path d="M4 19h16"/><path d="M6 17 4 19l2 2"/><path d="M18 17l2 2-2 2"/>',
    'a11y-line-height':
      '<path d="M8 5h8"/><path d="M8 12h8"/><path d="M8 19h8"/><path d="M4 6v12"/><path d="m2.5 8 1.5-2 1.5 2"/><path d="m2.5 16 1.5 2 1.5-2"/>',
    'a11y-hide-images':
      '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="m4 4 16 16"/><path d="m7 16 3-3 2 2 1.25-1.25"/><circle cx="16" cy="9" r="1.5"/>',
    'a11y-cursor':
      '<path d="m5 3 6 17 2.25-6.25L19.5 11 5 3z"/><path d="M15 3v3"/><path d="M18.5 4.5 16.4 6.6"/><path d="M20 8h-3"/>',
    'a11y-pause': '<circle cx="12" cy="12" r="8"/><path d="M10 8v8"/><path d="M14 8v8"/>',
    'a11y-dyslexia': '<path d="M6 4h6a6 6 0 0 1 0 12H6z"/><path d="M6 16v4"/><path d="M5 20h9"/>',
    'a11y-reset':
      '<path d="M4 5v5h5"/><path d="M20 19v-5h-5"/><path d="M6.25 10A7 7 0 0 1 18 6.25"/><path d="M17.75 14A7 7 0 0 1 6 17.75"/>',
    'a11y-close': '<path d="M6 6l12 12"/><path d="M18 6 6 18"/>',
    'a11y-cursor-shape': '<path d="M6 3v28l8.4-7.1 4.6 10.3 5.3-2.4-4.7-10.1 11.1-.8L6 3z"/>'
  });

  const VIEW_BOXES = Object.freeze({ 'a11y-cursor-shape': '0 0 38 38' });
  const DEFAULT_VIEW_BOX = '0 0 24 24';

  // Default size and colour for icons placed without CSS sizing.
  const ICON_ATTRIBUTES = Object.freeze({
    'theme-sun': { width: '24px', height: '24px', color: '#334155' },
    'theme-moon': { width: '24px', height: '24px', color: '#ffffff' },
    paintbrush: { width: '24px', height: '24px', color: '#e3e3e3' },
    bug: { width: '24px', height: '24px', color: '#ffffff' },
    'warning-triangle': { width: '24px', height: '24px', color: '#e3e3e3' }
  });

  const svgNamespace = 'http://www.w3.org/2000/svg';

  function createSvgElement(name, attributes = {}) {
    const content = ICON_CONTENT[name];
    if (!content) {
      console.warn(`[LinkumoriUiIcons] Unknown icon "${name}".`);
      return null;
    }

    const svg = document.createElementNS(svgNamespace, 'svg');
    Object.entries({ ...ICON_ATTRIBUTES[name], ...attributes }).forEach(([attribute, value]) => {
      if (attribute !== 'xmlns' && attribute !== 'viewBox') svg.setAttribute(attribute, String(value));
    });
    svg.setAttribute('viewBox', VIEW_BOXES[name] || DEFAULT_VIEW_BOX);
    // Parsed as SVG, so the paths are created in the SVG namespace.
    const parsed = new DOMParser().parseFromString(`<svg xmlns="${svgNamespace}">${content}</svg>`, 'image/svg+xml');
    svg.replaceChildren(...Array.from(parsed.documentElement.childNodes, node => document.importNode(node, true)));
    return svg;
  }

  function render(name, attributes = {}) {
    return createSvgElement(name, attributes)?.outerHTML || '';
  }

  function hydrate(root = document) {
    const placeholders = [];
    if (root.matches?.('[data-linkumori-icon]')) placeholders.push(root);
    placeholders.push(...root.querySelectorAll('[data-linkumori-icon]'));

    placeholders.forEach(placeholder => {
      const name = placeholder.dataset.linkumoriIcon;
      let attributes = {};
      try {
        attributes = JSON.parse(placeholder.dataset.linkumoriIconAttrs || '{}');
      } catch (error) {
        console.warn(`[LinkumoriUiIcons] Ignoring invalid attributes for "${name}":`, error);
      }
      const svg = createSvgElement(name, attributes);
      if (svg) placeholder.replaceWith(svg);
    });
  }

  globalThis.LinkumoriUiIcons = Object.freeze({ render, hydrate });
  hydrate();
})();
