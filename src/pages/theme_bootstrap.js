/*
 * Linkumori — src/pages/theme_bootstrap.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Provides early theme bootstrapping so HTML pages can apply the
 * saved theme before the rest of the UI scripts finish loading.
 *
 * The saved preference is "system", "light", "dark" or "custom:<id>", a
 * theme the user made in the settings. data-theme on <html> is always
 * "light" or "dark": for "system" it follows the browser's colour scheme,
 * and a custom theme uses whichever of the two its page colour is closer
 * to, with its own colours set on <html> over that theme's.
 *
 * A custom theme has four colours (page, surface, text and accent) and
 * may set seven more (borders, buttons and the five status colours); any
 * it leaves out are worked out from the four, and all of them are adjusted
 * where needed to keep text readable (WCAG AA).
 * The themes are saved in browser.storage.local under CUSTOM_THEMES_KEY,
 * with a copy in localStorage so a page has them before it first paints.
 */
(() => {
  const THEME_STORAGE_KEY = 'linkumori-theme';
  const ACCESSIBILITY_STORAGE_KEY = 'linkumori_accessibility_tools_v1';
  const DEFAULT_THEME = 'system';
  const SUPPORTED_THEMES = ['system', 'light', 'dark'];
  const CUSTOM_THEMES_KEY = 'linkumori-custom-themes';
  const CUSTOM_PREFIX = 'custom:';
  const MAX_CUSTOM_THEMES = 12;
  const MAX_THEME_NAME = 40;
  const CUSTOM_COLOR_KEYS = ['page', 'surface', 'text', 'accent'];
  // Colours a custom theme may set; without them they are worked out.
  const CUSTOM_OPTIONAL_COLOR_KEYS = ['line', 'button', 'redirected', 'blocked', 'allowed', 'warning', 'danger'];
  const CUSTOM_ID = /^[a-z0-9-]{1,32}$/;
  const HEX_COLOR = /^#[0-9a-f]{6}$/i;
  // The light and dark theme colours a custom theme keeps unless it is
  // too close to them to read (see linkumori-themes.css).
  const STATUS_COLORS = {
    dark: { redirected: '#c4a5f5', blocked: '#f29191', allowed: '#7fd1a0', danger: '#f29191', warning: '#e8b062' },
    light: { redirected: '#6d28d9', blocked: '#b91c1c', allowed: '#166534', danger: '#b91c1c', warning: '#92400e' }
  };
  const darkScheme = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;
  // A toolbar popup gets the colour scheme of the browser's toolbar, which
  // can differ from the one tabs get. Tabs and the background save theirs
  // here, and the popup follows it so "system" looks the same everywhere.
  const SYSTEM_SCHEME_KEY = 'linkumori-system-scheme';
  const IN_POPUP = /\/popup\.html$/.test(globalThis.location?.pathname || '');
  const systemIsDark = () => {
    if (IN_POPUP) {
      try {
        const saved = localStorage.getItem(SYSTEM_SCHEME_KEY);
        if (saved === 'dark' || saved === 'light') return saved === 'dark';
      } catch (_) {}
    }
    return !darkScheme || darkScheme.matches;
  };
  const saveSystemScheme = () => {
    if (IN_POPUP || !darkScheme) return;
    try {
      localStorage.setItem(SYSTEM_SCHEME_KEY, darkScheme.matches ? 'dark' : 'light');
    } catch (_) {}
  };
  saveSystemScheme();
  let themeSwitchFrame = 0;
  let themeSwitchTimer = 0;

  // Colour arithmetic on "#rrggbb" strings.
  const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const toHex = rgb =>
    `#${rgb
      .map(v =>
        Math.round(Math.min(255, Math.max(0, v)))
          .toString(16)
          .padStart(2, '0')
      )
      .join('')}`;
  const mix = (from, to, amount) => {
    const a = toRgb(from),
      b = toRgb(to);
    return toHex(a.map((v, i) => v + (b[i] - v) * amount));
  };
  const luminance = hex =>
    toRgb(hex)
      .map(v => v / 255)
      .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const contrast = (a, b) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (high + 0.05) / (low + 0.05);
  };
  // Moves colour toward target in small steps until it has the contrast
  // asked for against background, or reaches target.
  const readable = (color, background, target, ratio) => {
    for (let step = 0; step <= 20; step++) {
      const candidate = mix(color, target, step / 20);
      if (contrast(candidate, background) >= ratio) return candidate;
    }
    return target;
  };
  const isDarkColor = hex => contrast(hex, '#ffffff') > contrast(hex, '#000000');
  // A filled colour (a button or badge background) and the text drawn on
  // it: white or near-black, whichever reads better, with the colour moved
  // away from that text until they reach 4.5:1.
  const filled = color => {
    const on = contrast(color, '#ffffff') >= contrast(color, '#111111') ? '#ffffff' : '#111111';
    const away = on === '#ffffff' ? '#000000' : '#ffffff';
    const fill = readable(color, on, away, 4.5);
    return { fill, on, hover: mix(fill, away, 0.12) };
  };

  const sanitizeCustomTheme = theme => {
    if (!theme || typeof theme !== 'object') return null;
    const id = String(theme.id || '').toLowerCase();
    if (!CUSTOM_ID.test(id)) return null;
    const colors = {};
    for (const key of CUSTOM_COLOR_KEYS) {
      const value = String(theme.colors?.[key] || '').toLowerCase();
      if (!HEX_COLOR.test(value)) return null;
      colors[key] = value;
    }
    for (const key of CUSTOM_OPTIONAL_COLOR_KEYS) {
      const value = String(theme.colors?.[key] || '').toLowerCase();
      if (HEX_COLOR.test(value)) colors[key] = value;
    }
    const name = String(theme.name || '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_THEME_NAME);
    return { id, name, colors };
  };
  const sanitizeCustomThemes = list => {
    if (typeof list === 'string') {
      try {
        list = JSON.parse(list);
      } catch (_) {
        list = [];
      }
    }
    const seen = new Set();
    return (Array.isArray(list) ? list : [])
      .map(sanitizeCustomTheme)
      .filter(theme => theme && !seen.has(theme.id) && seen.add(theme.id))
      .slice(0, MAX_CUSTOM_THEMES);
  };
  let customThemes = (() => {
    try {
      return sanitizeCustomThemes(localStorage.getItem(CUSTOM_THEMES_KEY));
    } catch (_) {
      return [];
    }
  })();
  const getCustomThemes = () => customThemes.map(theme => ({ ...theme, colors: { ...theme.colors } }));
  const findCustomTheme = preference =>
    String(preference || '').startsWith(CUSTOM_PREFIX)
      ? customThemes.find(theme => theme.id === preference.slice(CUSTOM_PREFIX.length)) || null
      : null;

  // The whole palette of a custom theme: its base ("light" or "dark") and
  // the CSS variables set over that base's.
  const derivePalette = colors => {
    const { page, surface, text } = colors;
    const base = isDarkColor(page) ? 'dark' : 'light';
    const dark = base === 'dark';
    const ink = readable(text, surface, dark ? '#ffffff' : '#000000', 7);
    const accent = readable(colors.accent, surface, ink, 4.5);
    const button = filled(colors.button || colors.accent);
    const solid = button.fill;
    const status = Object.fromEntries(
      Object.entries(STATUS_COLORS[base]).map(([key, value]) => [
        key,
        readable(colors[key] || value, surface, ink, 4.5)
      ])
    );
    const line = colors.line || mix(page, ink, 0.14);
    const [r, g, b] = toRgb(accent);
    // Secondary buttons carry the same text colour as the main ones.
    const neutral = readable(mix(surface, ink, 0.55), button.on, button.on === '#ffffff' ? '#000000' : '#ffffff', 4.5);
    const danger = filled(colors.danger || STATUS_COLORS.light.danger);
    const warning = filled(colors.warning || '#b45309');
    const dangerSolid = danger.fill;
    const warningSolid = warning.fill;
    return {
      base,
      vars: {
        '--lg-page': page,
        '--lg-surface': surface,
        '--lg-raised': mix(surface, ink, 0.045),
        '--lg-hover': mix(surface, ink, 0.09),
        '--lg-line': line,
        '--lg-line-strong': colors.line ? mix(line, ink, 0.15) : mix(page, ink, 0.26),
        '--lg-text': ink,
        '--lg-text-2': readable(mix(ink, surface, 0.15), surface, ink, 7),
        '--lg-text-3': readable(mix(ink, surface, 0.4), surface, ink, 4.5),
        '--lg-accent': accent,
        '--lg-accent-soft': mix(surface, accent, 0.16),
        '--lg-on-accent': contrast(accent, '#ffffff') >= contrast(accent, '#111111') ? '#ffffff' : '#111111',
        '--lg-modified': accent,
        '--lg-redirected': status.redirected,
        '--lg-blocked': status.blocked,
        '--lg-allowed': status.allowed,
        '--lg-danger': status.danger,
        '--lg-warning': status.warning,
        '--lg-warning-solid': warningSolid,
        '--lg-warning-solid-hover': warning.hover,
        '--lg-on-warning': warning.on,
        '--lg-info': readable(mix(ink, surface, 0.4), surface, ink, 4.5),
        '--lg-solid': solid,
        '--lg-solid-hover': button.hover,
        '--lg-on-solid': button.on,
        '--lg-neutral-solid': neutral,
        '--lg-neutral-solid-hover': mix(neutral, button.on === '#ffffff' ? '#000000' : '#ffffff', 0.12),
        '--lg-danger-solid': dangerSolid,
        '--lg-danger-solid-hover': danger.hover,
        '--lg-on-danger': danger.on,
        // Used by linkumori-themes.css, which maps the pages' own colour
        // variables to these (and leaves them alone in high contrast mode).
        '--lg-logo-bg': dark ? ink : solid,
        '--lg-logo-accent': dark ? page : button.on,
        '--lg-toggle-tint': `rgba(${r}, ${g}, ${b}, ${dark ? 0.25 : 0.35})`
      }
    };
  };
  const CUSTOM_VARIABLES = Object.keys(
    derivePalette({ page: '#000000', surface: '#000000', text: '#ffffff', accent: '#ffffff' }).vars
  );

  const normalizeTheme = theme => {
    const candidate = String(theme || '').toLowerCase();
    if (candidate.startsWith(CUSTOM_PREFIX) && CUSTOM_ID.test(candidate.slice(CUSTOM_PREFIX.length))) return candidate;
    return SUPPORTED_THEMES.includes(candidate) ? candidate : DEFAULT_THEME;
  };
  // A custom theme that no longer exists is shown as "system".
  const resolveTheme = theme => {
    const preference = normalizeTheme(theme);
    const custom = findCustomTheme(preference);
    if (custom) return derivePalette(custom.colors).base;
    if (preference === 'light' || preference === 'dark') return preference;
    return systemIsDark() ? 'dark' : 'light';
  };
  const isLightTheme = theme => resolveTheme(theme) === 'light';
  const readBootstrapTheme = () => {
    try {
      return normalizeTheme(localStorage.getItem(THEME_STORAGE_KEY));
    } catch (_) {
      return DEFAULT_THEME;
    }
  };
  const getThemePreference = () => {
    try {
      const saved = document.documentElement.dataset.themePreference;
      if (saved) return normalizeTheme(saved);
    } catch (_) {}
    return readBootstrapTheme();
  };

  const setThemeAttribute = theme => {
    const preference = normalizeTheme(theme);
    const active = resolveTheme(preference);

    const custom = findCustomTheme(preference);
    const palette = custom ? derivePalette(custom.colors) : null;

    try {
      const root = document.documentElement;
      root.dataset.themePreference = preference;
      const customId = custom ? custom.id : '';
      const changed = root.getAttribute('data-theme') !== active || (root.dataset.customTheme || '') !== customId;
      if (changed) beginThemeSwitch();
      for (const name of CUSTOM_VARIABLES) {
        if (palette) root.style.setProperty(name, palette.vars[name]);
        else root.style.removeProperty(name);
      }
      if (custom) root.dataset.customTheme = customId;
      else delete root.dataset.customTheme;
      if (root.getAttribute('data-theme') !== active) root.setAttribute('data-theme', active);
    } catch (_) {}

    return preference;
  };
  const syncBootstrapTheme = theme => {
    const preference = normalizeTheme(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, preference);
    } catch (_) {}
    return setThemeAttribute(preference);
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
  // The toggle buttons switch to the other of light and dark, whatever the
  // preference was, and save that as the preference.
  const buildThemeTogglePayload = currentTheme => {
    const nextTheme = isLightTheme(currentTheme || getThemePreference()) ? 'dark' : 'light';
    return { nextTheme, payload: { [THEME_STORAGE_KEY]: nextTheme } };
  };
  const toggleTheme = async () => {
    const { nextTheme, payload } = buildThemeTogglePayload(getThemePreference());
    syncBootstrapTheme(nextTheme);
    const storage = globalThis.browser?.storage?.local;
    if (storage) await storage.set(payload);
    return nextTheme;
  };

  const initializeThemeToggle = (button, onApply) => {
    const storage = globalThis.browser?.storage?.local;
    const apply = theme => {
      const preference = syncBootstrapTheme(theme);
      if (typeof onApply === 'function') onApply(preference);
      return preference;
    };
    apply(getThemePreference());
    if (storage) {
      storage
        .get([THEME_STORAGE_KEY])
        .then(result => apply(result[THEME_STORAGE_KEY]))
        .catch(() => {});
    }
    if (!button) return;
    button.onclick = async () => {
      const preference = await toggleTheme();
      if (typeof onApply === 'function') onApply(preference);
    };
  };

  // Saves the list of custom themes (to browser.storage.local when it can)
  // and shows the current preference again with it.
  const storeCustomThemes = (list, mirrorOnly = false) => {
    customThemes = sanitizeCustomThemes(list);
    try {
      localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(customThemes));
    } catch (_) {}
    setThemeAttribute(getThemePreference());
    const storage = globalThis.browser?.storage?.local;
    if (!mirrorOnly && storage) return storage.set({ [CUSTOM_THEMES_KEY]: customThemes });
    return Promise.resolve();
  };
  // browser.storage.local holds the saved theme; the localStorage copy only
  // lets a page paint before it answers, and is empty on first startup.
  {
    const storage = globalThis.browser?.storage;
    storage?.local
      ?.get([CUSTOM_THEMES_KEY, THEME_STORAGE_KEY])
      .then(result => {
        if (Array.isArray(result?.[CUSTOM_THEMES_KEY])) storeCustomThemes(result[CUSTOM_THEMES_KEY], true);
        syncBootstrapTheme(result?.[THEME_STORAGE_KEY] || DEFAULT_THEME);
      })
      .catch(() => {});
    storage?.onChanged?.addListener((changes, area) => {
      if (area !== 'local') return;
      if (changes[CUSTOM_THEMES_KEY]) storeCustomThemes(changes[CUSTOM_THEMES_KEY].newValue, true);
      if (changes[THEME_STORAGE_KEY]) syncBootstrapTheme(changes[THEME_STORAGE_KEY].newValue || DEFAULT_THEME);
    });
  }
  globalThis.addEventListener?.('storage', event => {
    if (event.key === THEME_STORAGE_KEY) setThemeAttribute(event.newValue || DEFAULT_THEME);
    if (event.key === SYSTEM_SCHEME_KEY && getThemePreference() === 'system') setThemeAttribute('system');
  });

  if (darkScheme) {
    const followSystem = () => {
      saveSystemScheme();
      if (getThemePreference() === 'system') setThemeAttribute('system');
    };
    if (typeof darkScheme.addEventListener === 'function') darkScheme.addEventListener('change', followSystem);
    else if (typeof darkScheme.addListener === 'function') darkScheme.addListener(followSystem);
  }

  globalThis.LinkumoriTheme = {
    initializeThemeToggle,
    THEME_STORAGE_KEY,
    DEFAULT_THEME,
    SUPPORTED_THEMES,
    normalizeTheme,
    resolveTheme,
    isLightTheme,
    getThemePreference,
    buildThemeTogglePayload,
    toggleTheme,
    readBootstrapTheme,
    syncBootstrapTheme,
    setThemeAttribute,
    CUSTOM_THEMES_KEY,
    CUSTOM_PREFIX,
    CUSTOM_COLOR_KEYS,
    CUSTOM_OPTIONAL_COLOR_KEYS,
    MAX_CUSTOM_THEMES,
    MAX_THEME_NAME,
    getCustomThemes,
    findCustomTheme,
    sanitizeCustomThemes,
    storeCustomThemes,
    derivePalette,
    contrast
  };

  setThemeAttribute(readBootstrapTheme());
})();
