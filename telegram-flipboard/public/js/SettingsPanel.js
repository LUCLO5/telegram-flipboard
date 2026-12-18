/* ─────────────────────────────────────────────────────────────────────────
 *  SettingsPanel.js
 *  The settings sheet: theme picker with live tile previews, motion,
 *  sound and display options. Every control writes straight to Settings.
 * ─────────────────────────────────────────────────────────────────────────*/
class SettingsPanel {
  /**
   * @param {Settings} settings
   * @param {{ onFullscreen: Function, sound: SoundEngine }} deps
   */
  constructor(settings, deps) {
    this.settings = settings;
    this.deps     = deps;
    this.sheet    = document.getElementById('settings');
    this.scrim    = document.getElementById('settings-scrim');
    this.opener   = document.getElementById('btn-settings');
    this._lastFocus = null;

    this._buildThemes();
    this._wire();
    this.sync();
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
    const checked = this.sheet.querySelector('.themes input:checked');
    (checked || this.sheet.querySelector('button, input')).focus({ preventScroll: true });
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

  /** Reflect current settings in every control. */
  sync() {
    const s = this.settings;
    this.sheet.querySelectorAll('input[name="theme"]').forEach(i => { i.checked = i.value === s.get('theme'); });
    this.sheet.querySelectorAll('.segmented').forEach(group => {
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

  // ── Private ──────────────────────────────────────────────────────────────

  _buildThemes() {
    const list = document.getElementById('theme-list');
    list.innerHTML = THEMES.map(t => `
      <label class="theme-card">
        <input type="radio" name="theme" value="${t.id}" />
        <span class="swatch" data-theme="${t.id}" aria-hidden="true">
          <span class="mini">${['F', 'L', 'Y'].map(c => `<span class="mini-tile"><i>${c}</i></span>`).join('')}</span>
        </span>
        <span class="theme-name">${t.name}</span>
        <span class="theme-note">${t.note}</span>
      </label>`).join('');
  }

  _wire() {
    const s = this.settings;

    this.opener.addEventListener('click', () => this.toggle());
    document.getElementById('btn-close').addEventListener('click', () => this.close());
    this.scrim.addEventListener('click', () => this.close());

    this.sheet.addEventListener('change', (e) => {
      const input = e.target;
      if (input.name === 'theme') s.set('theme', input.value);
      const group = input.closest('.segmented');
      if (group) s.set(group.dataset.setting, input.value);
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
        'button:not([disabled]), input:not([disabled]):not([type="radio"]), input[type="radio"]:checked')]
        .filter(el => el.offsetParent !== null);
      const first = focusables[0], last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
  }
}
