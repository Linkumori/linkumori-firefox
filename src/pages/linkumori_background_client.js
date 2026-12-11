/*
 * Linkumori — src/pages/linkumori_background_client.js
 * Copyright (c) 2026 Subham Mahesh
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
