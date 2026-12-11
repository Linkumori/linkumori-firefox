/*
 * Linkumori — src/background/linkumori_request_context.js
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
 * Tracks the page URLs needed by page-scoped filters and whitelists.
 */
(function (root) {
  'use strict';
  const tabs = new Map();
  const frames = new Map();
  const key = (tabId, frameId) => `${tabId}:${frameId}`;
  let initialized = false;

  function remember(tabId, frameId, url, parentFrameId = 0) {
    if (!Number.isInteger(tabId) || !Number.isInteger(frameId) || typeof url !== 'string' || !url) return;
    frames.set(key(tabId, frameId), { url, parentFrameId: Number.isInteger(parentFrameId) ? parentFrameId : 0 });
    if (frameId === 0) tabs.set(tabId, url);
  }
  function committed(details) {
    if (details?.frameId === 0 && Number.isInteger(details.tabId)) {
      const prefix = `${details.tabId}:`;
      for (const id of frames.keys()) if (id.startsWith(prefix)) frames.delete(id);
    }
    remember(details.tabId, details.frameId, details.url, details.parentFrameId);
  }
  function sameDocument(details) {
    remember(details.tabId, details.frameId, details.url, details.parentFrameId);
  }
  function removed(tabId) {
    tabs.delete(tabId);
    const prefix = `${tabId}:`;
    for (const id of frames.keys()) if (id.startsWith(prefix)) frames.delete(id);
  }
  async function seedExistingTabs() {
    try {
      const openTabs = await root.browser.tabs.query({});
      await Promise.all(
        openTabs
          .filter(tab => Number.isInteger(tab.id))
          .map(async tab => {
            if (tab.url) tabs.set(tab.id, tab.url);
            if (!root.browser.webNavigation.getAllFrames) return;
            try {
              const openFrames = await root.browser.webNavigation.getAllFrames({ tabId: tab.id });
              for (const frame of openFrames || []) remember(tab.id, frame.frameId, frame.url, frame.parentFrameId);
            } catch (_) {}
          })
      );
    } catch (_) {}
  }
  function init() {
    if (initialized || !root.browser?.webNavigation) return;
    initialized = true;
    root.browser.webNavigation.onCommitted.addListener(committed);
    root.browser.webNavigation.onHistoryStateUpdated?.addListener(sameDocument);
    root.browser.webNavigation.onReferenceFragmentUpdated?.addListener(sameDocument);
    root.browser.tabs?.onUpdated?.addListener((tabId, changeInfo, tab) => {
      if (changeInfo?.url) tabs.set(tabId, changeInfo.url);
      else if (tab?.url && !tabs.has(tabId)) tabs.set(tabId, tab.url);
    });
    root.browser.tabs?.onRemoved?.addListener(removed);
    void seedExistingTabs();
  }
  function getContextURLs(details = {}) {
    const result = [];
    const add = value => {
      if (typeof value === 'string' && /^https?:\/\//i.test(value) && !result.includes(value)) result.push(value);
    };
    add(details.documentUrl);
    add(details.originUrl);
    add(details.initiator);
    add(details.referrer);
    const tabId = Number(details.tabId);
    const frameId = Number(details.frameId);
    if (Number.isInteger(tabId)) {
      add(tabs.get(tabId));
      let frame = frames.get(key(tabId, Number.isInteger(frameId) ? frameId : 0));
      const visited = new Set();
      while (frame && !visited.has(frame.parentFrameId)) {
        add(frame.url);
        visited.add(frame.parentFrameId);
        frame = frame.parentFrameId < 0 ? null : frames.get(key(tabId, frame.parentFrameId));
      }
    }
    return result;
  }
  root.requestContextManager = Object.freeze({
    init,
    remember,
    setTabURL: (tabId, url) => {
      if (Number.isInteger(tabId)) tabs.set(tabId, url);
    },
    getContextURLs
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
