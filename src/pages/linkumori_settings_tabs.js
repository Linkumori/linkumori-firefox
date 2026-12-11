/*
 * Linkumori — src/pages/linkumori_settings_tabs.js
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
 */

const STORAGE_KEY = 'linkumori-settings-tab';

function setupSettingsTabs() {
  const main = document.getElementById('main-content');
  if (!main || main.querySelector('.settings-tabs')) return;

  const sections = [...main.children].filter(
    node => node.tagName === 'SECTION' && node.querySelector(':scope > .section-header')
  );
  if (sections.length < 2) return;

  const nav = document.createElement('nav');
  nav.className = 'settings-tabs';
  const list = document.createElement('div');
  list.className = 'settings-tabs-list';
  list.setAttribute('role', 'tablist');
  nav.append(list);

  const tabs = sections.map((section, index) => {
    const heading = section.querySelector(':scope > .section-header');
    if (!section.id) section.id = `settings-section-${index + 1}`;
    section.classList.add('settings-tab-panel');
    section.setAttribute('role', 'tabpanel');

    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'settings-tab';
    tab.id = `settings-tab-${index + 1}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', section.id);
    section.setAttribute('aria-labelledby', tab.id);

    const syncLabel = () => {
      tab.textContent = heading.textContent.trim() || `${index + 1}`;
    };
    syncLabel();
    new MutationObserver(syncLabel).observe(heading, {
      childList: true,
      characterData: true,
      subtree: true
    });

    tab.addEventListener('click', () => select(index, true));
    list.append(tab);
    return tab;
  });

  function select(index, focus) {
    tabs.forEach((tab, i) => {
      const active = i === index;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.tabIndex = active ? 0 : -1;
      sections[i].hidden = !active;
    });
    document.body.classList.toggle('settings-wide-tab', sections[index].id === 'custom-rules');
    document.body.classList.toggle('settings-tool-tab', sections[index].hasAttribute('data-tab-tool'));
    if (focus) tabs[index].focus();
    const tab = tabs[index];
    if (list.scrollWidth > list.clientWidth) {
      const left = tab.offsetLeft - list.offsetLeft;
      if (left < list.scrollLeft || left + tab.offsetWidth > list.scrollLeft + list.clientWidth) {
        list.scrollLeft = left - (list.clientWidth - tab.offsetWidth) / 2;
      }
    }
    if (!hashesOf(sections[index]).includes(location.hash)) {
      history.replaceState(null, '', `#${sections[index].id}`);
    }
    document.dispatchEvent(new CustomEvent('linkumori:settings-tab', { detail: { id: sections[index].id } }));
    try {
      sessionStorage.setItem(STORAGE_KEY, String(index));
    } catch {
    }
  }

  list.addEventListener('keydown', event => {
    const current = tabs.indexOf(document.activeElement);
    if (current < 0) return;
    const last = tabs.length - 1;
    const rtl = getComputedStyle(list).direction === 'rtl';
    const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
    let target = null;
    if (next) target = (current + next + tabs.length) % tabs.length;
    else if (event.key === 'Home') target = 0;
    else if (event.key === 'End') target = last;
    if (target === null) return;
    event.preventDefault();
    select(target, true);
  });

  function hashesOf(section) {
    return [`#${section.id}`, ...(section.dataset.tabHashes || '').split(/\s+/).filter(Boolean)];
  }
  const indexForHash = () => sections.findIndex(section => hashesOf(section).includes(location.hash));
  window.addEventListener('hashchange', () => {
    const index = indexForHash();
    if (index >= 0) select(index, false);
  });

  const status = document.getElementById('status-message');
  if (status && status.parentNode === main) status.after(nav);
  else main.prepend(nav);

  let saved = indexForHash();
  if (saved < 0) {
    try {
      saved = Number(sessionStorage.getItem(STORAGE_KEY)) || 0;
    } catch {
      saved = 0;
    }
  }
  select(saved >= 0 && saved < tabs.length ? saved : 0, false);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupSettingsTabs, { once: true });
} else {
  setupSettingsTabs();
}
