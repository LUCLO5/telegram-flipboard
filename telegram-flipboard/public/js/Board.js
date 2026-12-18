/* ─────────────────────────────────────────────────────────────────────────
 *  Board.js
 *  Builds the tile grid, sizes it to fit the screen, and lays text out:
 *  cleans unsupported characters, word-wraps, centres each row.
 * ─────────────────────────────────────────────────────────────────────────*/
class Board {
  /**
   * @param {HTMLElement} containerEl  #board
   * @param {HTMLElement} fitEl        element whose size the board fills
   * @param {{ settings: Settings, sound?: SoundEngine, onFlipStart?: Function, onResize?: Function }} deps
   */
  constructor(containerEl, fitEl, deps) {
    this.el     = containerEl;
    this.fitEl  = fitEl;
    this.deps   = deps;
    this.cols   = CONSTANTS.GRID_COLS;
    this.rows   = CONSTANTS.GRID_ROWS;
    this.tiles  = [];
    this.text   = '';
    this._build();
    this._fit();
    new ResizeObserver(() => this._fit()).observe(this.fitEl);
  }

  // ── Public API ────────────────────────────────────────────────────────────

  /** Display a message. */
  showMessage(text, animate = true) {
    this.text = text;
    const chars = this._layout(Board.sanitize(text));
    const { settings } = this.deps;
    const reduced = settings.get('speed') === 'instant' ||
                    matchMedia('(prefers-reduced-motion: reduce)').matches;
    const speed   = CONSTANTS.SPEEDS[settings.get('speed')] || CONSTANTS.SPEEDS.normal;
    const theme   = THEMES.find(t => t.id === document.documentElement.dataset.boardTheme);
    const opts    = {
      ...speed,
      chars: CONSTANTS.CHARS,
      flashes: settings.get('flashes') ? theme?.flashes : null,
    };

    let changed = 0;
    chars.forEach((char, i) => {
      const tile = this.tiles[i];
      if (char === tile.target) return;
      changed++;
      if (animate && !reduced) tile.animateTo(char, i * speed.stagger, opts);
      else tile.setImmediate(char);
    });

    if (animate && changed && this.deps.sound) {
      const duration = (this.tiles.length - 1) * speed.stagger + speed.steps * speed.interval;
      this.deps.sound.rattle(reduced ? 120 : duration, changed);
    }
  }

  /** Tile rectangles relative to `relativeTo`, for the snow layer. */
  tileRects(relativeTo) {
    const origin = relativeTo.getBoundingClientRect();
    return this.tiles.map(t => {
      const r = t.el.getBoundingClientRect();
      return { x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height };
    });
  }

  /**
   * Normalise any incoming text to characters the board can show:
   * strip accents (É → E), straighten smart quotes, drop emoji and anything
   * else outside the charset. Works per code point, so emoji no longer get
   * split into two garbage tiles.
   */
  static sanitize(text) {
    const allowed = new Set(CONSTANTS.CHARS);
    return String(text)
      .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[‘’‚′]/g, "'").replace(/[“”„″]/g, '"')
      .replace(/[–—]/g, '-').replace(/…/g, '...')
      .replace(/\t/g, ' ').replace(/\r\n?/g, '\n')
      .toUpperCase()
      .split('\n')
      .map(line => Array.from(line).map(c => (allowed.has(c) ? c : ' ')).join('').replace(/ {2,}/g, ' '))
      .join('\n');
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _build() {
    this.el.style.setProperty('--cols', this.cols);
    for (let i = 0; i < this.rows * this.cols; i++) {
      const tile = new Tile(i, { onFlipStart: this.deps.onFlipStart });
      this.el.appendChild(tile.el);
      this.tiles.push(tile);
    }
  }

  /** Size tiles so the whole board fits the available space at any aspect. */
  _fit() {
    const cs = getComputedStyle(this.fitEl);
    const width  = this.fitEl.clientWidth  - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    const height = this.fitEl.clientHeight - parseFloat(cs.paddingTop)  - parseFloat(cs.paddingBottom);
    if (width <= 0 || height <= 0) return;
    const ASPECT = 1.4, GAP = 0.09, PAD = 0.75;   // relative to tile width
    const unitsW = this.cols + GAP * (this.cols - 1) + PAD * 2 + 0.1;  // + border
    const unitsH = ASPECT * this.rows + GAP * (this.rows - 1) + PAD * 2;
    const w = Math.max(8, Math.min(width / unitsW, height / unitsH, 76));
    const s = this.el.style;
    s.setProperty('--tile-w',   `${w.toFixed(2)}px`);
    s.setProperty('--tile-h',   `${(w * ASPECT).toFixed(2)}px`);
    s.setProperty('--tile-gap', `${Math.max(1, w * GAP).toFixed(2)}px`);
    s.setProperty('--board-pad', `${(w * PAD).toFixed(2)}px`);
    this.deps.onResize?.();
  }

  _layout(text) {
    const rows = [];
    for (const line of text.split('\n')) {
      for (const row of this._wordWrap(line.trim())) {
        if (rows.length < this.rows) rows.push(row);
      }
    }
    // Vertically centre short messages
    const top = Math.floor((this.rows - rows.length) / 2);
    const grid = Array.from({ length: this.rows }, (_, r) => rows[r - top] || '');

    const flat = [];
    for (const row of grid) {
      const pad = Math.floor((this.cols - row.length) / 2);
      for (let c = 0; c < this.cols; c++) {
        const idx = c - pad;
        flat.push(idx >= 0 && idx < row.length ? row[idx] : ' ');
      }
    }
    return flat;
  }

  /** Word-wrap into rows ≤ cols. Words longer than a row are split, not cut. */
  _wordWrap(str) {
    if (str.length <= this.cols) return [str];
    const rows = [];
    let cur = '';
    for (let word of str.split(' ').filter(Boolean)) {
      while (word.length > this.cols) {
        if (cur) { rows.push(cur); cur = ''; }
        rows.push(word.slice(0, this.cols));
        word = word.slice(this.cols);
      }
      const candidate = cur ? `${cur} ${word}` : word;
      if (candidate.length <= this.cols) cur = candidate;
      else { rows.push(cur); cur = word; }
    }
    if (cur) rows.push(cur);
    return rows;
  }
}
