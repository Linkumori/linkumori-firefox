/*
 * Linkumori — src/pages/linkumori_document_page.js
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
 * Runs the pages that scripts/build-license-html.js generates (the
 * Apache License page): the theme toggle in the header, the
 * version shown beside the name, and the Copy buttons on boxed notices.
 * Load it after theme_bootstrap.js.
 */
(() => {
  const toggle = document.getElementById('theme-toggle');
  if (toggle && globalThis.LinkumoriTheme) {
    toggle.addEventListener('click', () => {
      globalThis.LinkumoriTheme.toggleTheme().catch(() => {});
    });
  }

  const version = document.getElementById('version');
  try {
    const manifest = globalThis.browser?.runtime?.getManifest?.();
    if (version && manifest?.version) version.textContent = manifest.version;
  } catch (_) {}

  document.querySelectorAll('button.copy').forEach(button => {
    button.addEventListener('click', () => {
      const pre = button.parentElement.querySelector('pre');
      const done = () => {
        button.textContent = 'Copied';
        button.classList.add('done');
        setTimeout(() => {
          button.textContent = 'Copy';
          button.classList.remove('done');
        }, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(pre.textContent).then(done, () => {});
      } else {
        const range = document.createRange();
        range.selectNodeContents(pre);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
    });
  });
})();
