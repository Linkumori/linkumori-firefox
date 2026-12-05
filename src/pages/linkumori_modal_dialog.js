/*
 * Linkumori — src/pages/linkumori_modal_dialog.js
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
 * Themed alert, confirm and prompt dialogs shared by Linkumori pages, used in
 * place of the browser's own.
 *
 * ============================================================
 * MODIFICATION HISTORY
 * ============================================================
 * 2025-06-14   Subham Mahesh   First modification
 * 2025-08-21   Subham Mahesh   Second modification
 * 2025-09-05   Subham Mahesh   Third modification
 * 2026-01-02   Subham Mahesh   Fourth modification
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
(function initLinkumoriModal(global) {
  'use strict';

  if (global.LinkumoriModal) {
    return;
  }

  const STYLE_ID = 'linkumori-modal-dialog-style';
  const ROOT_ID = 'linkumori-modal-dialog-root';
  const DEFAULT_OK = 'Confirm';
  const DEFAULT_CANCEL = 'Cancel';
  const DEFAULT_ALERT_TITLE = 'Notice';
  const DEFAULT_CONFIRM_TITLE = 'Confirm';
  const DEFAULT_PROMPT_TITLE = 'Input Required';

  function getMessage(key, fallback) {
    try {
      if (global.LinkumoriI18n && typeof global.LinkumoriI18n.getMessage === 'function') {
        const translated = global.LinkumoriI18n.getMessage(key);
        if (translated && translated !== key) return translated;
      }
    } catch (error) {
      // Fallback to default labels.
    }
    return fallback;
  }

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) {
      return;
    }

    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
            #${ROOT_ID} {
                position: fixed;
                inset: 0;
                z-index: 100000;
                display: none;
                align-items: center;
                justify-content: center;
                background: rgba(0, 0, 0, 0.55);
                backdrop-filter: blur(4px);
                padding: 16px;
            }
            #${ROOT_ID}.show {
                display: flex;
            }
            #${ROOT_ID} .lkm-dialog {
                width: min(520px, 92vw);
                background: var(--bg-secondary, #1e293b);
                color: var(--text-primary, #f8fafc);
                font-family: "MFB Oldstyle", serif;
                border: 1px solid var(--border-color, rgba(255, 255, 255, 0.15));
                border-radius: 12px;
                box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
                overflow: hidden;
            }
            #${ROOT_ID} .lkm-dialog-header {
                padding: 14px 16px;
                border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.12));
                background: var(--bg-tertiary, #334155);
            }
            #${ROOT_ID} .lkm-dialog-title {
                margin: 0;
                font-size: 16px;
                color: var(--text-primary, #f8fafc);
            }
            #${ROOT_ID} .lkm-dialog-body {
                padding: 16px;
            }
            #${ROOT_ID} .lkm-dialog-message {
                margin: 0;
                color: var(--text-primary, #f8fafc);
                white-space: pre-wrap;
                line-height: 1.5;
            }
            #${ROOT_ID} .lkm-dialog-input {
                margin-top: 12px;
                width: 100%;
                padding: 9px 10px;
                border-radius: 8px;
                border: 1px solid var(--input-border, rgba(255, 255, 255, 0.2));
                background: var(--input-bg, rgba(255, 255, 255, 0.06));
                color: var(--text-primary, #f8fafc);
                font-family: "MFB Oldstyle", serif;
                font-size: inherit;
            }
            #${ROOT_ID} .lkm-dialog-actions {
                padding: 12px 16px 16px;
                display: flex;
                justify-content: flex-end;
                gap: 10px;
            }
            #${ROOT_ID} .lkm-dialog-btn {
                border: none;
                border-radius: 8px;
                padding: 8px 14px;
                font-family: "MFB Oldstyle", serif;
                font-size: inherit;
                cursor: pointer;
            }
            #${ROOT_ID} .lkm-dialog-btn-cancel {
                background: var(--button-secondary, #6b7280);
                color: #ffffff;
            }
            #${ROOT_ID} .lkm-dialog-btn-confirm {
                background: var(--button-primary, #2563eb);
                color: #ffffff;
            }
            #${ROOT_ID} .lkm-dialog-choices {
                margin-top: 12px;
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            #${ROOT_ID} .lkm-dialog-choice {
                text-align: left;
                background: var(--bg-tertiary, #334155);
                color: var(--text-primary, #f8fafc);
                border: 1px solid var(--border-color, rgba(255, 255, 255, 0.15));
                border-radius: 8px;
                padding: 10px 12px;
                font-family: "MFB Oldstyle", serif;
                font-size: inherit;
                cursor: pointer;
            }
            #${ROOT_ID} .lkm-dialog-choice:hover,
            #${ROOT_ID} .lkm-dialog-choice:focus-visible {
                border-color: var(--button-primary, #2563eb);
            }
            #${ROOT_ID} .lkm-dialog-choice-label {
                display: block;
                font-weight: bold;
            }
            #${ROOT_ID} .lkm-dialog-choice-detail {
                display: block;
                margin-top: 2px;
                font-size: 0.9em;
                opacity: 0.8;
                word-break: break-all;
            }
            #${ROOT_ID} .lkm-dialog-btn-cancel:hover {
                background: var(--button-secondary-hover, #4b5563);
            }
            #${ROOT_ID} .lkm-dialog-btn-confirm:hover {
                background: var(--button-hover, #3b82f6);
            }
        `;

    document.head.appendChild(style);
  }

  function ensureRoot() {
    let root = document.getElementById(ROOT_ID);
    if (!root) {
      root = document.createElement('div');
      root.id = ROOT_ID;
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.style.display = 'none';
      document.body.appendChild(root);
    }
    return root;
  }

  const queue = [];
  let active = false;

  function enqueue(type, options) {
    return new Promise(resolve => {
      queue.push({ type, options: options || {}, resolve });
      if (!active) {
        showNext();
      }
    });
  }

  function showNext() {
    const item = queue.shift();
    if (!item) {
      active = false;
      return;
    }
    active = true;

    ensureStyles();
    const root = ensureRoot();

    const type = item.type;
    const opts = item.options || {};
    const defaultTitleKey =
      type === 'alert'
        ? 'linkumori_modal_alert_title'
        : type === 'prompt'
          ? 'linkumori_modal_prompt_title'
          : 'linkumori_modal_confirm_title';
    const defaultTitleFallback =
      type === 'alert' ? DEFAULT_ALERT_TITLE : type === 'prompt' ? DEFAULT_PROMPT_TITLE : DEFAULT_CONFIRM_TITLE;
    const title = opts.title || getMessage(defaultTitleKey, defaultTitleFallback);
    const message = opts.message == null ? '' : String(opts.message);
    const defaultOkKey = type === 'alert' ? 'linkumori_button_close' : 'linkumori_button_confirm';
    const okText = opts.okText || getMessage(defaultOkKey, DEFAULT_OK);
    const cancelText = opts.cancelText || getMessage('linkumori_button_cancel', DEFAULT_CANCEL);
    const defaultValue = opts.defaultValue == null ? '' : String(opts.defaultValue);

    const dialog = document.createElement('div');
    dialog.className = 'lkm-dialog';

    const header = document.createElement('div');
    header.className = 'lkm-dialog-header';
    const titleEl = document.createElement('h2');
    titleEl.className = 'lkm-dialog-title';
    titleEl.id = `${ROOT_ID}-title`;
    titleEl.textContent = title;
    header.appendChild(titleEl);

    const body = document.createElement('div');
    body.className = 'lkm-dialog-body';
    const messageEl = document.createElement('p');
    messageEl.className = 'lkm-dialog-message';
    messageEl.id = `${ROOT_ID}-message`;
    messageEl.textContent = message;
    body.appendChild(messageEl);

    let inputEl = null;
    if (type === 'prompt') {
      inputEl = document.createElement('input');
      inputEl.className = 'lkm-dialog-input';
      inputEl.type = 'text';
      inputEl.value = defaultValue;
      inputEl.setAttribute('aria-label', title);
      body.appendChild(inputEl);
    }

    const actions = document.createElement('div');
    actions.className = 'lkm-dialog-actions';

    const close = result => {
      root.classList.remove('show');
      root.style.display = 'none';
      root.replaceChildren();
      document.removeEventListener('keydown', onKeyDown, true);
      item.resolve(result);
      showNext();
    };

    // Result when the dialog is dismissed (Escape, backdrop, Cancel).
    const dismissResult = () => {
      if (type === 'alert') return undefined;
      if (type === 'confirm') return false;
      if (type === 'choose') return null;
      return { confirmed: false, value: '' };
    };

    let firstChoiceBtn = null;
    if (type === 'choose') {
      const choicesEl = document.createElement('div');
      choicesEl.className = 'lkm-dialog-choices';
      (Array.isArray(opts.choices) ? opts.choices : []).forEach(choice => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'lkm-dialog-choice';
        const labelEl = document.createElement('span');
        labelEl.className = 'lkm-dialog-choice-label';
        labelEl.textContent = choice.label == null ? '' : String(choice.label);
        btn.appendChild(labelEl);
        if (choice.detail) {
          const detailEl = document.createElement('span');
          detailEl.className = 'lkm-dialog-choice-detail';
          detailEl.textContent = String(choice.detail);
          btn.appendChild(detailEl);
        }
        btn.onclick = () => close(choice.value);
        choicesEl.appendChild(btn);
        if (!firstChoiceBtn) firstChoiceBtn = btn;
      });
      body.appendChild(choicesEl);
    }

    let cancelBtn = null;
    if (type === 'confirm' || type === 'prompt' || type === 'choose') {
      cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'lkm-dialog-btn lkm-dialog-btn-cancel';
      cancelBtn.textContent = cancelText;
      actions.appendChild(cancelBtn);
    }

    let okBtn = null;
    if (type !== 'choose') {
      okBtn = document.createElement('button');
      okBtn.type = 'button';
      okBtn.className = 'lkm-dialog-btn lkm-dialog-btn-confirm';
      okBtn.textContent = okText;
      actions.appendChild(okBtn);
    }

    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(actions);

    root.replaceChildren(dialog);
    root.setAttribute('aria-labelledby', titleEl.id);
    root.setAttribute('aria-describedby', messageEl.id);
    root.style.display = 'flex';
    root.classList.add('show');

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        close(dismissResult());
      } else if (event.key === 'Enter' && type === 'prompt' && document.activeElement === inputEl) {
        close({ confirmed: true, value: inputEl.value });
      }
    }

    document.addEventListener('keydown', onKeyDown, true);

    root.onclick = event => {
      if (event.target !== root) return;
      close(dismissResult());
    };

    if (okBtn) {
      okBtn.onclick = () => {
        if (type === 'alert') {
          close();
        } else if (type === 'confirm') {
          close(true);
        } else {
          close({ confirmed: true, value: inputEl ? inputEl.value : '' });
        }
      };
    }

    if (cancelBtn) {
      cancelBtn.onclick = () => close(dismissResult());
    }

    setTimeout(() => {
      if (inputEl) {
        inputEl.focus();
        inputEl.select();
      } else if (firstChoiceBtn) {
        firstChoiceBtn.focus();
      } else if (okBtn) {
        okBtn.focus();
      }
    }, 0);
  }

  global.LinkumoriModal = {
    alert(message, options = {}) {
      return enqueue('alert', { ...options, message });
    },
    confirm(message, options = {}) {
      return enqueue('confirm', { ...options, message });
    },
    prompt(message, defaultValue = '', options = {}) {
      return enqueue('prompt', { ...options, message, defaultValue });
    },
    // Resolves with the chosen choice's `value`, or null when dismissed.
    // `choices` is [{ value, label, detail? }].
    choose(message, choices = [], options = {}) {
      return enqueue('choose', { ...options, message, choices });
    }
  };
})(window);
