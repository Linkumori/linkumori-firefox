/*
 * Linkumori — background.js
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
 */
/*
 * Linkumori extension background module entry point.
 * Import order matters: several modules register listeners while loading and
 * publish their API on globalThis for the modules after them.
 * linkumori_settings_store.js reads the defaults from linkumori_storage_state.js,
 * and linkumori_startup.js, which starts the add-on, comes last but one.
 */
import './src/shared/linkumori-i18n.js';
import './src/background/linkumori_message_router.js';
import './src/shared/IP-Ranger.js';
import './src/background/linkumori_runtime.js';
import './src/background/linkumori_url_facts.js';
import './src/background/linkumori_tab_recorder.js';
import './src/background/linkumori_activity_log.js';
import './src/shared/light-punycode.js';
import './src/background/linkumori_public_suffix.js';
import './src/background/linkumori_actions.js';
import './src/background/linkumori_cleaning_cycles.js';
import './src/background/linkumori_extra_protections.js';
import './src/shared/linkumori_regex_sample.js';
import './src/shared/linkumori_cln.js';
import './src/shared/linkumori_rule_ids.js';
import './src/shared/linkumori_rule_defaults.js';
import './src/shared/linkumori_rule_patches.js';
import './src/shared/linkumori_rule_pins.js';
import './src/background/linkumori_url_matcher.js';
import './src/background/linkumori_url_patterns.js';
import './src/shared/linkumori_removeparam.js';
import './src/background/linkumori_rule_pipeline.js';
import './src/background/linkumori_provider_registry.js';
import './src/background/linkumori_provider.js';
import './src/background/linkumori_engine.js';
import './src/background/linkumori_rule_activation.js';
import './src/background/linkumori_request_context.js';
import './src/background/linkumori_provider_cleaner.js';
import './src/background/linkumori_whitelist.js';
import './src/background/linkumori_troubleshooter.js';
import './src/shared/linkumori_lz4_block.js';
import './src/shared/linkumori_rule_sets.js';
import './src/background/linkumori_storage_state.js';
import './src/background/linkumori_settings_store.js';
import './src/background/linkumori_rule_sources.js';
import './src/shared/linkumori_consent_config.js';
import './src/shared/linkumori_consent_state.js';
import './src/background/linkumori_consent_gate.js';
import './src/background/linkumori_startup.js';
import './src/background/linkumori_content_script_manager.js';
