/* ─────────────────────────────────────────────────────────────────────────
 *  DurationPicker.js
 *  A pill that reads like "10 Min. 30 Sec. ✎". The pen springs the pill
 *  apart into separate fields; the tick confirms and it merges back.
 *  Values over the limit are clamped and the field shakes.
 *
 *  Plain-JS port of the DurationPicker component from Rare UI
 *  (https://www.rareui.com/components/durationpicker) by Swami Malode,
 *  MIT + Commons Clause + Attribution. Springs are approximated with CSS.
 * ─────────────────────────────────────────────────────────────────────────*/
class DurationPicker {
  static PEN  = 'M3.78181 16.3092L3 21L7.69086 20.2182C8.50544 20.0825 9.25725 19.6956 9.84119 19.1116L20.4198 8.53288C21.1934 7.75922 21.1934 6.5049 20.4197 5.73126L18.2687 3.58024C17.495 2.80658 16.2406 2.80659 15.4669 3.58027L4.88841 14.159C4.30447 14.7429 3.91757 15.4947 3.78181 16.3092Z';
  static TICK = 'M7.959 20.513L1.592 12.872L3.128 11.592L8.041 17.487L20.947 3.587L22.413 4.948L7.959 20.513Z';

  /**
   * @param {HTMLElement} container
   * @param {{
   *   units: [number, number],            seconds per unit, e.g. [3600, 60] for hours + minutes
   *   labels: [string, string],           e.g. ['Hr.', 'Min.']
   *   max: [number, number],
   *   seconds: number,
   *   minSeconds?: number,
   *   name: string,                       accessible name, e.g. 'Show new messages for'
   *   onConfirm: (seconds:number) => void,
   * }} opts
   */
  constructor(container, opts) {
    this.opts = opts;
    this.editing = false;
    this.disabled = false;

    this.el = document.createElement('div');
    this.el.className = 'dp';
    this.el.dataset.slot = 'duration-picker';
    this.el.setAttribute('role', 'group');
    this.el.setAttribute('aria-label', opts.name);
    this.el.innerHTML = `
      ${[0, 1].map(i => `
        <div class="dp-seg dp-seg-${i}" data-slot="duration-picker-segment">
          <input class="dp-input" data-slot="duration-picker-input" type="text" inputmode="numeric"
                 pattern="[0-9]*" maxlength="2" placeholder="0" readonly tabindex="-1"
                 aria-label="${opts.name}, ${opts.labels[i].replace('.', '')}" />
          <span class="dp-label">${opts.labels[i]}</span>
        </div>`).join('')}
      <button type="button" class="dp-seg dp-toggle" data-slot="duration-picker-toggle" aria-label="Edit ${opts.name.toLowerCase()}">
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <g class="dp-pen"><path d="${DurationPicker.PEN}"/><path class="dp-pen-dash" d="M14 6L18 10"/></g>
          <path class="dp-tick" d="${DurationPicker.TICK}"/>
        </svg>
      </button>`;

    this.inputs = [...this.el.querySelectorAll('.dp-input')];
    this.toggleBtn = this.el.querySelector('.dp-toggle');
    container.appendChild(this.el);

    this._wire();
    this.setSeconds(opts.seconds);
  }

  get seconds() {
    const [u0, u1] = this.opts.units;
    return this._num(0) * u0 + this._num(1) * u1;
  }

  setSeconds(total) {
    if (this.editing) return;          // don't overwrite what someone is typing
    const [u0, u1] = this.opts.units;
    const a = Math.min(this.opts.max[0], Math.floor(total / u0));
    const b = Math.round((total - a * u0) / u1);
    this.inputs[0].value = a ? String(a) : '';
    this.inputs[1].value = b ? String(b) : '';
    this._measure();
  }

  setDisabled(on) {
    this.disabled = on;
    this.el.toggleAttribute('data-disabled', on);
    this.toggleBtn.disabled = on;
    if (on && this.editing) this._close(false);
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _num(i) {
    return Math.min(this.opts.max[i], Math.max(0, Math.trunc(Number(this.inputs[i].value)) || 0));
  }

  _measure() {
    this.inputs.forEach(input => {
      input.style.setProperty('--chars', Math.max(1, (input.value || '0').length));
    });
  }

  _wire() {
    this.toggleBtn.addEventListener('click', () => (this.editing ? this._close(true) : this._open(0)));

    this.inputs.forEach((input, i) => {
      input.addEventListener('pointerdown', () => { if (!this.editing && !this.disabled) this._open(i); });
      input.addEventListener('input', () => {
        const digits = input.value.replace(/\D/g, '');
        if (digits !== '' && Number(digits) > this.opts.max[i]) {
          input.value = String(this.opts.max[i]);
          this._shake(input);
        } else {
          input.value = digits;
        }
        this._measure();
      });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter')  { e.preventDefault(); this._close(true); }
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this._close(false); }
      });
    });

    // Leaving the picker entirely confirms it, like tapping the tick
    this.el.addEventListener('focusout', (e) => {
      if (this.editing && !this.el.contains(e.relatedTarget)) this._close(true);
    });
  }

  _open(focusIndex) {
    if (this.disabled) return;
    this._before = this.inputs.map(i => i.value);
    this.editing = true;
    this.el.setAttribute('data-editing', '');
    this._sway('open');
    this.inputs.forEach(i => { i.readOnly = false; i.tabIndex = 0; });
    this.toggleBtn.setAttribute('aria-label', `Save ${this.opts.name.toLowerCase()}`);
    const input = this.inputs[focusIndex];
    input.focus({ preventScroll: true });
    input.select();
  }

  _close(confirm) {
    if (!this.editing) return;
    if (!confirm) this.inputs.forEach((i, k) => { i.value = this._before[k]; });

    let total = this.seconds;
    const min = this.opts.minSeconds || 0;
    if (confirm && total < min) {
      total = min;
      this.editing = false;
      this.setSeconds(total);
      this._shake(this.inputs[1]);
    }
    this.inputs.forEach(i => {
      i.value = i.value === '' || Number(i.value) === 0 ? '' : String(Number(i.value));
    });
    this._measure();

    this.editing = false;
    this.el.removeAttribute('data-editing');
    this._sway('close');
    this.inputs.forEach(i => { i.readOnly = true; i.tabIndex = -1; });
    this.toggleBtn.setAttribute('aria-label', `Edit ${this.opts.name.toLowerCase()}`);
    if (this.el.contains(document.activeElement)) this.toggleBtn.focus({ preventScroll: true });
    if (confirm) this.opts.onConfirm(total);
  }

  _sway(dir) {
    this.el.classList.remove('sway-open', 'sway-close');
    void this.el.offsetWidth;
    this.el.classList.add(`sway-${dir}`);
  }

  _shake(el) {
    el.classList.remove('shake');
    void el.offsetWidth;
    el.classList.add('shake');
  }
}
