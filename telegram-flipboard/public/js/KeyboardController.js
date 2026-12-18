/* ─────────────────────────────────────────────────────────────────────────
 *  KeyboardController.js
 *  F = full screen · M = mute · S = settings · Esc = close / exit
 *  Ignores keys typed into form fields and keys held with ⌘/Ctrl/Alt, so
 *  ⌘F (find) no longer toggles full screen.
 * ─────────────────────────────────────────────────────────────────────────*/
class KeyboardController {
  /**
   * @param {{ onFullscreen: Function, onMute: Function, onSettings: Function }} actions
   */
  constructor(actions) {
    this.actions  = actions;
    this._handler = this._onKey.bind(this);
    document.addEventListener('keydown', this._handler);
  }

  destroy() { document.removeEventListener('keydown', this._handler); }

  static toggleFullscreen() {
    const el = document.documentElement;
    if (!document.fullscreenElement) {
      (el.requestFullscreen || el.webkitRequestFullscreen)?.call(el)?.catch?.(() => {});
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
    }
  }

  _onKey(e) {
    if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) && t.type !== 'radio' && t.type !== 'checkbox')) return;

    switch (e.key.toLowerCase()) {
      case 'f': this.actions.onFullscreen(); break;
      case 'm': this.actions.onMute();       break;
      case 's': this.actions.onSettings();   break;
    }
  }
}
