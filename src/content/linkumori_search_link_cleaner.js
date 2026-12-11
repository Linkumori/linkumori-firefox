/*
 * Linkumori — src/content/linkumori_search_link_cleaner.js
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
 * Search result link cleaner, shared by the Google and Yandex link fixes.
 *
 * Search pages swap a result's address for a tracking redirect at the last
 * moment (when the pointer reaches or presses the link) through a page
 * function and data attributes. Given a site profile, this content script:
 *
 *   - replaces the named page functions with fixed no-op functions, so the
 *     page cannot install its own afterwards;
 *   - rewrites links that already point at the redirect to its destination;
 *   - removes the tracking attributes from links;
 *   - repeats this for links the page adds or changes, and for a link the
 *     moment it is hovered, focused, touched or pressed, before the page's
 *     own handlers run.
 *
 *   LinkumoriSearchLinks.install({
 *     redirectHost: /(^|\.)example\.com$/i,   // hosts of the redirect
 *     redirectPaths: ['/url'],                // or null for any path
 *     destinationParams: ['url', 'q'],        // first http(s) value wins
 *     trackingAttributes: ['data-tracking'],
 *     pageFunctions: { track: true }          // name: value it returns
 *   });
 */
(function (root) {
  'use strict';
  if (root.LinkumoriSearchLinks) return;

  const win = typeof window !== 'undefined' ? window : root;
  const LINK_EVENTS = [
    'pointerover',
    'mouseover',
    'pointerdown',
    'mousedown',
    'touchstart',
    'focusin',
    'auxclick',
    'contextmenu',
    'click'
  ];

  function lockPageFunctions(functions) {
    const entries = Object.entries(functions || {});
    if (!entries.length) return;
    const page = win.wrappedJSObject;
    if (page && typeof exportFunction === 'function') {
      for (const [name, value] of entries) {
        try {
          const existing = Object.getOwnPropertyDescriptor(page, name);
          if (existing && !existing.configurable) continue;
          Object.defineProperty(page, name, {
            value: exportFunction(function () {
              return value;
            }, win),
            writable: false,
            configurable: false
          });
        } catch (_) {
        }
      }
      return;
    }
    try {
      const script = document.createElement('script');
      script.textContent = `(${(list => {
        for (const [name, value] of list) {
          const existing = Object.getOwnPropertyDescriptor(window, name);
          if (existing && !existing.configurable) continue;
          try {
            Object.defineProperty(window, name, { value: () => value, writable: false, configurable: false });
          } catch (_) {}
        }
      }).toString()})(${JSON.stringify(entries)});`;
      (document.head || document.documentElement).append(script);
      script.remove();
    } catch (_) {
    }
  }

  function install(profile) {
    const {
      redirectHost,
      redirectPaths = null,
      destinationParams = [],
      trackingAttributes = [],
      pageFunctions = {}
    } = profile || {};
    if (!(redirectHost instanceof RegExp)) return;

    function destinationOf(href) {
      let address;
      try {
        address = new URL(href, document.baseURI);
      } catch (_) {
        return '';
      }
      if (!redirectHost.test(address.hostname)) return '';
      if (redirectPaths && !redirectPaths.includes(address.pathname)) return '';
      for (const name of destinationParams) {
        const value = address.searchParams.get(name);
        if (value && /^https?:\/\//i.test(value)) return value;
      }
      return '';
    }

    function cleanLink(link) {
      if (!link || link.nodeType !== 1 || link.localName !== 'a') return;
      for (const name of trackingAttributes) if (link.hasAttribute(name)) link.removeAttribute(name);
      const href = link.getAttribute('href');
      if (!href) return;
      const destination = destinationOf(href);
      if (destination && destination !== href) link.setAttribute('href', destination);
    }

    function cleanWithin(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.localName === 'a') cleanLink(node);
      node.querySelectorAll?.('a').forEach(cleanLink);
    }

    lockPageFunctions(pageFunctions);
    cleanWithin(document.documentElement);

    const watchedAttributes = ['href', ...trackingAttributes];
    new MutationObserver(changes => {
      for (const change of changes) {
        if (change.type === 'attributes') cleanLink(change.target);
        else change.addedNodes.forEach(cleanWithin);
      }
    }).observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: watchedAttributes
    });

    const onLinkEvent = event => {
      const target = event.target;
      const link = target && target.nodeType === 1 ? target.closest('a') : null;
      if (link) cleanLink(link);
    };
    for (const type of LINK_EVENTS) win.addEventListener(type, onLinkEvent, { capture: true, passive: true });
  }

  root.LinkumoriSearchLinks = Object.freeze({ install });
})(typeof globalThis !== 'undefined' ? globalThis : this);
