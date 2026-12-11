/*
 * Linkumori — src/pages/linkumori_audit.js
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
 * - Loads bundled rules JSON for audit inspection
 * - Loads the final merged runtime rules
 * - Loads custom rules and latest cached remote rules
 * - Uses LinkumoriI18n for audit page text and status messages
 * - Manages the audit source switcher and the FAQ
 * - Shown as the Rules Audit tab of the settings page
 *   (ui/html/settings.html#audit); the rules load when the tab is opened
 */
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
  const status = document.getElementById('audit-status-message');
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
      buttonKey: 'audit_source_bundled',
      titleKey: 'audit_source_bundled',
      sourceKey: 'audit_source_bundled_description',
      metaLabelKey: 'audit_meta_source_bundled'
    },
    final: {
      buttonKey: 'audit_source_final',
      titleKey: 'audit_source_final',
      sourceKey: 'audit_source_final_description',
      metaLabelKey: 'audit_meta_source_final'
    },
    custom: {
      buttonKey: 'custom_rules_title',
      titleKey: 'custom_rules_title',
      sourceKey: 'audit_source_custom_description',
      metaLabelKey: 'audit_meta_source_custom'
    },
    remote: {
      buttonKey: 'audit_source_remote',
      titleKey: 'audit_source_remote',
      sourceKey: 'audit_source_remote_description',
      metaLabelKey: 'audit_meta_source_remote'
    }
  };

  return sourceMap[sourceKey] || sourceMap.bundled;
}

function buildMetaText(sourceKey, data, charCount) {
  const providerCount = countProviders(data);
  const details = getSourceDetails(sourceKey);
  return translate(
    'audit_meta_template',
    translate(details.metaLabelKey),
    String(providerCount),
    String(charCount)
  );
}

function renderActiveSource() {
  const viewerTitle = document.getElementById('audit-source-title');
  const viewerSource = document.getElementById('audit-source-description');
  const viewerMeta = document.getElementById('audit-source-meta');
  const viewerJson = document.getElementById('audit-source-json');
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
    viewerMeta.textContent = translate('audit_meta_waiting');
  } else {
    const rendered = formatJson(activeData);
    const hasError = !!activeData.error;
    viewerJson.textContent = rendered;
    viewerJson.classList.toggle('is-error', hasError);
    viewerMeta.textContent = hasError
      ? translate('audit_meta_error')
      : buildMetaText(activeKey, activeData, rendered.length);
  }

  document.querySelectorAll('.audit-view-btn').forEach(button => {
    const on = button.dataset.source === activeKey;
    button.classList.toggle('active', on);
    button.setAttribute('aria-pressed', on ? 'true' : 'false');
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
    throw new Error(translate('audit_error_bundled_fetch', String(response.status)));
  }

  if (!globalThis.LinkumoriLZ4 || typeof globalThis.LinkumoriLZ4.decompressToString !== 'function') {
    throw new Error(translate('audit_error_bundled_fetch', 'LZ4'));
  }
  return JSON.parse(globalThis.LinkumoriLZ4.decompressToString(new Uint8Array(await response.arrayBuffer())));
}

async function readSetting(key, missingMessageKey) {
  const value = await globalThis.LinkumoriBackground.call('getSetting', key).catch(() => undefined);
  if (value === undefined) throw new Error(translate(missingMessageKey));
  return value;
}

async function loadFinalRules() {
  return readSetting('LinkumoriRulesData', 'audit_error_final_missing');
}

async function loadCustomRules() {
  return readSetting('custom_rules', 'audit_error_custom_missing');
}

async function loadRemoteRules() {
  const cache = await readSetting('remoteRulescache', 'audit_error_remote_cache_missing');
  if (!cache || typeof cache !== 'object') {
    return {
      unavailable: true,
      message: translate('audit_remote_unavailable')
    };
  }

  if (!cache.data || typeof cache.data !== 'object') {
    return {
      unavailable: true,
      message: translate('audit_remote_payload_unavailable')
    };
  }

  return cache.data;
}

async function refreshAudit() {
  setStatus(translate('audit_status_loading'), 'info');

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
      error: bundledResult.reason?.message || translate('audit_error_unknown_bundled')
    });
  }

  if (finalResult.status === 'fulfilled') {
    setSourceData('final', finalResult.value);
  } else {
    setSourceData('final', { error: finalResult.reason?.message || translate('audit_error_unknown_final') });
  }

  if (customResult.status === 'fulfilled') {
    setSourceData('custom', customResult.value);
  } else {
    setSourceData('custom', {
      error: customResult.reason?.message || translate('audit_error_unknown_custom')
    });
  }

  if (remoteResult.status === 'fulfilled') {
    setSourceData('remote', remoteResult.value);
  } else {
    setSourceData('remote', {
      error: remoteResult.reason?.message || translate('audit_error_unknown_remote')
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
      setStatus(translate('audit_status_remote_unavailable'), 'info');
    } else {
      setStatus(translate('audit_status_loaded'), 'success');
    }
    return;
  }

  if (hasBlockingFailure) {
    setStatus(translate('audit_status_partial_error'), 'error');
  }
}

const FAQ_ITEMS = [
  ['audit-provider', 'audit_faq_audit_provider_title', 'audit_faq_audit_provider_body'],
  ['override', 'audit_faq_override_title', 'audit_faq_override_by_name_body'],
  ['regex-pattern', 'audit_faq_regex_pattern_title', 'audit_faq_regex_pattern_body'],
  ['domain-patterns', 'audit_faq_domain_patterns_title', 'audit_faq_domain_patterns_body'],
  ['rules', 'audit_faq_rules_title', 'audit_faq_rules_body'],
  ['exceptions', 'audit_faq_exceptions_title', 'audit_faq_exceptions_body'],
  ['redirections', 'audit_faq_redirections_title', 'audit_faq_redirections_body'],
  ['methods-resources', 'audit_faq_methods_resources_title', 'audit_faq_methods_resources_body'],
  ['block-redirect-tab', 'audit_faq_block_redirect_tab_title', 'audit_faq_block_redirect_tab_body'],
  ['fields', 'audit_faq_fields_title', 'audit_faq_fields_body']
];

function setText() {
  setElementText('audit-viewer-title', 'audit_viewer_title');
  setElementText('audit-viewer-description', 'audit_viewer_description');
  setElementText('audit-refresh-button', 'audit_refresh_button');
  setElementText('audit-faq-button-text', 'audit_faq_button');
  setElementText('audit-source-button-bundled', 'audit_source_bundled');
  setElementText('audit-source-button-final', 'audit_source_final');
  setElementText('audit-source-button-custom', 'custom_rules_title');
  setElementText('audit-source-button-remote', 'audit_source_remote');
  setElementText('audit-faq-title', 'audit_faq_modal_title');
  setElementText('audit-faq-intro', 'audit_faq_intro');
  const close = document.getElementById('audit-faq-close');
  if (close) {
    close.setAttribute('aria-label', translate('audit_faq_close_aria'));
    close.title = translate('audit_faq_close_aria');
  }
  for (const [id, titleKey, bodyKey] of FAQ_ITEMS) {
    setElementText(`audit-faq-${id}-title`, titleKey);
    setElementHTML(`audit-faq-${id}-body`, bodyKey);
  }
}

let auditLoaded = false;

function loadAuditOnce() {
  if (auditLoaded) return;
  auditLoaded = true;
  refreshAudit().catch(error => {
    setStatus(error.message || translate('audit_status_refresh_failed'), 'error');
  });
}

function initAuditPage() {
  const section = document.getElementById('audit');
  if (!section) {
    return;
  }

  const textReady = LinkumoriI18n.ready()
    .then(() => {
      setText();
      renderActiveSource();
      LinkumoriI18n.addObserver(() => {
        setText();
        renderActiveSource();
      });
    })
    .catch(() => {
      setText();
      renderActiveSource();
    });

  document.addEventListener('linkumori:settings-tab', event => {
    if (event.detail?.id === 'audit') textReady.then(loadAuditOnce);
  });
  if (!section.hidden) textReady.then(loadAuditOnce);

  document.getElementById('audit-refresh-button')?.addEventListener('click', () => {
    refreshAudit().catch(error => {
      setStatus(error.message || translate('audit_status_refresh_failed'), 'error');
    });
  });

  const faq = document.getElementById('audit-faq');
  document.getElementById('audit-faq-button')?.addEventListener('click', () => {
    if (faq && !faq.open) faq.showModal();
  });
  document.getElementById('audit-faq-close')?.addEventListener('click', () => faq?.close());
  faq?.addEventListener('click', event => {
    if (event.target === faq) faq.close();
  });

  document.querySelectorAll('.audit-view-btn').forEach(button => {
    button.addEventListener('click', () => {
      sourceState.active = button.dataset.source;
      renderActiveSource();
    });
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initAuditPage);
} else {
  initAuditPage();
}
