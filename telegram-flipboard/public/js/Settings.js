/* ─────────────────────────────────────────────────────────────────────────
 *  Settings.js
 *  Small observable settings store, saved to localStorage on this device.
 *  A ?theme=<id> URL parameter overrides the theme without saving it,
 *  handy for kiosk/TV bookmarks.
 * ─────────────────────────────────────────────────────────────────────────*/
class Settings {
  static KEY = 'flipboard.settings.v1';

  static DEFAULTS = {
    theme:     'classic',
    speed:     'normal',    // calm | normal | quick
    flashes:   true,        // colour blinks while scrambling
    snow:      'theme',     // theme (Christmas only) | always | off
    sound:     true,
    volume:    0.6,         // 0 – 1
    autoHide:  true,        // hide header/footer when the mouse is idle
  };

  constructor() {
    this._listeners = new Set();
    this.values = { ...Settings.DEFAULTS, ...this._load() };

    if (!window.THEMES.some(t => t.id === this.values.theme)) {
      this.values.theme = Settings.DEFAULTS.theme;
    }

    const urlTheme = new URLSearchParams(location.search).get('theme');
    this._override = window.THEMES.some(t => t.id === urlTheme) ? { theme: urlTheme } : {};
  }

  get(key) {
    return key in this._override ? this._override[key] : this.values[key];
  }

  set(key, value) {
    delete this._override[key];
    if (this.values[key] === value) return;
    this.values[key] = value;
    this._save();
    this._emit(key);
  }

  reset() {
    this._override = {};
    this.values = { ...Settings.DEFAULTS };
    this._save();
    Object.keys(this.values).forEach(k => this._emit(k));
  }

  onChange(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _emit(key) {
    for (const fn of this._listeners) fn(key, this.get(key));
  }

  _load() {
    try {
      const raw = localStorage.getItem(Settings.KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) { return {}; }
  }

  _save() {
    try { localStorage.setItem(Settings.KEY, JSON.stringify(this.values)); }
    catch (_) { /* private mode / storage disabled: settings last for this visit */ }
  }
}
