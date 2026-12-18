/* ─────────────────────────────────────────────────────────────────────────
 *  schedule.js
 *  Decides what every display shows, so all screens stay in sync:
 *
 *   live    – a message just arrived from Telegram. It stays up for
 *             `holdSeconds` (0 = until the next message), then…
 *   idle    – the screensaver takes over:
 *               clock     the time and date (drawn in each display's own time zone)
 *               rotation  cycles through saved messages every `cycleSeconds`
 *               last      keeps the last message up
 *               blank     clears the board
 *
 *  State is saved to a JSON file so it survives restarts.
 * ─────────────────────────────────────────────────────────────────────────*/
const fs   = require('fs');
const path = require('path');

const IDLE_MODES   = ['clock', 'rotation', 'last', 'blank'];
const MAX_ROTATION = 20;
const LIMITS = {
  holdSeconds:  { min: 0, max: 24 * 3600 },
  cycleSeconds: { min: 5, max: 60 * 60 },
};

class Schedule {
  /**
   * @param {{ file: string, defaultMessage: string, onShow: (frame: object) => void, onConfig: (config: object) => void }} opts
   */
  constructor({ file, defaultMessage, onShow, onConfig }) {
    this.file    = file;
    this.onShow  = onShow;
    this.onConfig = onConfig;

    this.config = {
      holdSeconds:  0,
      cycleSeconds: 30,
      idle:         'last',
      rotation:     [],
    };
    this.lastText = defaultMessage;
    this.mode     = 'live';
    this.frame    = { type: 'message', text: defaultMessage };
    this.rotationIndex = 0;

    this._holdTimer  = null;
    this._cycleTimer = null;
    this._saveTimer  = null;
    this._load();
  }

  // ── What displays should show right now ─────────────────────────────────
  current() { return this.frame; }

  publicConfig() {
    return { ...this.config, mode: this.mode };
  }

  // ── Actions ─────────────────────────────────────────────────────────────

  /** A new message from Telegram. */
  showLive(text) {
    this.lastText = text;
    this.mode = 'live';
    this._stopTimers();
    this._emit({ type: 'message', text });
    if (this.config.holdSeconds > 0) {
      this._holdTimer = setTimeout(() => this.enterIdle(), this.config.holdSeconds * 1000);
    }
    this._save();
    this._broadcastConfig();
  }

  /** Switch to the screensaver now. */
  enterIdle() {
    this.mode = 'idle';
    this._stopTimers();
    switch (this.config.idle) {
      case 'clock':
        this._emit({ type: 'clock' });
        break;
      case 'blank':
        this._emit({ type: 'message', text: ' ' });
        break;
      case 'rotation':
        if (this.config.rotation.length) {
          this.rotationIndex = this.rotationIndex % this.config.rotation.length;
          this._showRotation();
          this._cycleTimer = setInterval(() => {
            this.rotationIndex = (this.rotationIndex + 1) % this.config.rotation.length;
            this._showRotation();
          }, this.config.cycleSeconds * 1000);
        } else {
          this._emit({ type: 'message', text: this.lastText });
        }
        break;
      default: // 'last'
        this._emit({ type: 'message', text: this.lastText });
    }
    this._broadcastConfig();
  }

  /**
   * Change a setting. Returns an error string, or null on success.
   * Used by both Telegram commands and the Settings panel.
   */
  set(key, value) {
    if (key === 'idle') {
      if (!IDLE_MODES.includes(value)) return `Screensaver must be one of: ${IDLE_MODES.join(', ')}.`;
      this.config.idle = value;
      this._save();
      this.enterIdle();          // show the new screensaver straight away
      return null;
    }

    if (key in LIMITS) {
      const n = Math.round(Number(value));
      const { min, max } = LIMITS[key];
      if (!Number.isFinite(n) || n < min || n > max) {
        return `That needs to be between ${formatDuration(min)} and ${formatDuration(max)}.`;
      }
      this.config[key] = n;
      this._save();

      if (key === 'holdSeconds' && this.mode === 'live') {
        clearTimeout(this._holdTimer);
        if (n > 0) this._holdTimer = setTimeout(() => this.enterIdle(), n * 1000);
      }
      if (key === 'cycleSeconds' && this.mode === 'idle' && this.config.idle === 'rotation') {
        this.enterIdle();
      }
      this._broadcastConfig();
      return null;
    }
    return 'Unknown setting.';
  }

  addToRotation(text) {
    if (this.config.rotation.length >= MAX_ROTATION) return `The rotation holds ${MAX_ROTATION} messages. Remove one first.`;
    this.config.rotation.push(text);
    this._save();
    this._refreshRotation();
    return null;
  }

  removeFromRotation(n) {
    const i = n - 1;
    if (!Number.isInteger(n) || i < 0 || i >= this.config.rotation.length) return 'There’s no message with that number. Send /list to see them.';
    const [removed] = this.config.rotation.splice(i, 1);
    this._save();
    this._refreshRotation();
    return { removed };
  }

  clearRotation() {
    this.config.rotation = [];
    this._save();
    this._refreshRotation();
  }

  stop() { this._stopTimers(); this._flushSave(); }

  // ── Private ─────────────────────────────────────────────────────────────

  _refreshRotation() {
    if (this.mode === 'idle' && this.config.idle === 'rotation') this.enterIdle();
    else this._broadcastConfig();
  }

  _showRotation() {
    this._emit({ type: 'message', text: this.config.rotation[this.rotationIndex] });
  }

  _emit(frame) {
    this.frame = frame;
    this.onShow(frame);
  }

  _broadcastConfig() { this.onConfig(this.publicConfig()); }

  _stopTimers() {
    clearTimeout(this._holdTimer);
    clearInterval(this._cycleTimer);
    this._holdTimer = this._cycleTimer = null;
  }

  _load() {
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (saved.config) {
        const c = saved.config;
        if (IDLE_MODES.includes(c.idle)) this.config.idle = c.idle;
        for (const key of Object.keys(LIMITS)) {
          const n = Number(c[key]);
          if (Number.isFinite(n) && n >= LIMITS[key].min && n <= LIMITS[key].max) this.config[key] = n;
        }
        if (Array.isArray(c.rotation)) this.config.rotation = c.rotation.filter(s => typeof s === 'string').slice(0, MAX_ROTATION);
      }
      if (typeof saved.lastText === 'string') {
        this.lastText = saved.lastText;
        this.frame = { type: 'message', text: saved.lastText };
      }
    } catch (_) { /* first run, or no file */ }
  }

  _save() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._flushSave(), 300);
  }

  _flushSave() {
    clearTimeout(this._saveTimer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify({ config: this.config, lastText: this.lastText }, null, 2));
    } catch (err) {
      console.error('[Schedule] could not save state:', err.message);
    }
  }
}

/** "30s", "5m", "1h30m", "1:30" (m:ss), "90" (seconds), "forever"/"0". Returns seconds or null. */
function parseDuration(input) {
  const s = String(input || '').trim().toLowerCase();
  if (!s) return null;
  if (/^(forever|always|never|off|none|until next|0)$/.test(s)) return 0;
  if (/^\d+$/.test(s)) return Number(s);
  const colon = s.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
  if (colon) {
    return colon[3] !== undefined
      ? Number(colon[1]) * 3600 + Number(colon[2]) * 60 + Number(colon[3])
      : Number(colon[1]) * 60 + Number(colon[2]);
  }
  const re = /(\d+(?:\.\d+)?)\s*(hours?|hrs|hr|h|minutes?|mins|min|m|seconds?|secs|sec|s)/g;
  let total = 0, matched = '', m;
  while ((m = re.exec(s))) {
    const unit = m[2][0];
    total += Number(m[1]) * (unit === 'h' ? 3600 : unit === 'm' ? 60 : 1);
    matched += m[0];
  }
  return matched.replace(/\s/g, '') === s.replace(/\s/g, '') ? Math.round(total) : null;
}

function formatDuration(sec, key) {
  if (sec === 0 && key === 'holdSeconds') return 'until the next message';
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return [h && `${h}h`, m && `${m}m`, s && `${s}s`].filter(Boolean).join(' ') || '0s';
}

module.exports = { Schedule, parseDuration, formatDuration, IDLE_MODES };
