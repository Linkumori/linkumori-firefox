/*
 * Linkumori — src/background/linkumori_consent_gate.js
 * Copyright (c) 2025–2026 Subham Mahesh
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
 * Linkumori consent gate.
 *
 * Keeps cleaning, request listeners and queued page navigation behind the
 * current policy and adult-confirmation choices. Version values are
 * supplied by linkumori_consent_config.js after the startup storage read.
 */
'use strict';

const {
  accepted: POPUP_CONSENT_STORAGE_KEY,
  policyVersion: POPUP_CONSENT_VERSION_STORAGE_KEY,
  adult: POPUP_CONSENT_ADULT_STORAGE_KEY,
  postReloadOpenUrl: POST_RELOAD_OPEN_URL_STORAGE_KEY
} = LinkumoriConsentState.STORAGE_KEYS;
function getPopupConsentPolicyVersion() {
  return LinkumoriConsentState.currentVersions().policyVersion;
}

function syncPopupConsentAggregate(consentAccepted, openLegalOnRevoke = false) {
  const wasAccepted = liveSettings[POPUP_CONSENT_STORAGE_KEY] === true;
  if (wasAccepted === consentAccepted) {
    return;
  }

  liveSettings[POPUP_CONSENT_STORAGE_KEY] = consentAccepted;

  browser.storage.local
    .set({
      [POPUP_CONSENT_STORAGE_KEY]: consentAccepted
    })
    .catch(() => {});

  if (openLegalOnRevoke && browser.tabs && typeof browser.tabs.create === 'function') {
    browser.tabs
      .create({
        url: 'ui/html/legal.html?source=consent_update'
      })
      .catch(() => {});
  }
}

function hasPopupConsentForStartup() {
  const currentPolicyVersion = getPopupConsentPolicyVersion();
  if (currentPolicyVersion === null) {
    syncPopupConsentAggregate(false, liveSettings[POPUP_CONSENT_STORAGE_KEY] === true);
    return false;
  }

  const consentAccepted = LinkumoriConsentState.isCurrentAcceptance({
    policyVersion: currentPolicyVersion,
    acceptedPolicyVersion: liveSettings[POPUP_CONSENT_VERSION_STORAGE_KEY],
    adultAccepted: liveSettings[POPUP_CONSENT_ADULT_STORAGE_KEY] === true
  });

  syncPopupConsentAggregate(consentAccepted, liveSettings[POPUP_CONSENT_STORAGE_KEY] === true && !consentAccepted);
  return consentAccepted;
}

function consumePostReloadOpenUrl() {
  const queuedUrl =
    typeof liveSettings[POST_RELOAD_OPEN_URL_STORAGE_KEY] === 'string'
      ? liveSettings[POST_RELOAD_OPEN_URL_STORAGE_KEY].trim()
      : '';

  if (!queuedUrl) {
    return;
  }

  liveSettings[POST_RELOAD_OPEN_URL_STORAGE_KEY] = '';
  browser.storage.local
    .set({
      [POST_RELOAD_OPEN_URL_STORAGE_KEY]: ''
    })
    .catch(() => {});

  const safeUrl = queuedUrl.startsWith('ui/html/') ? queuedUrl : '';
  if (!safeUrl) {
    return;
  }

  if (browser.tabs && typeof browser.tabs.create === 'function') {
    browser.tabs
      .create({
        url: safeUrl
      })
      .catch(() => {});
  }
}

// True once cleaning has started, which needs consent (see
// hasPopupConsentForStartup). Listeners that are registered at load time
// check this so they do nothing before that.
function isCleaningStarted() {
  return globalThis.linkumoriStarted === true;
}

Object.assign(globalThis, {
  getPopupConsentPolicyVersion,
  syncPopupConsentAggregate,
  hasPopupConsentForStartup,
  consumePostReloadOpenUrl,
  isCleaningStarted
});
