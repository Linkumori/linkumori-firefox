/*
 * Linkumori — src/pages/linkumori_settings_tabs.js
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
 */

const STORAGE_KEY = 'linkumori-settings-tab';

function setupSettingsTabs() {
  const main = document.getElementById('main-content');
  if (!main || main.querySelector('.settings-tabs')) return;

  const allSections = [...main.children].filter(
    node => node.tagName === 'SECTION' && node.querySelector(':scope > .section-header')
  );
  const sections = allSections.filter(section => !section.dataset.tabParent);
  if (sections.length < 2) return;
  // Each top tab shows one of its panels: the section itself, then any
  // sections that name it in data-tab-parent, switched with a second navbar.
  const groups = sections.map(section => [
    section,
    ...allSections.filter(child => child.dataset.tabParent === section.id)
  ]);
  const activeSub = groups.map(() => 0);
  let activeTop = 0;
  // While consent is required, only the tab holding this panel works.
  let lockedPanel = null;

  const nav = document.createElement('nav');
  nav.className = 'settings-tabs';
  const list = document.createElement('div');
  list.className = 'settings-tabs-list';
  list.setAttribute('role', 'tablist');
  const subList = document.createElement('div');
  subList.className = 'settings-subtabs-list';
  subList.setAttribute('role', 'tablist');
  // The sub-tabs sit at the top of the shown panel, in place of its heading.
  const subBar = document.createElement('div');
  subBar.className = 'settings-subtabs';
  subBar.append(subList);
  nav.append(list);

  const headingText = (section, fallback) =>
    section.querySelector(':scope > .section-header').textContent.trim() || fallback;
  const keepLabel = (section, apply) => {
    apply();
    new MutationObserver(apply).observe(section.querySelector(':scope > .section-header'), {
      childList: true,
      characterData: true,
      subtree: true
    });
  };

  allSections.forEach((section, index) => {
    if (!section.id) section.id = `settings-section-${index + 1}`;
    section.classList.add('settings-tab-panel');
    section.setAttribute('role', 'tabpanel');
  });

  const tabs = sections.map((section, index) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'settings-tab';
    tab.id = `settings-tab-${index + 1}`;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', section.id);
    if (groups[index].length === 1) section.setAttribute('aria-labelledby', tab.id);
    const labelKey = section.dataset.tabLabel;
    const fixedLabel = labelKey ? globalThis.browser?.i18n?.getMessage(labelKey) : '';
    keepLabel(section, () => {
      tab.textContent = fixedLabel || headingText(section, `${index + 1}`);
      if (index === activeTop) subList.setAttribute('aria-label', tab.textContent);
    });
    tab.addEventListener('click', () => select(index, activeSub[index], tab));
    list.append(tab);
    return tab;
  });

  const subTabs = groups.map((panels, top) =>
    panels.length < 2
      ? []
      : panels.map((panel, sub) => {
          const tab = document.createElement('button');
          tab.type = 'button';
          tab.className = 'settings-tab settings-subtab';
          tab.id = `settings-subtab-${top + 1}-${sub + 1}`;
          tab.setAttribute('role', 'tab');
          tab.setAttribute('aria-controls', panel.id);
          panel.setAttribute('aria-labelledby', tab.id);
          panel.classList.add('settings-tab-panel-grouped');
          keepLabel(panel, () => {
            tab.textContent = headingText(panel, `${sub + 1}`);
          });
          tab.addEventListener('click', () => select(top, sub, tab));
          return tab;
        })
  );

  function scrollIntoList(container, tab) {
    if (container.scrollWidth <= container.clientWidth) return;
    const left = tab.offsetLeft - container.offsetLeft;
    if (left < container.scrollLeft || left + tab.offsetWidth > container.scrollLeft + container.clientWidth) {
      container.scrollLeft = left - (container.clientWidth - tab.offsetWidth) / 2;
    }
  }

  function setActive(tab, active) {
    tab.classList.toggle('active', active);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
  }

  function lockedTop() {
    return lockedPanel ? groups.findIndex(panels => panels.includes(lockedPanel)) : -1;
  }

  function select(top, sub, focusTab) {
    const locked = lockedTop();
    if (locked >= 0 && top !== locked) return;
    const panels = groups[top];
    sub = sub >= 0 && sub < panels.length ? sub : 0;
    activeTop = top;
    activeSub[top] = sub;
    const panel = panels[sub];
    tabs.forEach((tab, i) => setActive(tab, i === top));
    tabs[top].setAttribute('aria-controls', panel.id);
    allSections.forEach(section => {
      section.hidden = section !== panel;
    });
    subList.replaceChildren(...subTabs[top]);
    if (subTabs[top].length > 0) panel.insertBefore(subBar, panel.querySelector(':scope > .section-header'));
    else subBar.remove();
    subList.setAttribute('aria-label', tabs[top].textContent);
    subTabs[top].forEach((tab, i) => setActive(tab, i === sub));

    document.body.classList.toggle('settings-wide-tab', panel.id === 'custom-rules');
    document.body.classList.toggle('settings-tool-tab', panel.hasAttribute('data-tab-tool'));
    if (focusTab) focusTab.focus();
    scrollIntoList(list, tabs[top]);
    if (subTabs[top][sub]) scrollIntoList(subList, subTabs[top][sub]);
    if (!hashesOf(panel).includes(location.hash)) {
      history.replaceState(null, '', `#${panel.id}`);
    }
    document.dispatchEvent(new CustomEvent('linkumori:settings-tab', { detail: { id: panel.id } }));
    try {
      sessionStorage.setItem(STORAGE_KEY, `${top}:${sub}`);
    } catch {}
  }

  function onArrowKeys(container, items, choose) {
    container.addEventListener('keydown', event => {
      const current = items().indexOf(document.activeElement);
      if (current < 0) return;
      const count = items().length;
      const rtl = getComputedStyle(container).direction === 'rtl';
      const next = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1 }[event.key];
      let target = null;
      if (next) target = (current + next + count) % count;
      else if (event.key === 'Home') target = 0;
      else if (event.key === 'End') target = count - 1;
      if (target === null) return;
      event.preventDefault();
      choose(target);
    });
  }
  onArrowKeys(
    list,
    () => tabs,
    target => select(target, activeSub[target], tabs[target])
  );
  onArrowKeys(
    subList,
    () => subTabs[activeTop],
    target => select(activeTop, target, subTabs[activeTop][target])
  );

  function hashesOf(section) {
    return [`#${section.id}`, ...(section.dataset.tabHashes || '').split(/\s+/).filter(Boolean)];
  }
  function locationForHash() {
    for (let top = 0; top < groups.length; top++) {
      const sub = groups[top].findIndex(section => hashesOf(section).includes(location.hash));
      if (sub >= 0) return [top, sub];
    }
    return null;
  }
  window.addEventListener('hashchange', () => {
    const found = locationForHash();
    const locked = lockedTop();
    if (locked >= 0 && (!found || found[0] !== locked)) {
      history.replaceState(null, '', `#${groups[locked][activeSub[locked]].id}`);
      return;
    }
    if (found) select(found[0], found[1], null);
  });

  function setLocked(panelId) {
    const panel = panelId ? document.getElementById(panelId) : null;
    lockedPanel = panel && allSections.includes(panel) ? panel : null;
    const locked = lockedTop();
    document.body.classList.toggle('settings-tabs-locked', locked >= 0);
    tabs.forEach((tab, i) => {
      const off = locked >= 0 && i !== locked;
      tab.disabled = off;
      if (off) tab.setAttribute('aria-disabled', 'true');
      else tab.removeAttribute('aria-disabled');
    });
    if (locked >= 0 && activeTop !== locked) select(locked, groups[locked].indexOf(lockedPanel), null);
  }

  globalThis.LinkumoriSettingsTabs = Object.freeze({
    lockTo: panelId => setLocked(panelId),
    unlock: () => setLocked(null)
  });

  const status = document.getElementById('status-message');
  if (status && status.parentNode === main) status.after(nav);
  else main.prepend(nav);

  let start = locationForHash();
  if (!start) {
    try {
      const [top, sub] = String(sessionStorage.getItem(STORAGE_KEY) || '0')
        .split(':')
        .map(Number);
      start = [top || 0, sub || 0];
    } catch {
      start = [0, 0];
    }
  }
  const [top, sub] = start;
  select(top >= 0 && top < tabs.length ? top : 0, sub, null);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupSettingsTabs, { once: true });
} else {
  setupSettingsTabs();
}
