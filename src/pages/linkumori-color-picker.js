/*
 * Linkumori — src/pages/linkumori-color-picker.js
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
 * Linkumori colour picker.
 *
 * A small popover opened from a trigger element: a saturation/brightness
 * square, hue and opacity sliders, a preview, a hex field and Save/Cancel.
 * The square and sliders follow the pointer and the arrow keys.
 *
 *   const picker = LinkumoriPicker.create({ el: '#button', default: '#2563eb',
 *     appClass: 'extra-class', strings: { save: 'Save', cancel: 'Cancel' } });
 *   picker.on('change', color => …);   // while the colour is being chosen
 *   picker.on('save', color => …);     // Save pressed
 *   picker.on('cancel', () => …);      // Cancel, Esc or a click outside
 *   color.toHEXA().toString()          // "#RRGGBB", or "#RRGGBBAA" if not opaque
 *
 * Cancelling restores the colour the picker had when it opened. Styles are in
 * ui/css/linkumori-color-picker.css; pages theme the `linkumori-picker-*` classes.
 */
(function (root) {
  'use strict';

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const hexByte = value =>
    Math.round(clamp(value, 0, 255))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();

  // A colour held as hue (0-360), saturation and value (0-1) and alpha (0-1),
  // so dragging the square to black or white keeps the chosen hue.
  class PickerColor {
    constructor(h = 0, s = 0, v = 0, a = 1) {
      this.h = ((h % 360) + 360) % 360;
      this.s = clamp(s, 0, 1);
      this.v = clamp(v, 0, 1);
      this.a = clamp(a, 0, 1);
    }

    static fromRGBA(r, g, b, a = 1) {
      const red = r / 255,
        green = g / 255,
        blue = b / 255;
      const max = Math.max(red, green, blue),
        min = Math.min(red, green, blue);
      const range = max - min;
      let hue = 0;
      if (range) {
        if (max === red) hue = 60 * (((green - blue) / range) % 6);
        else if (max === green) hue = 60 * ((blue - red) / range + 2);
        else hue = 60 * ((red - green) / range + 4);
      }
      return new PickerColor(hue, max ? range / max : 0, max, a);
    }

    // Accepts #RGB, #RGBA, #RRGGBB and #RRGGBBAA; anything else gives null.
    static parse(text) {
      const match = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(String(text || '').trim());
      if (!match) return null;
      let hex = match[1];
      if (hex.length <= 4) hex = [...hex].map(digit => digit + digit).join('');
      const byte = index => parseInt(hex.slice(index, index + 2), 16);
      return PickerColor.fromRGBA(byte(0), byte(2), byte(4), hex.length === 8 ? byte(6) / 255 : 1);
    }

    rgb() {
      // HSV to RGB: each channel is v minus the part of the chroma it misses.
      const channel = offset => {
        const k = (offset + this.h / 60) % 6;
        return Math.round(255 * (this.v - this.v * this.s * clamp(Math.min(k, 4 - k), 0, 1)));
      };
      return [channel(5), channel(3), channel(1)];
    }

    toRGBA() {
      const [r, g, b] = this.rgb();
      const values = [r, g, b, this.a];
      values.toString = () => `rgba(${r}, ${g}, ${b}, ${Number(this.a.toFixed(3))})`;
      return values;
    }

    toHSVA() {
      const values = [this.h, this.s * 100, this.v * 100, this.a];
      values.toString = () =>
        `hsva(${Math.round(this.h)}, ${Math.round(this.s * 100)}%, ${Math.round(this.v * 100)}%, ${Number(this.a.toFixed(3))})`;
      return values;
    }

    toHEXA() {
      const [r, g, b] = this.rgb();
      const parts = [hexByte(r), hexByte(g), hexByte(b)];
      if (this.a < 1) parts.push(hexByte(this.a * 255));
      parts.toString = () => `#${parts.join('')}`;
      return parts;
    }

    clone() {
      return new PickerColor(this.h, this.s, this.v, this.a);
    }
  }

  function element(tag, className, attributes = {}) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    return node;
  }

  class LinkumoriPicker {
    static create(options) {
      return new LinkumoriPicker(options);
    }

    constructor(options = {}) {
      this.options = {
        el: null,
        default: '#2563eb',
        appClass: '',
        components: {},
        strings: {},
        ...options
      };
      this.options.components = { preview: true, opacity: true, hue: true, ...(options.components || {}) };
      this.options.strings = { save: 'Save', cancel: 'Cancel', ...(options.strings || {}) };
      this._listeners = new Map();
      this._color = PickerColor.parse(this.options.default) || new PickerColor(220, 0.84, 0.92);
      this._openedWith = null;
      this._open = false;
      this._onDocumentPointer = event => {
        if (this._open && !this._app.contains(event.target) && !this._trigger?.contains(event.target)) this._cancel();
      };
      if (document.readyState === 'loading')
        document.addEventListener('DOMContentLoaded', () => this._mount(), { once: true });
      else this._mount();
    }

    _mount() {
      this._trigger = typeof this.options.el === 'string' ? document.querySelector(this.options.el) : this.options.el;
      if (!this._trigger || this._app) return;
      this._build();
      this._trigger.setAttribute('aria-haspopup', 'dialog');
      this._trigger.setAttribute('aria-expanded', 'false');
      this._trigger.addEventListener('click', event => {
        event.preventDefault();
        if (this._open) this._cancel();
        else this.show();
      });
      document.addEventListener('pointerdown', this._onDocumentPointer, true);
      this._render();
    }

    _build() {
      const { components, strings } = this.options;
      const app = element('div', `linkumori-picker-app ${this.options.appClass || ''}`.trim(), {
        role: 'dialog',
        'aria-label': strings.title || 'Colour picker'
      });
      app.hidden = true;

      const selection = element('div', 'linkumori-picker-selection');
      const preview = element('div', 'linkumori-picker-color-preview');
      const current = element('div', 'linkumori-picker-current-color');
      preview.append(current);
      preview.hidden = components.preview === false;

      const paletteBox = element('div', 'linkumori-picker-color-palette');
      const palette = element('div', 'linkumori-picker-palette', {
        tabindex: '0',
        role: 'slider',
        'aria-label': strings.palette || 'Saturation and brightness'
      });
      const paletteHandle = element('div', 'linkumori-picker-picker');
      palette.append(paletteHandle);
      paletteBox.append(palette);

      const hueBox = element('div', 'linkumori-picker-color-chooser');
      const hue = element('div', 'linkumori-picker-hue linkumori-picker-slider', {
        tabindex: '0',
        role: 'slider',
        'aria-label': strings.hue || 'Hue',
        'aria-valuemin': '0',
        'aria-valuemax': '360'
      });
      const hueHandle = element('div', 'linkumori-picker-picker');
      hue.append(hueHandle);
      hueBox.append(hue);
      hueBox.hidden = components.hue === false;

      const alphaBox = element('div', 'linkumori-picker-color-opacity');
      const alpha = element('div', 'linkumori-picker-opacity linkumori-picker-slider', {
        tabindex: '0',
        role: 'slider',
        'aria-label': strings.opacity || 'Opacity',
        'aria-valuemin': '0',
        'aria-valuemax': '100'
      });
      const alphaHandle = element('div', 'linkumori-picker-picker');
      alpha.append(alphaHandle);
      alphaBox.append(alpha);
      alphaBox.hidden = components.opacity === false;

      selection.append(preview, paletteBox, hueBox, alphaBox);

      const interaction = element('div', 'linkumori-picker-interaction');
      const result = element('input', 'linkumori-picker-result', {
        type: 'text',
        spellcheck: 'false',
        autocomplete: 'off',
        'aria-label': strings.hex || 'Hex colour'
      });
      const save = element('button', 'linkumori-picker-save', { type: 'button' });
      save.textContent = strings.save;
      const cancel = element('button', 'linkumori-picker-cancel', { type: 'button' });
      cancel.textContent = strings.cancel;
      interaction.append(result, save, cancel);

      app.append(selection, interaction);
      document.body.append(app);
      this._app = app;
      this._parts = { current, palette, paletteHandle, hue, hueHandle, alpha, alphaHandle, result };

      this._drag(palette, (x, y) => {
        this._color.s = x;
        this._color.v = 1 - y;
      });
      this._drag(hue, x => {
        this._color.h = x * 360;
      });
      this._drag(alpha, x => {
        this._color.a = x;
      });
      this._keys(palette, (dx, dy) => {
        this._color.s = clamp(this._color.s + dx, 0, 1);
        this._color.v = clamp(this._color.v - dy, 0, 1);
      });
      this._keys(hue, dx => {
        this._color.h = clamp(this._color.h + dx * 360, 0, 359.999);
      });
      this._keys(alpha, dx => {
        this._color.a = clamp(this._color.a + dx, 0, 1);
      });

      result.addEventListener('input', () => {
        const parsed = PickerColor.parse(result.value);
        if (!parsed) return;
        this._color = parsed;
        this._render({ keepInput: true });
        this._emit('change', this._color, 'input', this);
      });
      result.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
          event.preventDefault();
          this._save();
        }
      });
      save.addEventListener('click', () => this._save());
      cancel.addEventListener('click', () => this._cancel());
      app.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          this._cancel();
        }
      });
      window.addEventListener('resize', () => {
        if (this._open) this._place();
      });
    }

    // Pointer dragging on an area: `apply` gets the position as 0-1 fractions.
    _drag(area, apply) {
      const update = event => {
        const box = area.getBoundingClientRect();
        if (!box.width || !box.height) return;
        apply(clamp((event.clientX - box.left) / box.width, 0, 1), clamp((event.clientY - box.top) / box.height, 0, 1));
        this._changed('drag');
      };
      area.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        area.focus({ preventScroll: true });
        area.setPointerCapture?.(event.pointerId);
        update(event);
        const move = moveEvent => update(moveEvent);
        const stop = () => {
          area.removeEventListener('pointermove', move);
          area.removeEventListener('pointerup', stop);
          area.removeEventListener('pointercancel', stop);
        };
        area.addEventListener('pointermove', move);
        area.addEventListener('pointerup', stop);
        area.addEventListener('pointercancel', stop);
      });
    }

    // Arrow keys move by 1%, or 10% with Shift.
    _keys(area, step) {
      area.addEventListener('keydown', event => {
        const amount = event.shiftKey ? 0.1 : 0.01;
        const moves = {
          ArrowLeft: [-amount, 0],
          ArrowRight: [amount, 0],
          ArrowUp: [0, -amount],
          ArrowDown: [0, amount]
        };
        const move = moves[event.key];
        if (!move) return;
        event.preventDefault();
        if (area === this._parts.palette) step(move[0], move[1]);
        else step(move[0] || -move[1]);
        this._changed('keyboard');
      });
    }

    _changed(source) {
      this._render();
      this._emit('change', this._color, source, this);
    }

    _render({ keepInput = false } = {}) {
      if (!this._parts) return;
      const { current, palette, paletteHandle, hue, hueHandle, alpha, alphaHandle, result } = this._parts;
      const color = this._color;
      const [r, g, b] = color.rgb();
      const solid = `rgb(${r}, ${g}, ${b})`;
      const hex = color.toHEXA().toString();
      const pureHue = new PickerColor(color.h, 1, 1).rgb();

      palette.style.setProperty('--linkumori-picker-hue', `rgb(${pureHue.join(', ')})`);
      alpha.style.setProperty('--linkumori-picker-solid', solid);
      current.style.background = color.toRGBA().toString();
      paletteHandle.style.left = `${color.s * 100}%`;
      paletteHandle.style.top = `${(1 - color.v) * 100}%`;
      paletteHandle.style.background = solid;
      hueHandle.style.left = `${(color.h / 360) * 100}%`;
      alphaHandle.style.left = `${color.a * 100}%`;

      palette.setAttribute(
        'aria-valuetext',
        `${Math.round(color.s * 100)}% saturation, ${Math.round(color.v * 100)}% brightness`
      );
      hue.setAttribute('aria-valuenow', String(Math.round(color.h)));
      alpha.setAttribute('aria-valuenow', String(Math.round(color.a * 100)));
      if (!keepInput) result.value = hex;
      this._trigger?.style.setProperty('--linkumori-picker-color', color.toRGBA().toString());
    }

    // Below the trigger, or above it when there is no room, inside the window.
    _place() {
      const anchor = this._trigger.getBoundingClientRect();
      const box = this._app.getBoundingClientRect();
      const margin = 10;
      let top = anchor.bottom + 8;
      if (top + box.height > window.innerHeight - margin && anchor.top - box.height - 8 >= margin)
        top = anchor.top - box.height - 8;
      const left = clamp(anchor.left, margin, Math.max(margin, window.innerWidth - box.width - margin));
      this._app.style.left = `${left}px`;
      this._app.style.top = `${clamp(top, margin, Math.max(margin, window.innerHeight - box.height - margin))}px`;
    }

    _save() {
      this._emit('save', this._color.clone(), this);
      this._openedWith = null;
      this.hide();
    }

    _cancel() {
      if (!this._open) return;
      if (this._openedWith) {
        this._color = this._openedWith;
        this._openedWith = null;
        this._render();
        this._emit('change', this._color, 'cancel', this);
      }
      this._emit('cancel', this);
      this.hide();
    }

    on(event, callback) {
      if (typeof callback !== 'function') return this;
      if (!this._listeners.has(event)) this._listeners.set(event, new Set());
      this._listeners.get(event).add(callback);
      return this;
    }

    off(event, callback) {
      this._listeners.get(event)?.delete(callback);
      return this;
    }

    _emit(event, ...args) {
      for (const callback of this._listeners.get(event) || []) {
        try {
          callback(...args);
        } catch (error) {
          console.warn('LinkumoriPicker listener failed', error);
        }
      }
    }

    getColor() {
      return this._color.clone();
    }

    setColor(value, silent = false) {
      const next = value instanceof PickerColor ? value.clone() : PickerColor.parse(value);
      if (!next) return false;
      this._color = next;
      this._render();
      if (!silent) this._emit('change', this._color, 'api', this);
      return true;
    }

    show() {
      if (this._open || !this._app) return this;
      this._open = true;
      this._openedWith = this._color.clone();
      this._app.hidden = false;
      this._app.classList.add('visible');
      this._trigger.setAttribute('aria-expanded', 'true');
      this._render();
      this._place();
      this._parts.palette.focus({ preventScroll: true });
      this._emit('show', this._color, this);
      return this;
    }

    hide() {
      if (!this._open) return this;
      this._open = false;
      this._app.classList.remove('visible');
      this._app.hidden = true;
      this._trigger.setAttribute('aria-expanded', 'false');
      this._emit('hide', this);
      return this;
    }

    isOpen() {
      return this._open;
    }

    destroy() {
      document.removeEventListener('pointerdown', this._onDocumentPointer, true);
      this._app?.remove();
      this._app = null;
      this._parts = null;
      this._listeners.clear();
    }
  }

  LinkumoriPicker.Color = PickerColor;
  root.LinkumoriPicker = LinkumoriPicker;
})(typeof globalThis !== 'undefined' ? globalThis : this);
