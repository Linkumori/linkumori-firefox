/*
 * Linkumori — src/pages/theme_bootstrap.js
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
 * Provides early theme bootstrapping so HTML pages can apply the
 * saved theme before the rest of the UI scripts finish loading.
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
  const THEME_STORAGE_KEY = 'linkumori-theme';
  const LAST_DARK_THEME_STORAGE_KEY = 'linkumori-last-dark-theme';
  const LIGHT_THEME_STORAGE_KEY = 'linkumori-light-mode-theme';
  const DARK_THEME_STORAGE_KEY = 'linkumori-dark-mode-theme';
  const ACCESSIBILITY_STORAGE_KEY = 'linkumori_accessibility_tools_v1';
  const DEFAULT_THEME = 'dark';
  const SUPPORTED_THEMES = new Set(['light', 'midnight', 'dark', 'icecold', 'sunset']);
  const LIGHT_THEME_OPTIONS = new Set(['light', 'icecold', 'sunset']);
  let themeSwitchFrame = 0;
  let themeSwitchTimer = 0;

  const normalizeTheme = theme => {
    const candidate = String(theme || '').toLowerCase();
    return SUPPORTED_THEMES.has(candidate) ? candidate : DEFAULT_THEME;
  };
  const readBootstrapTheme = () => {
    try {
      return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_THEME;
    }
  };
  const syncBootstrapTheme = theme => {
    const normalizedTheme = normalizeTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, normalizedTheme);
    } catch (_) {}
    setThemeAttribute(normalizedTheme);
  };

  const setThemeAttribute = theme => {
    const normalizedTheme = normalizeTheme(theme);

    try {
      if (document.documentElement.getAttribute('data-theme') !== normalizedTheme) {
        beginThemeSwitch();
        document.documentElement.setAttribute('data-theme', normalizedTheme);
      }
    } catch (_) {}

    return normalizedTheme;
  };

  const beginThemeSwitch = () => {
    if (!hasActiveAccessibilityState()) {
      return;
    }

    try {
      document.documentElement.classList.add('linkumori-theme-switching');
    } catch (_) {
      return;
    }

    if (themeSwitchFrame && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(themeSwitchFrame);
    }

    if (themeSwitchTimer) {
      clearTimeout(themeSwitchTimer);
      themeSwitchTimer = 0;
    }

    const clearThemeSwitching = () => {
      themeSwitchTimer = setTimeout(() => {
        try {
          document.documentElement.classList.remove('linkumori-theme-switching');
        } catch (_) {}
        themeSwitchTimer = 0;
      }, 80);
    };

    if (typeof requestAnimationFrame === 'function') {
      themeSwitchFrame = requestAnimationFrame(() => {
        themeSwitchFrame = requestAnimationFrame(clearThemeSwitching);
      });
      return;
    }

    clearThemeSwitching();
  };

  const hasActiveAccessibilityState = () => {
    try {
      const classLists = [
        document.documentElement && document.documentElement.classList,
        document.body && document.body.classList
      ];

      for (const classList of classLists) {
        if (!classList) continue;

        for (const className of classList) {
          if (className.indexOf('linkumori-a11y-') === 0) {
            return true;
          }
        }
      }
    } catch (_) {}

    try {
      const rawState = localStorage.getItem(ACCESSIBILITY_STORAGE_KEY);

      if (!rawState) {
        return false;
      }

      const state = JSON.parse(rawState);

      if (!state || typeof state !== 'object') {
        return false;
      }

      return (
        (state.contrast && state.contrast !== 'normal') ||
        state.highlightLinks === true ||
        state.invert === true ||
        (state.saturation && state.saturation !== 'default') ||
        Number(state.fontLevel) !== 0 ||
        (state.textSpacing && state.textSpacing !== 'default') ||
        (state.lineHeight && state.lineHeight !== 'default') ||
        state.hideImages === true ||
        state.bigCursor === true ||
        state.biggerCursor === true ||
        state.pauseAnimations === true ||
        state.dyslexiaFont === true ||
        (state.fontFamily && state.fontFamily !== 'default') ||
        (state.fontSelection && state.fontSelection !== 'default') ||
        (state.colorFilter && state.colorFilter !== 'default') ||
        (state.textAlign && state.textAlign !== 'default')
      );
    } catch (_) {
      return false;
    }
  };
  const isLightTheme = theme => LIGHT_THEME_OPTIONS.has(normalizeTheme(theme));
  const sanitizeThemePreferences = (source = {}) => {
    const preferredLightCandidate = normalizeTheme(source[LIGHT_THEME_STORAGE_KEY] || 'light');
    const preferredDarkCandidate = normalizeTheme(
      source[DARK_THEME_STORAGE_KEY] || source[LAST_DARK_THEME_STORAGE_KEY] || DEFAULT_THEME
    );
    const preferredLight = isLightTheme(preferredLightCandidate) ? preferredLightCandidate : 'light';
    const preferredDark = isLightTheme(preferredDarkCandidate) ? DEFAULT_THEME : preferredDarkCandidate;
    return { preferredLight, preferredDark };
  };
  const buildThemeTogglePayload = (currentTheme, source = {}) => {
    const normalizedCurrentTheme = normalizeTheme(currentTheme || DEFAULT_THEME);
    const { preferredLight, preferredDark } = sanitizeThemePreferences(source);
    const nextTheme = isLightTheme(normalizedCurrentTheme) ? preferredDark : preferredLight;
    return {
      nextTheme,
      payload: {
        [THEME_STORAGE_KEY]: nextTheme,
        [LIGHT_THEME_STORAGE_KEY]: preferredLight,
        [DARK_THEME_STORAGE_KEY]: preferredDark,
        [LAST_DARK_THEME_STORAGE_KEY]: preferredDark
      }
    };
  };

  // Applies the saved theme, then makes the button switch between the
  // preferred light and dark themes. onApply, if given, gets each theme
  // that is applied (for example to update the button's label).
  const initializeThemeToggle = (button, onApply) => {
    const storage = globalThis.browser?.storage?.local;
    const apply = theme => {
      const normalizedTheme = normalizeTheme(theme || DEFAULT_THEME);
      syncBootstrapTheme(normalizedTheme);
      if (typeof onApply === 'function') onApply(normalizedTheme);
      return normalizedTheme;
    };
    apply(document.documentElement.getAttribute('data-theme') || DEFAULT_THEME);
    if (storage) {
      storage
        .get([THEME_STORAGE_KEY])
        .then(result => apply(result[THEME_STORAGE_KEY] || DEFAULT_THEME))
        .catch(() => apply(DEFAULT_THEME));
    }
    if (!button) return;
    button.onclick = async () => {
      const currentTheme = normalizeTheme(document.documentElement.getAttribute('data-theme') || DEFAULT_THEME);
      const preferences = storage
        ? await storage.get([LAST_DARK_THEME_STORAGE_KEY, LIGHT_THEME_STORAGE_KEY, DARK_THEME_STORAGE_KEY])
        : {};
      const { nextTheme, payload } = buildThemeTogglePayload(currentTheme, preferences);
      apply(nextTheme);
      if (storage) await storage.set(payload);
    };
  };

  globalThis.LinkumoriTheme = {
    initializeThemeToggle,
    THEME_STORAGE_KEY,
    LAST_DARK_THEME_STORAGE_KEY,
    LIGHT_THEME_STORAGE_KEY,
    DARK_THEME_STORAGE_KEY,
    DEFAULT_THEME,
    normalizeTheme,
    isLightTheme,
    sanitizeThemePreferences,
    buildThemeTogglePayload,
    readBootstrapTheme,
    syncBootstrapTheme,
    setThemeAttribute
  };

  try {
    if (!document.documentElement.hasAttribute('data-theme')) {
      setThemeAttribute(readBootstrapTheme());
    }
  } catch (_) {
    if (!document.documentElement.hasAttribute('data-theme')) {
      setThemeAttribute(DEFAULT_THEME);
    }
  }
})();
