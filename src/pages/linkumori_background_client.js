/*
 * Linkumori — src/pages/linkumori_background_client.js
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
 * How extension pages ask the background for something. The operations
 * are listed in linkumori_message_router.js. Published as
 * globalThis.LinkumoriBackground.
 *
 *   await LinkumoriBackground.call('getSetting', 'activityLogLimit')
 *   await LinkumoriBackground.call('setSetting', 'activityLogLimit', 200)
 *
 * call() resolves with the operation's result and rejects with an Error
 * when the background reports one.
 */
(function (root) {
  'use strict';
  async function call(operation, ...args) {
    const reply = await root.browser.runtime.sendMessage({ linkumori: operation, args });
    if (reply && typeof reply === 'object' && typeof reply.error === 'string') throw new Error(reply.error);
    return reply && typeof reply === 'object' ? reply.value : undefined;
  }
  root.LinkumoriBackground = Object.freeze({ call });
})(typeof globalThis !== 'undefined' ? globalThis : this);
