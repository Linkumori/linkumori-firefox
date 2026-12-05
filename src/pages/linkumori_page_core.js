/*
 * Linkumori — src/pages/linkumori_page_core.js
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
 * Shared extension-page core: accessibility controls and manifest version labels.
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2026-08-09   Subham Mahesh   Added shared accessibility tools.
 * 2026-08-09   Subham Mahesh   Added full widget feature controls.
 * 2026-12-01   Subham Mahesh   Consolidated extension-page core behavior.
 * ============================================================
 */
(function () {
  'use strict';

  const { translate, escapeHtml } = globalThis.LinkumoriPageUtils;

  const STORAGE_KEY = 'linkumori_accessibility_tools_v1';
  const FONT_LEVELS = [-2, -1, 0, 1, 2, 3];
  const CONTRAST_LEVELS = ['medium', 'high', 'ultra'];
  const TEXT_SPACING_LEVELS = ['light', 'medium', 'heavy'];
  const LINE_HEIGHT_LEVELS = ['2em', '3em', '4em'];
  const FONT_FAMILIES = ['arial', 'times', 'verdana'];
  const COLOR_FILTERS = ['protanopia', 'deuteranopia', 'tritanopia', 'grayscale'];
  const TEXT_ALIGNMENTS = ['left', 'center', 'right'];
  const SATURATION_LEVELS = ['low', 'high', 'none'];

  const DEFAULT_STATE = Object.freeze({
    contrast: 'normal',
    highlightLinks: false,
    invert: false,
    saturation: 'default',
    fontLevel: 0,
    textSpacing: 'default',
    lineHeight: 'default',
    hideImages: false,
    bigCursor: false,
    pauseAnimations: false,
    dyslexiaFont: false,
    fontFamily: 'default',
    colorFilter: 'default',
    textAlign: 'default'
  });

  const VALUE_LABELS = Object.freeze({
    contrast: {
      normal: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      medium: { key: 'linkumori_accessibility_tools_value_medium', fallback: 'Medium' },
      high: { key: 'linkumori_accessibility_tools_value_high', fallback: 'High' },
      ultra: { key: 'linkumori_accessibility_tools_value_ultra', fallback: 'Ultra' }
    },
    saturation: {
      default: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      low: { key: 'linkumori_accessibility_tools_value_low', fallback: 'Low' },
      high: { key: 'linkumori_accessibility_tools_value_high', fallback: 'High' },
      none: { key: 'linkumori_accessibility_tools_value_none', fallback: 'None' }
    },
    textSpacing: {
      default: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      light: { key: 'linkumori_accessibility_tools_value_light', fallback: 'Light' },
      medium: { key: 'linkumori_accessibility_tools_value_medium', fallback: 'Medium' },
      heavy: { key: 'linkumori_accessibility_tools_value_heavy', fallback: 'Heavy' }
    },
    lineHeight: {
      default: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      '2em': { key: 'linkumori_accessibility_tools_value_2x', fallback: '2x' },
      '3em': { key: 'linkumori_accessibility_tools_value_3x', fallback: '3x' },
      '4em': { key: 'linkumori_accessibility_tools_value_4x', fallback: '4x' }
    },
    fontFamily: {
      default: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      arial: { key: 'linkumori_accessibility_tools_value_arial', fallback: 'Arial' },
      times: { key: 'linkumori_accessibility_tools_value_times', fallback: 'Times' },
      verdana: { key: 'linkumori_accessibility_tools_value_verdana', fallback: 'Verdana' }
    },
    colorFilter: {
      default: { key: 'linkumori_accessibility_tools_value_no_filter', fallback: 'No Filter' },
      protanopia: { key: 'linkumori_accessibility_tools_value_protanopia', fallback: 'Protanopia' },
      deuteranopia: { key: 'linkumori_accessibility_tools_value_deuteranopia', fallback: 'Deuteranopia' },
      tritanopia: { key: 'linkumori_accessibility_tools_value_tritanopia', fallback: 'Tritanopia' },
      grayscale: { key: 'linkumori_accessibility_tools_value_grayscale', fallback: 'Grayscale' }
    },
    textAlign: {
      default: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      left: { key: 'linkumori_accessibility_tools_value_left', fallback: 'Left' },
      center: { key: 'linkumori_accessibility_tools_value_center', fallback: 'Center' },
      right: { key: 'linkumori_accessibility_tools_value_right', fallback: 'Right' }
    },
    fontLevel: {
      '-2': { key: 'linkumori_accessibility_tools_value_extra_small', fallback: 'Extra Small' },
      '-1': { key: 'linkumori_accessibility_tools_value_small', fallback: 'Small' },
      0: { key: 'linkumori_accessibility_tools_value_default', fallback: 'Default' },
      1: { key: 'linkumori_accessibility_tools_value_large', fallback: 'Large' },
      2: { key: 'linkumori_accessibility_tools_value_extra_large', fallback: 'Extra Large' },
      3: { key: 'linkumori_accessibility_tools_value_largest', fallback: 'Largest' }
    }
  });

  const a11yIcon = name =>
    globalThis.LinkumoriUiIcons.render(`a11y-${name}`, {
      class: 'linkumori-a11y-icon',
      'aria-hidden': 'true',
      focusable: 'false'
    });
  const ICONS = Object.freeze({
    accessibility: a11yIcon('accessibility'),
    contrast: a11yIcon('contrast'),
    link: a11yIcon('link'),
    invert: a11yIcon('invert'),
    saturation: a11yIcon('saturation'),
    colorFilter: a11yIcon('color-filter'),
    textAlign: a11yIcon('text-align'),
    textSpacing: a11yIcon('text-spacing'),
    lineHeight: a11yIcon('line-height'),
    hideImages: a11yIcon('hide-images'),
    cursor: a11yIcon('cursor'),
    pause: a11yIcon('pause'),
    dyslexia: a11yIcon('dyslexia'),
    reset: a11yIcon('reset'),
    close: a11yIcon('close'),
    cursorShape: globalThis.LinkumoriUiIcons.render('a11y-cursor-shape', {
      'aria-hidden': 'true',
      focusable: 'false'
    })
  });

  const TOOL_GROUPS = Object.freeze([
    {
      titleKey: 'linkumori_accessibility_tools_group_vision',
      titleFallback: 'Vision',
      tools: [
        {
          action: 'contrast-cycle',
          labelKey: 'linkumori_accessibility_tools_high_contrast',
          labelFallback: 'High Contrast',
          icon: ICONS.contrast,
          steps: CONTRAST_LEVELS.length
        },
        {
          action: 'color-filter',
          labelKey: 'linkumori_accessibility_tools_color_filter',
          labelFallback: 'Color Filter',
          icon: ICONS.colorFilter,
          steps: COLOR_FILTERS.length
        },
        {
          action: 'saturation',
          labelKey: 'linkumori_accessibility_tools_saturation',
          labelFallback: 'Saturation',
          icon: ICONS.saturation,
          steps: SATURATION_LEVELS.length
        },
        {
          action: 'invert',
          labelKey: 'linkumori_accessibility_tools_invert',
          labelFallback: 'Invert',
          icon: ICONS.invert
        },
        {
          action: 'highlight-links',
          labelKey: 'linkumori_accessibility_tools_highlight_links',
          labelFallback: 'Highlight Links',
          icon: ICONS.link
        },
        {
          action: 'hide-images',
          labelKey: 'linkumori_accessibility_tools_hide_images',
          labelFallback: 'Hide Images',
          icon: ICONS.hideImages
        }
      ]
    },
    {
      titleKey: 'linkumori_accessibility_tools_group_reading',
      titleFallback: 'Reading',
      tools: [
        {
          action: 'font-increase',
          labelKey: 'linkumori_accessibility_tools_text_size_increase',
          labelFallback: 'Text Size Increase',
          textIcon: 'A+'
        },
        {
          action: 'font-decrease',
          labelKey: 'linkumori_accessibility_tools_text_size_decrease',
          labelFallback: 'Text Size Decrease',
          textIcon: 'A-'
        },
        {
          action: 'font-normal',
          labelKey: 'linkumori_accessibility_tools_default_text_size',
          labelFallback: 'Default Text Size',
          textIcon: 'A'
        },
        {
          action: 'font-selection',
          labelKey: 'linkumori_accessibility_tools_font_selection',
          labelFallback: 'Font Selection',
          textIcon: 'Ff',
          steps: FONT_FAMILIES.length
        },
        {
          action: 'dyslexia-font',
          labelKey: 'linkumori_accessibility_tools_dyslexia_friendly',
          labelFallback: 'Dyslexia Friendly',
          icon: ICONS.dyslexia
        },
        {
          action: 'text-spacing',
          labelKey: 'linkumori_accessibility_tools_text_spacing',
          labelFallback: 'Text Spacing',
          icon: ICONS.textSpacing,
          steps: TEXT_SPACING_LEVELS.length
        },
        {
          action: 'line-height',
          labelKey: 'linkumori_accessibility_tools_line_height',
          labelFallback: 'Line Height',
          icon: ICONS.lineHeight,
          steps: LINE_HEIGHT_LEVELS.length
        },
        {
          action: 'text-align',
          labelKey: 'linkumori_accessibility_tools_text_align',
          labelFallback: 'Text Align',
          icon: ICONS.textAlign,
          steps: TEXT_ALIGNMENTS.length
        }
      ]
    },
    {
      titleKey: 'linkumori_accessibility_tools_group_interaction',
      titleFallback: 'Interaction',
      tools: [
        {
          action: 'pause-animations',
          labelKey: 'linkumori_accessibility_tools_pause_animations',
          labelFallback: 'Pause Animations',
          icon: ICONS.pause
        },
        {
          action: 'big-cursor',
          labelKey: 'linkumori_accessibility_tools_bigger_cursor',
          labelFallback: 'Bigger Cursor',
          icon: ICONS.cursor
        }
      ]
    }
  ]);

  let state = { ...DEFAULT_STATE };
  let root;
  let modal;
  let trigger;
  let backdrop;
  let liveRegion;
  let bigCursor;
  let lastFocusedElement = null;
  let isModalOpen = false;
  let isTrackingCursor = false;
  let isListeningForExternalState = false;

  function ready(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
      return;
    }

    callback();
  }

  async function init() {
    if (!document.body || document.getElementById('linkumori-a11y-tools')) {
      return;
    }

    state = normalizeState(await loadState());
    await waitForI18n();
    createWidget();
    registerExternalStateListeners();
    applyState();
    updateControls();
  }

  async function waitForI18n() {
    const i18n = globalThis.LinkumoriI18n;

    if (!i18n || typeof i18n.ready !== 'function') {
      return;
    }

    try {
      await i18n.ready();
    } catch (error) {
      // Fall back to browser.i18n or bundled English strings.
    }
  }

  function getToolLabel(tool) {
    return translate(tool.labelKey, tool.labelFallback);
  }

  function getGroupTitle(group) {
    return translate(group.titleKey, group.titleFallback);
  }

  async function loadState() {
    const extensionState = await readExtensionStorage();
    if (extensionState) {
      return extensionState;
    }

    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (error) {
      return {};
    }
  }

  async function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {
      // Ignore storage failures; the active page still receives the setting.
    }

    await writeExtensionStorage(state);
  }

  async function readExtensionStorage() {
    const storageAreas = getExtensionStorageAreas();

    for (const storage of storageAreas) {
      try {
        const storedState = await storage.get(STORAGE_KEY);

        if (storedState) {
          return storedState;
        }
      } catch (error) {
        // Fall through to the next storage area.
      }
    }

    return null;
  }

  async function writeExtensionStorage(nextState) {
    const storageAreas = getExtensionStorageAreas();

    for (const storage of storageAreas) {
      try {
        await storage.set(STORAGE_KEY, nextState);
      } catch (error) {
        // localStorage already handled the non-extension fallback path.
      }
    }
  }

  function getExtensionStorageAreas() {
    const storageAreas = [];
    const extensionBrowser = globalThis.browser;
    const extensionChrome = globalThis.chrome;

    if (extensionBrowser && extensionBrowser.storage) {
      if (extensionBrowser.storage.local) {
        storageAreas.push(createPromiseStorageArea(extensionBrowser.storage.local));
      }

      return storageAreas;
    }

    if (extensionChrome && extensionChrome.storage) {
      if (extensionChrome.storage.local) {
        storageAreas.push(createCallbackStorageArea(extensionChrome.storage.local, extensionChrome));
      }
    }

    return storageAreas;
  }

  function createPromiseStorageArea(area) {
    return {
      get: async key => {
        const result = await area.get(key);
        return result ? result[key] : null;
      },
      set: async (key, value) => area.set({ [key]: value })
    };
  }

  function createCallbackStorageArea(area, extensionChrome) {
    return {
      get: key =>
        new Promise(resolve => {
          area.get(key, result => {
            if (extensionChrome.runtime && extensionChrome.runtime.lastError) {
              resolve(null);
              return;
            }

            resolve(result ? result[key] : null);
          });
        }),
      set: (key, value) =>
        new Promise((resolve, reject) => {
          area.set({ [key]: value }, () => {
            if (extensionChrome.runtime && extensionChrome.runtime.lastError) {
              reject(extensionChrome.runtime.lastError);
              return;
            }

            resolve();
          });
        })
    };
  }

  function registerExternalStateListeners() {
    if (isListeningForExternalState) {
      return;
    }

    isListeningForExternalState = true;
    registerExtensionStorageChangeListener();
    window.addEventListener('storage', handleLocalStorageChange);
  }

  function registerExtensionStorageChangeListener() {
    const extensionBrowser = globalThis.browser;
    const extensionChrome = globalThis.chrome;

    if (extensionBrowser && extensionBrowser.storage && extensionBrowser.storage.onChanged) {
      extensionBrowser.storage.onChanged.addListener(handleExtensionStorageChange);
      return;
    }

    if (extensionChrome && extensionChrome.storage && extensionChrome.storage.onChanged) {
      extensionChrome.storage.onChanged.addListener(handleExtensionStorageChange);
    }
  }

  function handleExtensionStorageChange(changes, areaName) {
    if (areaName !== 'local') {
      return;
    }

    const change = changes && changes[STORAGE_KEY];

    if (!change || !Object.prototype.hasOwnProperty.call(change, 'newValue')) {
      return;
    }

    applyExternalState(change.newValue || {});
  }

  function handleLocalStorageChange(event) {
    if (event.key !== STORAGE_KEY) {
      return;
    }

    try {
      applyExternalState(event.newValue ? JSON.parse(event.newValue) : {});
    } catch (error) {
      applyExternalState({});
    }
  }

  function applyExternalState(rawState) {
    const nextState = normalizeState(rawState);

    if (statesEqual(state, nextState)) {
      return;
    }

    state = nextState;
    applyState();
    updateControls();
  }

  function statesEqual(leftState, rightState) {
    return Object.keys(DEFAULT_STATE).every(key => leftState[key] === rightState[key]);
  }

  function normalizeState(rawState) {
    const nextState = { ...DEFAULT_STATE };

    if (!rawState || typeof rawState !== 'object') {
      return nextState;
    }

    nextState.contrast = normalizeOption(rawState.contrast, ['normal', ...CONTRAST_LEVELS], 'normal');
    nextState.highlightLinks = Boolean(rawState.highlightLinks);
    nextState.invert = Boolean(rawState.invert);
    nextState.saturation = normalizeLegacyOption(rawState.saturation, SATURATION_LEVELS, 'default', 'high');
    nextState.fontLevel = clampFontLevel(Number(rawState.fontLevel) || 0);
    nextState.textSpacing = normalizeLegacyOption(rawState.textSpacing, TEXT_SPACING_LEVELS, 'default', 'medium');
    nextState.lineHeight = normalizeLegacyOption(rawState.lineHeight, LINE_HEIGHT_LEVELS, 'default', '2em');
    nextState.hideImages = Boolean(rawState.hideImages);
    nextState.bigCursor = Boolean(rawState.bigCursor || rawState.biggerCursor);
    nextState.pauseAnimations = Boolean(rawState.pauseAnimations);
    nextState.dyslexiaFont = Boolean(rawState.dyslexiaFont);
    nextState.fontFamily = normalizeOption(
      rawState.fontFamily || rawState.fontSelection,
      ['default', ...FONT_FAMILIES],
      'default'
    );
    nextState.colorFilter = normalizeOption(rawState.colorFilter, ['default', ...COLOR_FILTERS], 'default');
    nextState.textAlign = normalizeOption(rawState.textAlign, ['default', ...TEXT_ALIGNMENTS], 'default');

    return nextState;
  }

  function normalizeLegacyOption(value, options, defaultValue, legacyTrueValue) {
    if (typeof value === 'boolean') {
      return value ? legacyTrueValue : defaultValue;
    }

    return normalizeOption(value, [defaultValue, ...options], defaultValue);
  }

  function normalizeOption(value, options, defaultValue) {
    return options.includes(value) ? value : defaultValue;
  }

  function clampFontLevel(level) {
    const roundedLevel = Math.round(level);
    return Math.max(FONT_LEVELS[0], Math.min(FONT_LEVELS[FONT_LEVELS.length - 1], roundedLevel));
  }

  function createWidget() {
    trigger = findOrCreateInlineTrigger();

    root = document.createElement('div');
    root.id = 'linkumori-a11y-tools';
    root.className = 'linkumori-a11y-layer';
    globalThis.LinkumoriPageUtils.setHTML(root, buildWidgetMarkup());
    document.body.appendChild(root);

    modal = root.querySelector('#linkumori-a11y-modal');
    backdrop = root.querySelector('#linkumori-a11y-backdrop');
    liveRegion = root.querySelector('#linkumori-a11y-live-region');
    bigCursor = root.querySelector('#linkumori-a11y-cursor');

    configureTrigger(trigger);
    trigger.addEventListener('click', openModal);
    backdrop.addEventListener('click', closeModal);
    root.querySelector('#linkumori-a11y-close').addEventListener('click', closeModal);
    root.querySelector('#linkumori-a11y-reset').addEventListener('click', resetAccessibilitySettings);
    root.addEventListener('click', handleToolClick);
    document.addEventListener('keydown', handleDocumentKeydown);
  }

  function findOrCreateInlineTrigger() {
    const existingTrigger = document.querySelector('[data-linkumori-a11y-trigger]');

    if (existingTrigger) {
      return existingTrigger;
    }

    const inlineTrigger = document.createElement('button');
    inlineTrigger.type = 'button';
    inlineTrigger.id = 'linkumori-a11y-trigger';
    inlineTrigger.className = 'linkumori-a11y-inline-trigger';
    inlineTrigger.setAttribute('data-linkumori-a11y-trigger', '');

    const target = findInlineTriggerTarget();

    if (target && target.mode === 'before') {
      target.element.parentElement.insertBefore(inlineTrigger, target.element);
      return inlineTrigger;
    }

    if (target && target.mode === 'append') {
      target.element.appendChild(inlineTrigger);
      return inlineTrigger;
    }

    if (target && target.mode === 'prepend') {
      target.element.insertBefore(inlineTrigger, target.element.firstChild);
      return inlineTrigger;
    }

    document.body.insertBefore(inlineTrigger, document.body.firstChild);
    return inlineTrigger;
  }

  function findInlineTriggerTarget() {
    const actionContainer = document.querySelector('.header-actions, .header-buttons');

    if (actionContainer) {
      return { element: actionContainer, mode: 'append' };
    }

    const themeToggle = document.querySelector(
      '.header #theme-toggle, .header .theme-toggle-btn, header #theme-toggle, header .theme-toggle-btn'
    );

    if (themeToggle && themeToggle.parentElement) {
      return { element: themeToggle, mode: 'before' };
    }

    const header = document.querySelector('.header, header');

    if (header) {
      return { element: header, mode: 'append' };
    }

    const mainContent = document.querySelector('main#main-content, main');

    if (mainContent) {
      return { element: mainContent, mode: 'prepend' };
    }

    return null;
  }

  function configureTrigger(button) {
    if (!button.id) {
      button.id = 'linkumori-a11y-trigger';
    }

    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.setAttribute('aria-controls', 'linkumori-a11y-modal');

    if (!button.getAttribute('aria-label')) {
      button.setAttribute('aria-label', translate('linkumori_accessibility_tools_title', 'Accessibility Tools'));
    }

    if (!button.getAttribute('title')) {
      button.setAttribute('title', translate('linkumori_accessibility_tools_title', 'Accessibility Tools'));
    }

    if (!button.textContent.trim() && !button.querySelector('svg, img')) {
      globalThis.LinkumoriPageUtils.setHTML(
        button,
        `
                <span class="linkumori-a11y-visually-hidden">${escapeHtml(translate('linkumori_accessibility_tools_open', 'Open Accessibility Tools'))}</span>
                ${ICONS.accessibility}
            `
      );
    }
  }

  function buildWidgetMarkup() {
    return `
            ${buildFilterDefinitions()}
            <div id="linkumori-a11y-backdrop" class="linkumori-a11y-backdrop" hidden></div>
            <section id="linkumori-a11y-modal" class="linkumori-a11y-modal" role="dialog" aria-modal="true" aria-labelledby="linkumori-a11y-title" tabindex="-1" hidden>
                <div class="linkumori-a11y-modal-header">
                    <button type="button" id="linkumori-a11y-reset" class="linkumori-a11y-reset" aria-label="${escapeHtml(translate('linkumori_accessibility_tools_reset_all_settings', 'Reset All Accessibility Settings'))}" title="${escapeHtml(translate('linkumori_button_reset', 'Reset'))}">
                        ${ICONS.reset}
                    </button>
                    <h2 id="linkumori-a11y-title">${escapeHtml(translate('linkumori_accessibility_tools_title', 'Accessibility Tools'))}</h2>
                    <button type="button" id="linkumori-a11y-close" class="linkumori-a11y-close" aria-label="${escapeHtml(translate('linkumori_accessibility_tools_close', 'Close Accessibility Tools'))}" title="${escapeHtml(translate('linkumori_button_close', 'Close'))}">
                        ${ICONS.close}
                    </button>
                </div>
                <div class="linkumori-a11y-modal-body">
                    ${TOOL_GROUPS.map(buildGroupMarkup).join('')}
                </div>
            </section>
            <div id="linkumori-a11y-live-region" class="linkumori-a11y-visually-hidden" role="status" aria-live="polite" aria-atomic="true"></div>
            <div id="linkumori-a11y-cursor" class="linkumori-a11y-cursor" aria-hidden="true" hidden>${ICONS.cursorShape}</div>
        `;
  }

  function buildFilterDefinitions() {
    return `
            <svg class="linkumori-a11y-filter-defs" width="0" height="0" aria-hidden="true" focusable="false">
                <defs>
                    <filter id="linkumori-a11y-protanopia-filter">
                        <feColorMatrix type="matrix" values="0.567 0.433 0 0 0 0.558 0.442 0 0 0 0 0.242 0.758 0 0 0 0 0 1 0"></feColorMatrix>
                    </filter>
                    <filter id="linkumori-a11y-deuteranopia-filter">
                        <feColorMatrix type="matrix" values="0.625 0.375 0 0 0 0.7 0.3 0 0 0 0 0.3 0.7 0 0 0 0 0 1 0"></feColorMatrix>
                    </filter>
                    <filter id="linkumori-a11y-tritanopia-filter">
                        <feColorMatrix type="matrix" values="0.95 0.05 0 0 0 0 0.433 0.567 0 0 0 0.475 0.525 0 0 0 0 0 1 0"></feColorMatrix>
                    </filter>
                </defs>
            </svg>
        `;
  }

  function buildGroupMarkup(group) {
    return `
            <div class="linkumori-a11y-group">
                <h3>${escapeHtml(getGroupTitle(group))}</h3>
                <div class="linkumori-a11y-grid">
                    ${group.tools.map(buildToolMarkup).join('')}
                </div>
            </div>
        `;
  }

  function buildToolMarkup(tool) {
    const visual = tool.textIcon
      ? `<span class="linkumori-a11y-text-icon" aria-hidden="true">${tool.textIcon}</span>`
      : tool.icon;
    const label = getToolLabel(tool);
    const status = getActionStatus(tool.action);
    const controlLabel = translate('linkumori_accessibility_tools_control_status', '$1: $2', [label, status]);

    return `
            <button type="button" class="linkumori-a11y-tool" data-a11y-action="${tool.action}" aria-pressed="false" aria-label="${escapeHtml(controlLabel)}" title="${escapeHtml(controlLabel)}">
                <span class="linkumori-a11y-tool-visual">${visual}</span>
                <span class="linkumori-a11y-tool-label">${escapeHtml(label)}</span>
                <span class="linkumori-a11y-tool-status" aria-hidden="true">${escapeHtml(status)}</span>
                ${buildStepMarkup(tool.steps || 0)}
            </button>
        `;
  }

  function buildStepMarkup(stepCount) {
    if (!stepCount) {
      return '';
    }

    return `
            <span class="linkumori-a11y-steps" aria-hidden="true">
                ${Array.from({ length: stepCount }, () => '<span class="linkumori-a11y-step"></span>').join('')}
            </span>
        `;
  }

  function handleToolClick(event) {
    const button = event.target.closest('[data-a11y-action]');

    if (!button || !root.contains(button) || button.disabled) {
      return;
    }

    event.preventDefault();
    performAction(button.dataset.a11yAction, event);
  }

  function performAction(action, event = null) {
    switch (action) {
      case 'contrast-cycle':
        state.contrast = cycleOption(state.contrast, CONTRAST_LEVELS, 'normal');
        announceActionValue(action, 'contrast', state.contrast);
        break;
      case 'color-filter':
        state.colorFilter = cycleOption(state.colorFilter, COLOR_FILTERS, 'default');
        announceActionValue(action, 'colorFilter', state.colorFilter);
        break;
      case 'highlight-links':
        state.highlightLinks = !state.highlightLinks;
        announceToggle(getActionLabel(action), state.highlightLinks);
        break;
      case 'invert':
        state.invert = !state.invert;
        announceToggle(getActionLabel(action), state.invert);
        break;
      case 'saturation':
        state.saturation = cycleOption(state.saturation, SATURATION_LEVELS, 'default');
        announceActionValue(action, 'saturation', state.saturation);
        break;
      case 'font-increase':
        state.fontLevel = clampFontLevel(state.fontLevel + 1);
        announceActionValue(action, 'fontLevel', state.fontLevel);
        break;
      case 'font-decrease':
        state.fontLevel = clampFontLevel(state.fontLevel - 1);
        announceActionValue(action, 'fontLevel', state.fontLevel);
        break;
      case 'font-normal':
        state.fontLevel = 0;
        announce(translate('linkumori_accessibility_tools_default_text_size_selected', 'Default Text Size selected'));
        break;
      case 'font-selection':
        state.fontFamily = cycleOption(state.fontFamily, FONT_FAMILIES, 'default');
        announceActionValue(action, 'fontFamily', state.fontFamily);
        break;
      case 'dyslexia-font':
        state.dyslexiaFont = !state.dyslexiaFont;
        announceToggle(getActionLabel(action), state.dyslexiaFont);
        break;
      case 'text-spacing':
        state.textSpacing = cycleOption(state.textSpacing, TEXT_SPACING_LEVELS, 'default');
        announceActionValue(action, 'textSpacing', state.textSpacing);
        break;
      case 'line-height':
        state.lineHeight = cycleOption(state.lineHeight, LINE_HEIGHT_LEVELS, 'default');
        announceActionValue(action, 'lineHeight', state.lineHeight);
        break;
      case 'text-align':
        state.textAlign = cycleOption(state.textAlign, TEXT_ALIGNMENTS, 'default');
        announceActionValue(action, 'textAlign', state.textAlign);
        break;
      case 'hide-images':
        state.hideImages = !state.hideImages;
        announceToggle(getActionLabel(action), state.hideImages);
        break;
      case 'pause-animations':
        state.pauseAnimations = !state.pauseAnimations;
        announceToggle(getActionLabel(action), state.pauseAnimations);
        break;
      case 'big-cursor':
        state.bigCursor = !state.bigCursor;
        announceToggle(getActionLabel(action), state.bigCursor);
        break;
      case 'reset':
        resetAccessibilitySettings();
        return;
      default:
        return;
    }

    applyState();
    updateControls();
    // A mouse click already gives us the pointer position. Draw the custom
    // cursor before hiding the native one so it never appears to vanish.
    if (action === 'big-cursor' && state.bigCursor && event?.detail > 0) {
      updateBigCursor(event);
    }
    void saveState();
  }

  function resetAccessibilitySettings() {
    state = { ...DEFAULT_STATE };
    announce(translate('linkumori_accessibility_tools_reset_announcement', 'All accessibility settings reset'));
    applyState();
    updateControls();
    void saveState();
  }

  function cycleOption(currentValue, options, defaultValue) {
    const currentIndex = options.indexOf(currentValue);

    if (currentIndex === -1) {
      return options[0];
    }

    if (currentIndex === options.length - 1) {
      return defaultValue;
    }

    return options[currentIndex + 1];
  }

  function announceActionValue(action, group, value) {
    announce(
      translate('linkumori_accessibility_tools_control_status', '$1: $2', [
        getActionLabel(action),
        getValueLabel(group, value)
      ])
    );
  }

  function announceToggle(label, isEnabled) {
    announce(
      translate('linkumori_accessibility_tools_toggle_announcement', '$1 $2', [
        label,
        isEnabled
          ? translate('linkumori_accessibility_tools_enabled', 'enabled')
          : translate('linkumori_accessibility_tools_disabled', 'disabled')
      ])
    );
  }

  function announce(message) {
    if (liveRegion) {
      liveRegion.textContent = '';
      window.requestAnimationFrame(() => {
        liveRegion.textContent = message;
      });
    }
  }

  function applyState() {
    const html = document.documentElement;
    const body = document.body;

    if (!body) {
      return;
    }

    html.classList.toggle('linkumori-a11y-high-contrast', state.contrast === 'high' || state.contrast === 'ultra');
    body.classList.toggle('linkumori-a11y-high-contrast', state.contrast === 'high' || state.contrast === 'ultra');
    body.classList.toggle('linkumori-a11y-highlight-links', state.highlightLinks);
    body.classList.toggle('linkumori-a11y-text-spacing', state.textSpacing !== 'default');
    body.classList.toggle('linkumori-a11y-line-height', state.lineHeight !== 'default');
    body.classList.toggle('linkumori-a11y-hide-images', state.hideImages);
    body.classList.toggle('linkumori-a11y-pause-animations', state.pauseAnimations);
    body.classList.toggle('linkumori-a11y-dyslexia-font', state.dyslexiaFont);
    applyValueClass(body, 'linkumori-a11y-contrast-', CONTRAST_LEVELS, state.contrast);
    applyValueClass(body, 'linkumori-a11y-text-spacing-', TEXT_SPACING_LEVELS, state.textSpacing);
    applyValueClass(body, 'linkumori-a11y-line-height-', LINE_HEIGHT_LEVELS, state.lineHeight);
    applyValueClass(body, 'linkumori-a11y-font-', FONT_FAMILIES, state.fontFamily);
    applyValueClass(body, 'linkumori-a11y-text-align-', TEXT_ALIGNMENTS, state.textAlign);
    applyValueClass(html, 'linkumori-a11y-filter-', COLOR_FILTERS, state.colorFilter);
    applyValueClass(html, 'linkumori-a11y-saturation-', SATURATION_LEVELS, state.saturation);

    applyFontLevel(body);
    applyFilters(body);
    updateBigCursorTracking();
  }

  function applyValueClass(element, prefix, options, currentValue) {
    options.forEach(option => {
      element.classList.toggle(`${prefix}${option}`, currentValue === option);
    });
  }

  function applyFontLevel(body) {
    body.classList.remove(
      'linkumori-a11y-font-xsmall',
      'linkumori-a11y-font-small',
      'linkumori-a11y-font-large',
      'linkumori-a11y-font-xlarge',
      'linkumori-a11y-font-xxlarge'
    );

    const classByLevel = {
      '-2': 'linkumori-a11y-font-xsmall',
      '-1': 'linkumori-a11y-font-small',
      1: 'linkumori-a11y-font-large',
      2: 'linkumori-a11y-font-xlarge',
      3: 'linkumori-a11y-font-xxlarge'
    };

    const fontClass = classByLevel[state.fontLevel];

    if (fontClass) {
      body.classList.add(fontClass);
    }
  }

  function applyFilters(body) {
    const filters = [];

    if (state.contrast === 'medium') {
      filters.push('contrast(1.35)');
    } else if (state.contrast === 'ultra') {
      filters.push('contrast(1.8)');
    }

    if (state.invert) {
      filters.push('invert(1) hue-rotate(180deg)');
    }

    const colorFilter = getColorFilterValue(state.colorFilter);
    if (colorFilter) {
      filters.push(colorFilter);
    }

    const saturationFilter = getSaturationFilterValue(state.saturation);
    if (saturationFilter) {
      filters.push(saturationFilter);
    }

    body.classList.toggle('linkumori-a11y-filtered', filters.length > 0);
    body.style.setProperty('--linkumori-a11y-page-filter', filters.length ? filters.join(' ') : 'none');
  }

  function getColorFilterValue(colorFilter) {
    switch (colorFilter) {
      case 'protanopia':
        return 'url("#linkumori-a11y-protanopia-filter")';
      case 'deuteranopia':
        return 'url("#linkumori-a11y-deuteranopia-filter")';
      case 'tritanopia':
        return 'url("#linkumori-a11y-tritanopia-filter")';
      case 'grayscale':
        return 'grayscale(1)';
      default:
        return '';
    }
  }

  function getSaturationFilterValue(saturation) {
    switch (saturation) {
      case 'low':
        return 'saturate(0.55)';
      case 'high':
        return 'saturate(2)';
      case 'none':
        return 'grayscale(1) saturate(0)';
      default:
        return '';
    }
  }

  function updateControls() {
    if (!root) {
      return;
    }

    TOOL_GROUPS.forEach(group => {
      group.tools.forEach(updateToolControl);
    });
  }

  function updateToolControl(tool) {
    const button = root.querySelector(`[data-a11y-action="${tool.action}"]`);

    if (!button) {
      return;
    }

    const status = getActionStatus(tool.action);
    const isActive = isActionActive(tool.action);
    const label = getToolLabel(tool);
    const controlLabel = translate('linkumori_accessibility_tools_control_status', '$1: $2', [label, status]);

    button.setAttribute('aria-pressed', String(isActive));
    button.setAttribute('aria-label', controlLabel);
    button.title = controlLabel;

    const statusElement = button.querySelector('.linkumori-a11y-tool-status');
    if (statusElement) {
      statusElement.textContent = status;
    }

    updateStepIndicators(button, getActionStepIndex(tool.action));
  }

  function updateStepIndicators(button, activeStepCount) {
    const steps = button.querySelectorAll('.linkumori-a11y-step');

    steps.forEach((step, index) => {
      step.classList.toggle('active', index < activeStepCount);
    });
  }

  function isActionActive(action) {
    switch (action) {
      case 'contrast-cycle':
        return state.contrast !== 'normal';
      case 'color-filter':
        return state.colorFilter !== 'default';
      case 'highlight-links':
        return state.highlightLinks;
      case 'invert':
        return state.invert;
      case 'saturation':
        return state.saturation !== 'default';
      case 'font-increase':
        return state.fontLevel > 0;
      case 'font-decrease':
        return state.fontLevel < 0;
      case 'font-normal':
        return state.fontLevel === 0;
      case 'font-selection':
        return state.fontFamily !== 'default';
      case 'dyslexia-font':
        return state.dyslexiaFont;
      case 'text-spacing':
        return state.textSpacing !== 'default';
      case 'line-height':
        return state.lineHeight !== 'default';
      case 'text-align':
        return state.textAlign !== 'default';
      case 'hide-images':
        return state.hideImages;
      case 'pause-animations':
        return state.pauseAnimations;
      case 'big-cursor':
        return state.bigCursor;
      default:
        return false;
    }
  }

  function getActionStatus(action) {
    switch (action) {
      case 'contrast-cycle':
        return getValueLabel('contrast', state.contrast);
      case 'color-filter':
        return getValueLabel('colorFilter', state.colorFilter);
      case 'highlight-links':
        return getToggleLabel(state.highlightLinks);
      case 'invert':
        return getToggleLabel(state.invert);
      case 'saturation':
        return getValueLabel('saturation', state.saturation);
      case 'font-increase':
      case 'font-decrease':
      case 'font-normal':
        return getValueLabel('fontLevel', state.fontLevel);
      case 'font-selection':
        return getValueLabel('fontFamily', state.fontFamily);
      case 'dyslexia-font':
        return getToggleLabel(state.dyslexiaFont);
      case 'text-spacing':
        return getValueLabel('textSpacing', state.textSpacing);
      case 'line-height':
        return getValueLabel('lineHeight', state.lineHeight);
      case 'text-align':
        return getValueLabel('textAlign', state.textAlign);
      case 'hide-images':
        return getToggleLabel(state.hideImages);
      case 'pause-animations':
        return getToggleLabel(state.pauseAnimations);
      case 'big-cursor':
        return getToggleLabel(state.bigCursor);
      default:
        return '';
    }
  }

  function getActionStepIndex(action) {
    switch (action) {
      case 'contrast-cycle':
        return getOptionStepIndex(state.contrast, CONTRAST_LEVELS);
      case 'color-filter':
        return getOptionStepIndex(state.colorFilter, COLOR_FILTERS);
      case 'saturation':
        return getOptionStepIndex(state.saturation, SATURATION_LEVELS);
      case 'font-selection':
        return getOptionStepIndex(state.fontFamily, FONT_FAMILIES);
      case 'text-spacing':
        return getOptionStepIndex(state.textSpacing, TEXT_SPACING_LEVELS);
      case 'line-height':
        return getOptionStepIndex(state.lineHeight, LINE_HEIGHT_LEVELS);
      case 'text-align':
        return getOptionStepIndex(state.textAlign, TEXT_ALIGNMENTS);
      default:
        return 0;
    }
  }

  function getOptionStepIndex(value, options) {
    const index = options.indexOf(value);
    return index === -1 ? 0 : index + 1;
  }

  function getValueLabel(group, value) {
    const labels = VALUE_LABELS[group] || {};
    const label = labels[value];

    if (label) {
      return translate(label.key, label.fallback);
    }

    return String(value);
  }

  function getToggleLabel(isEnabled) {
    return isEnabled
      ? translate('linkumori_accessibility_tools_value_on', 'On')
      : translate('linkumori_accessibility_tools_value_off', 'Off');
  }

  function getActionLabel(action) {
    const tool = findToolByAction(action);
    return tool ? getToolLabel(tool) : action;
  }

  function findToolByAction(action) {
    for (const group of TOOL_GROUPS) {
      const tool = group.tools.find(candidate => candidate.action === action);

      if (tool) {
        return tool;
      }
    }

    return null;
  }

  function openModal() {
    if (isModalOpen) {
      return;
    }

    lastFocusedElement = document.activeElement;
    isModalOpen = true;
    backdrop.hidden = false;
    modal.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    modal.focus({ preventScroll: true });
  }

  function closeModal() {
    if (!isModalOpen) {
      return;
    }

    isModalOpen = false;
    backdrop.hidden = true;
    modal.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');

    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus({ preventScroll: true });
    } else {
      trigger.focus({ preventScroll: true });
    }
  }

  function handleDocumentKeydown(event) {
    if (!isModalOpen) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
      return;
    }

    if (event.key !== 'Tab') {
      return;
    }

    trapFocus(event);
  }

  function trapFocus(event) {
    const focusableElements = Array.from(
      modal.querySelectorAll(
        'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    ).filter(element => element.offsetParent !== null);

    if (!focusableElements.length) {
      event.preventDefault();
      modal.focus({ preventScroll: true });
      return;
    }

    const first = focusableElements[0];
    const last = focusableElements[focusableElements.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
      return;
    }

    if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function updateBigCursorTracking() {
    if (!bigCursor) {
      return;
    }

    if (state.bigCursor && !isTrackingCursor) {
      document.addEventListener('pointermove', updateBigCursor, true);
      document.addEventListener('mouseleave', hideBigCursor, true);
      isTrackingCursor = true;
      return;
    }

    if (!state.bigCursor && isTrackingCursor) {
      document.removeEventListener('pointermove', updateBigCursor, true);
      document.removeEventListener('mouseleave', hideBigCursor, true);
      isTrackingCursor = false;
      hideBigCursor();
    }
  }

  function updateBigCursor(event) {
    if (!state.bigCursor || !bigCursor) {
      return;
    }

    bigCursor.hidden = false;
    bigCursor.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
    document.documentElement.classList.add('linkumori-a11y-big-cursor');
    document.body.classList.add('linkumori-a11y-big-cursor');
  }

  function hideBigCursor() {
    if (bigCursor) {
      bigCursor.hidden = true;
    }
    document.documentElement.classList.remove('linkumori-a11y-big-cursor');
    document.body?.classList.remove('linkumori-a11y-big-cursor');
  }

  function writeVersionLabels() {
    const rawVersion = browser.runtime.getManifest().version;
    const version = globalThis.LinkumoriI18n?.localizeNumbers?.(rawVersion) || rawVersion;
    document.querySelectorAll('[data-linkumori-version], #version').forEach(node => {
      node.textContent = version;
    });
  }

  const writeVersionWhenReady = () => {
    if (globalThis.LinkumoriI18n?.ready) {
      Promise.resolve(globalThis.LinkumoriI18n.ready()).then(writeVersionLabels, writeVersionLabels);
    } else {
      writeVersionLabels();
    }
  };

  ready(init);
  writeVersionWhenReady();
})();
