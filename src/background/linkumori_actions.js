/*
 * Linkumori — src/background/linkumori_actions.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * The browser actions Linkumori adds to Firefox's own interface.
 *
 * Toolbar button: its icon (following the theme, grey while cleaning is
 * off) and, when the badge is on, how many changes Linkumori made in each
 * tab since its page last changed. Published as globalThis.LinkumoriToolbar.
 *
 *   refreshIcon()              redraw the icon from the current settings
 *   refreshBadge(tabId?)       redraw one tab's badge, or every tab's
 *   countTabCleaning(tabId)    one more change in a tab; returns its count
 *   forgetTab(tabId)           clear a tab's count
 *
 * Context menu: the optional *Copy clean link* item on links. Published as
 * globalThis.syncLinkMenu(), which adds or removes it to match the settings.
 */
(function (root) {
  'use strict';

  const ICON_BY_THEME = {
    light: 'ui/img/linkumori_icon_theme_light.svg',
    midnight: 'ui/img/linkumori_icon_theme_midnight.svg',
    icecold: 'ui/img/linkumori_icon_theme_icecold.svg',
    dark: 'ui/img/linkumori_icon_theme_dark.svg',
    sunset: 'ui/img/linkumori_icon_theme_sunset.svg'
  };
  const PAUSED_ICON = 'ui/img/icon128_gray.png';
  const DEFAULT_BADGE_COLOR = '#2563eb';
  const BADGE_TEXT_COLOR = '#FFFFFF';
  const button = () => root.browser?.action;
  const quietly = promise => Promise.resolve(promise).catch(() => {});
  const changesInTab = new Map();

  function refreshIcon() {
    if (!button()) return;
    const theme = String(root.liveSettings?.['linkumori-theme'] || '').toLowerCase();
    const path =
      root.liveSettings?.cleaningEnabled === false ? PAUSED_ICON : ICON_BY_THEME[theme] || ICON_BY_THEME.dark;
    quietly(button().setIcon({ path }));
  }

  const badgeShown = () => root.liveSettings?.badgeEnabled === true;
  const badgeColor = () => root.liveSettings?.badgeColor || DEFAULT_BADGE_COLOR;
  function drawTabBadge(tabId) {
    const count = changesInTab.get(tabId) || 0;
    const text = badgeShown() && count > 0 ? String(count) : '';
    quietly(button().setBadgeText({ tabId, text }));
    quietly(button().setBadgeBackgroundColor({ tabId, color: badgeColor() }));
  }
  function refreshBadge(tabId = null) {
    if (!button()) return;
    if (tabId != null) {
      drawTabBadge(Number(tabId));
      return;
    }
    quietly(button().setBadgeBackgroundColor({ color: badgeColor() }));
    if (badgeShown() && typeof button().setBadgeTextColor === 'function')
      quietly(button().setBadgeTextColor({ color: BADGE_TEXT_COLOR }));
    for (const id of changesInTab.keys()) drawTabBadge(id);
  }

  function countTabCleaning(tabId) {
    const id = Number(tabId);
    if (!Number.isInteger(id) || id < 0) return 0;
    const count = (changesInTab.get(id) || 0) + 1;
    changesInTab.set(id, count);
    refreshBadge(id);
    return count;
  }
  function forgetTab(tabId) {
    const id = Number(tabId);
    if (!Number.isInteger(id)) return;
    changesInTab.delete(id);
    refreshBadge(id);
  }
  root.browser?.tabs?.onUpdated?.addListener((tabId, change) => {
    if (change?.url) forgetTab(tabId);
  });
  root.browser?.tabs?.onRemoved?.addListener(forgetTab);

  root.LinkumoriToolbar = Object.freeze({ refreshIcon, refreshBadge, countTabCleaning, forgetTab });

  const ID = 'copy-link-to-clipboard';
  function title() {
    try {
      const value =
        root.LinkumoriRuntime.message('clipboard_copy_link') ||
        root.browser.i18n?.getMessage?.('clipboard_copy_link');
      if (value && value !== 'clipboard_copy_link') return value;
    } catch (_) {}
    return 'Copy clean link';
  }
  async function syncLinkMenu() {
    try {
      await root.browser.contextMenus.removeAll();
    } catch (_) {}
    if (root.liveSettings?.copyLinkMenuEnabled === false) return;
    try {
      await root.LinkumoriI18n?.ready?.();
    } catch (_) {}
    try {
      root.browser.contextMenus.create({ id: ID, title: title(), contexts: ['link'] });
    } catch (_) {}
  }
  async function copyCleanLink(info, tab) {
    if (info.menuItemId !== ID || !info.linkUrl || !Number.isInteger(tab?.id)) return;
    const result = await root.cleanLink(info.linkUrl, { type: 'main_frame', method: 'GET', tabId: tab.id });
    const url = typeof result === 'string' ? result : result?.url || info.linkUrl;
    try {
      const present = await root.browser.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => typeof globalThis.linkumoriCopyText === 'function'
      });
      if (!present?.[0]?.result) {
        await root.browser.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['/src/content/linkumori_page_copy.js']
        });
      }
      await root.browser.scripting.executeScript({
        target: { tabId: tab.id },
        args: [url],
        func: value => globalThis.linkumoriCopyText(value)
      });
    } catch (error) {
      console.error('Linkumori: failed to copy the clean link', error);
    }
  }
  root.browser.contextMenus.onClicked.addListener(copyCleanLink);
  root.syncLinkMenu = syncLinkMenu;
})(typeof globalThis !== 'undefined' ? globalThis : this);
