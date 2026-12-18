/* ─────────────────────────────────────────────────────────────────────────
 *  SnowLayer.js
 *  Canvas overlay for the Christmas theme:
 *   • flakes drift down and settle into little drifts on top of each tile
 *   • a tile that flips shakes its snow off
 *   • when a row gets heavy, a snowmobile drives along it and plows it clear
 * ─────────────────────────────────────────────────────────────────────────*/
class SnowLayer {
  /**
   * @param {HTMLCanvasElement} canvas  positioned over the board area
   * @param {Board} board
   */
  constructor(canvas, board) {
    this.canvas = canvas;
    this.ctx    = canvas.getContext('2d');
    this.board  = board;
    this.enabled = false;

    this.rects  = [];
    this.snow   = [];               // drift height per tile, in px
    this.peaks  = [];               // where each drift peaks (0–1 across the tile)
    this.flakes = [];
    this.puffs  = [];
    this.mobile = null;
    this.nextCheck = 0;

    this._raf  = null;
    this._last = 0;
    this._loop = this._loop.bind(this);

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this._stop(); else if (this.enabled) this._start();
    });
  }

  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.canvas.hidden = !on;
    if (on) { this.relayout(); this._seedFlakes(); this._start(); }
    else    { this._stop(); this.snow.fill(0); this.puffs = []; this.mobile = null; this._clear(); }
  }

  /** Re-measure tiles after a resize; keeps drifts proportional. */
  relayout() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.w = width; this.h = height;
    this.canvas.width  = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const oldTileH = this.rects[0]?.h;
    this.rects = this.board.tileRects(this.canvas);
    const n = this.rects.length;
    if (this.snow.length !== n) {
      this.snow  = new Array(n).fill(0);
      this.peaks = Array.from({ length: n }, () => 0.3 + Math.random() * 0.4);
    } else if (oldTileH) {
      const k = this.rects[0].h / oldTileH;
      this.snow = this.snow.map(s => s * k);
    }
    this.cols   = this.board.cols;
    this.rowTop = Array.from({ length: this.board.rows }, (_, r) => this.rects[r * this.cols].y);
    this.maxSnow = this.rects[0].h * 0.24;
    if (this.enabled && this.flakes.length === 0) this._seedFlakes();
  }

  /** A tile started flipping: knock its snow off. */
  shed(i) {
    if (!this.enabled || !(this.snow[i] > 0.8)) return;
    const r = this.rects[i];
    this._burst(r.x + r.w / 2, r.y, r.w, this.snow[i], 0, 0.5);
    this.snow[i] = 0;
  }

  // ── Loop ─────────────────────────────────────────────────────────────────

  _start() {
    if (this._raf) return;
    this._last = performance.now();
    this._raf = requestAnimationFrame(this._loop);
  }

  _stop() {
    cancelAnimationFrame(this._raf);
    this._raf = null;
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    this._update(dt, now);
    this._draw(now);
    this._raf = requestAnimationFrame(this._loop);
  }

  _seedFlakes() {
    if (!this.w) return;
    const count = Math.round(Math.max(70, Math.min(240, (this.w * this.h) / 7000)));
    this.flakes = Array.from({ length: count }, () => this._flake(true));
  }

  _flake(anywhere) {
    const r = 0.7 + Math.random() ** 2 * 2.3;
    return {
      x: Math.random() * this.w,
      y: anywhere ? Math.random() * this.h : -5 - Math.random() * 40,
      r,
      vy: 18 + r * 16 + Math.random() * 10,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.6 + Math.random() * 1.2,
      lands: r > 1.05,                       // the bigger, nearer flakes settle
    };
  }

  _tileAt(row, x) {
    const first = this.rects[row * this.cols];
    const pitch = this.cols > 1 ? this.rects[row * this.cols + 1].x - first.x : first.w;
    const c = Math.floor((x - first.x) / pitch);
    if (c < 0 || c >= this.cols) return -1;
    const i = row * this.cols + c;
    const r = this.rects[i];
    return x >= r.x && x <= r.x + r.w ? i : -1;
  }

  _update(dt, now) {
    const t = now / 1000;

    // Flakes
    for (const f of this.flakes) {
      const prevY = f.y;
      f.y += f.vy * dt;
      f.x += Math.sin(t * f.swaySpeed + f.sway) * 14 * dt + 4 * dt;

      if (f.lands) {
        for (let row = 0; row < this.rowTop.length; row++) {
          const i = this._tileAt(row, f.x);
          if (i < 0) continue;
          const surface = this.rowTop[row] - this.snow[i] * 0.85;
          if (prevY < surface && f.y >= surface) {
            this.snow[i] = Math.min(this.maxSnow, this.snow[i] + f.r * 2);
            Object.assign(f, this._flake(false));
            break;
          }
        }
      }
      if (f.y > this.h + 5) Object.assign(f, this._flake(false));
      if (f.x > this.w + 5) f.x = -5;
    }

    // Puffs (snow knocked loose)
    for (const p of this.puffs) {
      p.vy += 520 * dt;
      p.vx *= 1 - 0.8 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    }
    this.puffs = this.puffs.filter(p => p.life > 0 && p.y < this.h + 10);

    // Snowmobile
    if (this.mobile) this._driveMobile(dt, t);
    else if (now > this.nextCheck) {
      this.nextCheck = now + 1200;
      let best = -1, bestFill = 0;
      for (let row = 0; row < this.rowTop.length; row++) {
        let sum = 0;
        for (let c = 0; c < this.cols; c++) sum += this.snow[row * this.cols + c];
        const fill = sum / (this.cols * this.maxSnow);
        if (fill > bestFill) { bestFill = fill; best = row; }
      }
      if (best >= 0 && bestFill > 0.55) this._launchMobile(best);
    }
  }

  _launchMobile(row) {
    const tileH = this.rects[0].h, tileW = this.rects[0].w;
    const scale = (tileH * 1.05) / 40;      // drawing is 40 units tall
    const left  = this.rects[row * this.cols].x;
    const right = this.rects[row * this.cols + this.cols - 1].x + tileW;
    const width = 84 * scale;
    this.mobile = {
      row, scale, width,
      x: left - width - tileW,
      end: right + tileW,
      vx: Math.max(120, (right - left) / 4.2),
    };
  }

  _driveMobile(dt, t) {
    const m = this.mobile;
    m.x += m.vx * dt;
    const plowX = m.x + m.width * 0.97;

    for (let c = 0; c < this.cols; c++) {
      const i = m.row * this.cols + c;
      const r = this.rects[i];
      if (this.snow[i] > 0.5 && plowX >= r.x + r.w * 0.25) {
        this._burst(r.x + r.w * 0.6, r.y, r.w, this.snow[i], m.vx * 0.9, 1);
        this.snow[i] = 0;
      }
    }

    // Exhaust
    if (Math.random() < 0.5) {
      this.puffs.push({
        x: m.x + 4 * m.scale, y: this.rowTop[m.row] - 8 * m.scale,
        vx: -30 - Math.random() * 30, vy: -30 - Math.random() * 20,
        r: (1.5 + Math.random() * 2) * m.scale, life: 0.5, max: 0.5, exhaust: true,
      });
    }

    if (m.x > m.end) {
      this.mobile = null;
      this.nextCheck = performance.now() + 6000;
    }
  }

  _burst(cx, y, w, height, vx, spread) {
    const n = Math.min(40, Math.round(height * 2.2 + 4));
    for (let k = 0; k < n && this.puffs.length < 1600; k++) {
      this.puffs.push({
        x: cx + (Math.random() - 0.5) * w,
        y: y - Math.random() * height,
        vx: vx * (0.6 + Math.random() * 0.8) + (Math.random() - 0.5) * 90 * spread,
        vy: -60 - Math.random() * 170 * (0.4 + spread * 0.6),
        r: 0.8 + Math.random() * 1.8,
        life: 0.9 + Math.random() * 0.8, max: 1.7,
      });
    }
  }

  // ── Drawing ─────────────────────────────────────────────────────────────

  _clear() { this.ctx.clearRect(0, 0, this.w || 0, this.h || 0); }

  _draw(now) {
    const ctx = this.ctx;
    this._clear();

    // Drifts on top of tiles
    ctx.beginPath();
    for (let i = 0; i < this.rects.length; i++) {
      const h = this.snow[i];
      if (h < 0.6) continue;
      const r = this.rects[i];
      const x = r.x - 0.6, w = r.w + 1.2, base = r.y + Math.min(2, h * 0.4), p = this.peaks[i];
      ctx.moveTo(x, base);
      ctx.bezierCurveTo(x + w * 0.04, base - h * 0.95, x + w * p - w * 0.28, base - h, x + w * p, base - h);
      ctx.bezierCurveTo(x + w * p + w * 0.28, base - h, x + w * 0.96, base - h * 0.95, x + w, base);
      ctx.closePath();
    }
    ctx.fillStyle = '#f3f7fb';
    ctx.shadowColor = 'rgba(0, 20, 40, 0.35)';
    ctx.shadowBlur = 3;
    ctx.shadowOffsetY = 1;
    ctx.fill();
    ctx.shadowColor = 'transparent';

    if (this.mobile) this._drawMobile(now / 1000);

    // Loose snow and exhaust
    for (const p of this.puffs) {
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / (p.max * 0.5))) * (p.exhaust ? 0.35 : 0.95);
      ctx.fillStyle = p.exhaust ? '#cbd5e1' : '#ffffff';
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Falling flakes
    ctx.fillStyle = '#ffffff';
    for (const f of this.flakes) {
      ctx.globalAlpha = f.lands ? 0.9 : 0.45;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Snowmobile with plow blade and a rider in a Santa hat, facing right. */
  _drawMobile(t) {
    const m = this.mobile, ctx = this.ctx, s = m.scale;
    const ground = this.rowTop[m.row] - 0.5;
    const bob = Math.sin(t * 22) * 0.5;

    ctx.save();
    ctx.translate(m.x, ground - 40 * s + bob * s);
    ctx.scale(s, s);
    ctx.lineJoin = ctx.lineCap = 'round';

    // shadow on the tiles
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(44, 40.5, 38, 2, 0, 0, Math.PI * 2); ctx.fill();

    // track + bogie wheels
    ctx.fillStyle = '#1f2430';
    this._round(ctx, 6, 28, 38, 11, 5); ctx.fill();
    ctx.fillStyle = '#596173';
    for (const cx of [12, 23, 34]) { ctx.beginPath(); ctx.arc(cx, 33.5, 3.1, 0, Math.PI * 2); ctx.fill(); }

    // ski + strut
    ctx.strokeStyle = '#1f2430'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(52, 30); ctx.lineTo(55, 38.5); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(42, 39); ctx.lineTo(70, 39); ctx.quadraticCurveTo(76, 39, 77, 34); ctx.stroke();

    // body
    ctx.fillStyle = '#c8102e';
    ctx.beginPath();
    ctx.moveTo(4, 29); ctx.lineTo(8, 21); ctx.lineTo(40, 19);
    ctx.quadraticCurveTo(64, 19, 73, 27); ctx.lineTo(70, 31); ctx.lineTo(4, 31);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(10, 26); ctx.lineTo(66, 26); ctx.stroke();
    ctx.fillStyle = '#ffd36b';                       // headlight
    ctx.beginPath(); ctx.arc(70, 25, 1.6, 0, Math.PI * 2); ctx.fill();

    // windshield
    ctx.fillStyle = 'rgba(190, 225, 255, 0.75)';
    ctx.beginPath(); ctx.moveTo(51, 20); ctx.lineTo(57, 10); ctx.lineTo(61, 11); ctx.lineTo(59, 20.5); ctx.closePath(); ctx.fill();

    // seat
    ctx.fillStyle = '#1f2430';
    this._round(ctx, 20, 15.5, 22, 4.5, 2); ctx.fill();

    // rider: legs, torso, arm, head, hat
    ctx.strokeStyle = '#1d4d2f'; ctx.lineWidth = 4.2;
    ctx.beginPath(); ctx.moveTo(30, 16); ctx.lineTo(40, 17); ctx.lineTo(42, 24); ctx.stroke();
    ctx.strokeStyle = '#2f7a4a'; ctx.lineWidth = 5.5;
    ctx.beginPath(); ctx.moveTo(30, 15); ctx.lineTo(35, 4); ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(34, 7); ctx.lineTo(45, 11); ctx.lineTo(53, 13); ctx.stroke();
    ctx.fillStyle = '#f2c9a5';
    ctx.beginPath(); ctx.arc(37, -1, 4.3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#c8102e';
    ctx.beginPath(); ctx.moveTo(32.5, -2.5); ctx.quadraticCurveTo(36, -12, 29, -10); ctx.lineTo(41.5, -2.5); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff';
    this._round(ctx, 32, -3.8, 10.5, 2.6, 1.3); ctx.fill();
    ctx.beginPath(); ctx.arc(28.8, -10, 1.9, 0, Math.PI * 2); ctx.fill();

    // plow blade
    ctx.fillStyle = '#d5dbe3'; ctx.strokeStyle = '#6b7484'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(77, 24); ctx.quadraticCurveTo(83, 30, 81.5, 40); ctx.lineTo(78, 40); ctx.quadraticCurveTo(79, 31, 74.5, 26);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(71, 28); ctx.lineTo(76.5, 27); ctx.stroke();

    ctx.restore();
  }

  _round(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
