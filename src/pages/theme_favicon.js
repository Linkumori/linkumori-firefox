/*
 * Linkumori — src/pages/theme_favicon.js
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
 * Keeps page favicon aligned with the active Linkumori theme.
 */
(() => {
  const DEFAULT_THEME = 'dark';
  const THEME_STORAGE_KEY = 'linkumori-theme';
  const THEME_ICON_MAP = {
    light: '/ui/img/linkumori_icon_theme_light.svg',
    dark: '/ui/img/linkumori_icon_theme_dark.svg'
  };

  // data-theme is the theme in use, "light" or "dark" (theme_bootstrap.js).
  const getActiveTheme = () => {
    const attrTheme = document.documentElement.getAttribute('data-theme');
    if (attrTheme === 'light' || attrTheme === 'dark') return attrTheme;
    try {
      return globalThis.LinkumoriTheme.resolveTheme(localStorage.getItem(THEME_STORAGE_KEY));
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
