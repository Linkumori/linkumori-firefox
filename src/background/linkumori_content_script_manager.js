/*
 * Linkumori — src/background/linkumori_content_script_manager.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Keeps optional search result cleanup scripts under one
 * settings toggle.
 */
(function (root) {
  'use strict';

  const SEARCH_LINK_FIX_STORAGE_KEY = 'searchLinkFixEnabled';
  const MANAGED_SCRIPT_IDS = ['linkumori-google-link-fix', 'linkumori-yandex-link-fix'];
  const MANAGED_CONTENT_SCRIPTS = [
    {
      id: 'linkumori-google-link-fix',
      allFrames: true,
      matches: [
        '*://*.google.com/*',
        '*://*.google.ad/*',
        '*://*.google.ae/*',
        '*://*.google.com.af/*',
        '*://*.google.com.ag/*',
        '*://*.google.com.ai/*',
        '*://*.google.al/*',
        '*://*.google.am/*',
        '*://*.google.co.ao/*',
        '*://*.google.com.ar/*',
        '*://*.google.as/*',
        '*://*.google.at/*',
        '*://*.google.com.au/*',
        '*://*.google.az/*',
        '*://*.google.ba/*',
        '*://*.google.com.bd/*',
        '*://*.google.be/*',
        '*://*.google.bf/*',
        '*://*.google.bg/*',
        '*://*.google.com.bh/*',
        '*://*.google.bi/*',
        '*://*.google.bj/*',
        '*://*.google.com.bn/*',
        '*://*.google.com.bo/*',
        '*://*.google.com.br/*',
        '*://*.google.bs/*',
        '*://*.google.bt/*',
        '*://*.google.co.bw/*',
        '*://*.google.by/*',
        '*://*.google.com.bz/*',
        '*://*.google.ca/*',
        '*://*.google.cd/*',
        '*://*.google.cf/*',
        '*://*.google.cg/*',
        '*://*.google.ch/*',
        '*://*.google.ci/*',
        '*://*.google.co.ck/*',
        '*://*.google.cl/*',
        '*://*.google.cm/*',
        '*://*.google.cn/*',
        '*://*.google.com.co/*',
        '*://*.google.co.cr/*',
        '*://*.google.com.cu/*',
        '*://*.google.cv/*',
        '*://*.google.com.cy/*',
        '*://*.google.cz/*',
        '*://*.google.de/*',
        '*://*.google.dj/*',
        '*://*.google.dk/*',
        '*://*.google.dm/*',
        '*://*.google.com.do/*',
        '*://*.google.dz/*',
        '*://*.google.com.ec/*',
        '*://*.google.ee/*',
        '*://*.google.com.eg/*',
        '*://*.google.es/*',
        '*://*.google.com.et/*',
        '*://*.google.fi/*',
        '*://*.google.com.fj/*',
        '*://*.google.fm/*',
        '*://*.google.fr/*',
        '*://*.google.ga/*',
        '*://*.google.ge/*',
        '*://*.google.gg/*',
        '*://*.google.com.gh/*',
        '*://*.google.com.gi/*',
        '*://*.google.gl/*',
        '*://*.google.gm/*',
        '*://*.google.gp/*',
        '*://*.google.gr/*',
        '*://*.google.com.gt/*',
        '*://*.google.gy/*',
        '*://*.google.com.hk/*',
        '*://*.google.hn/*',
        '*://*.google.hr/*',
        '*://*.google.ht/*',
        '*://*.google.hu/*',
        '*://*.google.co.id/*',
        '*://*.google.ie/*',
        '*://*.google.co.il/*',
        '*://*.google.im/*',
        '*://*.google.co.in/*',
        '*://*.google.iq/*',
        '*://*.google.is/*',
        '*://*.google.it/*',
        '*://*.google.je/*',
        '*://*.google.com.jm/*',
        '*://*.google.jo/*',
        '*://*.google.co.jp/*',
        '*://*.google.co.ke/*',
        '*://*.google.com.kh/*',
        '*://*.google.ki/*',
        '*://*.google.kg/*',
        '*://*.google.co.kr/*',
        '*://*.google.com.kw/*',
        '*://*.google.kz/*',
        '*://*.google.la/*',
        '*://*.google.com.lb/*',
        '*://*.google.li/*',
        '*://*.google.lk/*',
        '*://*.google.co.ls/*',
        '*://*.google.lt/*',
        '*://*.google.lu/*',
        '*://*.google.lv/*',
        '*://*.google.com.ly/*',
        '*://*.google.co.ma/*',
        '*://*.google.md/*',
        '*://*.google.me/*',
        '*://*.google.mg/*',
        '*://*.google.mk/*',
        '*://*.google.ml/*',
        '*://*.google.com.mm/*',
        '*://*.google.mn/*',
        '*://*.google.ms/*',
        '*://*.google.com.mt/*',
        '*://*.google.mu/*',
        '*://*.google.mv/*',
        '*://*.google.mw/*',
        '*://*.google.com.mx/*',
        '*://*.google.com.my/*',
        '*://*.google.co.mz/*',
        '*://*.google.com.na/*',
        '*://*.google.com.nf/*',
        '*://*.google.com.ng/*',
        '*://*.google.com.ni/*',
        '*://*.google.ne/*',
        '*://*.google.nl/*',
        '*://*.google.no/*',
        '*://*.google.com.np/*',
        '*://*.google.nr/*',
        '*://*.google.nu/*',
        '*://*.google.co.nz/*',
        '*://*.google.com.om/*',
        '*://*.google.com.pa/*',
        '*://*.google.com.pe/*',
        '*://*.google.com.pg/*',
        '*://*.google.com.ph/*',
        '*://*.google.com.pk/*',
        '*://*.google.pl/*',
        '*://*.google.pn/*',
        '*://*.google.com.pr/*',
        '*://*.google.ps/*',
        '*://*.google.pt/*',
        '*://*.google.com.py/*',
        '*://*.google.com.qa/*',
        '*://*.google.ro/*',
        '*://*.google.ru/*',
        '*://*.google.rw/*',
        '*://*.google.com.sa/*',
        '*://*.google.com.sb/*',
        '*://*.google.sc/*',
        '*://*.google.se/*',
        '*://*.google.com.sg/*',
        '*://*.google.sh/*',
        '*://*.google.si/*',
        '*://*.google.sk/*',
        '*://*.google.com.sl/*',
        '*://*.google.sn/*',
        '*://*.google.so/*',
        '*://*.google.sm/*',
        '*://*.google.sr/*',
        '*://*.google.st/*',
        '*://*.google.com.sv/*',
        '*://*.google.td/*',
        '*://*.google.tg/*',
        '*://*.google.co.th/*',
        '*://*.google.com.tj/*',
        '*://*.google.tk/*',
        '*://*.google.tl/*',
        '*://*.google.tm/*',
        '*://*.google.tn/*',
        '*://*.google.to/*',
        '*://*.google.com.tr/*',
        '*://*.google.tt/*',
        '*://*.google.com.tw/*',
        '*://*.google.co.tz/*',
        '*://*.google.com.ua/*',
        '*://*.google.co.ug/*',
        '*://*.google.co.uk/*',
        '*://*.google.com.uy/*',
        '*://*.google.co.uz/*',
        '*://*.google.com.vc/*',
        '*://*.google.co.ve/*',
        '*://*.google.vg/*',
        '*://*.google.co.vi/*',
        '*://*.google.com.vn/*',
        '*://*.google.vu/*',
        '*://*.google.ws/*',
        '*://*.google.rs/*',
        '*://*.google.co.za/*',
        '*://*.google.co.zm/*',
        '*://*.google.co.zw/*',
        '*://*.google.cat/*'
      ],
      js: ['src/content/linkumori_search_link_cleaner.js', 'src/content/linkumori_google_link_fix.js'],
      runAt: 'document_end'
    },
    {
      id: 'linkumori-yandex-link-fix',
      allFrames: true,
      matches: ['*://*.yandex.ru/*', '*://*.yandex.com/*', '*://*.ya.ru/*'],
      js: ['src/content/linkumori_search_link_cleaner.js', 'src/content/linkumori_yandex_link_fix.js'],
      runAt: 'document_end'
    }
  ];

  let reconciliation = Promise.resolve();

  async function getSearchLinkFixEnabled() {
    const items = await browser.storage.local.get([SEARCH_LINK_FIX_STORAGE_KEY]);
    if (typeof items[SEARCH_LINK_FIX_STORAGE_KEY] === 'boolean') {
      return items[SEARCH_LINK_FIX_STORAGE_KEY];
    }

    await browser.storage.local
      .set({
        [SEARCH_LINK_FIX_STORAGE_KEY]: false
      })
      .catch(() => {});

    return false;
  }

  async function canRegisterSearchFixes() {
    const keys = LinkumoriConsentState.STORAGE_KEYS;
    const saved = await browser.storage.local.get([keys.policyVersion, keys.adult, 'cleaningEnabled']);
    const versions = LinkumoriConsentState.currentVersions();
    return (
      saved.cleaningEnabled !== false &&
      LinkumoriConsentState.isCurrentAcceptance({
        policyVersion: versions.policyVersion,
        acceptedPolicyVersion: saved[keys.policyVersion],
        adultAccepted: saved[keys.adult] === true
      })
    );
  }

  async function reconcileManagedContentScripts() {
    if (!browser.scripting) {
      return;
    }

    await browser.scripting
      .unregisterContentScripts({
        ids: MANAGED_SCRIPT_IDS
      })
      .catch(() => {});

    const [enabled, allowed] = await Promise.all([
      getSearchLinkFixEnabled().catch(() => false),
      canRegisterSearchFixes().catch(() => false)
    ]);
    if (!enabled || !allowed) {
      return;
    }

    try {
      await browser.scripting.registerContentScripts(MANAGED_CONTENT_SCRIPTS);
    } catch (error) {
      console.error('Linkumori could not register search link fixes:', error);
    }
  }

  function syncManagedContentScripts() {
    reconciliation = reconciliation.catch(() => {}).then(reconcileManagedContentScripts);
    return reconciliation;
  }
  root.syncManagedContentScripts = syncManagedContentScripts;

  browser.runtime.onInstalled.addListener(() => {
    syncManagedContentScripts();
  });

  if (browser.runtime.onStartup) {
    browser.runtime.onStartup.addListener(() => {
      syncManagedContentScripts();
    });
  }

  browser.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local' || !changes) {
      return;
    }

    if (
      changes[SEARCH_LINK_FIX_STORAGE_KEY] ||
      changes.cleaningEnabled ||
      changes.popupConsentPolicyVersionAccepted ||
      changes.popupConsentAdultAccepted ||
      changes.popupConsentAccepted
    ) {
      syncManagedContentScripts();
    }
  });

  syncManagedContentScripts();
})(typeof globalThis !== 'undefined' ? globalThis : this);
