/*
 * Linkumori — src/pages/linkumori_audit.js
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
 * - Loads bundled rules JSON for audit inspection
 * - Loads the final merged runtime rules
 * - Loads custom rules and latest cached remote rules
 * - Uses LinkumoriI18n for audit page text and status messages
 * - Manages the audit source switcher and FAQ modal interactions
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2025-06-14   Subham Mahesh   First modification
 * 2025-08-21   Subham Mahesh   Second modification
 * 2025-09-05   Subham Mahesh   Third modification
 * 2026-03-14   Subham Mahesh   Fourth modification
 * 2026-05-07   Subham Mahesh   fifth modification removed useless feature
 * 2026-05-07   Subham Mahesh   sixth modification restored some removed features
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
const { THEME_STORAGE_KEY, normalizeTheme } = globalThis.LinkumoriTheme;

const sourceState = {
  active: 'bundled',
  bundled: null,
  final: null,
  custom: null,
  remote: null
};

function translate(key, ...placeholders) {
  return LinkumoriI18n.getMessage(key, placeholders);
}

const setHTMLContent = globalThis.LinkumoriPageUtils.setHTML;

function setElementText(id, key) {
  const element = document.getElementById(id);
  if (!element) {
    return;
  }

  element.textContent = translate(key);
}

function setElementHTML(id, key) {
  const element = document.getElementById(id);
  if (!element) {
    return;
  }

  setHTMLContent(element, translate(key));
}

function formatJson(value) {
  return JSON.stringify(value, null, 2);
}

function countProviders(data) {
  if (!data || typeof data !== 'object' || !data.providers || typeof data.providers !== 'object') {
    return 0;
  }

  return Object.keys(data.providers).length;
}

function setStatus(message, type = 'info') {
  const status = document.getElementById('status-message');
  if (!status) {
    return;
  }

  status.textContent = message;
  status.style.display = 'block';
  status.classList.remove('status-success', 'status-error', 'status-info');
  status.classList.add(`status-${type}`);
}

function getSourceDetails(sourceKey) {
  const sourceMap = {
    bundled: {
      buttonKey: 'linkumori_audit_source_bundled',
      titleKey: 'linkumori_audit_source_bundled',
      sourceKey: 'linkumori_audit_source_bundled_description',
      metaLabelKey: 'linkumori_audit_meta_source_bundled'
    },
    final: {
      buttonKey: 'linkumori_audit_source_final',
      titleKey: 'linkumori_audit_source_final',
      sourceKey: 'linkumori_audit_source_final_description',
      metaLabelKey: 'linkumori_audit_meta_source_final'
    },
    custom: {
      buttonKey: 'linkumori_audit_source_custom',
      titleKey: 'linkumori_audit_source_custom',
      sourceKey: 'linkumori_audit_source_custom_description',
      metaLabelKey: 'linkumori_audit_meta_source_custom'
    },
    remote: {
      buttonKey: 'linkumori_audit_source_remote',
      titleKey: 'linkumori_audit_source_remote',
      sourceKey: 'linkumori_audit_source_remote_description',
      metaLabelKey: 'linkumori_audit_meta_source_remote'
    }
  };

  return sourceMap[sourceKey] || sourceMap.bundled;
}

function buildMetaText(sourceKey, data, charCount) {
  const providerCount = countProviders(data);
  const details = getSourceDetails(sourceKey);
  return translate(
    'linkumori_audit_meta_template',
    translate(details.metaLabelKey),
    String(providerCount),
    String(charCount)
  );
}

function renderActiveSource() {
  const viewerTitle = document.getElementById('viewer-title');
  const viewerSource = document.getElementById('viewer-source');
  const viewerMeta = document.getElementById('viewer-meta');
  const viewerJson = document.getElementById('viewer-json');
  const activeKey = sourceState.active;
  const activeData = sourceState[activeKey];

  if (!viewerTitle || !viewerSource || !viewerMeta || !viewerJson) {
    return;
  }

  const details = getSourceDetails(activeKey);
  viewerTitle.textContent = translate(details.titleKey);
  viewerSource.textContent = translate(details.sourceKey);

  if (activeData === null) {
    viewerJson.textContent = '{}';
    viewerJson.classList.remove('is-error');
    viewerMeta.textContent = translate('linkumori_audit_meta_waiting');
  } else {
    const rendered = formatJson(activeData);
    const hasError = !!activeData.error;
    viewerJson.textContent = rendered;
    viewerJson.classList.toggle('is-error', hasError);
    viewerMeta.textContent = hasError
      ? translate('linkumori_audit_meta_error')
      : buildMetaText(activeKey, activeData, rendered.length);
  }

  document.querySelectorAll('.audit-view-btn').forEach(button => {
    button.classList.toggle('active', button.dataset.source === activeKey);
  });
}

function setSourceData(sourceKey, data) {
  sourceState[sourceKey] = data;
  renderActiveSource();
}

async function loadBundledRules() {
  const bundledUrl = browser.runtime.getURL('data/linkumori-rules-min.json.lz4');
  const response = await fetch(bundledUrl, { cache: 'no-store' });

  if (!response.ok) {
    throw new Error(translate('linkumori_audit_error_bundled_fetch', String(response.status)));
  }

  if (!globalThis.LinkumoriLZ4 || typeof globalThis.LinkumoriLZ4.decompressToString !== 'function') {
    throw new Error(translate('linkumori_audit_error_bundled_fetch', 'LZ4'));
  }
  return JSON.parse(globalThis.LinkumoriLZ4.decompressToString(new Uint8Array(await response.arrayBuffer())));
}

// A setting from the background; a failed request or a missing setting
// both report the page's own message.
async function readSetting(key, missingMessageKey) {
  const value = await globalThis.LinkumoriBackground.call('getSetting', key).catch(() => undefined);
  if (value === undefined) throw new Error(translate(missingMessageKey));
  return value;
}

async function loadFinalRules() {
  return readSetting('LinkumoriRulesData', 'linkumori_audit_error_final_missing');
}

async function loadCustomRules() {
  return readSetting('custom_rules', 'linkumori_audit_error_custom_missing');
}

async function loadRemoteRules() {
  const cache = await readSetting('remoteRulescache', 'linkumori_audit_error_remote_cache_missing');
  if (!cache || typeof cache !== 'object') {
    return {
      unavailable: true,
      message: translate('linkumori_audit_remote_unavailable')
    };
  }

  if (!cache.data || typeof cache.data !== 'object') {
    return {
      unavailable: true,
      message: translate('linkumori_audit_remote_payload_unavailable')
    };
  }

  return cache.data;
}

async function refreshAudit() {
  setStatus(translate('linkumori_audit_status_loading'), 'info');

  const results = await Promise.allSettled([
    loadBundledRules(),
    loadFinalRules(),
    loadCustomRules(),
    loadRemoteRules()
  ]);

  const bundledResult = results[0];
  const finalResult = results[1];
  const customResult = results[2];
  const remoteResult = results[3];

  if (bundledResult.status === 'fulfilled') {
    setSourceData('bundled', bundledResult.value);
  } else {
    setSourceData('bundled', {
      error: bundledResult.reason?.message || translate('linkumori_audit_error_unknown_bundled')
    });
  }

  if (finalResult.status === 'fulfilled') {
    setSourceData('final', finalResult.value);
  } else {
    setSourceData('final', { error: finalResult.reason?.message || translate('linkumori_audit_error_unknown_final') });
  }

  if (customResult.status === 'fulfilled') {
    setSourceData('custom', customResult.value);
  } else {
    setSourceData('custom', {
      error: customResult.reason?.message || translate('linkumori_audit_error_unknown_custom')
    });
  }

  if (remoteResult.status === 'fulfilled') {
    setSourceData('remote', remoteResult.value);
  } else {
    setSourceData('remote', {
      error: remoteResult.reason?.message || translate('linkumori_audit_error_unknown_remote')
    });
  }

  const remoteUnavailable =
    remoteResult.status === 'fulfilled' && remoteResult.value && remoteResult.value.unavailable === true;
  const hasBlockingFailure =
    bundledResult.status !== 'fulfilled' ||
    finalResult.status !== 'fulfilled' ||
    customResult.status !== 'fulfilled' ||
    (remoteResult.status !== 'fulfilled' && !remoteUnavailable);

  if (
    bundledResult.status === 'fulfilled' &&
    finalResult.status === 'fulfilled' &&
    customResult.status === 'fulfilled' &&
    remoteResult.status === 'fulfilled'
  ) {
    if (remoteUnavailable) {
      setStatus(translate('linkumori_audit_status_remote_unavailable'), 'info');
    } else {
      setStatus(translate('linkumori_audit_status_loaded'), 'success');
    }
    return;
  }

  if (hasBlockingFailure) {
    setStatus(translate('linkumori_audit_status_partial_error'), 'error');
  }
}

// Applies the saved theme and wires the theme button (shared with other pages).
function initializeTheme() {
  globalThis.LinkumoriTheme.initializeThemeToggle(document.getElementById('theme-toggle'));
}

function showFaqModal() {
  const modal = document.getElementById('faq-modal');
  if (!modal) {
    return;
  }

  modal.style.display = 'flex';
  requestAnimationFrame(() => {
    modal.classList.add('show');
  });
}

function hideFaqModal() {
  const modal = document.getElementById('faq-modal');
  if (!modal) {
    return;
  }

  modal.classList.remove('show');
  setTimeout(() => {
    if (!modal.classList.contains('show')) {
      modal.style.display = 'none';
    }
  }, 300);
}

function setText() {
  document.title = translate('linkumori_audit_html_page_title');

  setElementText('audit-page-title', 'linkumori_audit_html_page_title');
  setElementText('audit-badge-label', 'linkumori_audit_badge_label');
  setElementText('audit-section-title', 'linkumori_audit_section_title');
  setElementText('audit-viewer-title', 'linkumori_audit_viewer_title');
  setElementText('audit-viewer-description', 'linkumori_audit_viewer_description');
  setElementText('refresh-button', 'linkumori_audit_refresh_button');
  setElementText('open-faq-button-text', 'linkumori_audit_faq_button');
  setElementText('source-button-bundled', 'linkumori_audit_source_bundled');
  setElementText('source-button-final', 'linkumori_audit_source_final');
  setElementText('source-button-custom', 'linkumori_audit_source_custom');
  setElementText('source-button-remote', 'linkumori_audit_source_remote');
  setElementText('faq-modal-title', 'linkumori_audit_faq_modal_title');

  setElementText('faq-audit-provider-title', 'linkumori_audit_faq_audit_provider_title');
  setElementHTML('faq-audit-provider-body', 'linkumori_audit_faq_audit_provider_body');
  setElementText('faq-override-title', 'linkumori_audit_faq_override_title');
  setElementHTML('faq-override-body', 'linkumori_audit_faq_override_body');
  setElementText('faq-regex-pattern-title', 'linkumori_audit_faq_regex_pattern_title');
  setElementHTML('faq-regex-pattern-body', 'linkumori_audit_faq_regex_pattern_body');
  setElementText('faq-domain-patterns-title', 'linkumori_audit_faq_domain_patterns_title');
  setElementHTML('faq-domain-patterns-body', 'linkumori_audit_faq_domain_patterns_body');
  setElementText('faq-rules-title', 'linkumori_audit_faq_rules_title');
  setElementHTML('faq-rules-body', 'linkumori_audit_faq_rules_body');
  setElementText('faq-exceptions-title', 'linkumori_audit_faq_exceptions_title');
  setElementHTML('faq-exceptions-body', 'linkumori_audit_faq_exceptions_body');
  setElementText('faq-redirections-title', 'linkumori_audit_faq_redirections_title');
  setElementHTML('faq-redirections-body', 'linkumori_audit_faq_redirections_body');
  setElementText('faq-methods-resources-title', 'linkumori_audit_faq_methods_resources_title');
  setElementHTML('faq-methods-resources-body', 'linkumori_audit_faq_methods_resources_body');
  setElementText('faq-block-redirect-tab-title', 'linkumori_audit_faq_block_redirect_tab_title');
  setElementHTML('faq-block-redirect-tab-body', 'linkumori_audit_faq_block_redirect_tab_body');
  setElementText('faq-fields-title', 'linkumori_audit_faq_fields_title');
  setElementHTML('faq-fields-body', 'linkumori_audit_faq_fields_body');
  setElementText('faq-intro', 'linkumori_audit_faq_intro');

  const themeToggle = document.getElementById('theme-toggle');
  if (themeToggle) {
    themeToggle.setAttribute('aria-label', translate('linkumori_audit_theme_toggle_aria'));
  }

  const closeFaqButton = document.getElementById('close-faq-button');
  if (closeFaqButton) {
    closeFaqButton.setAttribute('aria-label', translate('linkumori_audit_faq_close_aria'));
    closeFaqButton.setAttribute('title', translate('linkumori_audit_faq_close_aria'));
  }
}

function initAuditPage() {
  initializeTheme();

  LinkumoriI18n.ready()
    .then(() => {
      setText();
      renderActiveSource();
      LinkumoriI18n.addObserver(() => {
        setText();
        renderActiveSource();
      });
      return refreshAudit();
    })
    .catch(() => {
      setText();
      renderActiveSource();
      return refreshAudit();
    });

  const refreshButton = document.getElementById('refresh-button');
  const openFaqButton = document.getElementById('open-faq-button');
  const closeFaqButton = document.getElementById('close-faq-button');
  const faqModal = document.getElementById('faq-modal');

  if (refreshButton) {
    refreshButton.addEventListener('click', () => {
      refreshAudit().catch(error => {
        setStatus(error.message || translate('linkumori_audit_status_refresh_failed'), 'error');
      });
    });
  }

  if (openFaqButton) {
    openFaqButton.addEventListener('click', showFaqModal);
  }

  if (closeFaqButton) {
    closeFaqButton.addEventListener('click', hideFaqModal);
  }

  if (faqModal) {
    faqModal.addEventListener('click', event => {
      if (event.target === faqModal) {
        hideFaqModal();
      }
    });
  }

  document.querySelectorAll('.audit-view-btn').forEach(button => {
    button.addEventListener('click', () => {
      sourceState.active = button.dataset.source;
      renderActiveSource();
    });
  });
}

browser.storage.onChanged.addListener((changes, namespace) => {
  if (namespace === 'local' && changes[THEME_STORAGE_KEY] && changes[THEME_STORAGE_KEY].newValue) {
    document.documentElement.setAttribute('data-theme', normalizeTheme(changes[THEME_STORAGE_KEY].newValue));
  }
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    hideFaqModal();
  }
});

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAuditPage);
} else {
  initAuditPage();
}
