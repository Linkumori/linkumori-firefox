/*
 * Linkumori — src/pages/theme_favicon.js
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
 * Keeps page favicon aligned with the active Linkumori theme.
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2025-06-14   Subham Mahesh   First modification
 * 2025-08-21   Subham Mahesh   Second modification
 * 2025-09-05   Subham Mahesh   Third modification
 *
 * Note: Due to inline constraints, subsequent modifications may
 * not appear here. To view the full history, run:
 *
 *   node linkumori.js commit-history
 *
 * This writes COMMIT_HISTORY.md, listing all modifications by file,
 * author, and date.
 *
 * IMPORTANT NOTES
 * ---------------
 * - The commit-history command reads the git log, so it needs a
 *   git clone with full history; it does not work without .git.
 * - Older modifications may not appear in the generated
 *   COMMIT_HISTORY.md.
 * - If a file's inline notice is limited, check for a separate
 *   file-specific notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the inline notice as the final modification record.
 * - If a separate file-specific notice is provided, check the
 *   file's inline notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the separate notice as the final modification record.
 * - Review individual modified source files for earlier notices.
 * - Some files may not contain notices within the file itself or
 *   may not be listed in COMMIT_HISTORY.md; a separate notice
 *   file may be provided instead.
 * - Not all source files have been modified, but review notices
 *   in all source files and any separate notice files (.md or .txt).
 * ============================================================
 */
(() => {
  const DEFAULT_THEME = 'dark';
  const THEME_STORAGE_KEY = 'linkumori-theme';
  const THEME_ICON_MAP = {
    light: '/ui/img/linkumori_icon_theme_light.svg',
    midnight: '/ui/img/linkumori_icon_theme_midnight.svg',
    dark: '/ui/img/linkumori_icon_theme_dark.svg',
    icecold: '/ui/img/linkumori_icon_theme_icecold.svg',
    sunset: '/ui/img/linkumori_icon_theme_sunset.svg'
  };
  const SUPPORTED_THEMES = new Set(Object.keys(THEME_ICON_MAP));

  const normalizeTheme = theme => {
    try {
      if (globalThis.LinkumoriTheme && typeof globalThis.LinkumoriTheme.normalizeTheme === 'function') {
        return globalThis.LinkumoriTheme.normalizeTheme(theme);
      }
    } catch (_) {}

    const candidate = String(theme || '').toLowerCase();
    return SUPPORTED_THEMES.has(candidate) ? candidate : DEFAULT_THEME;
  };

  const getActiveTheme = () => {
    const attrTheme = document.documentElement.getAttribute('data-theme');
    if (attrTheme) return normalizeTheme(attrTheme);
    try {
      return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_THEME;
    }
  };

  const ensureIconLink = () => {
    let icon = document.querySelector('link[rel="icon"]');
    if (!icon) {
      icon = document.createElement('link');
      icon.setAttribute('rel', 'icon');
      icon.setAttribute('sizes', 'any');
      icon.setAttribute('type', 'image/svg+xml');
      document.head.appendChild(icon);
    }
    return icon;
  };

  const applyThemeFavicon = () => {
    const theme = getActiveTheme();
    const href = THEME_ICON_MAP[theme] || THEME_ICON_MAP[DEFAULT_THEME];
    const icon = ensureIconLink();
    if (icon.getAttribute('href') !== href) {
      icon.setAttribute('href', href);
    }
  };

  const watchThemeAttribute = () => {
    const observer = new MutationObserver(mutations => {
      for (const mutation of mutations) {
        if (mutation.type === 'attributes' && mutation.attributeName === 'data-theme') {
          applyThemeFavicon();
          break;
        }
      }
    });
    observer.observe(document.documentElement, { attributes: true });
  };

  const watchThemeStorage = () => {
    try {
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.onChanged) {
        browser.storage.onChanged.addListener((changes, area) => {
          if (area === 'local' && changes[THEME_STORAGE_KEY]) {
            applyThemeFavicon();
          }
        });
      }
    } catch (_) {}
  };

  applyThemeFavicon();
  watchThemeAttribute();
  watchThemeStorage();
})();
