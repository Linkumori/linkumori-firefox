/*
 * Linkumori — ui/html/guide.js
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
 * Rules guide page (ui/html/guide.html): translation, theme and contents search.
 */
(function () {
  'use strict';

  const {
    THEME_STORAGE_KEY,
    LAST_DARK_THEME_STORAGE_KEY,
    LIGHT_THEME_STORAGE_KEY,
    DARK_THEME_STORAGE_KEY,
    DEFAULT_THEME,
    normalizeTheme,
    buildThemeTogglePayload,
    readBootstrapTheme,
    syncBootstrapTheme
  } = globalThis.LinkumoriTheme;

  const hasStorage = typeof browser !== 'undefined' && browser.storage && browser.storage.local;

  function translateGuide(key) {
    if (!key) return '';
    if (
      window.LinkumoriI18n &&
      typeof window.LinkumoriI18n.getMessage === 'function' &&
      (!window.LinkumoriI18n.isReady || window.LinkumoriI18n.isReady())
    ) {
      const translated = window.LinkumoriI18n.getMessage(key);
      if (translated && translated !== key) return translated;
    }
    return '';
  }

  function applyGuideI18n() {
    const apply = (attribute, set) => {
      document.querySelectorAll(`[${attribute}]`).forEach(element => {
        const translated = translateGuide(element.getAttribute(attribute));
        if (translated) set(element, translated);
      });
    };
    apply('data-i18n', (element, text) => {
      element.textContent = text;
    });
    apply('data-i18n-html', (element, html) => {
      globalThis.LinkumoriPageUtils.setHTML(element, html);
    });
    apply('data-i18n-placeholder', (element, text) => {
      element.placeholder = text;
    });
    apply('data-i18n-aria', (element, text) => {
      element.setAttribute('aria-label', text);
    });
    apply('data-i18n-title', (element, text) => {
      element.title = text;
    });
    filterToc();
  }

  function applyTheme(theme) {
    const normalized = normalizeTheme(theme);
    document.documentElement.setAttribute('data-theme', normalized);
    syncBootstrapTheme(normalized);
  }

  function initializeTheme() {
    applyTheme(readBootstrapTheme() || document.documentElement.getAttribute('data-theme') || DEFAULT_THEME);
    if (hasStorage) {
      browser.storage.local
        .get([THEME_STORAGE_KEY])
        .then(result => {
          if (result[THEME_STORAGE_KEY]) applyTheme(result[THEME_STORAGE_KEY]);
        })
        .catch(() => {});
      browser.storage.onChanged.addListener((changes, areaName) => {
        if (areaName === 'local' && changes[THEME_STORAGE_KEY] && changes[THEME_STORAGE_KEY].newValue) {
          applyTheme(changes[THEME_STORAGE_KEY].newValue);
        }
      });
    }
    requestAnimationFrame(() => document.documentElement.classList.remove('theme-preload'));

    const toggle = document.getElementById('theme-toggle');
    if (!toggle) return;
    toggle.addEventListener('click', async () => {
      const current = normalizeTheme(document.documentElement.getAttribute('data-theme') || DEFAULT_THEME);
      let preferences = {};
      if (hasStorage) {
        try {
          preferences = await browser.storage.local.get([
            LAST_DARK_THEME_STORAGE_KEY,
            LIGHT_THEME_STORAGE_KEY,
            DARK_THEME_STORAGE_KEY
          ]);
        } catch (_) {}
      }
      const { nextTheme, payload } = buildThemeTogglePayload(current, preferences);
      applyTheme(nextTheme);
      if (hasStorage) {
        try {
          await browser.storage.local.set(payload);
        } catch (_) {}
      }
    });
  }

  function getAnchorId(link) {
    const rawId = link.hash.slice(1);
    try {
      return decodeURIComponent(rawId);
    } catch (_) {
      return rawId;
    }
  }

  function getSectionSearchText(link) {
    const heading = document.getElementById(getAnchorId(link));
    if (!heading) return link.textContent;

    const parts = [heading.textContent];
    let sibling = heading.nextElementSibling;
    while (sibling && !/^H[23]$/.test(sibling.tagName)) {
      parts.push(sibling.textContent);
      sibling = sibling.nextElementSibling;
    }
    return parts.join(' ');
  }

  function matchesGuideText(link, query) {
    return getSectionSearchText(link).toLocaleLowerCase().includes(query);
  }

  function filterToc() {
    const input = document.getElementById('toc-search');
    const toc = document.getElementById('guide-toc');
    if (!input || !toc) return;
    const query = input.value.trim().toLocaleLowerCase();
    let visibleCount = 0;
    toc.querySelectorAll(':scope > ul > li').forEach(item => {
      const topLink = item.querySelector(':scope > a');
      const topMatches = topLink ? matchesGuideText(topLink, query) : false;
      let childMatches = false;
      item.querySelectorAll(':scope > ul > li').forEach(child => {
        const childLink = child.querySelector(':scope > a');
        const matches = topMatches || (childLink && matchesGuideText(childLink, query));
        child.hidden = !matches;
        childMatches = childMatches || matches;
      });
      item.hidden = !(topMatches || childMatches);
      if (!item.hidden) visibleCount++;
    });
    const empty = document.getElementById('toc-empty');
    if (empty) empty.hidden = visibleCount > 0;
  }

  function initializeToc() {
    const input = document.getElementById('toc-search');
    if (input) {
      input.addEventListener('input', filterToc);
      input.addEventListener('keydown', event => {
        if (event.key === 'Escape' && input.value) {
          input.value = '';
          filterToc();
        }
      });
    }

    const links = Array.from(document.querySelectorAll('#guide-toc a[href^="#"]'));
    const linkById = new Map(links.map(link => [getAnchorId(link), link]));
    const headings = Array.from(document.querySelectorAll('.content h2[id], .content h3[id]')).filter(heading =>
      linkById.has(heading.id)
    );
    if (!headings.length || typeof IntersectionObserver !== 'function') return;

    let activeLink = null;
    const setActive = id => {
      const link = linkById.get(id);
      if (!link || link === activeLink) return;
      if (activeLink) {
        activeLink.classList.remove('active');
        activeLink.removeAttribute('aria-current');
      }
      link.classList.add('active');
      link.setAttribute('aria-current', 'location');
      activeLink = link;
      const toc = document.getElementById('guide-toc');
      if (toc) {
        const linkBox = link.getBoundingClientRect();
        const tocBox = toc.getBoundingClientRect();
        if (linkBox.top < tocBox.top || linkBox.bottom > tocBox.bottom) {
          toc.scrollTop += linkBox.top - tocBox.top - tocBox.height / 2;
        }
      }
    };

    const update = () => {
      const line = window.innerHeight * 0.25;
      let current = headings[0];
      for (const heading of headings) {
        if (heading.getBoundingClientRect().top <= line) current = heading;
        else break;
      }
      setActive(current.id);
    };
    const observer = new IntersectionObserver(update, { rootMargin: '0px 0px -75% 0px' });
    headings.forEach(heading => observer.observe(heading));
    update();
  }

  document.addEventListener('DOMContentLoaded', () => {
    initializeTheme();
    initializeToc();
    applyGuideI18n();
    if (window.LinkumoriI18n && typeof window.LinkumoriI18n.ready === 'function') {
      window.LinkumoriI18n.ready(applyGuideI18n);
    }
  });
})();
