/*
 * Linkumori — src/pages/theme_favicon.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Keeps page favicon aligned with the active Linkumori theme.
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
