/*
 * Linkumori — src/pages/theme_sync.js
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
 * Keeps a page without its own theme controls (such as the licence and
 * NOTICE pages) in the theme saved by the popup, and switches it as
 * soon as that theme is changed anywhere in the extension.
 * Load it after theme_bootstrap.js.
 */
(() => {
  const theme = globalThis.LinkumoriTheme;
  if (!theme) return;
  const { THEME_STORAGE_KEY, DEFAULT_THEME, syncBootstrapTheme } = theme;
  const storage = globalThis.browser?.storage;

  if (storage?.local) {
    storage.local
      .get([THEME_STORAGE_KEY])
      .then(result => syncBootstrapTheme(result[THEME_STORAGE_KEY] || DEFAULT_THEME))
      .catch(() => {});
  }

  if (storage?.onChanged) {
    storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[THEME_STORAGE_KEY]) {
        syncBootstrapTheme(changes[THEME_STORAGE_KEY].newValue || DEFAULT_THEME);
      }
    });
  }

  globalThis.addEventListener('storage', event => {
    if (event.key === THEME_STORAGE_KEY) {
      theme.setThemeAttribute(event.newValue || DEFAULT_THEME);
    }
  });
})();
