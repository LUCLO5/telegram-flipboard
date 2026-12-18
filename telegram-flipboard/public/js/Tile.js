/* ─────────────────────────────────────────────────────────────────────────
 *  Tile.js
 *  One split-flap tile. The glyph is drawn twice, each copy clipped to one
 *  half, so the seam sits exactly through the middle of the character.
 *  Each scramble step swings the top flap down into place.
 * ─────────────────────────────────────────────────────────────────────────*/
class Tile {
  /**
   * @param {number} index
   * @param {{ onFlipStart?: (index:number)=>void }} hooks
   */
  constructor(index, hooks = {}) {
    this.index   = index;
    this.hooks   = hooks;
    this.current = ' ';   // char on screen once settled
    this.target  = ' ';   // char we're heading to (may differ mid-animation)
    this._timer  = null;
    this._startTimer = null;

    this.el = document.createElement('div');
    this.el.className = 'tile';
    this.el.innerHTML =
      '<div class="half top"><span class="glyph"></span></div>' +
      '<div class="half bottom"><span class="glyph"></span></div>';
    this.el.setAttribute('aria-hidden', 'true');
    [this.topGlyph, this.botGlyph] = this.el.querySelectorAll('.glyph');
    this.topHalf = this.el.querySelector('.half.top');
    this._render(' ');
  }

  /** Instantly set char with no animation. */
  setImmediate(char) {
    this._cancel();
    this.current = this.target = char;
    this._render(char);
  }

  /**
   * Animate to `target`. Safe to call again mid-animation: the tile simply
   * re-aims (the old version compared against `current`, so a quick second
   * message could leave stale characters on the board).
   */
  animateTo(target, delay, opts) {
    if (target === this.target) return;
    this.target = target;
    this._cancel();
    this._startTimer = setTimeout(() => this._scramble(target, opts), delay);
  }

  get isAnimating() { return this._timer !== null || this._startTimer !== null; }

  // ── Private ──────────────────────────────────────────────────────────────

  _cancel() {
    clearTimeout(this._startTimer);
    clearInterval(this._timer);
    this._startTimer = this._timer = null;
    this.el.classList.remove('scrambling');
    this.el.style.removeProperty('--flash-bg');
  }

  _render(char) {
    const display = char === ' ' ? '\u00A0' : char;
    this.topGlyph.textContent = display;
    this.botGlyph.textContent = display;
  }

  _flap() {
    this.topHalf.classList.remove('flap');
    void this.topHalf.offsetWidth; // restart the CSS animation
    this.topHalf.classList.add('flap');
  }

  _scramble(target, { steps, interval, flashes, chars }) {
    this._startTimer = null;
    this.hooks.onFlipStart?.(this.index);
    let step = 0;

    const tick = () => {
      if (step >= steps) {
        clearInterval(this._timer);
        this._timer = null;
        this.current = target;
        this._render(target);
        this._flap();
        this.el.classList.remove('scrambling');
        this.el.style.removeProperty('--flash-bg');
        return;
      }
      const rand = chars[(Math.random() * chars.length) | 0];
      if (flashes && flashes.length) {
        this.el.style.setProperty('--flash-bg', flashes[(Math.random() * flashes.length) | 0]);
        this.el.classList.add('scrambling');
      }
      this._render(rand);
      this._flap();
      step++;
    };

    tick();
    this._timer = setInterval(tick, interval);
  }
}
