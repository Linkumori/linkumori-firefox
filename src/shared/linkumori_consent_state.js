/*
 * Linkumori — src/shared/linkumori_consent_state.js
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
 * Shared Linkumori consent state.
 *
 * Background startup, the toolbar popup and the legal page use the same
 * storage keys, version checks and text signature so they agree about when
 * cleaning is allowed to start.
 */
(function (root) {
  'use strict';

  const STORAGE_KEYS = Object.freeze({
    accepted: 'popupConsentAccepted',
    policyVersion: 'popupConsentPolicyVersionAccepted',
    signature: 'popupConsentPolicySignatureAccepted',
    adult: 'popupConsentAdultAccepted',
    postReloadOpenUrl: 'postReloadOpenUrl'
  });

  function currentVersions() {
    const policyVersion = Number(root.Linkumoriversion);
    return {
      policyVersion: Number.isInteger(policyVersion) && policyVersion > 0 ? policyVersion : null
    };
  }

  function isPolicyVersionAccepted(value, currentVersion = currentVersions().policyVersion) {
    return currentVersion !== null && Number(value || 0) === currentVersion;
  }

  function isCurrentAcceptance({
    policyVersion = currentVersions().policyVersion,
    acceptedPolicyVersion,
    adultAccepted
  } = {}) {
    return policyVersion !== null && adultAccepted === true && Number(acceptedPolicyVersion || 0) === policyVersion;
  }

  function createTextSignature(payload = {}) {
    const normalized = JSON.stringify({
      title: String(payload.title || ''),
      description: String(payload.description || ''),
      checkbox: String(payload.checkbox || '')
    })
      .toLowerCase()
      .trim();
    let hash = 0;
    for (let i = 0; i < normalized.length; i++) {
      hash = (hash << 5) - hash + normalized.charCodeAt(i);
      hash |= 0;
    }
    return String(hash);
  }

  root.LinkumoriConsentState = Object.freeze({
    STORAGE_KEYS,
    currentVersions,
    isPolicyVersionAccepted,
    isCurrentAcceptance,
    createTextSignature
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
