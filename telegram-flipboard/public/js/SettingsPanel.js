/* ─────────────────────────────────────────────────────────────────────────
 *  SettingsPanel.js
 *  The settings sheet. Two kinds of setting live here:
 *   • this-screen settings (theme, motion, sound…) → Settings / localStorage
 *   • screen time (show-for, screensaver, rotation) → the server, so every
 *     display and the Telegram bot share them
 * ─────────────────────────────────────────────────────────────────────────*/
class SettingsPanel {
  /**
   * @param {Settings} settings
   * @param {{ onFullscreen: Function, sound: SoundEngine, sendSchedule: (key:string, value:any)=>boolean }} deps
   */
  constructor(settings, deps) {
    this.settings = settings;
    this.deps     = deps;
    this.sheet    = document.getElementById('settings');
    this.scrim    = document.getElementById('settings-scrim');
    this.opener   = document.getElementById('btn-settings');
    this.remote   = null;      // screen-time config from the server
    this._lastFocus = null;

    this.themeSelector = new ThemeSelector(document.getElementById('theme-list'), {
      themes: THEMES,
      value: settings.get('theme'),
      onChange: (id) => settings.set('theme', id),
    });

    this.holdPicker = new DurationPicker(document.getElementById('dp-hold'), {
      name: 'Show new messages for',
      units: [3600, 60], labels: ['Hr.', 'Min.'], max: [23, 59],
      seconds: 0,
      onConfirm: (sec) => this._sendRemote('holdSeconds', sec),
    });

    this.cyclePicker = new DurationPicker(document.getElementById('dp-cycle'), {
      name: 'Rotate every',
      units: [60, 1], labels: ['Min.', 'Sec.'], max: [60, 59],
      seconds: 30, minSeconds: 5,
      onConfirm: (sec) => this._sendRemote('cycleSeconds', sec),
    });

    this._wire();
    this.sync();
    this.setRemote(null);
    settings.onChange(() => this.sync());

    if (location.hash === '#settings') this.open();
  }

  get isOpen() { return !this.sheet.hidden; }

  toggle() { this.isOpen ? this.close() : this.open(); }

  open() {
    if (this.isOpen) return;
    this._lastFocus = document.activeElement;
    this.sheet.hidden = this.scrim.hidden = false;
    requestAnimationFrame(() => document.body.classList.add('settings-open'));
    this.themeSelector.focus();
  }

  close() {
    if (!this.isOpen) return;
    document.body.classList.remove('settings-open');
    const done = () => { this.sheet.hidden = this.scrim.hidden = true; };
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
    else setTimeout(done, 260);
    if (location.hash === '#settings') history.replaceState(null, '', location.pathname + location.search);
    (this._lastFocus || this.opener).focus?.({ preventScroll: true });
  }

  /** Reflect this-screen settings in every control. */
  sync() {
    const s = this.settings;
    this.themeSelector.setValue(s.get('theme'));
    this.sheet.querySelectorAll('.segmented[data-setting]').forEach(group => {
      const key = group.dataset.setting;
      group.querySelectorAll('input').forEach(i => { i.checked = i.value === s.get(key); });
    });
    this.sheet.querySelectorAll('.switch').forEach(sw => {
      sw.setAttribute('aria-checked', String(Boolean(s.get(sw.dataset.setting))));
    });
    const vol = this.sheet.querySelector('#volume');
    vol.value = Math.round(s.get('volume') * 100);
    vol.disabled = !s.get('sound');
    vol.style.setProperty('--fill', `${vol.value}%`);
  }

  /** Screen-time config from the server (null while connecting). */
  setRemote(config, showingText) {
    this.remote = config;
    const offline = !config;
    const locked  = Boolean(config?.locked);
    const disabled = offline || locked;

    document.getElementById('screen-note').textContent =
      offline ? 'Connecting to the board…'
      : locked ? 'Locked. Change screen time from Telegram.'
      : 'Shared by every screen showing this board.';

    this.holdPicker.setDisabled(disabled);
    this.cyclePicker.setDisabled(disabled);
    const idleGroup = this.sheet.querySelector('[data-remote="idle"]');
    idleGroup.setAttribute('aria-disabled', String(disabled));
    idleGroup.querySelectorAll('input').forEach(i => { i.disabled = disabled; });
    if (!config) return;

    this.holdPicker.setSeconds(config.holdSeconds);
    this.cyclePicker.setSeconds(config.cycleSeconds);
    idleGroup.querySelectorAll('input').forEach(i => { i.checked = i.value === config.idle; });

    const list = document.getElementById('rotation-list');
    list.innerHTML = '';
    config.rotation.forEach(text => {
      const li = document.createElement('li');
      li.textContent = text.replace(/\n/g, ' / ');
      li.classList.toggle('is-showing', config.mode === 'idle' && config.idle === 'rotation' && text === showingText);
      list.appendChild(li);
    });
    document.getElementById('rotation-empty').hidden = config.rotation.length > 0;
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _sendRemote(key, value) {
    if (!this.deps.sendSchedule(key, value)) this.setRemote(this.remote);  // revert if offline
  }

  _wire() {
    const s = this.settings;

    this.opener.addEventListener('click', () => this.toggle());
    document.getElementById('btn-close').addEventListener('click', () => this.close());
    this.scrim.addEventListener('click', () => this.close());

    this.sheet.addEventListener('change', (e) => {
      const input = e.target;
      const group = input.closest('.segmented');
      if (!group) return;
      if (group.dataset.setting) s.set(group.dataset.setting, input.value);
      if (group.dataset.remote)  this._sendRemote(group.dataset.remote, input.value);
    });

    this.sheet.querySelectorAll('.switch').forEach(sw => sw.addEventListener('click', () => {
      const key = sw.dataset.setting;
      s.set(key, !s.get(key));
      if (key === 'sound' && s.get('sound')) this.deps.sound.click();
    }));

    const vol = this.sheet.querySelector('#volume');
    vol.addEventListener('input', () => s.set('volume', vol.value / 100));
    vol.addEventListener('change', () => this.deps.sound.click());

    document.getElementById('btn-fs-settings').addEventListener('click', () => {
      this.close();
      this.deps.onFullscreen();
    });

    document.getElementById('btn-reset').addEventListener('click', () => s.reset());

    // Esc closes; Tab stays inside the sheet while it's open
    this.sheet.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); this.close(); return; }
      if (e.key !== 'Tab') return;
      const focusables = [...this.sheet.querySelectorAll(
        'button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="radio"]):not([tabindex="-1"]), input[type="radio"]:checked:not([disabled])')]
        .filter(el => el.offsetParent !== null);
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }
}
