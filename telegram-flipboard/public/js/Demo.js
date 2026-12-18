/* ─────────────────────────────────────────────────────────────────────────
 *  Demo.js
 *  Try the board with no server and no Telegram: open index.html?demo
 *
 *  DemoBridge runs the same Schedule and bot replies as the server, right
 *  in the page, and has the same interface as TelegramReceiver.
 *  DemoComposer is a message box that stands in for the Telegram chat.
 * ─────────────────────────────────────────────────────────────────────────*/
class DemoBridge {
  static KEY = 'flipboard.demo.v1';

  constructor(onFrame, onStatusChange) {
    this.onFrame = onFrame;
    const { Schedule } = window.FlipSchedule;

    this.schedule = new Schedule({
      storage: {
        load: () => JSON.parse(localStorage.getItem(DemoBridge.KEY) || 'null'),
        save: (state) => localStorage.setItem(DemoBridge.KEY, JSON.stringify(state)),
      },
      defaultMessage: CONSTANTS.DEFAULT_MESSAGE,
      onShow:   (frame)  => this.onFrame(frame),
      onConfig: (config) => this.onFrame({ type: 'config', config: { ...config, locked: false } }),
    });

    // Behave like a connection opening
    onStatusChange('connecting');
    setTimeout(() => {
      onStatusChange('connected');
      this.onFrame(this.schedule.current());
      this.onFrame({ type: 'config', config: { ...this.schedule.publicConfig(), locked: false } });
    }, 150);
  }

  /** Same as TelegramReceiver.send: settings changes from the panel. */
  send(payload) {
    if (payload?.type !== 'set') return false;
    const err = this.schedule.set(payload.key, payload.value);
    if (err) this.onFrame({ type: 'error', message: err });
    return true;
  }

  /** A message typed into the demo box. Returns the bot's reply (HTML). */
  say(text) {
    return window.FlipSchedule.respond(this.schedule, text, { displays: 1, surface: 'screen' });
  }
}

class DemoComposer {
  /**
   * @param {HTMLElement} footer
   * @param {DemoBridge} bridge
   */
  constructor(footer, bridge) {
    this.bridge = bridge;
    footer.classList.add('is-demo');
    footer.innerHTML = `
      <div class="composer">
        <div class="bot-reply" id="bot-reply" role="status" aria-live="polite" hidden>
          <span class="bot-name">Bot</span>
          <div class="bot-text"></div>
          <button type="button" class="bot-close" aria-label="Dismiss reply">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <form class="composer-row" autocomplete="off">
          <label class="visually-hidden" for="demo-input">Message the board</label>
          <textarea id="demo-input" rows="1" maxlength="400" placeholder="Type a message, or /help"></textarea>
          <button type="submit" class="send" aria-label="Send">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6"/></svg>
          </button>
        </form>
        <div class="chips" aria-label="Try a command">
          ${['/help', 'MERRY CHRISTMAS', '/showfor 15s', '/screensaver clock', '/add HAPPY HOLIDAYS', '/rotate']
            .map(c => `<button type="button" class="chip" data-text="${c}">${c}</button>`).join('')}
        </div>
        <p class="demo-note">Demo mode: this box stands in for your Telegram bot. Nothing leaves this browser.</p>
      </div>`;

    this.form   = footer.querySelector('form');
    this.input  = footer.querySelector('textarea');
    this.replyEl = footer.querySelector('#bot-reply');
    this._timer = null;

    this.form.addEventListener('submit', (e) => { e.preventDefault(); this._send(this.input.value); });
    this.input.addEventListener('keydown', (e) => {
      // Enter sends, Shift+Enter starts a new row (like Telegram on desktop)
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); this._send(this.input.value); }
    });
    this.input.addEventListener('input', () => this._grow());
    footer.querySelectorAll('.chip').forEach(chip =>
      chip.addEventListener('click', () => this._send(chip.dataset.text)));
    footer.querySelector('.bot-close').addEventListener('click', () => this._hideReply());
  }

  _send(raw) {
    const text = raw.trim();
    if (!text) return;
    this._showReply(this.bridge.say(text));
    this.input.value = '';
    this._grow();
  }

  _grow() {
    this.input.style.height = 'auto';
    this.input.style.height = `${Math.min(this.input.scrollHeight, 120)}px`;
  }

  /** Replies are built by Schedule.respond, which escapes every user-typed string. */
  _showReply(html) {
    this.replyEl.querySelector('.bot-text').innerHTML = html;
    this.replyEl.hidden = false;
    clearTimeout(this._timer);
    const long = html.length > 300;
    this._timer = setTimeout(() => this._hideReply(), long ? 20000 : 7000);
  }

  _hideReply() {
    clearTimeout(this._timer);
    this.replyEl.hidden = true;
  }
}
