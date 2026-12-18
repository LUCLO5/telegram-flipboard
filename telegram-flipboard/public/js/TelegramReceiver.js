/* ─────────────────────────────────────────────────────────────────────────
 *  TelegramReceiver.js
 *  WebSocket client for the Telegram → board bridge.
 *  Reconnects with back-off, and immediately when the tab becomes visible
 *  again or the network comes back (TVs and phones sleep a lot).
 * ─────────────────────────────────────────────────────────────────────────*/
class TelegramReceiver {
  /**
   * @param {(text: string) => void} onMessage
   * @param {(status: 'connecting'|'connected'|'disconnected') => void} onStatusChange
   */
  constructor(onMessage, onStatusChange) {
    this.onMessage      = onMessage;
    this.onStatusChange = onStatusChange;
    this._ws       = null;
    this._delay    = 1000;
    this._maxDelay = 30000;
    this._timer    = null;
    this._dead     = false;

    const wake = () => {
      if (document.visibilityState === 'visible' && !this._isOpen()) {
        this._delay = 1000;
        this._connect();
      }
    };
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', wake);

    this._connect();
  }

  destroy() {
    this._dead = true;
    clearTimeout(this._timer);
    this._ws?.close();
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _isOpen() {
    return this._ws && (this._ws.readyState === WebSocket.OPEN || this._ws.readyState === WebSocket.CONNECTING);
  }

  _connect() {
    if (this._dead || this._isOpen()) return;
    clearTimeout(this._timer);

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    this.onStatusChange('connecting');

    let ws;
    try { ws = new WebSocket(`${proto}//${location.host}`); }
    catch (_) { return this._scheduleReconnect(); }
    this._ws = ws;

    ws.addEventListener('open', () => {
      this._delay = 1000;
      this.onStatusChange('connected');
    });

    ws.addEventListener('message', ({ data }) => {
      try {
        const msg = JSON.parse(data);
        if (msg.type === 'message' && typeof msg.text === 'string') this.onMessage(msg.text);
      } catch (e) {
        console.warn('[TelegramReceiver] bad message:', e);
      }
    });

    ws.addEventListener('close', () => {
      if (this._ws !== ws) return;   // superseded by a newer socket
      this.onStatusChange('disconnected');
      this._scheduleReconnect();
    });
  }

  _scheduleReconnect() {
    if (this._dead) return;
    clearTimeout(this._timer);
    const jitter = this._delay * (0.8 + Math.random() * 0.4);
    this._timer = setTimeout(() => this._connect(), jitter);
    this._delay = Math.min(this._delay * 1.6, this._maxDelay);
  }
}
