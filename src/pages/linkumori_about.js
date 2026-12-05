/*
 * Linkumori — src/pages/linkumori_about.js
 * Copyright (c) 2025 Subham Mahesh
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
 * Legal and welcome page (ui/html/legal.html): shows the license and privacy
 * policy, records consent, and saves the optional features chosen there.
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2025-06-14   Subham Mahesh   First modification
 * 2025-08-21   Subham Mahesh   Second modification
 * 2025-09-05   Subham Mahesh   Third modification
 *
 * Note: Due to inline constraints, subsequent modifications may
 * not appear here. To view the full history, run:
 *
 *   node linkumori.js commit-history
 *
 * This writes COMMIT_HISTORY.md, listing all modifications by file,
 * author, and date.
 *
 * IMPORTANT NOTES
 * ---------------
 * - The commit-history command reads the git log, so it needs a
 *   git clone with full history; it does not work without .git.
 * - Older modifications may not appear in the generated
 *   COMMIT_HISTORY.md.
 * - If a file's inline notice is limited, check for a separate
 *   file-specific notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the inline notice as the final modification record.
 * - If a separate file-specific notice is provided, check the
 *   file's inline notice and COMMIT_HISTORY.md; if neither exists,
 *   treat the separate notice as the final modification record.
 * - Review individual modified source files for earlier notices.
 * - Some files may not contain notices within the file itself or
 *   may not be listed in COMMIT_HISTORY.md; a separate notice
 *   file may be provided instead.
 * - Not all source files have been modified, but review notices
 *   in all source files and any separate notice files (.md or .txt).
 * ============================================================
 */
(function () {
  'use strict';

  try {
    document.documentElement.classList.add('theme-preload');
  } catch (e) {
    // no-op
  }

  /* ---------------------------
     Configuration
  ----------------------------*/
  const LICENSE_PATH = '../../License.txt';
  const {
    accepted: CONSENT_STORAGE_KEY,
    policyVersion: CONSENT_VERSION_STORAGE_KEY,
    signature: CONSENT_SIGNATURE_STORAGE_KEY,
    adult: CONSENT_ADULT_STORAGE_KEY,
    postReloadOpenUrl: POST_RELOAD_OPEN_URL_STORAGE_KEY
  } = LinkumoriConsentState.STORAGE_KEYS;
  const OPTIONAL_FEATURES = [
    {
      key: 'searchLinkFixEnabled',
      toggleId: 'legal-search-link-fix-enabled-toggle'
    },
    {
      key: 'redirectionEnabled',
      toggleId: 'legal-redirection-enabled-toggle'
    },
    {
      key: 'etagReplacementEnabled',
      toggleId: 'legal-etag-filtering-toggle'
    }
  ];
  const {
    THEME_STORAGE_KEY,
    LAST_DARK_THEME_STORAGE_KEY,
    LIGHT_THEME_STORAGE_KEY,
    DARK_THEME_STORAGE_KEY,
    DEFAULT_THEME,
    buildThemeTogglePayload,
    isLightTheme,
    readBootstrapTheme,
    syncBootstrapTheme,
    normalizeTheme
  } = globalThis.LinkumoriTheme;
  const CONSENT_TEXT_KEYS = {
    title: 'linkumori_popup_consent_title',
    description: 'linkumori_popup_consent_description',
    checkbox: 'linkumori_popup_consent_checkbox'
  };

  /* ---------------------------
     State Management
  ----------------------------*/
  let state = {
    licenseContent: '',
    privacyContent: '',
    currentPrivacyVersion: '',
    privacyVersionMap: {},
    defaultPrivacyVersion: '',
    optionalFeatureValues: {},
    optionalFeatureDraft: {},
    optionalFeaturesSaving: false,
    isInitialized: false
  };
  let legalRedirectionModalResolver = null;
  let activeLegalReviewType = null;
  let pendingAdultConsentReviewType = null;

  /* --------------------------- 
     Utility Functions
  ----------------------------*/
  function $(id) {
    return document.getElementById(id);
  }

  function i18n(key, fallback = null) {
    try {
      if (typeof LinkumoriI18n !== 'undefined' && LinkumoriI18n.getMessage) {
        const message = LinkumoriI18n.getMessage(key);
        return message || fallback || key;
      }
    } catch (e) {
      // Silent fail
    }
    return fallback || key;
  }

  const setHTMLContent = globalThis.LinkumoriPageUtils.setHTML;

  function normalizeBoolean(value) {
    return value === true || value === 'true';
  }

  function getPageSourceMode() {
    try {
      const params = new URLSearchParams(window.location.search || '');
      return params.get('source') || '';
    } catch (e) {
      return '';
    }
  }

  function configureWelcomeSectionVisibility() {
    const sourceMode = getPageSourceMode();
    const guidedMode = sourceMode === 'first_install';
    const shouldShowWelcome = guidedMode;
    const welcomeHeader = $('welcome-section-header');
    const welcomeCard = $('welcome-section-card');
    const optionalFeaturesHeader = $('optional-features-section-header');
    const optionalFeaturesCard = $('optional-features-section-card');
    const privacyHeader = $('privacy-section-header');
    const privacyCard = $('privacy-section-card');
    const licenseHeader = $('license-section-header');
    const licenseCard = $('license-section-card');
    const nextButton = $('welcome-next-btn');

    if (welcomeHeader) {
      welcomeHeader.style.display = shouldShowWelcome ? '' : 'none';
    }
    if (welcomeCard) {
      welcomeCard.style.display = shouldShowWelcome ? '' : 'none';
    }
    if (optionalFeaturesHeader) {
      optionalFeaturesHeader.style.display = guidedMode ? '' : 'none';
    }
    if (optionalFeaturesCard) {
      optionalFeaturesCard.style.display = guidedMode ? '' : 'none';
    }

    const showLegalContentNow = !guidedMode;
    if (privacyHeader) privacyHeader.style.display = showLegalContentNow ? '' : 'none';
    if (privacyCard) privacyCard.style.display = showLegalContentNow ? '' : 'none';
    if (licenseHeader) licenseHeader.style.display = showLegalContentNow ? '' : 'none';
    if (licenseCard) licenseCard.style.display = showLegalContentNow ? '' : 'none';
    if (nextButton) nextButton.style.display = guidedMode ? '' : 'none';
  }

  function getPopupConsentPolicyVersion() {
    return LinkumoriConsentState.currentVersions().policyVersion;
  }

  function getCurrentConsentSignature() {
    const consentPayload = {
      title: i18n(CONSENT_TEXT_KEYS.title, ''),
      description: i18n(CONSENT_TEXT_KEYS.description, ''),
      checkbox: i18n(CONSENT_TEXT_KEYS.checkbox, '')
    };

    return LinkumoriConsentState.createTextSignature(consentPayload);
  }

  async function syncStoredConsentAggregate(consentAccepted, storedConsentAccepted) {
    if (
      storedConsentAccepted === consentAccepted ||
      typeof browser === 'undefined' ||
      !browser.storage ||
      !browser.storage.local
    ) {
      return;
    }

    await browser.storage.local.set({
      [CONSENT_STORAGE_KEY]: consentAccepted
    });
  }

  function getConsentNoticeMessage() {
    const sourceMode = getPageSourceMode();
    if (sourceMode === 'consent_update') {
      return i18n(
        'linkumori_legal_consent_notice_update',
        'Linkumori legal terms were updated. Review the Privacy Policy and License, then accept to continue using the extension.'
      );
    }

    if (sourceMode === 'first_install') {
      return i18n(
        'linkumori_legal_consent_notice_first_install',
        'Review the Privacy Policy and License below, then accept to finish setting up Linkumori.'
      );
    }

    return i18n(
      'linkumori_legal_consent_notice_default',
      'Review the Privacy Policy and License below, then accept to continue using Linkumori.'
    );
  }

  function updateConsentSectionText() {
    const notice = $('legal-consent-notice');
    if (notice) {
      notice.textContent = getConsentNoticeMessage();
    }
  }

  function showWithdrawConsentModal() {
    const modal = $('withdraw-consent-modal');
    if (!modal) {
      return;
    }

    const uninstallButton = $('withdraw-consent-modal-uninstall');
    if (uninstallButton) {
      const canUninstallSelf = canUseManagementUninstallSelf();
      uninstallButton.hidden = !canUninstallSelf;
      uninstallButton.disabled = !canUninstallSelf;
    }

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('show');
    });

    const closeButton = $('withdraw-consent-modal-close');
    if (closeButton) {
      setTimeout(() => {
        try {
          closeButton.focus();
        } catch (e) {
          // no-op
        }
      }, 50);
    }
  }

  function hideWithdrawConsentModal() {
    const modal = $('withdraw-consent-modal');
    if (!modal) {
      return;
    }

    modal.classList.remove('show');
    modal.style.display = 'none';
  }

  function showWithdrawUninstallConfirmModal() {
    const modal = $('withdraw-uninstall-confirm-modal');
    if (!modal) {
      withdrawConsentByUninstalling().catch(() => {});
      return;
    }

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('show');
    });

    const cancelButton = $('withdraw-uninstall-confirm-modal-cancel');
    if (cancelButton) {
      setTimeout(() => {
        try {
          cancelButton.focus();
        } catch (e) {
          // no-op
        }
      }, 50);
    }
  }

  function hideWithdrawUninstallConfirmModal() {
    const modal = $('withdraw-uninstall-confirm-modal');
    if (!modal) {
      return;
    }

    modal.classList.remove('show');
    modal.style.display = 'none';
  }

  function cancelWithdrawUninstallConfirmModal() {
    hideWithdrawUninstallConfirmModal();
    showNotification(
      i18n('linkumori_legal_consent_withdraw_uninstall_cancelled', 'Uninstall cancelled. Linkumori remains installed.'),
      'info'
    );
  }

  function canUseManagementUninstallSelf() {
    return (
      typeof browser !== 'undefined' && browser.management && typeof browser.management.uninstallSelf === 'function'
    );
  }

  async function withdrawConsentByUninstalling(triggerButton = $('withdraw-uninstall-confirm-modal-proceed')) {
    const uninstallButton = triggerButton;
    if (!canUseManagementUninstallSelf()) {
      showNotification(
        i18n(
          'linkumori_legal_consent_withdraw_uninstall_unavailable',
          'Direct uninstall is not available here. You can still withdraw consent by uninstalling Linkumori from the browser add-ons page.'
        ),
        'error'
      );
      return false;
    }

    try {
      if (uninstallButton) {
        uninstallButton.disabled = true;
      }

      await browser.management.uninstallSelf({
        showConfirmDialog: false
      });
      return true;
    } catch (e) {
      if (uninstallButton) {
        uninstallButton.disabled = false;
      }
      showNotification(
        i18n(
          'linkumori_legal_consent_withdraw_uninstall_failed',
          'Linkumori was not uninstalled. You can try again or uninstall it from the browser add-ons page.'
        ),
        'error'
      );
      return false;
    }
  }

  function showAdultConsentModal(reviewType) {
    const modal = $('legal-adult-consent-modal');
    if (!modal) {
      showLegalDocumentReviewModal(reviewType);
      return;
    }

    pendingAdultConsentReviewType = reviewType;
    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('show');
    });

    const confirmButton = $('legal-adult-consent-modal-confirm');
    if (confirmButton) {
      setTimeout(() => {
        try {
          confirmButton.focus();
        } catch (e) {
          // no-op
        }
      }, 50);
    }
  }

  function hideAdultConsentModal() {
    const modal = $('legal-adult-consent-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
    }
    pendingAdultConsentReviewType = null;
  }

  async function openLegalDocumentReviewWithAdultGate(reviewType) {
    if (await hasAcceptedAdultConsent()) {
      showLegalDocumentReviewModal(reviewType);
      return;
    }

    showAdultConsentModal(reviewType);
  }

  async function confirmAdultConsentAndContinue() {
    const reviewType = pendingAdultConsentReviewType;

    try {
      await browser.storage.local.set({
        [CONSENT_ADULT_STORAGE_KEY]: true,
        [CONSENT_STORAGE_KEY]: await hasAcceptedCurrentLegalConsent()
      });
      hideAdultConsentModal();
      await refreshConsentUI();
      const consentState = await getStoredConsentState();
      if (reviewType !== 'privacy') {
        showNotification(
          i18n('linkumori_legal_adult_consent_saved', 'Age confirmation saved for the Privacy Policy.'),
          'success'
        );
      } else if (!consentState.legalAccepted) {
        showLegalDocumentReviewModal('privacy');
      } else {
        showNotification(i18n('linkumori_legal_consent_saved', 'Consent accepted.'), 'success');
      }
    } catch (e) {
      showNotification(i18n('linkumori_legal_consent_save_failed', 'Failed to save consent.'), 'error');
    }
  }

  async function declineAdultConsent() {
    const declineButton = $('legal-adult-consent-modal-decline');
    try {
      if (declineButton) {
        declineButton.disabled = true;
      }

      await browser.storage.local.set({
        [CONSENT_ADULT_STORAGE_KEY]: false,
        [CONSENT_STORAGE_KEY]: false
      });
    } catch (e) {
      // no-op
    }

    hideAdultConsentModal();
    await refreshConsentUI();
    const uninstallStarted = await withdrawConsentByUninstalling(declineButton);
    if (!uninstallStarted && declineButton) {
      declineButton.disabled = false;
    }
  }

  function showLegalRedirectionWarningModal() {
    const modal = $('legal-redirection-warning-modal');
    if (!modal) {
      return Promise.resolve(true);
    }

    if (legalRedirectionModalResolver) {
      legalRedirectionModalResolver(false);
      legalRedirectionModalResolver = null;
    }

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('show');
    });

    const continueButton = $('legal-redirection-warning-continue');
    if (continueButton) {
      setTimeout(() => {
        try {
          continueButton.focus();
        } catch (e) {
          // no-op
        }
      }, 50);
    }

    return new Promise(resolve => {
      legalRedirectionModalResolver = resolve;
    });
  }

  function resolveLegalRedirectionWarningModal(result) {
    const modal = $('legal-redirection-warning-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
    }

    if (typeof legalRedirectionModalResolver === 'function') {
      legalRedirectionModalResolver(!!result);
      legalRedirectionModalResolver = null;
    }
  }

  function getLegalDocumentReviewConfig(type) {
    if (type === 'privacy') {
      return {
        content: state.privacyContent,
        title: i18n('linkumori_legal_document_review_privacy_title', 'Review Privacy Policy'),
        intro: i18n(
          'linkumori_legal_document_review_privacy_intro',
          'Read the current Privacy Policy before accepting it.'
        ),
        acceptLabel: i18n('linkumori_legal_document_review_privacy_accept', 'Accept Privacy Policy')
      };
    }

    return null;
  }

  function showLegalDocumentReviewModal(type) {
    const config = getLegalDocumentReviewConfig(type);
    const modal = $('legal-document-review-modal');
    const title = $('legal-document-review-modal-title');
    const intro = $('legal-document-review-modal-intro');
    const content = $('legal-document-review-modal-content');
    const acceptButton = $('legal-document-review-modal-accept');

    if (!config || !modal || !content) {
      return;
    }

    activeLegalReviewType = type;

    if (title) {
      title.textContent = config.title;
    }
    if (intro) {
      intro.textContent = config.intro;
    }
    if (acceptButton) {
      acceptButton.textContent = config.acceptLabel;
      acceptButton.disabled = !config.content;
    }

    configureLegalReviewPrivacyVersionSelector(type);

    content.className = 'content-area document-review-content';
    setHTMLContent(content, parseMarkdownToHTML(config.content || ''));
    content.scrollTop = 0;

    modal.style.display = 'flex';
    requestAnimationFrame(() => {
      modal.classList.add('show');
    });
  }

  function hideLegalDocumentReviewModal() {
    const modal = $('legal-document-review-modal');
    if (modal) {
      modal.classList.remove('show');
      modal.style.display = 'none';
    }
    activeLegalReviewType = null;
  }

  function getPrivacyVersionDisplayLabel(versionKey, value) {
    if (!value) {
      return versionKey;
    }

    const fallback = value.label || versionKey;
    if (!value.labelKey) {
      return fallback;
    }

    // i18n() returns the key itself when the message is missing.
    const message = i18n(value.labelKey, fallback);
    return message && message !== value.labelKey ? message : fallback;
  }

  function configureLegalReviewPrivacyVersionSelector(type) {
    const row = $('legal-document-review-privacy-version-row');
    const selector = $('legal-document-review-privacy-version-selector');
    const label = $('legal-document-review-privacy-version-label');
    const help = $('legal-document-review-privacy-version-help');
    if (!row || !selector) {
      return;
    }

    const showSelector = type === 'privacy' && Object.keys(state.privacyVersionMap).length > 0;
    row.style.display = showSelector ? '' : 'none';
    if (!showSelector) {
      selector.onchange = null;
      return;
    }

    if (label) {
      label.textContent = i18n('linkumori_privacy_version_label', 'Privacy policy language');
    }
    if (help) {
      help.textContent = i18n('linkumori_privacyVersionDescription', 'Choose which privacy policy document to view.');
    }

    selector.replaceChildren();
    Object.entries(state.privacyVersionMap).forEach(([versionKey, value]) => {
      const option = document.createElement('option');
      option.value = versionKey;
      option.textContent = getPrivacyVersionDisplayLabel(versionKey, value);
      selector.appendChild(option);
    });

    selector.value = state.currentPrivacyVersion || state.defaultPrivacyVersion;
    selector.onchange = async () => {
      const selectedVersion = selector.value;
      if (!state.privacyVersionMap[selectedVersion]) {
        return;
      }

      const content = $('legal-document-review-modal-content');
      if (content) {
        content.className = 'content-area document-review-content loading';
        content.textContent = i18n('linkumori_loadingContent', 'Loading content...');
      }

      await loadPrivacyContent(selectedVersion);
      if (content) {
        content.className = 'content-area document-review-content';
        setHTMLContent(content, parseMarkdownToHTML(state.privacyContent || ''));
        content.scrollTop = 0;
      }

      const mainSelector = $('privacy-version-selector');
      if (mainSelector) {
        mainSelector.value = state.currentPrivacyVersion;
      }
    };
  }

  function buildOptionalFeatureDefaults() {
    return OPTIONAL_FEATURES.reduce((acc, { key }) => {
      acc[key] = false;
      return acc;
    }, {});
  }

  function hasOptionalFeatureChanges() {
    return OPTIONAL_FEATURES.some(({ key }) => {
      return normalizeBoolean(state.optionalFeatureDraft[key]) !== normalizeBoolean(state.optionalFeatureValues[key]);
    });
  }

  function renderOptionalFeatures() {
    OPTIONAL_FEATURES.forEach(({ key, toggleId }) => {
      const toggle = $(toggleId);
      const draftValue = normalizeBoolean(state.optionalFeatureDraft[key]);

      if (toggle) {
        toggle.classList.toggle('active', draftValue);
        toggle.setAttribute('aria-checked', draftValue ? 'true' : 'false');
        toggle.disabled = state.optionalFeaturesSaving;
      }
    });

    const saveButton = $('optional-feature-save-btn');
    if (saveButton) {
      saveButton.disabled = state.optionalFeaturesSaving || !hasOptionalFeatureChanges();
      saveButton.textContent = state.optionalFeaturesSaving
        ? i18n('linkumori_status_saving', 'Saving...')
        : i18n('linkumori_legal_optional_features_save_button', 'Save and reload Linkumori');
    }

    const note = $('optional-features-note');
    if (note) {
      const hasChanges = hasOptionalFeatureChanges();
      note.classList.toggle('pending', hasChanges);
      note.textContent = state.optionalFeaturesSaving
        ? i18n(
            'linkumori_legal_optional_features_note_saving',
            'Saving your optional feature changes and reloading Linkumori.'
          )
        : hasChanges
          ? i18n(
              'linkumori_legal_optional_features_note_pending',
              'Changes are pending. Save to apply them and reopen this legal page.'
            )
          : i18n(
              'linkumori_legal_optional_features_note_default',
              'These features are disabled by default. Turn on any you want, then save and reload Linkumori.'
            );
    }
  }

  async function loadOptionalFeatures() {
    const defaults = buildOptionalFeatureDefaults();
    state.optionalFeatureValues = { ...defaults };
    state.optionalFeatureDraft = { ...defaults };

    try {
      if (typeof browser === 'undefined' || !browser.storage || !browser.storage.local) {
        renderOptionalFeatures();
        return;
      }

      const result = await browser.storage.local.get(OPTIONAL_FEATURES.map(({ key }) => key));
      OPTIONAL_FEATURES.forEach(({ key }) => {
        const value = normalizeBoolean(result[key]);
        state.optionalFeatureValues[key] = value;
        state.optionalFeatureDraft[key] = value;
      });
    } catch (e) {
      state.optionalFeatureValues = { ...defaults };
      state.optionalFeatureDraft = { ...defaults };
    }

    renderOptionalFeatures();
  }

  async function confirmOptionalFeatureToggle(featureKey, newValue) {
    if (featureKey !== 'redirectionEnabled' || !newValue) {
      return true;
    }
    return showLegalRedirectionWarningModal();
  }

  async function handleOptionalFeatureToggle(featureKey) {
    if (state.optionalFeaturesSaving) {
      return;
    }

    const nextValue = !normalizeBoolean(state.optionalFeatureDraft[featureKey]);
    const confirmed = await confirmOptionalFeatureToggle(featureKey, nextValue);
    if (!confirmed) {
      return;
    }

    state.optionalFeatureDraft[featureKey] = nextValue;
    renderOptionalFeatures();
  }

  function getPostReloadLegalPath() {
    const suffix = `${window.location.search || ''}${window.location.hash || ''}`;
    return `ui/html/legal.html${suffix}`;
  }

  async function queueLegalPageForPostReloadOpen() {
    const queuedPath = getPostReloadLegalPath();

    try {
      if (browser.runtime && typeof browser.runtime.sendMessage === 'function') {
        await globalThis.LinkumoriBackground.call('setSetting', POST_RELOAD_OPEN_URL_STORAGE_KEY, queuedPath);
      }
    } catch (e) {
      // Fall through and persist directly below.
    }

    if (browser.storage && browser.storage.local) {
      await browser.storage.local.set({
        [POST_RELOAD_OPEN_URL_STORAGE_KEY]: queuedPath
      });
      return;
    }

    throw new Error('Unable to persist post-reload legal page URL.');
  }

  async function saveOptionalFeatures() {
    if (state.optionalFeaturesSaving || !hasOptionalFeatureChanges()) {
      return;
    }

    state.optionalFeaturesSaving = true;
    renderOptionalFeatures();

    try {
      if (typeof browser === 'undefined' || !browser.runtime || typeof browser.runtime.sendMessage !== 'function') {
        throw new Error('Browser runtime messaging unavailable.');
      }

      await Promise.all(
        OPTIONAL_FEATURES.map(({ key }) => {
          return globalThis.LinkumoriBackground.call(
            'setSetting',
            key,
            normalizeBoolean(state.optionalFeatureDraft[key])
          );
        })
      );

      await queueLegalPageForPostReloadOpen();

      await globalThis.LinkumoriBackground.call('saveAllSettings');

      state.optionalFeatureValues = { ...state.optionalFeatureDraft };
      renderOptionalFeatures();
      showNotification(i18n('linkumori_status_save_successful', 'Settings saved.'), 'success');

      try {
        await globalThis.LinkumoriBackground.call('restartAddon');
      } catch (e) {
        if (typeof browser.runtime.reload === 'function') {
          browser.runtime.reload();
        }
      }
    } catch (e) {
      showNotification(
        i18n('linkumori_legal_optional_features_save_failed', 'Failed to save the optional feature changes.'),
        'error'
      );
    } finally {
      state.optionalFeaturesSaving = false;
      renderOptionalFeatures();
    }
  }

  async function getStoredConsentState() {
    const currentVersion = getPopupConsentPolicyVersion();
    const fallback = {
      accepted: false,
      legalAccepted: false,
      adultAccepted: false,
      currentVersion,
      canAccept: currentVersion !== null
    };

    try {
      if (typeof browser === 'undefined' || !browser.storage || !browser.storage.local) {
        return fallback;
      }

      const currentSignature = getCurrentConsentSignature();
      const result = await browser.storage.local.get([
        CONSENT_STORAGE_KEY,
        CONSENT_VERSION_STORAGE_KEY,
        CONSENT_SIGNATURE_STORAGE_KEY,
        CONSENT_ADULT_STORAGE_KEY
      ]);

      const acceptedVersion = Number(result[CONSENT_VERSION_STORAGE_KEY] || 0);
      const storedConsentAccepted = result[CONSENT_STORAGE_KEY] === true;
      const adultAccepted = result[CONSENT_ADULT_STORAGE_KEY] === true;
      const storedSignature =
        typeof result[CONSENT_SIGNATURE_STORAGE_KEY] === 'string' ? result[CONSENT_SIGNATURE_STORAGE_KEY] : '';
      const hasAcceptedCurrentLegalText = LinkumoriConsentState.isPolicyVersionAccepted(
        acceptedVersion,
        currentVersion
      );
      const consentAccepted = LinkumoriConsentState.isCurrentAcceptance({
        policyVersion: currentVersion,
        acceptedPolicyVersion: acceptedVersion,
        adultAccepted
      });

      if (hasAcceptedCurrentLegalText && storedSignature !== currentSignature) {
        await browser.storage.local.set({
          [CONSENT_SIGNATURE_STORAGE_KEY]: currentSignature
        });
      }

      await syncStoredConsentAggregate(consentAccepted, storedConsentAccepted);

      return {
        accepted: consentAccepted,
        legalAccepted: Boolean(hasAcceptedCurrentLegalText),
        adultAccepted,
        currentVersion,
        canAccept: currentVersion !== null
      };
    } catch (e) {
      return fallback;
    }
  }

  function updateConsentSectionUI(consentState) {
    const statusNode = $('legal-consent-status');
    const statusText = $('legal-consent-status-text');
    const acceptButton = $('legal-consent-accept-btn');
    const adultConsentButton = $('legal-adult-consent-open-btn');

    if (statusNode) {
      statusNode.classList.toggle('accepted', consentState.accepted);
      statusNode.classList.toggle('not-accepted', !consentState.accepted);
    }

    if (statusText) {
      if (consentState.accepted) {
        statusText.textContent = i18n(
          'linkumori_legal_consent_status_accepted',
          'Consent accepted. Linkumori can run with the current legal terms.'
        );
      } else if (!consentState.adultAccepted) {
        statusText.textContent = i18n(
          'linkumori_legal_consent_status_required_adult',
          'Consent required. Linkumori is paused until you confirm you are 18+ or legally an adult.'
        );
      } else {
        statusText.textContent = i18n(
          'linkumori_legal_consent_status_required_privacy',
          'Consent required. Linkumori is paused until you accept the current Privacy Policy.'
        );
      }
    }

    if (acceptButton) {
      acceptButton.disabled = consentState.legalAccepted || !consentState.canAccept;
      acceptButton.textContent = consentState.legalAccepted
        ? i18n('linkumori_legal_consent_button_accepted', 'Accepted')
        : i18n('linkumori_popup_consent_accept_button', 'Accept and continue');
    }

    if (adultConsentButton) {
      adultConsentButton.hidden = consentState.adultAccepted;
      adultConsentButton.disabled = consentState.adultAccepted;
    }

    updateSettingsButtonVisibility(consentState.accepted);
  }

  async function refreshConsentUI() {
    updateConsentSectionText();
    const consentState = await getStoredConsentState();
    updateConsentSectionUI(consentState);
  }

  async function hasAcceptedCurrentLegalConsent() {
    const policyVersion = getPopupConsentPolicyVersion();
    if (policyVersion === null || typeof browser === 'undefined' || !browser.storage || !browser.storage.local) {
      return false;
    }

    const result = await browser.storage.local.get([CONSENT_VERSION_STORAGE_KEY]);
    return LinkumoriConsentState.isPolicyVersionAccepted(result[CONSENT_VERSION_STORAGE_KEY], policyVersion);
  }

  async function hasAcceptedAdultConsent() {
    if (typeof browser === 'undefined' || !browser.storage || !browser.storage.local) {
      return false;
    }

    const result = await browser.storage.local.get([CONSENT_ADULT_STORAGE_KEY]);
    return result[CONSENT_ADULT_STORAGE_KEY] === true;
  }

  async function acceptLegalConsent() {
    const acceptButton = $('legal-consent-accept-btn');
    const policyVersion = getPopupConsentPolicyVersion();
    const adultAccepted = await hasAcceptedAdultConsent();

    if (policyVersion === null) {
      showNotification(
        i18n(
          'linkumori_legal_consent_error_version_unavailable',
          'Unable to determine the current consent policy version.'
        ),
        'error'
      );
      return false;
    }

    if (!adultAccepted) {
      showNotification(
        i18n(
          'linkumori_legal_consent_adult_required',
          'Confirm that you are 18+ or legally an adult before accepting.'
        ),
        'error'
      );
      return false;
    }

    const signature = getCurrentConsentSignature();

    try {
      if (acceptButton) {
        acceptButton.disabled = true;
      }

      await browser.storage.local.set({
        [CONSENT_STORAGE_KEY]: adultAccepted,
        [CONSENT_VERSION_STORAGE_KEY]: policyVersion,
        [CONSENT_SIGNATURE_STORAGE_KEY]: signature
      });

      await refreshConsentUI();
      showNotification(i18n('linkumori_legal_consent_saved', 'Consent accepted.'), 'success');
      return true;
    } catch (e) {
      if (acceptButton) {
        acceptButton.disabled = false;
      }
      showNotification(i18n('linkumori_legal_consent_save_failed', 'Failed to save consent.'), 'error');
      return false;
    }
  }

  /* --------------------------- 
     Browser Compatibility Check
  ----------------------------*/

  /* --------------------------- 
     Content Processing
  ----------------------------*/
  function escapeHtml(text) {
    if (typeof text !== 'string') return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function linkify(text) {
    const urlRegex = /(https?:\/\/[^\s'"<>()]+)/gi;
    return text.replace(urlRegex, url => {
      const cleanUrl = escapeHtml(url);
      return `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${cleanUrl}</a>`;
    });
  }

  /* --------------------------- 
     Markdown Parsing Functions
  ----------------------------*/
  function parseMarkdownToHTML(markdown) {
    if (!markdown || !markdown.trim()) {
      return `<p style="text-align: center; color: var(--text-muted); font-style: italic;">${i18n('linkumori_loadingContent', 'Loading content...')}</p>`;
    }

    try {
      const renderer = globalThis.LinkumoriMarkdown;
      if (renderer && typeof renderer.render === 'function') {
        return renderer.render(markdown);
      }
    } catch (error) {
      console.warn('Markdown rendering failed, falling back to plain text.', error);
    }

    return processTextContent(markdown);
  }

  function processTextContent(text) {
    if (!text || !text.trim()) {
      return `<p style="text-align: center; color: var(--text-muted); font-style: italic;">${i18n('linkumori_loadingContent', 'Loading content...')}</p>`;
    }

    let processedText = escapeHtml(text);
    processedText = linkify(processedText);

    // Convert double line breaks to paragraphs
    const paragraphs = processedText.split(/\n\s*\n/).filter(p => p.trim().length > 0);
    return paragraphs
      .map(p => `<p style="margin-bottom: 16px; line-height: 1.7;">${p.replace(/\n/g, '<br>')}</p>`)
      .join('\n');
  }

  /* --------------------------- 
     File Loading System
  ----------------------------*/
  async function loadTextFile(path, targetId, onSuccess) {
    const target = $(targetId);
    if (!target) {
      return false;
    }

    try {
      // Show loading state
      target.className = 'content-area loading';
      const loadingSpan = document.createElement('span');
      loadingSpan.textContent = i18n('linkumori_loadingContent', 'Loading content...');
      target.replaceChildren(loadingSpan);

      const response = await fetch(path, {
        cache: 'no-cache',
        headers: {
          Accept: 'text/plain,*/*'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const text = await response.text();

      if (!text || !text.trim()) {
        throw new Error(i18n('linkumori_fileEmptyError', 'File is empty or unreadable'));
      }

      // Determine if this is a markdown file
      const isMarkdown = path.toLowerCase().endsWith('.md') || path.toLowerCase().endsWith('.markdown');

      // Process and display content
      target.className = 'content-area';
      if (isMarkdown) {
        setHTMLContent(target, parseMarkdownToHTML(text));
      } else {
        // A plain-text document is shown exactly as written.
        setHTMLContent(target, `<pre class="plain-text-document">${linkify(escapeHtml(text))}</pre>`);
      }
      target.scrollTop = 0;

      // Call success callback
      if (typeof onSuccess === 'function') {
        onSuccess(text);
      }
      return true;
    } catch (error) {
      // Show error state
      target.className = 'content-area error';
      const wrapper = document.createElement('div');
      wrapper.style.textAlign = 'center';
      wrapper.style.padding = '20px';

      const strong = document.createElement('strong');
      strong.textContent = i18n('linkumori_loadError', 'Error loading content');
      wrapper.appendChild(strong);
      wrapper.appendChild(document.createElement('br'));
      wrapper.appendChild(document.createElement('br'));

      const message = document.createElement('span');
      message.style.fontSize = '13px';
      message.style.color = 'var(--text-muted)';
      message.textContent = error && error.message ? error.message : '';
      wrapper.appendChild(message);

      target.replaceChildren(wrapper);
      return false;
    }
  }

  async function loadPrivacyVersionMap() {
    // Set by src/shared/linkumori_privacy_policy_map.js.
    const config = globalThis.LinkumoriPrivacyPolicyMap;
    if (!config || !Array.isArray(config.versions) || config.versions.length === 0) {
      throw new Error('Invalid privacy policy map config');
    }

    const mapped = {};
    config.versions.forEach(entry => {
      if (!entry || typeof entry !== 'object') return;
      if (typeof entry.key !== 'string' || !entry.key.trim()) return;
      if (typeof entry.path !== 'string' || !entry.path.trim()) return;
      mapped[entry.key] = {
        path: entry.path,
        labelKey: typeof entry.labelKey === 'string' ? entry.labelKey : null,
        label: typeof entry.label === 'string' ? entry.label : null
      };
    });

    if (Object.keys(mapped).length === 0) {
      throw new Error('No valid privacy version entries');
    }

    state.privacyVersionMap = mapped;
    state.defaultPrivacyVersion =
      typeof config.defaultVersion === 'string' && mapped[config.defaultVersion]
        ? config.defaultVersion
        : Object.keys(mapped)[0];
    state.currentPrivacyVersion = state.defaultPrivacyVersion;
  }

  function initializePrivacyVersionSelector() {
    const selector = $('privacy-version-selector');
    if (!selector) {
      return;
    }

    selector.replaceChildren();
    const versionEntries = Object.entries(state.privacyVersionMap);
    if (versionEntries.length === 0) {
      selector.disabled = true;
      return;
    }

    selector.disabled = false;
    versionEntries.forEach(([versionKey, value]) => {
      const option = document.createElement('option');
      option.value = versionKey;
      option.textContent = getPrivacyVersionDisplayLabel(versionKey, value);
      selector.appendChild(option);
    });

    selector.value = state.currentPrivacyVersion;
    selector.addEventListener('change', async () => {
      const selectedVersion = selector.value;
      if (!state.privacyVersionMap[selectedVersion]) {
        return;
      }

      state.currentPrivacyVersion = selectedVersion;
      await loadPrivacyContent(selectedVersion);
    });
  }

  async function loadPrivacyContent(versionKey = state.currentPrivacyVersion) {
    const versionConfig = state.privacyVersionMap[versionKey] || state.privacyVersionMap[state.defaultPrivacyVersion];
    if (!versionConfig) {
      return false;
    }
    state.currentPrivacyVersion = versionKey in state.privacyVersionMap ? versionKey : state.defaultPrivacyVersion;

    disableActionButtons('privacy');
    const loaded = await loadTextFile(versionConfig.path, 'privacy-content', text => {
      state.privacyContent = text;
      enableActionButtons('privacy');
    });

    if (!loaded && state.currentPrivacyVersion !== state.defaultPrivacyVersion) {
      showNotification(
        i18n(
          'linkumori_privacyVersionLoadFailed',
          'Selected policy file not found. Loaded default privacy policy instead.'
        ),
        'error'
      );
      state.currentPrivacyVersion = state.defaultPrivacyVersion;
      const selector = $('privacy-version-selector');
      if (selector) selector.value = state.defaultPrivacyVersion;
      return loadPrivacyContent(state.defaultPrivacyVersion);
    }

    return loaded;
  }

  async function loadLicenseContent() {
    disableActionButtons('license');
    return loadTextFile(LICENSE_PATH, 'license-content', text => {
      state.licenseContent = text;
      enableActionButtons('license');
    });
  }

  async function loadAllContent() {
    const results = await Promise.allSettled([loadLicenseContent(), loadPrivacyContent(state.currentPrivacyVersion)]);

    const loadedCount = results.filter(r => r.status === 'fulfilled').length;
    return loadedCount > 0;
  }

  function enableActionButtons(type) {
    const buttons = {
      license: ['copy-license-btn', 'download-license-btn'],
      privacy: ['copy-privacy-btn', 'download-privacy-btn']
    };

    const buttonIds = buttons[type];
    if (buttonIds) {
      buttonIds.forEach(id => {
        const btn = $(id);
        if (btn) {
          btn.disabled = false;
          btn.style.opacity = '1';
        }
      });
    }
  }

  function disableActionButtons(type) {
    const buttons = {
      license: ['copy-license-btn', 'download-license-btn'],
      privacy: ['copy-privacy-btn', 'download-privacy-btn']
    };

    const buttonIds = buttons[type];
    if (buttonIds) {
      buttonIds.forEach(id => {
        const btn = $(id);
        if (btn) {
          btn.disabled = true;
          btn.style.opacity = '0.6';
        }
      });
    }
  }

  /* --------------------------- 
     Permission Management System
  ----------------------------*/

  /* --------------------------- 
     Clipboard & Download
  ----------------------------*/
  function copyText(text, successMessage) {
    if (!text) {
      showNotification(i18n('linkumori_nothingToCopy', 'Nothing to copy!'), 'error');
      return;
    }

    try {
      // Modern clipboard API
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard
          .writeText(text)
          .then(() => showNotification(successMessage, 'success'))
          .catch(() => {
            // Fallback
            fallbackCopy(text, successMessage);
          });
      } else {
        fallbackCopy(text, successMessage);
      }
    } catch (error) {
      showNotification(i18n('linkumori_copyFailed', 'Failed to copy!'), 'error');
    }
  }

  function fallbackCopy(text, successMessage) {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();

    try {
      document.execCommand('copy');
      showNotification(successMessage, 'success');
    } catch (err) {
      showNotification(i18n('linkumori_copyFailed', 'Failed to copy!'), 'error');
    }

    document.body.removeChild(textarea);
  }

  function downloadFile(content, filename, successMessage) {
    if (!content) {
      showNotification(i18n('linkumori_nothingToDownload', 'Nothing to download!'), 'error');
      return;
    }

    try {
      // Determine if this is markdown content and convert to HTML
      let downloadContent = content;
      let mimeType = 'text/html;charset=utf-8';

      // A plain-text document is saved exactly as written.
      if (filename.toLowerCase().endsWith('.txt')) mimeType = 'text/plain;charset=utf-8';

      // Check if filename suggests markdown content
      const isMarkdown =
        !filename.toLowerCase().endsWith('.txt') &&
        (filename.toLowerCase().includes('license') || filename.toLowerCase().includes('privacy'));

      if (isMarkdown) {
        // Convert markdown to HTML with proper document structure
        const htmlContent = parseMarkdownToHTML(content);
        downloadContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${filename
      .replace('.html', '')
      .replace(/[-_]/g, ' ')
      .replace(/\w\S*/g, txt => txt.charAt(0).toUpperCase() + txt.substr(1).toLowerCase())}</title>
    <style>
        body {
            font-family: 'Times New Roman', 'Liberation Serif', 'Georgia', serif;
            line-height: 1.8;
            max-width: 850px;
            margin: 0 auto;
            padding: 40px;
            color: #000000;
            background: #ffffff;
            font-size: 16px;
        }
        h1, h2, h3, h4, h5, h6 {
            font-family: 'Times New Roman', 'Liberation Serif', 'Georgia', serif;
            color: #000000;
            margin-top: 2em;
            margin-bottom: 0.8em;
            font-weight: bold;
            line-height: 1.3;
        }
        h1 {
            font-size: 2.2em;
            text-align: center;
            border-bottom: 2px solid #000000;
            padding-bottom: 0.5em;
        }
        h2 {
            font-size: 1.8em;
            margin-top: 2.5em;
        }
        h3 {
            font-size: 1.5em;
        }
        h4 {
            font-size: 1.3em;
        }
        h5 {
            font-size: 1.1em;
        }
        h6 {
            font-size: 1em;
        }
        p {
            margin-bottom: 1.2em;
            text-align: justify;
            hyphens: auto;
        }
        a {
            color: #0066cc;
            text-decoration: underline;
        }
        a:hover {
            color: #004499;
        }
        code {
            font-family: 'Courier New', 'Liberation Mono', monospace;
            background: #f5f5f5;
            padding: 2px 4px;
            border: 1px solid #dddddd;
            border-radius: 2px;
            font-size: 0.9em;
        }
        pre {
            font-family: 'Courier New', 'Liberation Mono', monospace;
            background: #f8f8f8;
            padding: 20px;
            border: 1px solid #dddddd;
            border-radius: 4px;
            overflow-x: auto;
            margin: 1.5em 0;
            line-height: 1.4;
        }
        table {
            border-collapse: collapse;
            width: 100%;
            margin: 2em 0;
            font-size: 0.95em;
            border: 2px solid #333333;
        }
        th, td {
            border: 1px solid #666666;
            padding: 14px 18px;
            text-align: left;
            vertical-align: top;
        }
        th {
            background: #e8e8e8;
            color: #000000;
            font-weight: bold;
            font-family: 'Times New Roman', 'Liberation Serif', 'Georgia', serif;
            border-bottom: 2px solid #333333;
        }
        tr:nth-child(even) {
            background: #f7f7f7;
        }
        tr:nth-child(odd) {
            background: #ffffff;
        }
        tr:hover {
            background: #f0f0f0;
        }
        hr {
            border: none;
            border-top: 1px solid #000000;
            margin: 3em 0;
            width: 50%;
            margin-left: auto;
            margin-right: auto;
        }
        ul, ol {
            margin: 1.2em 0;
            padding-left: 2em;
        }
        li {
            margin-bottom: 0.5em;
            line-height: 1.6;
        }
        blockquote {
            margin: 1.5em 2em;
            padding: 1em 2em;
            border-left: 4px solid #dddddd;
            background: #f9f9f9;
            font-style: italic;
        }
        strong {
            font-weight: bold;
        }
        em {
            font-style: italic;
        }
        @media print {
            body {
                font-size: 12pt;
                line-height: 1.6;
            }
            h1, h2, h3, h4, h5, h6 {
                page-break-after: avoid;
            }
            p, table, blockquote {
                page-break-inside: avoid;
            }
        }
        @media (max-width: 768px) {
            body {
                padding: 20px;
                font-size: 14px;
            }
            table {
                font-size: 0.85em;
            }
            th, td {
                padding: 8px 10px;
            }
        }
    </style>
</head>
<body>
${htmlContent}
</body>
</html>`;
      }

      const blob = new Blob([downloadContent], { type: mimeType });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');

      link.href = url;
      link.download = filename;
      link.style.display = 'none';

      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      // Clean up the URL object
      setTimeout(() => URL.revokeObjectURL(url), 100);

      showNotification(successMessage, 'success');
    } catch (error) {
      showNotification(i18n('linkumori_downloadFailed', 'Failed to download!'), 'error');
    }
  }

  /* --------------------------- 
     Notification System
  ----------------------------*/
  function showNotification(message, type = 'info') {
    // Remove any existing notifications
    const existing = document.querySelector('.notification-toast');
    if (existing) {
      existing.remove();
    }

    const palette = {
      success: {
        background: 'color-mix(in srgb, var(--bg-secondary) 88%, var(--accept-button) 12%)',
        border: 'var(--accept-button)',
        text: 'var(--text-primary)'
      },
      error: {
        background: 'color-mix(in srgb, var(--bg-secondary) 88%, var(--withdraw-button) 12%)',
        border: 'var(--withdraw-button)',
        text: 'var(--text-primary)'
      },
      info: {
        background: 'color-mix(in srgb, var(--bg-secondary) 90%, var(--button-primary) 10%)',
        border: 'var(--button-primary)',
        text: 'var(--text-primary)'
      }
    };
    const theme = palette[type] || palette.info;

    const notification = document.createElement('div');
    notification.className = `notification-toast ${type}`;
    notification.textContent = message;
    notification.style.cssText = `
      position: fixed;
      top: 16px;
      right: 16px;
      max-width: min(360px, calc(100vw - 32px));
      padding: 12px 14px;
      background: ${theme.background};
      color: ${theme.text};
      border: 1px solid ${theme.border};
      border-left-width: 3px;
      border-radius: 8px;
      box-shadow: 0 10px 24px var(--shadow-color);
      backdrop-filter: blur(10px);
      z-index: 10000;
      font-size: 13px;
      line-height: 1.45;
      letter-spacing: 0.1px;
      animation: notificationIn 0.18s ease-out forwards;
      transform: translateY(-6px);
      opacity: 0;
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
      notification.style.animation = 'notificationOut 0.16s ease-in forwards';
      setTimeout(() => notification.remove(), 180);
    }, 3000);

    if (!document.getElementById('notification-toast-styles')) {
      const style = document.createElement('style');
      style.id = 'notification-toast-styles';
      style.textContent = `
        @keyframes notificationIn {
          from { opacity: 0; transform: translateY(-6px); }
          to { opacity: 1; transform: translateY(0); }
        }

        @keyframes notificationOut {
          from { opacity: 1; transform: translateY(0); }
          to { opacity: 0; transform: translateY(-4px); }
        }
      `;
      document.head.appendChild(style);
    }
  }

  /* --------------------------- 
     Theme Management
  ----------------------------*/
  function initializeTheme() {
    try {
      const bootTheme = normalizeTheme(
        (typeof readBootstrapTheme === 'function' && readBootstrapTheme()) ||
          document.documentElement.getAttribute('data-theme') ||
          DEFAULT_THEME
      );
      document.documentElement.setAttribute('data-theme', bootTheme);
      syncBootstrapTheme(bootTheme);
      updateThemeButtonAria(bootTheme);

      if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
        browser.storage.local
          .get([THEME_STORAGE_KEY])
          .then(result => {
            const savedTheme = result[THEME_STORAGE_KEY] || bootTheme;
            const normalizedTheme = normalizeTheme(savedTheme);
            document.documentElement.setAttribute('data-theme', normalizedTheme);
            syncBootstrapTheme(normalizedTheme);
            updateThemeButtonAria(normalizedTheme);
          })
          .catch(() => {
            // Keep bootstrap theme if storage read fails.
          });
      }
    } catch (e) {
      document.documentElement.setAttribute('data-theme', normalizeTheme(DEFAULT_THEME));
    }

    // Re-enable transitions after initial theme paint to avoid first-load lag/flicker.
    requestAnimationFrame(() => {
      document.documentElement.classList.remove('theme-preload');
    });
  }

  async function toggleTheme() {
    try {
      const current = normalizeTheme(document.documentElement.getAttribute('data-theme') || DEFAULT_THEME);
      let updatePayload = {};
      let next = DEFAULT_THEME;
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
        try {
          const result = await browser.storage.local.get([
            LAST_DARK_THEME_STORAGE_KEY,
            LIGHT_THEME_STORAGE_KEY,
            DARK_THEME_STORAGE_KEY
          ]);
          const toggleState = buildThemeTogglePayload(current, result);
          next = toggleState.nextTheme;
          updatePayload = toggleState.payload;
        } catch (e) {
          const fallbackState = buildThemeTogglePayload(current, {});
          next = fallbackState.nextTheme;
          updatePayload = fallbackState.payload;
        }
      } else {
        const fallbackState = buildThemeTogglePayload(current, {});
        next = fallbackState.nextTheme;
        updatePayload = fallbackState.payload;
      }

      const normalizedNext = normalizeTheme(next);
      updatePayload[THEME_STORAGE_KEY] = normalizedNext;

      document.documentElement.setAttribute('data-theme', normalizedNext);
      syncBootstrapTheme(normalizedNext);
      updateThemeButtonAria(normalizedNext);

      if (typeof browser !== 'undefined' && browser.storage && browser.storage.local) {
        try {
          await browser.storage.local.set(updatePayload);
        } catch (e) {
          // no-op
        }
      }
    } catch (e) {
      // no-op
    }
  }

  function updateThemeButtonAria(theme) {
    const btn = $('theme-toggle');
    if (btn) {
      const ariaText = isLightTheme(theme)
        ? i18n('linkumori_switchToDarkTheme', 'Switch to dark theme')
        : i18n('linkumori_switchToLightTheme', 'Switch to light theme');
      btn.setAttribute('aria-label', ariaText);
    }
  }

  /* --------------------------- 
     Event Binding
  ----------------------------*/
  function bindEventListeners() {
    // Theme toggle
    const themeToggle = $('theme-toggle');
    if (themeToggle) {
      themeToggle.addEventListener('click', toggleTheme);
    }

    const variationsDownload = $('download-contributor-variations-btn');
    if (variationsDownload) variationsDownload.href = browser.runtime.getURL('CONTRIBUTOR_VARIATIONS.txt');

    // File action buttons
    const fileActions = [
      {
        btnId: 'copy-license-btn',
        action: () => copyText(state.licenseContent, i18n('linkumori_licenseCopied', 'License copied!'))
      },
      {
        btnId: 'download-license-btn',
        action: () =>
          downloadFile(state.licenseContent, 'License.txt', i18n('linkumori_licenseDownloaded', 'License downloaded!'))
      },
      {
        btnId: 'copy-privacy-btn',
        action: () => copyText(state.privacyContent, i18n('linkumori_privacyCopied', 'Privacy policy copied!'))
      },
      {
        btnId: 'download-privacy-btn',
        action: () =>
          downloadFile(
            state.privacyContent,
            'privacy-policy.html',
            i18n('linkumori_privacyDownloaded', 'Privacy policy downloaded!')
          )
      }
    ];

    // The full licence texts, saved as the plain-text files bundled with the add-on.
    const bundledLicenseTexts = [
      { btnId: 'download-mpl-btn', file: 'licenses/MPL-2.0.txt' },
      { btnId: 'download-liberation-btn', file: 'licenses/21st-Century-Liberation-License-1.0.txt' },
      { btnId: 'download-cc0-btn', file: 'licenses/CC0-1.0.txt' }
    ];
    bundledLicenseTexts.forEach(({ btnId, file }) => {
      fileActions.push({
        btnId,
        action: async () => {
          try {
            const response = await fetch(browser.runtime.getURL(file));
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            downloadFile(
              await response.text(),
              file.split('/').pop(),
              i18n('linkumori_licenseDownloaded', 'License downloaded!')
            );
          } catch (error) {
            showNotification(i18n('linkumori_downloadFailed', 'Failed to download!'), 'error');
          }
        }
      });
    });

    fileActions.forEach(({ btnId, action }) => {
      const btn = $(btnId);
      if (btn) {
        btn.addEventListener('click', action);
      }
    });

    const welcomeNextBtn = $('welcome-next-btn');
    if (welcomeNextBtn) {
      welcomeNextBtn.addEventListener('click', () => {
        const optionalFeaturesHeader = $('optional-features-section-header');
        const optionalFeaturesCard = $('optional-features-section-card');
        const privacyHeader = $('privacy-section-header');
        const privacyCard = $('privacy-section-card');
        const licenseHeader = $('license-section-header');
        const licenseCard = $('license-section-card');

        if (optionalFeaturesHeader) optionalFeaturesHeader.style.display = 'none';
        if (optionalFeaturesCard) optionalFeaturesCard.style.display = 'none';
        if (privacyHeader) privacyHeader.style.display = '';
        if (privacyCard) privacyCard.style.display = '';
        if (licenseHeader) licenseHeader.style.display = '';
        if (licenseCard) licenseCard.style.display = '';

        const welcomeHeader = $('welcome-section-header');
        const welcomeCard = $('welcome-section-card');
        if (welcomeHeader) welcomeHeader.style.display = 'none';
        if (welcomeCard) welcomeCard.style.display = 'none';

        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }

    const consentAcceptButton = $('legal-consent-accept-btn');
    if (consentAcceptButton) {
      consentAcceptButton.addEventListener('click', () => {
        openLegalDocumentReviewWithAdultGate('privacy').catch(() => {
          showNotification(i18n('linkumori_legal_consent_save_failed', 'Failed to save consent.'), 'error');
        });
      });
    }

    const adultConsentOpenButton = $('legal-adult-consent-open-btn');
    if (adultConsentOpenButton) {
      adultConsentOpenButton.addEventListener('click', () => {
        showAdultConsentModal(null);
      });
    }

    const adultConsentModalClose = $('legal-adult-consent-modal-close');
    if (adultConsentModalClose) {
      adultConsentModalClose.addEventListener('click', hideAdultConsentModal);
    }

    const adultConsentModalCancel = $('legal-adult-consent-modal-cancel');
    if (adultConsentModalCancel) {
      adultConsentModalCancel.addEventListener('click', hideAdultConsentModal);
    }

    const adultConsentModalDecline = $('legal-adult-consent-modal-decline');
    if (adultConsentModalDecline) {
      adultConsentModalDecline.addEventListener('click', () => {
        declineAdultConsent().catch(() => {});
      });
    }

    const adultConsentModalConfirm = $('legal-adult-consent-modal-confirm');
    if (adultConsentModalConfirm) {
      adultConsentModalConfirm.addEventListener('click', () => {
        confirmAdultConsentAndContinue().catch(() => {});
      });
    }

    const adultConsentModal = $('legal-adult-consent-modal');
    if (adultConsentModal) {
      adultConsentModal.addEventListener('click', event => {
        if (event.target === adultConsentModal) {
          hideAdultConsentModal();
        }
      });
    }

    const legalDocumentReviewModalClose = $('legal-document-review-modal-close');
    if (legalDocumentReviewModalClose) {
      legalDocumentReviewModalClose.addEventListener('click', hideLegalDocumentReviewModal);
    }

    const legalDocumentReviewModalCancel = $('legal-document-review-modal-cancel');
    if (legalDocumentReviewModalCancel) {
      legalDocumentReviewModalCancel.addEventListener('click', hideLegalDocumentReviewModal);
    }

    const legalDocumentReviewModalAccept = $('legal-document-review-modal-accept');
    if (legalDocumentReviewModalAccept) {
      legalDocumentReviewModalAccept.addEventListener('click', async () => {
        if (activeLegalReviewType !== 'privacy') {
          return;
        }

        legalDocumentReviewModalAccept.disabled = true;
        const accepted = await acceptLegalConsent();

        if (accepted) {
          const consentState = await getStoredConsentState();
          if (!consentState.legalAccepted) {
            showLegalDocumentReviewModal('privacy');
          } else {
            hideLegalDocumentReviewModal();
          }
        } else {
          legalDocumentReviewModalAccept.disabled = false;
        }
      });
    }

    const legalDocumentReviewModal = $('legal-document-review-modal');
    if (legalDocumentReviewModal) {
      legalDocumentReviewModal.addEventListener('click', event => {
        if (event.target === legalDocumentReviewModal) {
          hideLegalDocumentReviewModal();
        }
      });
    }

    const withdrawInfoButton = $('legal-consent-withdraw-info-btn');
    if (withdrawInfoButton) {
      withdrawInfoButton.addEventListener('click', showWithdrawConsentModal);
    }

    const withdrawModalClose = $('withdraw-consent-modal-close');
    if (withdrawModalClose) {
      withdrawModalClose.addEventListener('click', hideWithdrawConsentModal);
    }

    const withdrawModalAcknowledge = $('withdraw-consent-modal-acknowledge');
    if (withdrawModalAcknowledge) {
      withdrawModalAcknowledge.addEventListener('click', hideWithdrawConsentModal);
    }

    const withdrawModalUninstall = $('withdraw-consent-modal-uninstall');
    if (withdrawModalUninstall) {
      withdrawModalUninstall.addEventListener('click', showWithdrawUninstallConfirmModal);
    }

    const withdrawModal = $('withdraw-consent-modal');
    if (withdrawModal) {
      withdrawModal.addEventListener('click', event => {
        if (event.target === withdrawModal) {
          hideWithdrawConsentModal();
        }
      });
    }

    const withdrawUninstallConfirmModalClose = $('withdraw-uninstall-confirm-modal-close');
    if (withdrawUninstallConfirmModalClose) {
      withdrawUninstallConfirmModalClose.addEventListener('click', cancelWithdrawUninstallConfirmModal);
    }

    const withdrawUninstallConfirmModalCancel = $('withdraw-uninstall-confirm-modal-cancel');
    if (withdrawUninstallConfirmModalCancel) {
      withdrawUninstallConfirmModalCancel.addEventListener('click', cancelWithdrawUninstallConfirmModal);
    }

    const withdrawUninstallConfirmModalProceed = $('withdraw-uninstall-confirm-modal-proceed');
    if (withdrawUninstallConfirmModalProceed) {
      withdrawUninstallConfirmModalProceed.addEventListener('click', () => {
        withdrawConsentByUninstalling().catch(() => {});
      });
    }

    const withdrawUninstallConfirmModal = $('withdraw-uninstall-confirm-modal');
    if (withdrawUninstallConfirmModal) {
      withdrawUninstallConfirmModal.addEventListener('click', event => {
        if (event.target === withdrawUninstallConfirmModal) {
          cancelWithdrawUninstallConfirmModal();
        }
      });
    }

    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && $('withdraw-uninstall-confirm-modal')?.classList.contains('show')) {
        cancelWithdrawUninstallConfirmModal();
      }

      if (event.key === 'Escape' && $('legal-adult-consent-modal')?.classList.contains('show')) {
        hideAdultConsentModal();
      }

      if (event.key === 'Escape' && $('withdraw-consent-modal')?.classList.contains('show')) {
        hideWithdrawConsentModal();
      }

      if (event.key === 'Escape' && $('legal-redirection-warning-modal')?.classList.contains('show')) {
        resolveLegalRedirectionWarningModal(false);
      }
    });

    const legalRedirectionWarningModal = $('legal-redirection-warning-modal');
    if (legalRedirectionWarningModal) {
      legalRedirectionWarningModal.addEventListener('click', event => {
        if (event.target === legalRedirectionWarningModal) {
          resolveLegalRedirectionWarningModal(false);
        }
      });
    }

    const legalRedirectionWarningClose = $('legal-redirection-warning-modal-close');
    if (legalRedirectionWarningClose) {
      legalRedirectionWarningClose.addEventListener('click', () => {
        resolveLegalRedirectionWarningModal(false);
      });
    }

    const legalRedirectionWarningCancel = $('legal-redirection-warning-cancel');
    if (legalRedirectionWarningCancel) {
      legalRedirectionWarningCancel.addEventListener('click', () => {
        resolveLegalRedirectionWarningModal(false);
      });
    }

    const legalRedirectionWarningContinue = $('legal-redirection-warning-continue');
    if (legalRedirectionWarningContinue) {
      legalRedirectionWarningContinue.addEventListener('click', () => {
        resolveLegalRedirectionWarningModal(true);
      });
    }

    const legalRedirectionWarningAudit = $('legal-redirection-warning-audit');
    if (legalRedirectionWarningAudit && browser.runtime && typeof browser.runtime.getURL === 'function') {
      legalRedirectionWarningAudit.href = browser.runtime.getURL('ui/html/audit.html');
    }

    OPTIONAL_FEATURES.forEach(({ key, toggleId }) => {
      const toggle = $(toggleId);
      if (!toggle) {
        return;
      }

      toggle.addEventListener('click', () => {
        handleOptionalFeatureToggle(key);
      });

      toggle.addEventListener('keydown', event => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          handleOptionalFeatureToggle(key);
        }
      });
    });

    const optionalFeatureSaveBtn = $('optional-feature-save-btn');
    if (optionalFeatureSaveBtn) {
      optionalFeatureSaveBtn.addEventListener('click', saveOptionalFeatures);
    }

    // Browser storage change listener
    try {
      if (typeof browser !== 'undefined' && browser.storage && browser.storage.onChanged) {
        browser.storage.onChanged.addListener((changes, area) => {
          if (area !== 'local') return;

          if (changes['linkumori-theme']) {
            const newTheme = changes['linkumori-theme'].newValue;
            if (newTheme) {
              document.documentElement.setAttribute('data-theme', normalizeTheme(newTheme));
              syncBootstrapTheme(newTheme);
              updateThemeButtonAria(newTheme);
            }
          }

          if (
            changes[CONSENT_STORAGE_KEY] ||
            changes[CONSENT_VERSION_STORAGE_KEY] ||
            changes[CONSENT_SIGNATURE_STORAGE_KEY] ||
            changes[CONSENT_ADULT_STORAGE_KEY]
          ) {
            refreshConsentUI().catch(() => {
              updateSettingsButtonVisibility(false);
            });
          }

          const optionalFeatureKeys = OPTIONAL_FEATURES.filter(({ key }) =>
            Object.prototype.hasOwnProperty.call(changes, key)
          );
          if (optionalFeatureKeys.length > 0) {
            const hadPendingChanges = hasOptionalFeatureChanges();
            optionalFeatureKeys.forEach(({ key }) => {
              const newValue = normalizeBoolean(changes[key] && changes[key].newValue);
              state.optionalFeatureValues[key] = newValue;
              if (!hadPendingChanges) {
                state.optionalFeatureDraft[key] = newValue;
              }
            });
            renderOptionalFeatures();
          }
        });
      }
    } catch (e) {}
  }

  function updateSettingsButtonVisibility(consentAccepted) {
    const settingsButton = $('open-settings-btn');
    if (!settingsButton) return;
    settingsButton.style.display = consentAccepted ? '' : 'none';
  }

  /* --------------------------- 
     Internationalization
  ----------------------------*/
  function setLocalizedContent() {
    try {
      // Set document title
      document.title = i18n('linkumori_aboutPageTitle', 'Linkumori - About');

      // Set all data-i18n elements
      const i18nElements = document.querySelectorAll('[data-i18n]');
      i18nElements.forEach(element => {
        const key = element.getAttribute('data-i18n');
        const fallback = element.textContent.trim() || key;
        element.textContent = i18n(key, fallback);
      });

      // Set all data-i18n-placeholder elements
      const placeholderElements = document.querySelectorAll('[data-i18n-placeholder]');
      placeholderElements.forEach(element => {
        const key = element.getAttribute('data-i18n-placeholder');
        const fallback = element.placeholder || key;
        element.placeholder = i18n(key, fallback);
      });

      // Set all data-i18n-aria elements
      const ariaElements = document.querySelectorAll('[data-i18n-aria]');
      ariaElements.forEach(element => {
        const key = element.getAttribute('data-i18n-aria');
        const fallback = element.getAttribute('aria-label') || key;
        element.setAttribute('aria-label', i18n(key, fallback));
      });

      // Set all data-i18n-alt elements
      const altElements = document.querySelectorAll('[data-i18n-alt]');
      altElements.forEach(element => {
        const key = element.getAttribute('data-i18n-alt');
        const fallback = element.getAttribute('alt') || key;
        element.setAttribute('alt', i18n(key, fallback));
      });
    } catch (error) {}
  }

  /* --------------------------- 
     Initialization
  ----------------------------*/

  async function initialize() {
    if (state.isInitialized) {
      return;
    }

    try {
      // Wait for LinkumoriI18n to be ready
      if (typeof LinkumoriI18n !== 'undefined' && typeof LinkumoriI18n.ready === 'function') {
        await LinkumoriI18n.ready();
      }

      // Initialize in proper order
      try {
        await loadPrivacyVersionMap();
      } catch (error) {
        showNotification(
          i18n('linkumori_privacyVersionMapLoadFailed', 'Failed to load privacy policy version map.'),
          'error'
        );
      }
      configureWelcomeSectionVisibility();
      setLocalizedContent();
      updateConsentSectionText();
      initializePrivacyVersionSelector();
      initializeTheme();
      bindEventListeners();
      await loadOptionalFeatures();
      await refreshConsentUI();

      // Load content files
      const contentLoaded = await loadAllContent();
      if (!contentLoaded) {
      }

      // Initialize permission management

      state.isInitialized = true;
    } catch (error) {
      // Fallback initialization
      try {
        try {
          await loadPrivacyVersionMap();
        } catch (error) {
          showNotification(
            i18n('linkumori_privacyVersionMapLoadFailed', 'Failed to load privacy policy version map.'),
            'error'
          );
        }
        configureWelcomeSectionVisibility();
        setLocalizedContent();
        updateConsentSectionText();
        initializePrivacyVersionSelector();
        initializeTheme();
        bindEventListeners();
        await loadOptionalFeatures();
        await refreshConsentUI();
        state.isInitialized = true;
      } catch (fallbackError) {}
    }
  }

  /* --------------------------- 
     Entry Point
  ----------------------------*/
  if (document.readyState === 'loading') {
    initializeTheme();
    document.addEventListener('DOMContentLoaded', initialize);
  } else {
    // Document already loaded
    initializeTheme();
    setTimeout(initialize, 0);
  }
})();
