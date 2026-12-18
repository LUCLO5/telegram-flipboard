/* ─────────────────────────────────────────────────────────────────────────
 *  Schedule.js — shared by the server (Node) and the browser demo.
 *
 *  Decides what every display shows, so all screens stay in sync:
 *   live    – a message just arrived. It stays up for `holdSeconds`
 *             (0 = until the next message), then…
 *   idle    – the screensaver takes over:
 *               clock     the time and date (drawn in each display's time zone)
 *               rotation  cycles through saved messages every `cycleSeconds`
 *               last      keeps the last message up
 *               blank     clears the board
 *
 *  Also holds the bot's command handling, so the browser demo answers
 *  exactly like the Telegram bot does.
 * ─────────────────────────────────────────────────────────────────────────*/
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FlipSchedule = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const IDLE_MODES   = ['clock', 'rotation', 'last', 'blank'];
  const MAX_ROTATION = 20;
  const MAX_LENGTH   = 400;   // longer messages can't fit on the board anyway
  const LIMITS = {
    holdSeconds:  { min: 0, max: 24 * 3600 },
    cycleSeconds: { min: 5, max: 60 * 60 },
  };

  class Schedule {
    /**
     * @param {{
     *   storage: { load: () => object|null, save: (state: object) => void },
     *   defaultMessage: string,
     *   onShow: (frame: object) => void,
     *   onConfig: (config: object) => void,
     * }} opts
     */
    constructor({ storage, defaultMessage, onShow, onConfig }) {
      this.storage  = storage;
      this.onShow   = onShow;
      this.onConfig = onConfig;

      this.config = { holdSeconds: 0, cycleSeconds: 30, idle: 'last', rotation: [] };
      this.lastText = defaultMessage;
      this.mode     = 'live';
      this.frame    = { type: 'message', text: defaultMessage };
      this.rotationIndex = 0;

      this._holdTimer  = null;
      this._cycleTimer = null;
      this._saveTimer  = null;
      this._load();
    }

    current() { return this.frame; }

    publicConfig() { return { ...this.config, mode: this.mode }; }

    /** A new message. */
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
            this.rotationIndex %= this.config.rotation.length;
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

    /** Change a setting. Returns an error string, or null on success. */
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

    // ── Private ───────────────────────────────────────────────────────────

    _refreshRotation() {
      if (this.mode === 'idle' && this.config.idle === 'rotation') this.enterIdle();
      else this._broadcastConfig();
    }

    _showRotation() { this._emit({ type: 'message', text: this.config.rotation[this.rotationIndex] }); }

    _emit(frame) { this.frame = frame; this.onShow(frame); }

    _broadcastConfig() { this.onConfig(this.publicConfig()); }

    _stopTimers() {
      clearTimeout(this._holdTimer);
      clearInterval(this._cycleTimer);
      this._holdTimer = this._cycleTimer = null;
    }

    _load() {
      let saved = null;
      try { saved = this.storage.load(); } catch (_) {}
      if (!saved) return;
      const c = saved.config || {};
      if (IDLE_MODES.includes(c.idle)) this.config.idle = c.idle;
      for (const key of Object.keys(LIMITS)) {
        const n = Number(c[key]);
        if (Number.isFinite(n) && n >= LIMITS[key].min && n <= LIMITS[key].max) this.config[key] = n;
      }
      if (Array.isArray(c.rotation)) this.config.rotation = c.rotation.filter(s => typeof s === 'string').slice(0, MAX_ROTATION);
      if (typeof saved.lastText === 'string') {
        this.lastText = saved.lastText;
        this.frame = { type: 'message', text: saved.lastText };
      }
    }

    _save() {
      clearTimeout(this._saveTimer);
      this._saveTimer = setTimeout(() => this._flushSave(), 300);
    }

    _flushSave() {
      clearTimeout(this._saveTimer);
      try { this.storage.save({ config: this.config, lastText: this.lastText }); }
      catch (err) { console.error('[Schedule] could not save state:', err.message); }
    }
  }

  // ── Durations ─────────────────────────────────────────────────────────────

  /** "30s", "5m", "1h30m", "10 min", "1:30" (m:ss), "90" (seconds), "forever". Returns seconds or null. */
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

  // ── Bot replies (Telegram HTML) ───────────────────────────────────────────

  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const SCREENSAVER_NAMES = {
    clock:    'the clock',
    rotation: 'your rotation',
    last:     'the last message',
    blank:    'a blank board',
  };

  const HELP = [
    '📺 <b>FlipBoard</b>',
    '',
    'Send any text and it appears on the board. New lines start new rows (4 rows max).',
    '',
    '<b>Board</b>',
    '/status – what the board shows now',
    '/clear – blank the board',
    '',
    '<b>Screen time</b>',
    '/showfor 10m – how long a new message stays up (or <code>forever</code>)',
    '/screensaver clock – what shows afterwards: <code>clock</code>, <code>rotation</code>, <code>last</code> or <code>blank</code>',
    '/settings – current screen time settings',
    '',
    '<b>Rotation</b>',
    '/add TEXT – add a message to the rotation',
    '/list – see the rotation',
    '/remove 2 – remove message 2',
    '/every 30s – time between rotation messages',
    '/rotate – start the rotation now',
    '/clearlist – empty the rotation',
  ].join('\n');

  const COMMAND_MENU = [
    { command: 'help',        description: 'All commands' },
    { command: 'status',      description: 'What the board shows now' },
    { command: 'showfor',     description: 'How long a new message stays up' },
    { command: 'screensaver', description: 'What shows afterwards' },
    { command: 'add',         description: 'Add a message to the rotation' },
    { command: 'list',        description: 'See the rotation' },
    { command: 'remove',      description: 'Remove a rotation message' },
    { command: 'every',       description: 'Time between rotation messages' },
    { command: 'rotate',      description: 'Start the rotation now' },
    { command: 'settings',    description: 'Screen time settings' },
    { command: 'clear',       description: 'Blank the board' },
  ];

  function settingsSummary(c) {
    return [
      `⏱ New messages stay up: <b>${formatDuration(c.holdSeconds, 'holdSeconds')}</b>`,
      `🌙 Then the board shows: <b>${SCREENSAVER_NAMES[c.idle]}</b>`,
      `🔁 Rotation: <b>${c.rotation.length}</b> message${c.rotation.length === 1 ? '' : 's'}, every <b>${formatDuration(c.cycleSeconds)}</b>`,
    ].join('\n');
  }

  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /**
   * Handle one incoming chat message (text or /command).
   * @returns {string} the reply, as Telegram-flavoured HTML
   */
  function respond(schedule, text, { displays = 0, surface = 'screen' } = {}) {
    const cmd = text.match(/^\/([a-z]+)(?:@\w+)?(?:\s+([\s\S]*))?$/i);
    if (!cmd) {
      const display = text.toUpperCase().slice(0, MAX_LENGTH);
      schedule.showLive(display);
      const hold = schedule.config.holdSeconds;
      return `✅ On ${plural(displays, surface)}` + (hold ? ` for ${formatDuration(hold)}` : '') + `:\n<i>${esc(display)}</i>`;
    }
    return runCommand(schedule, cmd[1].toLowerCase(), (cmd[2] || '').trim(), { displays });
  }

  function runCommand(schedule, name, arg, { displays }) {
    const c = schedule.config;
    switch (name) {
      case 'start':
        return '👋 FlipBoard is connected. Send any text to display it, or /help for more.';

      case 'help':
        return HELP;

      case 'status': {
        const f = schedule.current();
        const showing = f.type === 'clock' ? '(the clock)' : (f.text.trim() || '(blank)');
        return `📺 <b>On the board:</b>\n<pre>${esc(showing)}</pre>\n👥 Displays connected: <b>${displays}</b>\n\n${settingsSummary(c)}`;
      }

      case 'clear':
        schedule.showLive(' ');
        return '🧹 Board cleared.';

      case 'settings':
        return settingsSummary(c);

      case 'showfor': {
        if (!arg) return `New messages stay up ${formatDuration(c.holdSeconds, 'holdSeconds')}.\nChange it with e.g. <code>/showfor 10m</code>, <code>/showfor 1h</code> or <code>/showfor forever</code>.`;
        const sec = parseDuration(arg);
        if (sec === null) return 'I couldn’t read that time. Try <code>30s</code>, <code>10m</code>, <code>1h30m</code> or <code>forever</code>.';
        const err = schedule.set('holdSeconds', sec);
        if (err) return err;
        return sec
          ? `⏱ New messages now stay up for ${formatDuration(sec)}, then the board shows ${SCREENSAVER_NAMES[c.idle]}.`
          : '⏱ New messages now stay up until the next one arrives.';
      }

      case 'screensaver': {
        const mode = arg.toLowerCase().replace(/^the\s+/, '');
        if (!mode) return `After a message’s time is up, the board shows ${SCREENSAVER_NAMES[c.idle]}.\nChange it with <code>/screensaver clock</code>, <code>rotation</code>, <code>last</code> or <code>blank</code>.`;
        const err = schedule.set('idle', mode);
        if (err) return err;
        const note = mode === 'rotation' && !c.rotation.length ? '\nYour rotation is empty, so the last message stays up. Add some with /add.' : '';
        return `🌙 Showing ${SCREENSAVER_NAMES[mode]} now, and after each message’s time is up.${note}`;
      }

      case 'add': {
        if (!arg) return 'Add the text after the command, e.g. <code>/add GOOD MORNING</code>.';
        const text = arg.toUpperCase().slice(0, MAX_LENGTH);
        const err = schedule.addToRotation(text);
        if (err) return err;
        const tip = c.idle !== 'rotation' ? '\nSend /rotate to start it, or <code>/screensaver rotation</code> to show it whenever the board is idle.' : '';
        return `➕ Added as #${c.rotation.length}:\n<i>${esc(text)}</i>${tip}`;
      }

      case 'list': {
        if (!c.rotation.length) return 'The rotation is empty. Add messages with <code>/add TEXT</code>.';
        const lines = c.rotation.map((t, i) => `${i + 1}. ${esc(t.replace(/\n/g, ' / '))}`);
        return `🔁 <b>Rotation</b>, every ${formatDuration(c.cycleSeconds)}\n\n${lines.join('\n')}`;
      }

      case 'remove': {
        const result = schedule.removeFromRotation(parseInt(arg, 10));
        if (typeof result === 'string') return result;
        return `➖ Removed: <i>${esc(result.removed)}</i>`;
      }

      case 'clearlist':
        schedule.clearRotation();
        return '🗑 Rotation emptied.';

      case 'every': {
        if (!arg) return `Rotation messages change every ${formatDuration(c.cycleSeconds)}. Change it with e.g. <code>/every 45s</code>.`;
        const sec = parseDuration(arg);
        if (!sec) return 'I couldn’t read that time. Try <code>15s</code>, <code>1m</code> or <code>5m</code>.';
        const err = schedule.set('cycleSeconds', sec);
        if (err) return err;
        return `🔁 Rotation messages now change every ${formatDuration(sec)}.`;
      }

      case 'rotate': {
        if (!c.rotation.length) return 'The rotation is empty. Add messages with <code>/add TEXT</code> first.';
        schedule.set('idle', 'rotation');
        return `🔁 Rotating ${plural(c.rotation.length, 'message')} every ${formatDuration(c.cycleSeconds)}. It’s also the screensaver now.`;
      }

      default:
        return 'Unknown command. Send /help to see what works.';
    }
  }

  return { Schedule, parseDuration, formatDuration, respond, esc, COMMAND_MENU, IDLE_MODES };
});
