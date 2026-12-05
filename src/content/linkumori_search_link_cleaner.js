/*
 * Linkumori — src/content/linkumori_search_link_cleaner.js
 * Copyright (c) 2026 Subham Mahesh
 * SPDX-License-Identifier: MPL-2.0 OR LicenseRef-21st-Century-Liberation-License-1.0
 *
 * Licensed under The 21st Century Liberation License, Version 1.0 (the
 * "License"), with Contributor Variations "MPL-2.0 Grant". You may copy
 * and distribute this work, with or without changes, only in compliance
 * with the License. You may obtain a copy of the License in the license
 * file accompanying this work.
 * Unless required by applicable law or agreed to in writing, this work
 * is distributed under the License on an "AS IS" BASIS, WITHOUT
 * WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied. See
 * the License for the specific language governing permissions and
 * limitations under the License.
 *
 * The "MPL-2.0 Grant" Contributor Variation is set out in
 * CONTRIBUTOR_VARIATIONS.txt at the root of this distribution.
 * If You use this work under the License alone, without this
 * Contributor Variation and its MPL-2.0 grant, remove these two reference
 * lines and this instruction. Also remove 'with Contributor Variations
 * "MPL-2.0 Grant"' above and change any SPDX line to match.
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

  // The page's window; in a Firefox content script globalThis is the
  // script's sandbox, and the page is reached through window.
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

  // Defines page-world functions that always return a fixed value. Firefox
  // content scripts reach the page through wrappedJSObject; elsewhere a
  // short inline script does it, if the page's CSP allows.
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
          /* The page made it permanent first. */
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
      /* Blocked by the page's CSP. */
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

    // The destination a redirect link leads to, or '' when it is not one.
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

    // Capture phase on the window runs before the page's own listeners.
    const onLinkEvent = event => {
      const target = event.target;
      const link = target && target.nodeType === 1 ? target.closest('a') : null;
      if (link) cleanLink(link);
    };
    for (const type of LINK_EVENTS) win.addEventListener(type, onLinkEvent, { capture: true, passive: true });
  }

  root.LinkumoriSearchLinks = Object.freeze({ install });
})(typeof globalThis !== 'undefined' ? globalThis : this);
