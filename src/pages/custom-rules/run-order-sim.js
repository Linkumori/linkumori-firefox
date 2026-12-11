/*
 * Linkumori — src/pages/custom-rules/run-order-sim.js
 * Copyright (c) 2025 Subham Mahesh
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
 * The run-order simulation: runs the open provider on a test URL (typed,
 * or generated from the provider's own rules) and steps through what each
 * rule did, frame by frame or playing on its own.
 */

import { currentReferralView, readEditorProvider, runOrderRows } from './run-order.js';
import { state } from './state.js';
import { askBackground, byId, escapeHtml, getLocalizedNumber, i18n, setHTMLContent } from './utils.js';

const FRAME_DELAY = 900;

const sim = { url: '', result: null, cursor: 0, timer: null, generated: null };

export const simulationKey = (stage, matchPattern) => JSON.stringify([stage, matchPattern]);

export function resetRunOrderSimulation() {
  stopRunOrderSimulation();
  Object.assign(sim, { result: null, cursor: 0, timer: null, generated: null });
}

export function rerunRunOrderSimulation() {
  if (!sim.result) return;
  stopRunOrderSimulation();
  runSimulation(true);
}

function stopRunOrderSimulation() {
  clearInterval(sim.timer);
  sim.timer = null;
}

export function handleSimulationSubmit(event) {
  if (!event.target.closest('[data-sim-form]')) return;
  event.preventDefault();
  stopRunOrderSimulation();
  sim.url = (byId('run-order-sim-url')?.value || '').trim();
  runSimulation().then(play);
}

export function handleSimulationInput(event) {
  if (event.target.id === 'run-order-sim-url') sim.url = event.target.value.trim();
}

function getFrames(result) {
  if (!result || !result.matched) return [];
  const frames = [{ kind: 'start', url: result.url }];
  result.passes.forEach((pass, passIndex) => {
    const number = passIndex + 1;
    if (pass.redirect || pass.cancel) {
      frames.push({ kind: pass.redirect ? 'redirect' : 'cancel', pass: number, before: pass.before, url: pass.after });
    } else if (pass.before === pass.after) {
      frames.push({ kind: 'done', pass: number, url: pass.after });
    } else {
      pass.steps.forEach((step, stepIndex) =>
        frames.push({
          kind: 'step',
          pass: number,
          step: stepIndex + 1,
          total: pass.steps.length,
          stage: step.stage,
          matchPattern: step.matchPattern,
          id: step.id,
          before: step.before,
          url: step.after,
          changed: step.before !== step.after
        })
      );
    }
  });
  const last = result.passes[result.passes.length - 1];
  if (last && last.before !== last.after && !last.redirect && !last.cancel) {
    frames.push({ kind: 'limit', pass: result.passes.length, url: last.after });
  }
  return frames;
}

const currentFrame = frames => frames[Math.min(sim.cursor, frames.length - 1)];

function diffUrls(a, b) {
  const split = text => text.split(/([/?&#;])/).filter(part => part !== '');
  const x = split(a);
  const y = split(b);
  const lcs = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      lcs[i][j] = x[i] === y[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
    }
  }
  const parts = [];
  const push = (kind, text) => {
    const last = parts[parts.length - 1];
    if (last && last[0] === kind) last[1] += text;
    else parts.push([kind, text]);
  };
  let i = 0;
  let j = 0;
  while (i < x.length && j < y.length) {
    if (x[i] === y[j]) {
      push('same', x[i]);
      i++;
      j++;
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      push('del', x[i++]);
    } else {
      push('ins', y[j++]);
    }
  }
  while (i < x.length) push('del', x[i++]);
  while (j < y.length) push('ins', y[j++]);
  return parts;
}

function renderUrl(before, after) {
  if (typeof before !== 'string' || before === after) return escapeHtml(after);
  return diffUrls(before, after)
    .map(([kind, text]) => (kind === 'same' ? escapeHtml(text) : `<${kind}>${escapeHtml(text)}</${kind}>`))
    .join('');
}

function describeFrame(frame) {
  const key = name => `custom_rules_editor_run_order_sim_${name}`;
  switch (frame.kind) {
    case 'start':
      return i18n(key('start'));
    case 'done':
      return i18n(key('done'), getLocalizedNumber(frame.pass));
    case 'limit':
      return i18n(key('limit'));
    case 'redirect':
      return i18n(key('redirect'), getLocalizedNumber(frame.pass));
    case 'cancel':
      return i18n(key('cancel'));
    default: {
      const what = frame.stage === 'removeparam' ? i18n(key('remove_param')) : frame.matchPattern;
      const text = i18n(
        key('step'),
        getLocalizedNumber(frame.pass),
        getLocalizedNumber(frame.step),
        getLocalizedNumber(frame.total),
        what
      );
      return frame.changed ? text : `${text} · ${i18n(key('no_change'))}`;
    }
  }
}

function renderPlayer(result) {
  const frames = getFrames(result);
  const cursor = Math.min(sim.cursor, frames.length - 1);
  const frame = frames[cursor];
  const atStart = cursor === 0;
  const atEnd = cursor >= frames.length - 1;
  const control = (action, labelKey, disabled) =>
    `<button type="button" class="json-lint-action" data-sim-action="${action}"${disabled ? ' disabled' : ''}>${i18n(labelKey)}</button>`;
  const timeline = frames
    .map(
      (f, index) => `
            <li class="run-order-sim-frame${index === cursor ? ' is-current' : ''}${f.kind === 'step' && !f.changed ? ' is-unchanged' : ''}">
                <button type="button" data-sim-frame="${index}"${index === cursor ? ' aria-current="step"' : ''}>${escapeHtml(describeFrame(f))}</button>
            </li>`
    )
    .join('');
  return `
            <div class="run-order-sim-player">
                <div class="run-order-sim-controls" role="group" aria-label="${escapeHtml(i18n('custom_rules_editor_run_order_sim_controls'))}">
                    ${control('first', 'custom_rules_editor_run_order_sim_first', atStart)}
                    ${control('prev', 'custom_rules_editor_run_order_sim_prev', atStart)}
                    ${control('play', sim.timer !== null ? 'custom_rules_editor_run_order_sim_pause' : 'custom_rules_editor_run_order_sim_play', false)}
                    ${control('next', 'custom_rules_editor_run_order_sim_next', atEnd)}
                    ${control('last', 'custom_rules_editor_run_order_sim_last', atEnd)}
                </div>
                <p class="run-order-sim-caption" aria-live="polite">${escapeHtml(describeFrame(frame))}</p>
                <code class="run-order-sim-url">${renderUrl(frame.before, frame.url)}</code>
            </div>
            <p class="run-order-sim-result"><span>${i18n('custom_rules_editor_run_order_sim_result')}</span> <code>${escapeHtml(result.result)}</code></p>
            <ol class="run-order-sim-timeline">${timeline}</ol>`;
}

function renderResult(result) {
  if (!result) return '';
  const note = key => `<p class="run-order-note">${i18n(key)}</p>`;
  if (result.error) {
    return note(
      result.error === 'invalidUrl'
        ? 'custom_rules_editor_run_order_sim_invalid_url'
        : 'custom_rules_editor_run_order_sim_failed'
    );
  }
  if (!result.matched) {
    return note(
      result.reason === 'exception'
        ? 'custom_rules_editor_run_order_sim_exception'
        : 'custom_rules_editor_run_order_sim_no_match'
    );
  }
  return renderPlayer(result);
}

export function renderRunOrderSimulation() {
  const host = byId('json-run-order-sim');
  if (!host) return;
  setHTMLContent(
    host,
    `
        <div class="run-order-sim-header">
            <span class="json-lint-title">${i18n('custom_rules_editor_run_order_sim_title')}</span>
        </div>
        <p class="run-order-help">${i18n('custom_rules_editor_run_order_sim_help')}</p>
        <form class="run-order-sim-form" data-sim-form>
            <label class="linkumori-a11y-visually-hidden" for="run-order-sim-url">${i18n('custom_rules_editor_run_order_sim_url_label')}</label>
            <input type="url" class="form-input" id="run-order-sim-url" placeholder="https://example.com/?utm_source=newsletter" value="${escapeHtml(sim.url)}" spellcheck="false" autocomplete="off">
            <button type="submit" class="btn btn-primary btn-sm">${i18n('custom_rules_editor_run_order_sim_run')}</button>
            <button type="button" class="btn btn-secondary btn-sm" data-sim-generate>${i18n('custom_rules_editor_run_order_sim_generate')}</button>
        </form>
        ${renderGeneratedNote(sim.generated)}
        ${renderResult(sim.result)}
    `
  );
  highlightCurrentRow();
}

const SKIP_REASONS = {
  sample: 'custom_rules_editor_run_order_sim_skip_sample',
  exception: 'custom_rules_editor_run_order_sim_skip_exception',
  removeAll: 'custom_rules_editor_run_order_sim_skip_remove_all'
};

function renderGeneratedNote(generated) {
  if (!generated || generated.url !== sim.url) return '';
  if (generated.error) return `<p class="run-order-note">${i18n('custom_rules_editor_run_order_sim_failed')}</p>`;
  const lines = [];
  if (!generated.matched) {
    lines.push(
      i18n(
        generated.excepted
          ? 'custom_rules_editor_run_order_sim_generated_excepted'
          : 'custom_rules_editor_run_order_sim_generated_no_match'
      )
    );
  }
  const raw = generated.parts.filter(part => part.list === 'rawRules').length;
  lines.push(
    i18n(
      'custom_rules_editor_run_order_sim_generated',
      getLocalizedNumber(raw),
      getLocalizedNumber(generated.parts.length - raw)
    )
  );
  if (generated.skipped.some(item => item.reason === 'removeAll')) {
    lines.push(i18n('custom_rules_editor_run_order_sim_keep_gone'));
  }
  const skipped = generated.skipped
    .map(
      item => `
        <li><code>${escapeHtml(`${item.list}[${item.index}]`)}</code> <code>${escapeHtml(item.text)}</code>: ${i18n(SKIP_REASONS[item.reason] || SKIP_REASONS.sample)}</li>`
    )
    .join('');
  return `
        <div class="run-order-sim-generated">
            ${lines.map(line => `<p class="run-order-note">${escapeHtml(line)}</p>`).join('')}
            ${skipped ? `<details class="run-order-filters"><summary>${i18n('custom_rules_editor_run_order_sim_skipped', getLocalizedNumber(generated.skipped.length))}</summary><ul>${skipped}</ul></details>` : ''}
        </div>`;
}

function highlightCurrentRow() {
  const rows = runOrderRows();
  rows.forEach(row => row.classList.remove('is-sim-current'));
  const frame = currentFrame(getFrames(sim.result));
  if (!frame || frame.kind !== 'step' || frame.stage === 'removeparam') return;
  const key = simulationKey(frame.stage, frame.matchPattern);
  rows.find(row => row.dataset.simKey === key)?.classList.add('is-sim-current');
}

async function askEngine(operation, ...args) {
  const provider = readEditorProvider();
  if (!provider) return undefined;
  try {
    return (
      (await askBackground(
        operation,
        state.currentProvider || '',
        provider,
        state.customRules.defaults || null,
        ...args
      )) || {
        error: 'failed'
      }
    );
  } catch (_) {
    return { error: 'failed' };
  }
}

async function generateTestUrl() {
  if (!byId('json-editor')) return;
  const generated = await askEngine('generateProviderTestUrl', currentReferralView() === 'allowed');
  if (!generated) return;
  stopRunOrderSimulation();
  sim.generated = generated;
  if (generated.url) {
    sim.url = generated.url;
    await runSimulation();
    play();
  } else {
    renderRunOrderSimulation();
  }
  document.querySelector('#json-run-order-sim [data-sim-generate]')?.focus();
}

async function runSimulation(keepCursor = false) {
  if (!byId('json-editor') || !sim.url) return;
  const result = await askEngine('simulateProviderRunOrder', sim.url, currentReferralView() === 'allowed');
  if (!result) return;
  sim.result = result;
  if (!keepCursor) sim.cursor = 0;
  renderRunOrderSimulation();
}

function play() {
  stopRunOrderSimulation();
  const frames = getFrames(sim.result);
  if (frames.length < 2) return;
  if (sim.cursor >= frames.length - 1) sim.cursor = 0;
  sim.timer = setInterval(() => setCursor(sim.cursor + 1), FRAME_DELAY);
  renderRunOrderSimulation();
}

function setCursor(cursor) {
  const frames = getFrames(sim.result);
  sim.cursor = Math.max(0, Math.min(cursor, frames.length - 1));
  if (sim.cursor >= frames.length - 1) stopRunOrderSimulation();
  renderRunOrderSimulation();
}

export function handleSimulationClick(event) {
  if (event.target.closest('[data-sim-generate]')) {
    generateTestUrl();
    return true;
  }
  const frameButton = event.target.closest('[data-sim-frame]');
  if (frameButton) {
    stopRunOrderSimulation();
    setCursor(Number(frameButton.dataset.simFrame));
    return true;
  }
  const action = event.target.closest('[data-sim-action]')?.dataset.simAction;
  if (!action) return false;
  if (action === 'play') {
    if (sim.timer !== null) {
      stopRunOrderSimulation();
      renderRunOrderSimulation();
    } else {
      play();
    }
  } else {
    stopRunOrderSimulation();
    const last = getFrames(sim.result).length - 1;
    setCursor({ first: 0, prev: sim.cursor - 1, next: sim.cursor + 1, last }[action]);
  }
  const host = byId('json-run-order-sim');
  (
    host?.querySelector(`[data-sim-action="${action}"]:not([disabled])`) ||
    host?.querySelector('[data-sim-action="play"]')
  )?.focus();
  return true;
}
