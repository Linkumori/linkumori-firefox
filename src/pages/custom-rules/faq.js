/*
 * Linkumori — src/pages/custom-rules/faq.js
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
 * The FAQ dialog and its accordion.
 */

import { byId, editorIcon, setHTMLContent } from './utils.js';

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export function setupFAQ() {
  const modal = byId('faq-modal');
  const button = byId('faq-btn');
  if (!button || !modal) return;

  button.addEventListener('click', showFAQModal);
  byId('faq-close-btn')?.addEventListener('click', hideFAQModal);
  byId('faq-modal-close')?.addEventListener('click', hideFAQModal);
  modal.addEventListener('click', event => {
    if (event.target === modal) hideFAQModal();
  });
  setupAccordion();
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && modal.classList.contains('show')) hideFAQModal();
  });
}

function setupAccordion() {
  for (const question of document.querySelectorAll('.faq-question')) {
    const icon = question.querySelector('.faq-question-icon');
    if (icon) setHTMLContent(icon, editorIcon('arrow-drop', 24));

    question.addEventListener('click', () => {
      const wasOpen = question.classList.contains('active');
      question.classList.toggle('active', !wasOpen);
      question.closest('.faq-item').querySelector('.faq-answer').classList.toggle('active', !wasOpen);
      const currentIcon = question.querySelector('.faq-question-icon');
      if (currentIcon) currentIcon.style.transform = wasOpen ? 'rotate(0deg)' : 'rotate(180deg)';
    });
  }
}

function showFAQModal() {
  const modal = byId('faq-modal');
  if (!modal) return;
  modal.classList.add('show');
  document.body.style.overflow = 'hidden';
  modal.querySelector(FOCUSABLE)?.focus();
}

function hideFAQModal() {
  const modal = byId('faq-modal');
  if (!modal) return;
  modal.classList.remove('show');
  document.body.style.overflow = '';
  byId('faq-btn')?.focus();
}
