/*
 * Linkumori — src/pages/linkumori_settings.js
 * Copyright (c) 2025–2026 Subham Mahesh
 * License-Identifier: Apache-2.0
 *
 * Licensed under the Apache License, Version 2.0 (the
 * "License"); you may not use this file except in compliance
 * with the License. You may obtain a copy of the License at
 *
 *     licenses/Apache-2.0.txt
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on
 * an "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 *
 * Linkumori options page controller for the restored settings interface.
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const kebab = key =>
    key
      .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
      .replace(/([A-Z]+)([A-Z][a-z])/g, '$1-$2')
      .replace(/_/g, '-')
      .toLowerCase();
  const switchNode = key => $(`${kebab(key)}-toggle`) || $(kebab(key));
  const fieldNode = key => $(kebab(key));
  const switches = [
    'providerBlockingEnabled',
    'skipLocalNetwork',
    'historyCleaningEnabled',
    'searchLinkFixEnabled',
    'copyLinkMenuEnabled',
    'allowReferralMarketing',
    'pingBlockingEnabled',
    'redirectionEnabled',
    'remoteRulesEnabled',
    'disableGatekeeper',
    'builtInRulesEnabled',
    'linkumoriCNAMEUncloakEnabled',
    'cnameIgnoreRootDocument',
    'cnameReplayFullURL',
    'overloadModeEnabled',
    'overloadModeStripRuleOrder',
    'unboundedCyclesEnabled',
    'etagReplacementEnabled'
  ];
  const defaults = {
    cleaningEnabled: true,
    builtInRulesEnabled: true,
    remoteRulesEnabled: false,
    remoteRuleSets: [],
    primaryRuleURL: '',
    primaryHashURL: '',
    redirectionEnabled: false,
    providerBlockingEnabled: true,
    pingBlockingEnabled: true,
    etagReplacementEnabled: false,
    historyCleaningEnabled: true,
    copyLinkMenuEnabled: true,
    searchLinkFixEnabled: false,
    linkumoriCNAMEUncloakEnabled: true,
    cnameIgnoreRootDocument: true,
    cnameReplayFullURL: false,
    allowReferralMarketing: false,
    skipLocalNetwork: true,
    overloadModeEnabled: false,
    overloadModeStrategy: 'patch-and-merge',
    overloadModeStripRuleOrder: false,
    unboundedCyclesEnabled: false,
    disableGatekeeper: false,
    activityLogLimit: 100,
    badgeColor: '#1f4e79',
    badgeEnabled: true,
    statisticsEnabled: true,
    loggingEnabled: false
  };
  const textKeys = {
    'page-title': 'settings_html_page_title',
    'log-limit-label': 'setting_log_limit_label_with_range',
    'primary-rule-url-label': 'setting_rule_url_label',
    'primary-hash-url-label': 'setting_hash_url_label',
    'remote-rule-sets-label': 'setting_remote_rule_sets_label',
    'save-settings-btn-text': 'settings_html_save_button',
    'export-settings-btn-text': 'button_export',
    'import-settings-btn-text': 'button_import',
    'reset-settings-btn-text': 'button_reset',
    'audit-settings-btn-text': 'setting_html_audit_button',
    'remote-health-title': 'settings_remote_health_title',
    'export-remote-urls-btn-text': 'settings_remote_urls_export_button',
    'import-remote-urls-btn-text': 'settings_remote_urls_import_button',
    'settings-license-modal-title': 'license_title',
    'settings-license-modal-license-document-title': 'license_title',
    'settings-privacy-modal-title': 'privacy_policy_title',
    'settings-privacy-modal-privacy-document-title': 'privacy_policy_title',
    'settings-privacy-modal-privacy-version-label': 'privacy_version_label',
    'settings-privacy-modal-privacy-version-help': 'privacy_version_description',
    'refresh-remote-rules-btn': 'settings_remote_health_refresh',
    'remote-health-fetch-attempt-label': 'settings_remote_health_fetch_attempt_label',
    'remote-health-fetch-success-label': 'settings_remote_health_fetch_success_label',
    'remote-health-hash-verification-label': 'settings_remote_health_hash_verification_label',
    'remote-health-failure-reason-label': 'settings_remote_health_failure_reason_label',
    'remote-health-hash-status-label': 'settings_remote_health_hash_status_label',
    'remote-health-rule-collisions-label': 'settings_remote_health_rule_collisions_label',
    'remote-health-capabilities-label': 'settings_remote_health_capabilities_label',
    'remote-health-rule-patches-label': 'settings_remote_health_rule_patches_label'
  };
  const call = (operation, args = []) => globalThis.LinkumoriBackground.call(operation, ...args);
  const t = globalThis.LinkumoriPageUtils.translate;
  let saved = {},
    sessionConfirmed = false,
    picker = null,
    privacyVersions = null,
    legalReview = null,
    statusTimer = 0;

  function status(message, kind = 'success') {
    const node = $('status-message');
    if (!node) return;
    node.textContent = message;
    node.className = `status-message status-${kind}`;
    node.style.display = message ? 'block' : 'none';
    clearTimeout(statusTimer);
    if (message && (kind === 'success' || kind === 'info'))
      statusTimer = setTimeout(() => {
        node.style.display = 'none';
      }, 5000);
  }
  function translatePage() {
    document.title = t('settings_html_page_title', 'Linkumori settings');
    for (const [id, key] of Object.entries(textKeys))
      if ($(id)) {
        const value = t(key, $(id).textContent || key);
        $(id).textContent = value;
      }
    document.querySelectorAll('[data-i18n]').forEach(node => {
      node.textContent = t(node.dataset.i18n, node.textContent);
    });
    document.querySelectorAll('[id]').forEach(node => {
      if (textKeys[node.id] || node.children.length) return;
      const base = node.id.replace(/-/g, '_');
      const key = base.replace(/^linkumori_/, '');
      const value = t(key, '');
      if (value && value !== key) node.textContent = value;
    });
    $('theme-toggle')?.setAttribute('aria-label', t('theme_toggle_label', 'Toggle theme'));
    $('badged-color-picker')?.setAttribute('aria-label', t('badge_color_label', 'Toolbar badge color'));
    if ($('remote-rules-enabled-toggle')?.hasAttribute('aria-checked')) updateRemoteFields();
  }
  function showModal(id, visible = true) {
    const node = $(id);
    if (!node) return;
    node.style.removeProperty('display');
    node.classList.toggle('show', visible);
    node.hidden = !visible;
    node.setAttribute('aria-hidden', String(!visible));
  }
  function chooseModal(id, continueId, cancelId) {
    return new Promise(resolve => {
      const overlay = $(id),
        yes = $(continueId),
        no = $(cancelId);
      if (!overlay || !yes || !no) {
        resolve(window.confirm(t('confirmation_modal_text', 'Continue?')));
        return;
      }
      const finish = value => {
        yes.removeEventListener('click', onYes);
        no.removeEventListener('click', onNo);
        overlay.removeEventListener('click', onOverlay);
        showModal(id, false);
        resolve(value);
      };
      const onYes = () => finish(true),
        onNo = () => finish(false);
      const onOverlay = event => {
        if (event.target === overlay) finish(false);
      };
      yes.addEventListener('click', onYes);
      no.addEventListener('click', onNo);
      overlay.addEventListener('click', onOverlay);
      showModal(id, true);
      yes.focus();
    });
  }
  async function requirePhrase(title, description, phraseKey, fallbackPhrase) {
    const modal = $('confirmation-modal');
    if (!modal) return window.confirm(description || title);
    if ($('confirmation-modal-title')) $('confirmation-modal-title').textContent = title;
    if ($('confirmation-modal-text')) $('confirmation-modal-text').textContent = description;
    const phrase = t(phraseKey, fallbackPhrase);
    $('confirmation-phrase-text').textContent = phrase;
    $('confirmation-input').value = '';
    $('confirmation-modal-confirm-btn').disabled = true;
    $('confirmation-error').style.display = 'none';
    const input = $('confirmation-input');
    const confirm = $('confirmation-modal-confirm-btn'),
      cancel = $('confirmation-modal-cancel-btn');
    return new Promise(resolve => {
      const finish = value => {
        input.removeEventListener('input', validate);
        confirm.removeEventListener('click', onConfirm);
        cancel.removeEventListener('click', onCancel);
        modal.removeEventListener('click', onOverlay);
        showModal('confirmation-modal', false);
        resolve(value);
      };
      const validate = () => {
        confirm.disabled = input.value.trim() !== phrase;
      };
      const onConfirm = () =>
        input.value.trim() === phrase ? finish(true) : ($('confirmation-error').style.display = 'block');
      const onCancel = () => finish(false);
      const onOverlay = event => {
        if (event.target === modal) finish(false);
      };
      input.addEventListener('input', validate);
      confirm.addEventListener('click', onConfirm);
      cancel.addEventListener('click', onCancel);
      modal.addEventListener('click', onOverlay);
      showModal('confirmation-modal', true);
      input.focus();
    });
  }
  async function riskConfirmation({
    modal,
    yes,
    no,
    titleKey,
    bodyKey,
    phraseKey,
    fallbackPhrase = 'I accept full responsibility'
  }) {
    if (titleKey && $('confirmation-modal-title')) $('confirmation-modal-title').textContent = t(titleKey);
    if (bodyKey && $('confirmation-modal-text')) $('confirmation-modal-text').textContent = t(bodyKey);
    if (!(await chooseModal(modal, yes, no))) return false;
    if (modal === 'disable-gatekeeper-risk-modal' && !(await reviewLegalDocuments())) return false;
    sessionConfirmed = await requirePhrase(
      t('confirmation_modal_title', 'Confirm this change'),
      t('confirmation_final_text', 'This affects remote rule sources.'),
      phraseKey,
      fallbackPhrase
    );
    return sessionConfirmed;
  }
  function setToggle(id, value) {
    const node = switchNode(id);
    if (!node) return;
    if (node instanceof HTMLInputElement && node.type === 'checkbox') node.checked = value === true;
    node.classList.toggle('active', value === true);
    node.setAttribute('role', 'switch');
    node.setAttribute('aria-checked', value === true ? 'true' : 'false');
    node.tabIndex = 0;
  }
  function toggleValue(id) {
    return switchNode(id)?.getAttribute('aria-checked') === 'true';
  }
  function updateStrategyVisibility() {
    const active = toggleValue('overloadModeEnabled');
    $('overload-mode-options').hidden = !active;
    $('overload-mode-merge-order-option').hidden =
      !active ||
      !['patch-and-merge', 'merge-only'].includes(
        document.querySelector('[name="overloadModeStrategy"]:checked')?.value
      );
  }
  function fieldDescription(node, parts) {
    if (!node) return;
    node.replaceChildren();
    parts.forEach((part, index) => {
      if (!part) return;
      if (index && part.block) node.append(document.createElement('br'));
      const element = part.tag ? document.createElement(part.tag) : null;
      if (element) {
        element.className = part.className || '';
        element.textContent = part.text;
        node.append(element);
      } else node.append(document.createTextNode(`${index ? ' ' : ''}${part.text}`));
    });
  }
  const REMOTE_FIELDS = ['primaryRuleURL', 'primaryHashURL', 'remoteRuleSets'];
  const savedRemoteFieldValues = {};
  function updateRemoteFields() {
    const enabled = toggleValue('remoteRulesEnabled');
    const gatekeeperOff = toggleValue('disableGatekeeper');
    const confirmed = gatekeeperOff || sessionConfirmed;
    const alertState = gatekeeperOff && !enabled;
    const placeholders = {
      primaryRuleURL: 'rule_url_placeholder',
      primaryHashURL: 'hash_url_placeholder',
      remoteRuleSets: 'setting_remote_rule_sets_placeholder'
    };
    for (const id of ['primaryRuleURL', 'primaryHashURL', 'remoteRuleSets']) {
      const input = fieldNode(id);
      if (!input) continue;
      const needsConfirmation = !confirmed && !input.value.trim();
      input.classList.toggle('security-confirmation-required', needsConfirmation);
      input.disabled = !enabled;
      input.style.opacity = enabled ? '1' : '0.5';
      input.classList.toggle('remote-security-alert-state', alertState);
      input.placeholder = enabled
        ? t(needsConfirmation ? 'security_confirmation_required_placeholder' : placeholders[id], '')
        : alertState
          ? t(
              'remote_rules_gatekeeper_disabled_enable_remote_rule_alert',
              'Remote rules are off. Turn on remote rules to edit these addresses.'
            )
          : t('remote_rules_disabled_placeholder', 'Remote rules disabled - toggle below to enable');
    }
    for (const id of ['primary-rule-url-label', 'primary-hash-url-label', 'remote-rule-sets-label'])
      if ($(id)) $(id).style.opacity = enabled ? '1' : '0.5';
    for (const id of ['export-remote-urls-btn', 'import-remote-urls-btn'])
      if ($(id)) {
        $(id).disabled = !enabled;
        $(id).style.opacity = enabled ? '1' : '0.5';
      }
    const disabledText = {
      tag: 'strong',
      className: 'remote-disabled-message',
      text: t(
        'remote_rules_disabled_description',
        'Remote rules are disabled. Enable the toggle below to configure remote rule URLs.'
      )
    };
    for (const [id, basicKey, mandatoryKey] of [
      [
        'primary-rule-url-description',
        'setting_rule_url_description',
        'setting_rule_url_mandatory_hash'
      ],
      ['primary-hash-url-description', 'setting_hash_url_description', 'setting_hash_url_mandatory']
    ]) {
      const node = $(id);
      if (!node) continue;
      node.style.opacity = enabled ? '1' : '0.7';
      if (!enabled) {
        fieldDescription(node, [disabledText]);
        continue;
      }
      fieldDescription(node, [
        { text: `${t(basicKey, '')} ${t(mandatoryKey, '')}`.trim() },
        {
          tag: 'small',
          className: 'remote-security-notice',
          text: t('remote_rules_security_notice', ''),
          block: true
        },
        !confirmed && {
          tag: 'strong',
          className: 'remote-restriction-notice',
          text: t('remote_rules_restriction_notice', ''),
          block: true
        }
      ]);
    }
    const setsDescription = $('remote-rule-sets-description');
    if (setsDescription) {
      setsDescription.style.opacity = enabled ? '1' : '0.7';
      if (enabled)
        globalThis.LinkumoriPageUtils.setHTML(setsDescription, t('setting_remote_rule_sets_description', ''));
      else fieldDescription(setsDescription, [disabledText]);
    }
    const health = $('remote-health-card');
    if (health) {
      health.style.display = enabled ? '' : 'none';
      health.setAttribute('aria-hidden', String(!enabled));
    }
    if ($('refresh-remote-rules-btn')) $('refresh-remote-rules-btn').disabled = !enabled;
    $('remote-url-transfer-controls').style.display = confirmed ? '' : 'none';
  }
  // theme is the saved preference: "system", "light" or "dark".
  function applyTheme(theme) {
    const themes = globalThis.LinkumoriTheme;
    const value = themes.syncBootstrapTheme(theme);
    document.querySelectorAll('.theme-card').forEach(card => {
      const selected = card.dataset.themeOption === value;
      card.classList.toggle('active', selected);
      card.setAttribute('aria-checked', String(selected));
      card.tabIndex = selected ? 0 : -1;
    });
    const light = themes.isLightTheme(value);
    $('theme-toggle-sun-icon')?.classList.toggle('is-hidden', !light);
    $('theme-toggle-moon-icon')?.classList.toggle('is-hidden', light);
    const custom = Boolean(themes.findCustomTheme(value));
    if ($('custom-theme-edit-btn')) $('custom-theme-edit-btn').hidden = !custom;
    if ($('custom-theme-delete-btn')) $('custom-theme-delete-btn').hidden = !custom;
    return value;
  }
  async function persistTheme(value) {
    const theme = applyTheme(value);
    await browser.storage.local.set({ 'linkumori-theme': theme });
    saved['linkumori-theme'] = theme;
  }
  // Custom themes. Each one gets a card in the theme grid, drawn in its own
  // colours; the editor dialog makes or changes one with a colour picker per
  // colour. The four main colours are always set; the optional ones may be
  // left on Automatic, which works them out from the main four.
  const CUSTOM_COLOR_KEYS = ['page', 'surface', 'text', 'accent'];
  const CUSTOM_OPTIONAL_COLOR_KEYS = ['line', 'button', 'redirected', 'blocked', 'allowed', 'warning', 'danger'];
  const CUSTOM_ALL_COLOR_KEYS = [...CUSTOM_COLOR_KEYS, ...CUSTOM_OPTIONAL_COLOR_KEYS];
  const AUTOMATIC_COLOR_VARIABLE = { line: '--lg-line', button: '--lg-solid' };
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const customEditor = { id: '', colors: {}, start: {}, pickers: {}, opener: null, openKey: '' };
  function svgShape(tag, attributes) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }
  // The same small window the built-in theme cards show.
  function customThemePreview(colors) {
    const vars = globalThis.LinkumoriTheme.derivePalette(colors).vars;
    const svg = svgShape('svg', {
      class: 'theme-preview',
      viewBox: '0 0 80 60',
      'aria-hidden': 'true',
      focusable: 'false'
    });
    const shapes = [
      ['rect', { width: 80, height: 12, fill: vars['--lg-raised'] }],
      ['circle', { cx: 4, cy: 6, r: 1.5, fill: '#ff5f57' }],
      ['circle', { cx: 8, cy: 6, r: 1.5, fill: '#ffbd2e' }],
      ['circle', { cx: 12, cy: 6, r: 1.5, fill: '#28ca42' }],
      ['rect', { x: 16, y: 4, width: 40, height: 4, rx: 2, fill: vars['--lg-line'] }],
      ['rect', { y: 12, width: 80, height: 48, fill: vars['--lg-page'] }],
      ['rect', { x: 4, y: 15, width: 72, height: 42, rx: 2, fill: vars['--lg-surface'] }],
      ['rect', { x: 8, y: 19, width: 64, height: 4, fill: vars['--lg-accent'] }],
      ['rect', { x: 8, y: 27, width: 55, height: 2, fill: vars['--lg-text-2'] }],
      ['rect', { x: 8, y: 31, width: 45, height: 2, fill: vars['--lg-text-2'] }],
      ['rect', { x: 8, y: 35, width: 38, height: 2, fill: vars['--lg-text-2'] }],
      ['rect', { x: 8, y: 43, width: 16, height: 6, rx: 3, fill: vars['--lg-solid'] }]
    ];
    for (const [tag, attributes] of shapes) svg.append(svgShape(tag, attributes));
    return svg;
  }
  function renderCustomThemeCards() {
    const grid = document.querySelector('.theme-grid');
    if (!grid) return;
    const themes = globalThis.LinkumoriTheme;
    grid.querySelectorAll('.custom-theme-card').forEach(card => card.remove());
    for (const theme of themes.getCustomThemes()) {
      const card = document.createElement('div');
      card.className = 'theme-card custom-theme-card';
      card.dataset.themeOption = `${themes.CUSTOM_PREFIX}${theme.id}`;
      card.setAttribute('role', 'radio');
      card.setAttribute('aria-labelledby', `theme-name-custom-${theme.id}`);
      const name = document.createElement('span');
      name.className = 'theme-name';
      name.id = `theme-name-custom-${theme.id}`;
      name.textContent = theme.name;
      name.title = theme.name;
      card.append(customThemePreview(theme.colors), name);
      grid.append(card);
    }
    const create = $('custom-theme-create-btn');
    if (create) {
      const full = themes.getCustomThemes().length >= themes.MAX_CUSTOM_THEMES;
      create.disabled = full;
      create.title = full ? t('custom_theme_limit', '', [String(themes.MAX_CUSTOM_THEMES)]) : '';
    }
    applyTheme(themes.getThemePreference());
  }
  function showPreviewPart(key) {
    const preview = $('custom-theme-preview');
    if (!preview) return;
    const part = key || customEditor.openKey;
    if (part) preview.dataset.focus = part;
    else delete preview.dataset.focus;
  }
  // The colour an optional key has on Automatic, worked out from the rest.
  function automaticThemeColor(key) {
    const colors = { ...customEditor.colors };
    delete colors[key];
    const vars = globalThis.LinkumoriTheme.derivePalette(colors).vars;
    return vars[AUTOMATIC_COLOR_VARIABLE[key] || `--lg-${key}`];
  }
  function shownThemeColor(key) {
    return customEditor.colors[key] || automaticThemeColor(key);
  }
  function renderCustomThemeDraft() {
    const vars = globalThis.LinkumoriTheme.derivePalette(customEditor.colors).vars;
    const preview = $('custom-theme-preview');
    if (preview)
      for (const name of [
        'page',
        'surface',
        'raised',
        'line',
        'line-strong',
        'text',
        'text-3',
        'accent',
        'solid',
        'redirected',
        'blocked',
        'allowed',
        'warning',
        'danger-solid',
        'on-solid',
        'on-danger'
      ])
        preview.style.setProperty(`--ctp-${name}`, vars[`--lg-${name}`]);
    for (const key of CUSTOM_ALL_COLOR_KEYS) {
      const automatic = !customEditor.colors[key];
      const value = shownThemeColor(key);
      const swatch = $(`custom-theme-swatch-${key}`);
      if (swatch) swatch.style.backgroundColor = value;
      if ($(`custom-theme-swatch-${key}-value`))
        $(`custom-theme-swatch-${key}-value`).textContent = automatic
          ? t('custom_theme_color_auto_value', `Automatic (${value.toUpperCase()})`, [value.toUpperCase()])
          : value.toUpperCase();
      const reset = $(`custom-theme-reset-${key}`);
      if (reset) reset.disabled = customEditor.colors[key] === customEditor.start[key];
    }
  }
  function ensureCustomThemePickers() {
    if (!globalThis.LinkumoriPicker) return;
    for (const key of CUSTOM_ALL_COLOR_KEYS) {
      if (customEditor.pickers[key] || !$(`custom-theme-swatch-${key}`)) continue;
      const picker = LinkumoriPicker.create({
        el: `#custom-theme-swatch-${key}`,
        theme: 'nano',
        appClass: 'linkumori-linkumori-picker',
        default: shownThemeColor(key),
        components: {
          preview: true,
          opacity: false,
          hue: true,
          interaction: { hex: true, input: true, save: true }
        },
        strings: { save: t('button_save', 'Save'), cancel: t('button_cancel', 'Cancel') }
      });
      const take = color => {
        const value = color?.toHEXA?.().toString().slice(0, 7).toLowerCase();
        if (!/^#[0-9a-f]{6}$/.test(value || '')) return;
        // An optional colour stays on Automatic until a different one is chosen.
        if (!customEditor.colors[key] && CUSTOM_OPTIONAL_COLOR_KEYS.includes(key) && value === automaticThemeColor(key))
          return;
        customEditor.colors[key] = value;
        renderCustomThemeDraft();
      };
      picker.on('change', take);
      picker.on('save', take);
      picker.on('cancel', () => take(picker.getColor()));
      picker.on('show', () => {
        customEditor.openKey = key;
        showPreviewPart(key);
      });
      picker.on('hide', () => {
        if (customEditor.openKey === key) customEditor.openKey = '';
        showPreviewPart('');
      });
      customEditor.pickers[key] = picker;
      // Pointing at or focusing a colour marks the part of the preview it
      // changes; while a picker is open, its colour stays marked.
      const row = $(`custom-theme-swatch-${key}`).closest('.custom-theme-color-row');
      if (row) {
        row.addEventListener('pointerenter', () => showPreviewPart(key));
        row.addEventListener('focusin', () => showPreviewPart(key));
        row.addEventListener('pointerleave', () => showPreviewPart(''));
        row.addEventListener('focusout', () => showPreviewPart(''));
      }
    }
    // Reset puts a colour back as it was when the editor opened; an optional
    // colour the theme did not have goes back to Automatic.
    for (const key of CUSTOM_ALL_COLOR_KEYS) {
      const reset = $(`custom-theme-reset-${key}`);
      if (!reset || reset.dataset.bound) continue;
      reset.dataset.bound = 'true';
      reset.addEventListener('click', () => {
        if (customEditor.start[key]) customEditor.colors[key] = customEditor.start[key];
        else delete customEditor.colors[key];
        customEditor.pickers[key]?.setColor(shownThemeColor(key), true);
        renderCustomThemeDraft();
        $(`custom-theme-swatch-${key}`)?.focus();
      });
    }
  }
  // The colours of the theme shown now, to start a new theme from.
  function currentThemeColors() {
    const style = getComputedStyle(document.documentElement);
    const read = (name, fallback) => {
      const value = style.getPropertyValue(name).trim().toLowerCase();
      return /^#[0-9a-f]{6}$/.test(value) ? value : fallback;
    };
    return {
      page: read('--lg-page', '#161616'),
      surface: read('--lg-surface', '#1b1b1a'),
      text: read('--lg-text', '#e8e5df'),
      accent: read('--lg-accent', '#8fb8e0')
    };
  }
  function openCustomThemeEditor(theme) {
    const themes = globalThis.LinkumoriTheme;
    if (!theme && themes.getCustomThemes().length >= themes.MAX_CUSTOM_THEMES) {
      status(t('custom_theme_limit', '', [String(themes.MAX_CUSTOM_THEMES)]), 'error');
      return;
    }
    customEditor.id = theme?.id || '';
    customEditor.colors = { ...(theme?.colors || currentThemeColors()) };
    customEditor.start = { ...customEditor.colors };
    customEditor.opener = document.activeElement;
    $('custom-theme-modal-title').textContent = theme
      ? t('custom_theme_edit_title', 'Edit theme')
      : t('custom_theme_create_title', 'Create a theme');
    $('custom-theme-name-input').value =
      theme?.name || t('custom_theme_default_name', '', [String(themes.getCustomThemes().length + 1)]);
    for (const key of CUSTOM_ALL_COLOR_KEYS) {
      const label = $(`custom-theme-swatch-${key}-label`)?.textContent || key;
      $(`custom-theme-swatch-${key}`)?.setAttribute(
        'aria-label',
        t('custom_theme_color_choose', '', [label.toLowerCase()]) || label
      );
      $(`custom-theme-reset-${key}`)?.setAttribute(
        'aria-label',
        t('custom_theme_color_reset', '', [label.toLowerCase()]) || label
      );
    }
    ensureCustomThemePickers();
    for (const key of CUSTOM_ALL_COLOR_KEYS) customEditor.pickers[key]?.setColor(shownThemeColor(key), true);
    renderCustomThemeDraft();
    showModal('custom-theme-modal', true);
    $('custom-theme-name-input').focus();
    $('custom-theme-name-input').select();
  }
  function closeCustomThemeEditor() {
    for (const picker of Object.values(customEditor.pickers)) if (picker.isOpen?.()) picker.hide();
    customEditor.openKey = '';
    showPreviewPart('');
    showModal('custom-theme-modal', false);
    const opener = customEditor.opener;
    customEditor.opener = null;
    if (opener?.isConnected && !opener.hidden) opener.focus();
    else document.querySelector('.theme-card.active')?.focus();
  }
  async function saveCustomTheme() {
    const themes = globalThis.LinkumoriTheme;
    const list = themes.getCustomThemes();
    const name =
      $('custom-theme-name-input').value.replace(/\s+/g, ' ').trim() ||
      t('custom_theme_default_name', '', [String(list.length + 1)]);
    const id = customEditor.id || `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const theme = { id, name: name.slice(0, themes.MAX_THEME_NAME), colors: { ...customEditor.colors } };
    const index = list.findIndex(item => item.id === id);
    if (index >= 0) list[index] = theme;
    else list.push(theme);
    await themes.storeCustomThemes(list);
    renderCustomThemeCards();
    customEditor.opener = null;
    closeCustomThemeEditor();
    await persistTheme(`${themes.CUSTOM_PREFIX}${id}`);
    document.querySelector('.theme-card.active')?.focus();
    status(t('custom_theme_saved', 'Theme saved'));
  }
  async function deleteCurrentCustomTheme() {
    const themes = globalThis.LinkumoriTheme;
    const theme = themes.findCustomTheme(themes.getThemePreference());
    if (!theme) return;
    const message = t('custom_theme_delete_confirm', '', [theme.name]);
    const confirmed = globalThis.LinkumoriModal
      ? await globalThis.LinkumoriModal.confirm(message, {
          title: t('custom_theme_delete', 'Delete theme'),
          okText: t('custom_theme_delete', 'Delete theme')
        })
      : window.confirm(message);
    if (!confirmed) return;
    const base = themes.resolveTheme(themes.getThemePreference());
    await themes.storeCustomThemes(themes.getCustomThemes().filter(item => item.id !== theme.id));
    await persistTheme(base);
    renderCustomThemeCards();
    document.querySelector('.theme-card.active')?.focus();
    status(t('custom_theme_deleted', 'Theme deleted'));
  }
  function setupThemeCards() {
    const grid = document.querySelector('.theme-grid');
    if (!grid) return;
    const cards = () => [...grid.querySelectorAll('.theme-card')];
    grid.addEventListener('click', event => {
      const card = event.target.closest('.theme-card');
      if (card) void persistTheme(card.dataset.themeOption);
    });
    // A radio group: Space or Enter chooses, the arrow keys move and choose.
    grid.addEventListener('keydown', event => {
      const card = event.target.closest('.theme-card');
      if (!card) return;
      if (event.key === ' ' || event.key === 'Enter') {
        event.preventDefault();
        void persistTheme(card.dataset.themeOption);
        return;
      }
      const list = cards();
      const index = list.indexOf(card);
      const rtl = getComputedStyle(grid).direction === 'rtl';
      const step = {
        ArrowRight: rtl ? -1 : 1,
        ArrowDown: 1,
        ArrowLeft: rtl ? 1 : -1,
        ArrowUp: -1
      }[event.key];
      let next = -1;
      if (step) next = (index + step + list.length) % list.length;
      else if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = list.length - 1;
      if (next < 0) return;
      event.preventDefault();
      void persistTheme(list[next].dataset.themeOption).then(() => list[next].focus());
    });
    $('custom-theme-create-btn')?.addEventListener('click', () => openCustomThemeEditor(null));
    $('custom-theme-edit-btn')?.addEventListener('click', () => {
      const themes = globalThis.LinkumoriTheme;
      const theme = themes.findCustomTheme(themes.getThemePreference());
      if (theme) openCustomThemeEditor(theme);
    });
    $('custom-theme-delete-btn')?.addEventListener('click', () => void deleteCurrentCustomTheme());
    $('custom-theme-form')?.addEventListener('submit', event => {
      event.preventDefault();
      void saveCustomTheme();
    });
    $('custom-theme-cancel-btn')?.addEventListener('click', closeCustomThemeEditor);
    const modal = $('custom-theme-modal');
    modal?.addEventListener('click', event => {
      if (event.target === modal) closeCustomThemeEditor();
    });
    // Esc closes the dialog unless a colour picker is open (Esc closes that),
    // and Tab stays inside the dialog.
    modal?.addEventListener('keydown', event => {
      if (modal.hidden) return;
      if (event.key === 'Escape') {
        if (Object.values(customEditor.pickers).some(picker => picker.isOpen?.())) return;
        event.preventDefault();
        closeCustomThemeEditor();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = [...modal.querySelectorAll('button, input')].filter(
        node => !node.disabled && node.offsetParent !== null
      );
      const first = focusable[0],
        last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    });
    renderCustomThemeCards();
  }
  function renderColor(color) {
    const value = /^#(?:[\da-f]{6}|[\da-f]{8})$/i.test(String(color || '')) ? color : defaults.badgeColor;
    const node = $('badged-color-picker');
    if (node) {
      node.style.backgroundColor = value;
      node.style.setProperty('--color-preview', value);
    }
    if ($('color-value')) $('color-value').textContent = value.toUpperCase();
    if ($('badge-demo')) $('badge-demo').style.backgroundColor = value;
  }
  function initColorPicker(color) {
    renderColor(color);
    if (picker?.setColor) {
      picker.setColor(color || defaults.badgeColor, true);
      return;
    }
    if (!globalThis.LinkumoriPicker || !$('badged-color-picker')) return;
    try {
      picker = LinkumoriPicker.create({
        el: '#badged-color-picker',
        theme: 'nano',
        appClass: 'linkumori-linkumori-picker',
        default: color || defaults.badgeColor,
        components: {
          preview: true,
          opacity: true,
          hue: true,
          interaction: {
            hex: true,
            rgba: false,
            hsla: false,
            hsva: false,
            cmyk: false,
            input: true,
            clear: false,
            save: true
          }
        },
        strings: {
          save: t('button_save', 'Save'),
          cancel: t('button_cancel', 'Cancel'),
          clear: t('button_clear', 'Clear')
        }
      });
      picker.on('change', value => renderColor(value?.toHEXA?.().toString() || color));
      picker.on('save', value => {
        const next = value?.toHEXA?.().toString();
        if (next) {
          renderColor(next);
          void call('setSetting', ['badgeColor', next])
            .then(() => call('refreshBadge'))
            .then(() => {
              saved.badgeColor = next;
            });
        }
      });
    } catch (error) {
      console.warn('Could not initialize badge color picker', error);
    }
  }
  function setList(id, items, format) {
    const list = $(id);
    if (!list) return;
    list.replaceChildren();
    for (const item of items || []) {
      const li = document.createElement('li');
      li.textContent = format(item);
      list.append(li);
    }
    list.hidden = !items?.length;
  }
  function confirmRemoteCapabilities(capabilities) {
    $('settings-import-prompt-title').textContent = t(
      'settings_remote_health_capabilities_label',
      'Remote file capabilities:'
    ).replace(/:\s*$/, '');
    $('settings-import-prompt-message').textContent = t(
      'settings_remote_health_capability_warning',
      `Allow this remote source to use: ${capabilities.join(', ')}?`,
      [capabilities.join(', ')]
    );
    $('settings-import-prompt-cancel').textContent = t('button_cancel', 'Cancel');
    $('settings-import-prompt-confirm').textContent = t('button_confirm', 'Confirm');
    return chooseModal(
      'settings-import-prompt-modal',
      'settings-import-prompt-confirm-btn',
      'settings-import-prompt-cancel-btn'
    );
  }
  let savedCapabilitySource = '';
  async function renderRemoteCapabilities(health) {
    const list = $('remote-health-capabilities-list');
    const sources = Array.isArray(health?.sources) ? health.sources : [];
    const sensitiveOf = source => (source.capabilities || []).filter(cap => cap === 'redirect' || cap === 'block');
    const sensitive = sources.filter(source => sensitiveOf(source).length);
    if (!list) return;
    list.replaceChildren();
    const pending = [
      ...new Set(sensitive.flatMap(source => sensitiveOf(source).filter(cap => !(source.accepted || []).includes(cap))))
    ];
    $('remote-health-capabilities').textContent = pending.length
      ? t('settings_remote_health_capabilities_pending', `inactive until accepted: ${pending.join(', ')}`, [
          pending.join(', ')
        ])
      : sensitive.length
        ? t('settings_remote_health_capabilities_all_accepted', 'All accepted')
        : t('label_none', 'None');
    for (const source of sensitive) {
      const accepted = sensitiveOf(source).filter(cap => (source.accepted || []).includes(cap));
      const row = document.createElement('li');
      const title = document.createElement('div');
      title.textContent = `${source.ruleURL} — ${source.capabilities.join(', ')}`;
      row.append(title);
      const inputs = [];
      for (const capability of sensitiveOf(source)) {
        const label = document.createElement('label');
        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = accepted.includes(capability);
        input.disabled = !source.ok;
        input.dataset.capability = capability;
        label.append(
          input,
          document.createTextNode(capability === 'redirect' ? ' Allow redirects' : ' Allow provider blocking')
        );
        row.append(label);
        inputs.push(input);
      }
      const save = document.createElement('button');
      save.type = 'button';
      save.className = 'btn btn-secondary';
      const note = document.createElement('span');
      note.setAttribute('role', 'status');
      note.className = 'remote-capabilities-note';
      const selected = () => inputs.filter(input => input.checked).map(input => input.dataset.capability);
      const added = () => selected().filter(cap => !accepted.includes(cap));
      const refresh = () => {
        const chosen = selected();
        const changed = chosen.length !== accepted.length || chosen.some(cap => !accepted.includes(cap));
        const adding = added();
        save.textContent = adding.length
          ? t('settings_remote_health_capabilities_accept', `Accept ${adding.join(', ')}`, [
              adding.join(', ')
            ])
          : t('button_save', 'Save');
        save.disabled = !source.ok || !changed;
        if (changed) note.textContent = '';
      };
      inputs.forEach(input => input.addEventListener('change', refresh));
      refresh();
      if (savedCapabilitySource === source.ruleURL) {
        note.textContent = ` ${t('status_settings_saved', 'Saved')}`;
        savedCapabilitySource = '';
      }
      save.addEventListener('click', async () => {
        const adding = added();
        if (adding.length && !(await confirmRemoteCapabilities(adding))) return;
        save.disabled = true;
        try {
          await call('acceptRemoteRuleCapabilities', [source.ruleURL, selected()]);
          savedCapabilitySource = source.ruleURL;
          await loadHealth();
          status(t('status_settings_saved', 'Saved'));
        } catch (error) {
          save.disabled = false;
          status(error.message, 'error');
        }
      });
      row.append(save, note);
      list.append(row);
    }
    list.hidden = !sensitive.length;
  }
  async function loadHealth() {
    const [health, rulesLoadState] = await Promise.all([
      call('getRemoteRulesHealth').catch(() => ({})),
      call('getSetting', ['rulesLoadState']).catch(() => '')
    ]);
    $('remote-health-fetch-attempt').textContent = health?.lastFetchAttemptAt
      ? new Date(health.lastFetchAttemptAt).toLocaleString()
      : '—';
    $('remote-health-fetch-success').textContent = health?.lastFetchSuccessAt
      ? new Date(health.lastFetchSuccessAt).toLocaleString()
      : '—';
    $('remote-health-hash-verification').textContent = health?.lastHashVerificationAt
      ? new Date(health.lastHashVerificationAt).toLocaleString()
      : health?.sources?.some(source => source.ok)
        ? t('settings_remote_health_verified', 'Verified')
        : t('label_none', 'None');
    $('remote-health-failure-reason').textContent =
      health?.lastFailureReason || t('label_none', 'None');
    $('remote-health-hash-status').textContent = hashStatusText(rulesLoadState);
    const collisions = Array.isArray(health?.collisions) ? health.collisions : [];
    $('remote-health-rule-collisions').textContent = collisions.length
      ? `${collisions.length}`
      : t('label_none', 'None');
    setList(
      'remote-health-rule-collisions-list',
      collisions,
      item => `${item.source || ''} · ${item.provider || ''} · ${item.message || item.rule || ''}`
    );
    setList(
      'remote-health-rule-patches-list',
      health?.rulePatches || [],
      item => `${item.source || ''} · ${item.target || ''} · ${item.status || ''}: ${item.message || ''}`
    );
    $('remote-health-rule-patches').textContent = health?.rulePatches?.length
      ? `${health.rulePatches.length}`
      : t('label_none', 'None');
    await renderRemoteCapabilities(health);
  }
  async function load() {
    const keys = Object.keys(defaults);
    const [values, themeResult] = await Promise.all([
      call('getSettings', [keys]).catch(() =>
        Promise.all(keys.map(key => call('getSetting', [key]).catch(() => defaults[key]))).then(list =>
          Object.fromEntries(keys.map((key, index) => [key, list[index]]))
        )
      ),
      browser.storage.local.get(['linkumori-theme', 'linkumori-custom-themes']).catch(() => ({}))
    ]);
    saved = {};
    for (const key of keys) saved[key] = values?.[key] === undefined ? defaults[key] : values[key];
    if (saved.cnameIgnoreRootDocument === true && saved.cnameReplayFullURL === true) {
      saved.cnameReplayFullURL = false;
      await call('setSetting', ['cnameReplayFullURL', false]).catch(() => {});
    }
    for (const id of switches) setToggle(id, saved[id] === true);
    $('primary-rule-url').value = saved.primaryRuleURL || '';
    $('primary-hash-url').value = saved.primaryHashURL || '';
    const savedPairs = Array.isArray(saved.remoteRuleSets) ? saved.remoteRuleSets : [];
    const primaryIndex = savedPairs.findIndex(
      pair => pair.ruleURL === saved.primaryRuleURL && pair.hashURL === saved.primaryHashURL
    );
    const additionalPairs = primaryIndex >= 0 ? savedPairs.filter((_, index) => index !== primaryIndex) : savedPairs;
    $('remote-rule-sets').value = additionalPairs
      .map(pair => (pair.hashURL ? `${pair.ruleURL} | ${pair.hashURL}` : pair.ruleURL))
      .join('\n');
    for (const key of REMOTE_FIELDS) savedRemoteFieldValues[key] = fieldNode(key)?.value.trim() || '';
    $('activity-log-limit').value = Number(saved.activityLogLimit ?? 100);
    const strategy = saved.overloadModeStrategy || 'patch-and-merge';
    const strategyInput = document.querySelector(`[name="overloadModeStrategy"][value="${CSS.escape(strategy)}"]`);
    if (strategyInput) strategyInput.checked = true;
    $('overload-mode-strip-rule-order').checked = saved.overloadModeStripRuleOrder === true;
    if (Array.isArray(themeResult?.['linkumori-custom-themes']))
      await globalThis.LinkumoriTheme.storeCustomThemes(themeResult['linkumori-custom-themes'], true);
    applyTheme(themeResult?.['linkumori-theme']);
    renderCustomThemeCards();
    initColorPicker(saved.badgeColor || defaults.badgeColor);
    updateStrategyVisibility();
    updateRemoteFields();
    await Promise.all([
      loadHealth().catch(() => {}),
      displayBundledRulesInfo().catch(() => {})
    ]);
    translatePage();
  }
  const HASH_STATUS_KEYS = {
    remote_verified: 'hash_status_remote_verified',
    remote_built_in_merged: 'hash_status_remote_built_in_merged',
    remote_built_in_merged_custom: 'hash_status_remote_built_in_merged_custom',
    remote_failed: 'hash_status_remote_failed',
    hash_url_missing: 'hash_status_hash_url_missing',
    remote_rules_loaded: 'remote_rules_loaded',
    remote_custom_rules_merged: 'hash_status_remote_custom_merged',
    bundled_rules_loaded: 'status_builtin_only',
    bundled_rules_fallback: 'hash_status_bundled_rules_fallback',
    custom_only_loaded: 'hash_status_custom_only_loaded',
    custom_only_no_rules: 'hash_status_custom_only_no_rules',
    bundled_fallback_loaded: 'hash_status_bundled_fallback_loaded',
    fallback_rules_used: 'status_using_fallback',
    fallback_rules_used_after_remote_failure: 'hash_status_fallback_rules_used_after_remote_failure',
    fallback_rules_loaded: 'fallback_rules_loaded',
    cached_rules_used: 'status_using_cached',
    cache_remote_rules_after_remote_failure: 'hash_status_cache_remote_rules_after_remote_failure',
    cache_remote_rules_after_bundled_failure: 'hash_status_cache_remote_rules_after_bundled_failure',
    cache_remote_built_in_merged: 'hash_status_cache_remote_built_in_merged',
    cache_remote_custom_rules_after_remote_failure:
      'hash_status_cache_remote_custom_rules_after_remote_failure',
    cache_remote_custom_rules_after_bundled_failure:
      'hash_status_cache_remote_custom_rules_after_bundled_failure',
    cache_remote_built_in_merged_custom: 'hash_status_cache_remote_built_in_merged_custom',
    custom_rules_merged: 'status_custom_merged',
    custom_rules_failed: 'status_custom_failed'
  };
  function hashStatusText(value) {
    if (!value || typeof value !== 'string') return t('settings_remote_health_unknown', 'Unknown');
    return HASH_STATUS_KEYS[value] ? t(HASH_STATUS_KEYS[value], value) : value;
  }
  const localNumber = globalThis.LinkumoriPageUtils.localizeDigits;
  async function displayBundledRulesInfo() {
    const node = $('bundled-rules-status');
    if (!node) return;
    const get = (fn, params = []) => call(fn, params).catch(() => null);
    const [data, metadata, rulesLoadState, mergeStats, whitelist, snapshot, disabled] = await Promise.all([
      get('getSetting', ['LinkumoriRulesData']),
      get('getSetting', ['rulesMetadata']),
      get('getSetting', ['rulesLoadState']),
      get('getMergeStatistics'),
      get('getSetting', ['userWhitelist']),
      get('getProviderSnapshot'),
      get('getSetting', ['linkumori_disabled_rule_ids'])
    ]);
    node.replaceChildren();
    const line = (label, value, first = false, id = '') => {
      if (!first) node.append(document.createElement('br'));
      const strong = document.createElement('strong');
      strong.textContent = label;
      node.append(strong);
      if (value !== undefined && value !== null && value !== '') {
        const text = document.createTextNode(` ${value}`);
        if (id) {
          const valueNode = document.createElement('span');
          valueNode.id = id;
          valueNode.append(text);
          node.append(valueNode);
        } else node.append(text);
      } else if (id) {
        const valueNode = document.createElement('span');
        valueNode.id = id;
        node.append(document.createTextNode(' '), valueNode);
      }
    };
    if (!data?.providers) {
      line(t('rules_status_label', 'Status:'), t('rules_status_not_loaded', 'Not loaded'), true);
      node.style.color = 'var(--button-danger)';
      return;
    }
    const providers = Object.values(data.providers);
    const countRules = provider =>
      ['rules', 'rawRules', 'referral', 'redirections', 'paramRedirects', 'exceptions'].reduce(
        (total, key) => total + (Array.isArray(provider?.[key]) ? provider[key].length : 0),
        0
      );
    const ruleCount =
      snapshot?.ruleIds && typeof snapshot.ruleIds === 'object'
        ? Object.values(snapshot.ruleIds).reduce(
            (total, rule) => total + (Array.isArray(rule?.activationIds) ? rule.activationIds.length : 1),
            0
          )
        : providers.reduce((total, provider) => total + countRules(provider), 0);
    const stats = mergeStats || {};
    const disabledRuleCount = (() => {
      const ids = value =>
        Array.isArray(value)
          ? value.map(id => String(id || '').trim()).filter(Boolean)
          : typeof value === 'string'
            ? value.split(/\r?\n/).map(id => id.trim()).filter(Boolean)
            : [];
      try {
        const parsed = typeof disabled === 'string' ? JSON.parse(disabled) : disabled;
        if (Array.isArray(parsed)) return new Set(ids(parsed)).size;
      } catch (_) {}
      return new Set(ids(disabled)).size;
    })();
    const providerTotal = Number.isFinite(stats.writtenProviders) ? stats.writtenProviders : providers.length;
    const ruleTotal = Number.isFinite(stats.writtenRules) ? stats.writtenRules : ruleCount;
    line(t('cln_json_rules_section', 'Rules:'), '', true);
    line(t('rules_status_label', 'Status:'), t('status_active', 'Active'));
    line(
      t('custom_rules_editor_custom', 'Custom:'),
      localNumber(Number(stats.customProviders) || 0),
      false,
      'custom-count'
    );
    line(
      t('custom_rules_editor_builtin', 'Built-in:'),
      localNumber(Number(stats.builtInProviders) || 0),
      false,
      'builtin-count'
    );
    line(
      t('custom_rules_editor_total', 'Total:'),
      localNumber(Number.isFinite(stats.writtenProviders) ? stats.writtenProviders : providerTotal),
      false,
      'total-count'
    );
    line(
      t('custom_rules_editor_disabled', 'Disabled:'),
      localNumber((Number(stats.disabledProviders) || 0) + disabledRuleCount),
      false,
      'disabled-count'
    );
    line(t('rules_total_rules_label', 'Total rules:'), localNumber(ruleTotal));
    line(
      t('rules_whitelist_total_label', 'Total whitelist domains:'),
      localNumber(Array.isArray(whitelist) ? whitelist.length : 0)
    );
    node.append(
      document.createElement('br'),
      document.createTextNode(
        `${t('rules_whitelist_manage_recommendation', 'To add, edit, or remove whitelist domains')} `
      )
    );
    const link = document.createElement('a');
    link.href = '#whitelist';
    link.id = 'open-custom-rules-editor-link';
    link.textContent = t('rules_whitelist_open_editor', 'Click here');
    node.append(link);
    const source =
      stats.source === 'remote'
        ? t('rules_source_remote', 'Remote')
        : stats.source === 'custom'
          ? t('rules_source_custom', 'Custom')
          : t('rules_source_bundled', 'Bundled');
    line(t('rules_source_label', 'Source:'), source);
    if (metadata?.name) {
      node.append(document.createElement('br'));
      line(t('cln_json_rules_metadata_section', 'Rules information:'), '');
      line(t('rules_name_label', 'Rules name:'), metadata.name);
      line(
        t('rules_version_label', 'Rules version:'),
        metadata.version || t('status_unknown', 'Unknown')
      );
      if (metadata.license) line(t('rules_license_label', 'License:'), metadata.license);
      if (metadata.author) line(t('rules_author_label', 'Author:'), metadata.author);
      if (metadata.lastUpdated) line(t('rules_last_updated_label', 'Last updated:'), metadata.lastUpdated);
    }
    line(
      t('rules_hash_status_label', 'Load status:'),
      rulesLoadState ? hashStatusText(rulesLoadState) : t('status_unknown', 'Unknown'),
      false,
      'merge-status'
    );
    node.style.color = 'var(--text-primary)';
  }

  async function askProtectedRemoteChange() {
    if (toggleValue('disableGatekeeper') || sessionConfirmed) return true;
    if (!(await chooseModal('security-disclaimer-modal', 'security-modal-continue-btn', 'security-modal-cancel-btn')))
      return false;
    if (!(await reviewLegalDocuments())) return false;
    const accepted = await requirePhrase(
      t('confirmation_modal_title', 'Confirm remote rules'),
      t(
        'security_modal_final_warning',
        'Remote rule addresses can expose your IP address and allow rule changes.'
      ),
      'security_confirmation_phrase',
      'I accept full responsibility'
    );
    if (accepted) {
      sessionConfirmed = true;
      updateRemoteFields();
    }
    return accepted;
  }
  function normalizeRemoteSource(entry, index = 0) {
    if (typeof entry === 'string') {
      const parts = entry.split('|').map(part => part.trim());
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(
          t(
            'remote_rule_sets_error_expected_pair',
            `Line ${index + 1}: expected "ruleURL | hashURL"`
          ).replace('$LINE$', String(index + 1))
        );
      }
      entry = { ruleURL: parts[0], hashURL: parts[1] };
    }
    const ruleURL = typeof entry?.ruleURL === 'string' ? entry.ruleURL.trim() : '';
    const hashURL = typeof entry?.hashURL === 'string' ? entry.hashURL.trim() : '';
    if (!ruleURL || !hashURL)
      throw new Error(
        t('remote_rule_sets_error_expected_pair', `Line ${index + 1}: expected "ruleURL | hashURL"`).replace(
          '$LINE$',
          String(index + 1)
        )
      );
    for (const [kind, value] of [
      ['rule', ruleURL],
      ['hash', hashURL]
    ]) {
      let parsed;
      try {
        parsed = new URL(value);
      } catch (_) {
        parsed = null;
      }
      if (!parsed || parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) {
        const key =
          kind === 'rule'
            ? 'remote_rule_sets_error_invalid_rule_url'
            : 'remote_rule_sets_error_invalid_hash_url';
        throw new Error(
          t(key, `Line ${index + 1}: source ${kind} URL must be a valid HTTPS URL.`).replace(
            '$LINE$',
            String(index + 1)
          )
        );
      }
    }
    return { ruleURL, hashURL };
  }
  function dedupeRemoteSources(sources, primary = null) {
    const seen = new Set(primary ? [`${primary.ruleURL}|||${primary.hashURL}`] : []);
    return sources.filter(source => {
      const key = `${source.ruleURL}|||${source.hashURL}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function parseRemoteRuleSets(source) {
    const value = String(source || '').trim();
    if (!value) return [];
    let entries;
    if (value.startsWith('[') || value.startsWith('{')) {
      const parsed = JSON.parse(value);
      entries = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed.additional)
          ? parsed.additional
          : Array.isArray(parsed.additionalRemoteRuleSets)
            ? parsed.additionalRemoteRuleSets
            : Array.isArray(parsed.remoteRuleSets)
              ? parsed.remoteRuleSets
              : parsed.ruleURL && parsed.hashURL
                ? [{ ruleURL: parsed.ruleURL, hashURL: parsed.hashURL }]
                : null;
      if (!Array.isArray(entries))
        throw new Error(t('settings_remote_rule_sets_invalid', 'Additional rule sources must be a JSON array.'));
    } else {
      entries = value
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
    }
    return dedupeRemoteSources(entries.map((entry, index) => normalizeRemoteSource(entry, index)));
  }
  function confirmSettingsAction(action) {
    const reset = action === 'reset';
    $('settings-import-prompt-title').textContent = t(
      reset ? 'button_reset' : 'button_import',
      reset ? 'Reset settings' : 'Import settings'
    );
    $('settings-import-prompt-message').textContent = t(
      reset ? 'confirm_reset_settings' : 'settings_import_confirm',
      reset
        ? 'Are you sure you want to restore all settings to their defaults?'
        : 'Are you sure you want to import settings? This will overwrite your current settings.'
    );
    $('settings-import-prompt-cancel').textContent = t('button_cancel', 'Cancel');
    $('settings-import-prompt-confirm').textContent = t('button_confirm', 'Confirm');
    return chooseModal(
      'settings-import-prompt-modal',
      'settings-import-prompt-confirm-btn',
      'settings-import-prompt-cancel-btn'
    );
  }
  function showImportInfo(message) {
    const modal = $('settings-import-prompt-modal'),
      cancel = $('settings-import-prompt-cancel-btn'),
      confirm = $('settings-import-prompt-confirm-btn');
    if (!modal || !confirm) {
      status(message, 'info');
      return Promise.resolve();
    }
    $('settings-import-prompt-title').textContent = t('confirmation_modal_title', 'Information');
    $('settings-import-prompt-message').textContent = message;
    cancel.hidden = true;
    confirm.textContent = t('button_close', 'Close');
    return new Promise(resolve => {
      const finish = () => {
        confirm.removeEventListener('click', onConfirm);
        modal.removeEventListener('click', onOverlay);
        cancel.hidden = false;
        showModal('settings-import-prompt-modal', false);
        resolve();
      };
      const onConfirm = () => finish();
      const onOverlay = event => {
        if (event.target === modal) finish();
      };
      confirm.addEventListener('click', onConfirm);
      modal.addEventListener('click', onOverlay);
      showModal('settings-import-prompt-modal', true);
      confirm.focus();
    });
  }
  async function saveSettings() {
    const next = { ...saved };
    for (const id of switches) next[id] = toggleValue(id);
    next.activityLogLimit = Math.max(0, Math.min(5000, Number($('activity-log-limit').value) || 0));
    next.overloadModeStrategy =
      document.querySelector('[name="overloadModeStrategy"]:checked')?.value || 'patch-and-merge';
    next.overloadModeStripRuleOrder = $('overload-mode-strip-rule-order').checked;
    next.primaryRuleURL = $('primary-rule-url').value.trim();
    next.primaryHashURL = $('primary-hash-url').value.trim();
    const sources = parseRemoteRuleSets($('remote-rule-sets').value);
    if (next.primaryRuleURL || next.primaryHashURL) {
      if (!next.primaryRuleURL || !next.primaryHashURL)
        throw new Error(t('setting_remote_rule_url_pair_required', 'Enter both a rule URL and its SHA-256 URL.'));
      const primary = normalizeRemoteSource({ ruleURL: next.primaryRuleURL, hashURL: next.primaryHashURL });
      next.primaryRuleURL = primary.ruleURL;
      next.primaryHashURL = primary.hashURL;
    }
    next.remoteRuleSets =
      next.primaryRuleURL && next.primaryHashURL
        ? [
            { ruleURL: next.primaryRuleURL, hashURL: next.primaryHashURL },
            ...dedupeRemoteSources(sources, { ruleURL: next.primaryRuleURL, hashURL: next.primaryHashURL })
          ]
        : sources;
    const urlsChanged =
      next.primaryRuleURL !== saved.primaryRuleURL ||
      next.primaryHashURL !== saved.primaryHashURL ||
      JSON.stringify(next.remoteRuleSets) !== JSON.stringify(saved.remoteRuleSets || []);
    if (urlsChanged && !(await askProtectedRemoteChange())) return false;
    for (const [key, value] of Object.entries(next)) await call('setSetting', [key, value]);
    await persistTheme(globalThis.LinkumoriTheme.getThemePreference());
    await call('refreshBadge');
    if (
      urlsChanged ||
      next.builtInRulesEnabled !== saved.builtInRulesEnabled ||
      next.remoteRulesEnabled !== saved.remoteRulesEnabled ||
      next.overloadModeEnabled !== saved.overloadModeEnabled ||
      next.overloadModeStrategy !== saved.overloadModeStrategy
    )
      await call('refreshRemoteRulesNow');
    saved = next;
    status(t('status_save_successful', 'Settings saved'));
    await saveAndReload();
    return true;
  }
  async function saveAndReload(reopenPath = 'ui/html/settings.html') {
    await call('setSetting', ['postReloadOpenUrl', reopenPath]).catch(() => {});
    await call('saveAllSettings');
    try {
      await call('restartAddon');
    } catch (_) {
      if (typeof browser.runtime.reload === 'function') browser.runtime.reload();
    }
  }
  async function updateToggle(id) {
    const next = !toggleValue(id),
      prior = !next;
    if (
      id === 'redirectionEnabled' &&
      next &&
      !(await chooseModal('redirection-warning-modal', 'redirection-warning-continue', 'redirection-warning-cancel'))
    ) {
      setToggle(id, prior);
      return;
    }
    if (id === 'remoteRulesEnabled' && next && !(await askProtectedRemoteChange())) {
      setToggle(id, prior);
      return;
    }
    if (id === 'disableGatekeeper' && next) {
      const accepted = await riskConfirmation({
        modal: 'disable-gatekeeper-risk-modal',
        yes: 'disable-gatekeeper-risk-continue',
        no: 'disable-gatekeeper-risk-cancel',
        titleKey: 'disable_gatekeeper_modal_title',
        bodyKey: 'disable_gatekeeper_modal_final_warning',
        phraseKey: 'disable_gatekeeper_confirmation_phrase'
      });
      if (!accepted) {
        setToggle(id, false);
        return;
      }
    }
    setToggle(id, next);
    const exclusive = next && CNAME_EXCLUSIVE[id];
    if (exclusive && toggleValue(exclusive)) {
      setToggle(exclusive, false);
      try {
        await call('setSetting', [exclusive, false]);
        saved[exclusive] = false;
      } catch (error) {
        setToggle(exclusive, true);
        setToggle(id, prior);
        status(error.message, 'error');
        return;
      }
    }
    updateRemoteFields();
    updateStrategyVisibility();
    if (!immediateToggles.has(id)) {
      status(
        t('settings_change_pending_save_apply', 'Settings change is pending. Click Save to apply.'),
        'info'
      );
      return;
    }
    try {
      await call('setSetting', [id, next]);
      saved[id] = next;
      status(t('status_settings_saved', 'Saved'));
    } catch (error) {
      setToggle(id, prior);
      updateRemoteFields();
      status(error.message, 'error');
    }
  }
  const CNAME_EXCLUSIVE = Object.freeze({
    cnameIgnoreRootDocument: 'cnameReplayFullURL',
    cnameReplayFullURL: 'cnameIgnoreRootDocument'
  });
  const immediateToggles = new Set([
    'disableGatekeeper',
    'linkumoriCNAMEUncloakEnabled',
    'cnameIgnoreRootDocument',
    'cnameReplayFullURL'
  ]);
  function download(name, value) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function downloadSettingsBackup() {
    download('linkumori-settings.json', await call('exportSettingsBackup'));
  }
  function isRegressionSuiteImport(value) {
    return !!(
      value &&
      typeof value === 'object' &&
      Array.isArray(value.cases) &&
      value.cases.length > 0 &&
      value.cases.every(
        testCase =>
          testCase &&
          typeof testCase.id === 'string' &&
          ['provider', 'providerWebRequest'].includes(testCase.dialect) &&
          typeof testCase.input === 'string' &&
          (typeof testCase.expectedOutput === 'string' || testCase.expectedBlocked === true)
      )
    );
  }
  function parseImportedValue(key, value) {
    const jsonKeys = new Set([
      'LinkumoriRulesData',
      'custom_rules',
      'activityLog',
      'remoteRulescache',
      'remoteRuleSets',
      'userWhitelist',
      'historyApiWhitelist',
      'customrules_import_exclusions',
      'linkumori_disabled_rule_ids',
      'linkumori_rule_id_pins',
      'userRuleDefaults',
      'sourceRuleDefaults'
    ]);
    if (jsonKeys.has(key) && typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch (_) {
        throw new Error(`${key} ${t('settings_import_parse_error', 'contains invalid JSON')}`);
      }
    }
    return value;
  }
  async function restoreSettingsBackup(file) {
    let source;
    try {
      source = await file.text();
    } catch (_) {
      await showImportInfo(t('settings_import_read_error', 'Could not read the settings file.'));
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(source);
    } catch (_) {
      await showImportInfo(t('settings_import_parse_error', 'The file is not valid JSON.'));
      return;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      await showImportInfo(t('settings_import_invalid_file', 'This file cannot be imported.'));
      return;
    }
    if (isRegressionSuiteImport(parsed)) {
      $('settings-import-prompt-title').textContent = t(
        'settings_import_regression_detected',
        'Regression suite detected'
      );
      $('settings-import-prompt-message').textContent = t(
        'settings_import_regression_run_confirm',
        'Run this regression suite now?'
      );
      $('settings-import-prompt-cancel').textContent = t('button_cancel', 'Cancel');
      $('settings-import-prompt-confirm').textContent = t('security_modal_continue', 'Continue');
      if (
        await chooseModal(
          'settings-import-prompt-modal',
          'settings-import-prompt-confirm-btn',
          'settings-import-prompt-cancel-btn'
        )
      ) {
        await call('setPendingRegressionSuite', [parsed]);
        await browser.tabs.create({ url: browser.runtime.getURL('ui/html/regression-tests.html') });
      }
      return;
    }

    const metadata = parsed.exportMetadata && typeof parsed.exportMetadata === 'object' ? parsed.exportMetadata : null;
    if (!metadata) {
      await showImportInfo(
        t('settings_import_invalid_format', 'The file does not contain a supported settings export.')
      );
      return;
    }
    if (!metadata.ExtensionName || !metadata.extensionVersion || !metadata.exportDate) {
      await showImportInfo(t('settings_import_incomplete_metadata', 'Import metadata is incomplete'));
      return;
    }
    if (!String(metadata.ExtensionName).includes('Linkumori')) {
      await showImportInfo(
        t('settings_import_wrong_extension', 'This settings file belongs to another extension.')
      );
      return;
    }
    if (!(await confirmSettingsAction('import'))) return;

    const current = await call('exportSettingsBackup');
    const knownKeys = new Set(Object.keys(current || {}));
    const skipped = new Set([
      'exportMetadata',
      'rulesHash',
      'rulesLoadState',
      'version',
      'checkedParameterCount',
      'cleanedUrlCount',
      'selfTestFailureCount',
      'rulesMetadata',
      'mergeStats',
      'hashValidationStatus',
      'remoteRulesHealth',
      'remoteRuleCapabilities',
      'popupConsentAccepted',
      'popupConsentPolicyVersionAccepted',
      'popupConsentAdultAccepted',
      'popupConsentPolicySignatureAccepted',
      'postReloadOpenUrl'
    ]);
    const values = new Map();
    for (const [key, value] of Object.entries(parsed)) {
      if (!knownKeys.has(key) || skipped.has(key)) continue;
      values.set(key, parseImportedValue(key, value));
    }
    if (!values.size) {
      await showImportInfo(t('settings_import_no_data', 'No supported settings were found in this file.'));
      return;
    }

    if (values.has('primaryRuleURL') || values.has('primaryHashURL') || values.has('remoteRuleSets')) {
      const ruleURL = String(values.get('primaryRuleURL') ?? saved.primaryRuleURL ?? '').trim();
      const hashURL = String(values.get('primaryHashURL') ?? saved.primaryHashURL ?? '').trim();
      if (ruleURL || hashURL) {
        try {
          normalizeRemoteSource({ ruleURL, hashURL });
        } catch (error) {
          await showImportInfo(error.message);
          return;
        }
      }
      try {
        const storedPairs = values.has('remoteRuleSets') ? values.get('remoteRuleSets') : saved.remoteRuleSets || [];
        const pairs = Array.isArray(storedPairs)
          ? storedPairs.map((entry, index) => normalizeRemoteSource(entry, index))
          : [];
        values.set('remoteRuleSets', dedupeRemoteSources(pairs, ruleURL && hashURL ? { ruleURL, hashURL } : null));
      } catch (error) {
        await showImportInfo(error.message);
        return;
      }
      const urlsChanged =
        ruleURL !== (saved.primaryRuleURL || '') ||
        hashURL !== (saved.primaryHashURL || '') ||
        JSON.stringify(values.get('remoteRuleSets')) !== JSON.stringify(saved.remoteRuleSets || []);
      const enablingRemoteRules = values.get('remoteRulesEnabled') === true && saved.remoteRulesEnabled !== true;
      if ((urlsChanged || enablingRemoteRules) && !(await askProtectedRemoteChange())) return;
    }

    for (const [key, value] of values) await call('setSetting', [key, value]);
    await call('saveAllSettings');
    await call('refreshRemoteRulesNow');
    await call('refreshBadge');
    await showImportInfo(t('settings_imported', 'Settings imported successfully.'));
    await saveAndReload('ui/html/settings.html');
  }
  async function resetSettings() {
    if (!(await confirmSettingsAction('reset'))) return;
    const reset = { ...defaults };
    for (const [key, value] of Object.entries(reset)) await call('setSetting', [key, value]);
    await browser.storage.local.set({ 'linkumori-theme': globalThis.LinkumoriTheme.DEFAULT_THEME });
    await call('refreshBadge');
    status(t('status_reset_successful', 'Settings reset successfully'));
    await saveAndReload();
  }
  function setupRemoteUrlTransfer() {
    $('export-remote-urls-btn')?.addEventListener('click', async () => {
      try {
        if (!(await askProtectedRemoteChange())) return;
        const primary =
          $('primary-rule-url').value.trim() || $('primary-hash-url').value.trim()
            ? normalizeRemoteSource({
                ruleURL: $('primary-rule-url').value.trim(),
                hashURL: $('primary-hash-url').value.trim()
              })
            : null;
        const additional = dedupeRemoteSources(parseRemoteRuleSets($('remote-rule-sets').value), primary);
        const hasSources = !!primary || additional.length > 0;
        const payload = hasSources
          ? { format: 'linkumori-remote-rules-v1', exportedAt: new Date().toISOString(), primary, additional }
          : {
              format: 'linkumori-remote-rules-v1',
              exportedAt: new Date().toISOString(),
              template: true,
              notes: [1, 2, 3, 4].map(index => t(`remote_urls_template_note_${index}`)),
              primary: {
                ruleURL: t('remote_urls_template_primary_rule_placeholder'),
                hashURL: t('remote_urls_template_primary_hash_placeholder')
              },
              additional: [1, 2, 3].map(index => ({
                ruleURL: t(`remote_urls_template_additional_rule_placeholder_${index}`),
                hashURL: t(`remote_urls_template_additional_hash_placeholder_${index}`)
              }))
            };
        download('linkumori-remote-rule-sources.json', payload);
        status(
          t(
            hasSources ? 'remote_urls_export_success' : 'remote_urls_template_export_success',
            'Remote URL configuration exported.'
          ),
          'success'
        );
      } catch (error) {
        status(error.message, 'error');
      }
    });
    $('import-remote-urls-btn')?.addEventListener('click', () => $('import-remote-urls').click());
    $('import-remote-urls')?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        if (!(await askProtectedRemoteChange())) return;
        const parsed = JSON.parse(await file.text());
        let primary = null,
          additional = [];
        if (Array.isArray(parsed)) {
          const pairs = parsed.map((entry, index) => normalizeRemoteSource(entry, index));
          primary = pairs.shift() || null;
          additional = pairs;
        } else if (
          parsed &&
          typeof parsed === 'object' &&
          (parsed.primary || parsed.additional || parsed.remoteRuleSets || (parsed.ruleURL && parsed.hashURL))
        ) {
          if (parsed.primary) primary = normalizeRemoteSource(parsed.primary);
          else if (parsed.ruleURL && parsed.hashURL) primary = normalizeRemoteSource(parsed);
          if (Array.isArray(parsed.additional))
            additional = parsed.additional.map((entry, index) => normalizeRemoteSource(entry, index));
          else if (Array.isArray(parsed.additionalRemoteRuleSets))
            additional = parsed.additionalRemoteRuleSets.map((entry, index) => normalizeRemoteSource(entry, index));
          else if (Array.isArray(parsed.remoteRuleSets)) {
            const pairs = parsed.remoteRuleSets.map((entry, index) => normalizeRemoteSource(entry, index));
            if (!primary) primary = pairs.shift() || null;
            additional = pairs;
          }
        } else
          throw new Error(
            t('remote_urls_import_invalid_file', 'Remote URL file must contain valid HTTPS rule/hash pairs.')
          );
        additional = dedupeRemoteSources(additional, primary);
        if (!primary && !additional.length)
          throw new Error(
            t('remote_urls_import_no_valid_pairs', 'No valid remote URL pairs were found in the file.')
          );
        $('primary-rule-url').value = primary?.ruleURL || '';
        $('primary-hash-url').value = primary?.hashURL || '';
        $('remote-rule-sets').value = JSON.stringify(additional, null, 2);
        const remoteRuleSets = primary ? [primary, ...additional] : additional;
        try {
          await call('setSetting', ['primaryRuleURL', primary?.ruleURL || '']);
          await call('setSetting', ['primaryHashURL', primary?.hashURL || '']);
          await call('setSetting', ['remoteRuleSets', remoteRuleSets]);
          Object.assign(saved, {
            primaryRuleURL: primary?.ruleURL || '',
            primaryHashURL: primary?.hashURL || '',
            remoteRuleSets
          });
          status(t('remote_urls_import_saved_success', 'Remote URL configuration imported and saved.'));
          await saveAndReload();
        } catch (_) {
          status(
            t('remote_urls_import_save_failed', 'Import parsed, but saving remote URL configuration failed.'),
            'error'
          );
        }
      } catch (error) {
        status(error.message, 'error');
      } finally {
        event.target.value = '';
      }
    });
  }
  async function openLegalDocument(kind) {
    const config = {
      license: {
        modal: 'settings-license-document-modal',
        target: 'settings-license-modal-license-document',
        path: '../../License.txt'
      },
      privacy: {
        modal: 'settings-privacy-document-modal',
        target: 'settings-privacy-modal-privacy-document',
        path: ''
      }
    }[kind];
    if (!config) return false;
    try {
      if (kind === 'privacy') await loadPrivacyVersionChoices();
      const selector = kind === 'privacy' ? $('settings-privacy-modal-privacy-version-selector') : null;
      const selected =
        privacyVersions?.versions?.find(item => item.key === selector?.value) ||
        privacyVersions?.versions?.find(item => item.key === privacyVersions.defaultVersion);
      const path = kind === 'privacy' ? selected?.path || '../../privacy.md' : config.path;
      const response = await fetch(path);
      if (!response.ok) throw new Error('Document is unavailable.');
      const source = await response.text();
      const node = $(config.target);
      if (path.endsWith('.txt')) {
        globalThis.LinkumoriPageUtils.setHTML(
          node,
          `<pre class="plain-text-document">${globalThis.LinkumoriPageUtils.escapeHtml(source)}</pre>`
        );
        showModal(config.modal, true);
        return true;
      }
      globalThis.LinkumoriPageUtils.setHTML(
        node,
        globalThis.LinkumoriMarkdown
          ? LinkumoriMarkdown.render(source)
          : `<pre>${globalThis.LinkumoriPageUtils.escapeHtml(source)}</pre>`
      );
      showModal(config.modal, true);
      return true;
    } catch (error) {
      status(error.message, 'error');
      return false;
    }
  }
  function finishLegalReview(continueFlow) {
    if (!legalReview) return;
    const active = legalReview;
    legalReview = null;
    active.button.removeEventListener('click', active.onContinue);
    active.button.textContent = t('button_close', 'Close');
    showModal(active.modalId, false);
    active.resolve(continueFlow);
  }
  async function reviewLegalDocuments() {
    const config = {
      privacy: ['settings-privacy-document-modal', 'settings-privacy-document-close'],
      license: ['settings-license-document-modal', 'settings-license-document-close']
    };
    for (const kind of ['privacy', 'license']) {
      if (!(await openLegalDocument(kind))) return false;
      const [modalId, buttonId] = config[kind],
        button = $(buttonId);
      if (!button) {
        showModal(modalId, false);
        return false;
      }
      const confirmed = await new Promise(resolve => {
        const onContinue = () => finishLegalReview(true);
        legalReview = { modalId, button, onContinue, resolve };
        button.textContent = t('security_modal_continue', 'Continue');
        button.addEventListener('click', onContinue);
      });
      if (!confirmed) return false;
    }
    return true;
  }
  async function loadPrivacyVersionChoices() {
    if (!privacyVersions) {
      privacyVersions = globalThis.LinkumoriPrivacyPolicyMap;
      if (!privacyVersions) throw new Error('Privacy policy version list is unavailable.');
    }
    const selector = $('settings-privacy-modal-privacy-version-selector');
    if (!selector) return;
    const current = selector.value || privacyVersions.defaultVersion;
    selector.replaceChildren();
    (privacyVersions.versions || []).forEach(item => {
      const option = document.createElement('option');
      option.value = item.key;
      option.textContent = t(item.labelKey, item.label || item.key);
      selector.append(option);
    });
    selector.value = [...selector.options].some(item => item.value === current)
      ? current
      : privacyVersions.defaultVersion;
  }
  async function loadSelectedPrivacyVersion() {
    if (!privacyVersions) return;
    const selector = $('settings-privacy-modal-privacy-version-selector');
    const version = privacyVersions.versions?.find(item => item.key === selector?.value);
    if (!version) return;
    try {
      const response = await fetch(version.path);
      if (!response.ok) throw new Error('Document is unavailable.');
      const source = await response.text(),
        node = $('settings-privacy-modal-privacy-document');
      globalThis.LinkumoriPageUtils.setHTML(
        node,
        globalThis.LinkumoriMarkdown
          ? LinkumoriMarkdown.render(source)
          : `<pre>${globalThis.LinkumoriPageUtils.escapeHtml(source)}</pre>`
      );
    } catch (error) {
      status(error.message, 'error');
    }
  }
  function bindEvents() {
    for (const id of switches) {
      switchNode(id)?.addEventListener('click', event => {
        event.preventDefault();
        void updateToggle(id);
      });
      switchNode(id)?.addEventListener('keydown', event => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          void updateToggle(id);
        }
      });
    }
    document.querySelectorAll('[name="overloadModeStrategy"]').forEach(input =>
      input.addEventListener('change', () => {
        updateStrategyVisibility();
      })
    );
    $('save-settings-btn')?.addEventListener('click', async () => {
      try {
        await saveSettings();
      } catch (error) {
        status(error.message, 'error');
      }
    });
    $('reset-settings-btn')?.addEventListener(
      'click',
      () => void resetSettings().catch(error => status(error.message, 'error'))
    );
    $('export-settings-btn')?.addEventListener(
      'click',
      () => void downloadSettingsBackup().catch(error => status(error.message, 'error'))
    );
    $('import-settings-btn')?.addEventListener('click', () => $('import-settings').click());
    $('import-settings')?.addEventListener('change', async event => {
      const file = event.target.files?.[0];
      if (!file) return;
      try {
        await restoreSettingsBackup(file);
      } catch (error) {
        status(error.message, 'error');
      } finally {
        event.target.value = '';
      }
    });
    $('refresh-remote-rules-btn')?.addEventListener('click', async () => {
      try {
        await call('refreshRemoteRulesNow');
        await loadHealth();
        await displayBundledRulesInfo();
        status(t('settings_remote_health_refreshed', 'Rules refreshed'));
      } catch (error) {
        status(error.message, 'error');
      }
    });
    $('audit-settings-btn')?.addEventListener('click', event => {
      event.preventDefault();
      location.hash = '#audit';
      window.scrollTo({ top: 0 });
    });
    $('theme-toggle')?.addEventListener('click', async () => {
      await persistTheme(globalThis.LinkumoriTheme.buildThemeTogglePayload().nextTheme);
    });
    setupThemeCards();
    document.addEventListener('click', event => {
      const link = event.target.closest('[data-settings-legal-document]');
      if (link) {
        event.preventDefault();
        void openLegalDocument(link.dataset.settingsLegalDocument);
      }
    });
    $('settings-license-document-close')?.addEventListener('click', () => {
      if (legalReview?.modalId !== 'settings-license-document-modal')
        showModal('settings-license-document-modal', false);
    });
    $('settings-privacy-document-close')?.addEventListener('click', () => {
      if (legalReview?.modalId !== 'settings-privacy-document-modal')
        showModal('settings-privacy-document-modal', false);
    });
    $('settings-privacy-modal-privacy-version-selector')?.addEventListener('change', () => {
      void loadSelectedPrivacyVersion();
    });
    $('redirection-warning-audit')?.setAttribute('href', browser.runtime.getURL('ui/html/settings.html#audit'));
    for (const id of [
      'settings-license-document-modal',
      'settings-privacy-document-modal',
      'settings-import-prompt-modal',
      'security-disclaimer-modal',
      'disable-gatekeeper-risk-modal',
      'redirection-warning-modal',
      'confirmation-modal'
    ]) {
      $(id)?.addEventListener('click', event => {
        if (event.target !== $(id)) return;
        if (legalReview?.modalId === id) finishLegalReview(false);
        else showModal(id, false);
      });
    }
    setupRemoteUrlTransfer();
    guardRemoteFields();
  }
  function isRemoteFieldLocked(key, input) {
    return !input.disabled && !toggleValue('disableGatekeeper') && !sessionConfirmed && !savedRemoteFieldValues[key];
  }
  let unlockingRemoteField = false;
  async function unlockRemoteField(input, attempted = '') {
    if (unlockingRemoteField) return;
    unlockingRemoteField = true;
    try {
      if (!(await askProtectedRemoteChange())) return;
      input.focus();
      if (attempted) {
        input.value = attempted.length === 1 ? input.value + attempted : attempted;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } finally {
      unlockingRemoteField = false;
    }
  }
  function guardRemoteFields() {
    for (const key of REMOTE_FIELDS) {
      const input = fieldNode(key);
      if (!input) continue;
      const block = (event, attempted = '') => {
        if (!isRemoteFieldLocked(key, input)) return;
        event.preventDefault();
        void unlockRemoteField(input, attempted);
      };
      input.addEventListener('mousedown', event => block(event));
      input.addEventListener('touchstart', event => block(event), { passive: false });
      input.addEventListener('keydown', event => {
        if (event.ctrlKey || event.metaKey || event.altKey || event.key === 'Tab' || event.key === 'Escape') return;
        block(event, event.key.length === 1 ? event.key : '');
      });
      input.addEventListener('paste', event => block(event, (event.clipboardData?.getData('text') || '').trim()));
    }
  }
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes['linkumori-custom-themes']) {
      globalThis.LinkumoriTheme.storeCustomThemes(changes['linkumori-custom-themes'].newValue, true);
      renderCustomThemeCards();
    }
    if (changes['linkumori-theme']) applyTheme(changes['linkumori-theme'].newValue);
    if (changes.badgeColor) {
      saved.badgeColor = changes.badgeColor.newValue;
      renderColor(saved.badgeColor);
      picker?.setColor?.(saved.badgeColor, true);
    }
    if (changes.loggingEnabled || changes.activityLogLimit) {
      if (changes.loggingEnabled) saved.loggingEnabled = changes.loggingEnabled.newValue;
    }
  });
  async function initialize() {
    for (const id of switches) setToggle(id, defaults[id] === true);
    translatePage();
    bindEvents();
    await load();
  }
  void initialize().catch(error => status(error.message, 'error'));
})();
