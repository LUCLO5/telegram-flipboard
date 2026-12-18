/* ─────────────────────────────────────────────────────────────────────────
 *  main.js — entry point. Creates the modules and wires them together.
 * ─────────────────────────────────────────────────────────────────────────*/
document.addEventListener('DOMContentLoaded', () => {
  const root     = document.documentElement;
  const wrapEl   = document.getElementById('board-wrap');
  const statusEl = document.getElementById('status');
  const liveText = document.getElementById('board-text');

  const settings = new Settings();
  const sound    = new SoundEngine({ enabled: settings.get('sound'), volume: settings.get('volume') });
  window.soundEngine = sound;

  let snow = null;
  const board = new Board(document.getElementById('board'), wrapEl, {
    settings,
    sound,
    onFlipStart: (i) => snow?.shed(i),
    onResize:    () => snow?.enabled && snow.relayout(),
  });
  snow = new SnowLayer(document.getElementById('snow'), board);

  // ── Apply settings ──────────────────────────────────────────────────────
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  function applySnow() {
    const mode = settings.get('snow');
    const on = !reducedMotion.matches &&
      (mode === 'always' || (mode === 'theme' && settings.get('theme') === 'christmas'));
    // wait a frame so tile sizes reflect the new theme before measuring
    requestAnimationFrame(() => snow.setEnabled(on));
  }

  function applyTheme() {
    root.dataset.boardTheme = settings.get('theme');
    const bg = getComputedStyle(root).getPropertyValue('--meta-color').trim();
    if (bg) document.querySelector('meta[name="theme-color"]').setAttribute('content', bg);
  }

  function apply(key) {
    switch (key) {
      case 'theme':    applyTheme(); applySnow(); break;
      case 'snow':     applySnow(); break;
      case 'sound':    sound.setEnabled(settings.get('sound')); break;
      case 'volume':   sound.setVolume(settings.get('volume')); break;
      case 'autoHide': idle.reset(); break;
    }
  }

  // ── Auto-hide header/footer when the pointer is idle ────────────────────
  const idle = {
    timer: null,
    reset() {
      clearTimeout(this.timer);
      document.body.classList.remove('idle');
      if (settings.get('autoHide') && !panel?.isOpen) {
        this.timer = setTimeout(() => document.body.classList.add('idle'), 3500);
      }
    },
  };
  ['pointermove', 'pointerdown', 'keydown', 'focusin'].forEach(ev =>
    document.addEventListener(ev, () => idle.reset(), { passive: true }));

  const toggleFullscreen = () => KeyboardController.toggleFullscreen();
  let receiver = null;
  const panel = new SettingsPanel(settings, {
    sound,
    onFullscreen: toggleFullscreen,
    sendSchedule: (key, value) => receiver?.send({ type: 'set', key, value }) ?? false,
  });

  settings.onChange(apply);
  reducedMotion.addEventListener?.('change', applySnow);
  applyTheme();
  applySnow();
  idle.reset();

  // Full screen button: hide on browsers without the API (iPhone Safari)
  const fsSupported = Boolean(root.requestFullscreen || root.webkitRequestFullscreen);
  document.getElementById('btn-fullscreen').hidden = !fsSupported;
  document.getElementById('btn-fs-settings').closest('.row').hidden = !fsSupported;
  document.getElementById('btn-fullscreen').addEventListener('click', toggleFullscreen);

  new KeyboardController({
    onFullscreen: toggleFullscreen,
    onMute:       () => settings.set('sound', !settings.get('sound')),
    onSettings:   () => panel.toggle(),
  });

  // ── Board content ───────────────────────────────────────────────────────
  function show(text, animate) {
    board.showMessage(text, animate);
    liveText.textContent = Board.sanitize(text).replace(/\n/g, ' ').trim() || 'Board is blank';
  }
  show(CONSTANTS.DEFAULT_MESSAGE, false);

  // Handy from the browser console: flipboard.show('HELLO')
  window.flipboard = { show: (t) => show(t, true), settings, board, snow };

  // ── Clock screensaver (drawn in this display's own time zone) ───────────
  const clock = {
    timer: null,
    last: '',
    text() {
      const d = new Date();
      const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      const date = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
      return `${time}\n${date}`;
    },
    start() {
      this.stop();
      const tick = () => {
        const t = this.text();
        if (t !== this.last) { this.last = t; show(t, true); }
      };
      tick();
      this.timer = setInterval(tick, 1000);
    },
    stop() { clearInterval(this.timer); this.timer = null; this.last = ''; },
  };

  // ── Connection ──────────────────────────────────────────────────────────
  // Only speak up when something's wrong: a quiet badge after a few seconds offline.
  let offlineTimer = null;
  let current = '';
  let firstFrame = true;

  // Demo mode (?demo, or data-demo="1" on <html>): no server or Telegram needed
  const demo = new URLSearchParams(location.search).has('demo') || root.dataset.demo === '1';
  const Receiver = demo ? DemoBridge : TelegramReceiver;

  receiver = new Receiver(
    (frame) => {
      switch (frame.type) {
        case 'message':
          clock.stop();
          current = frame.text;
          // The first frame is just the board catching up; skip the noise if nothing changed
          show(frame.text, !firstFrame || frame.text !== CONSTANTS.DEFAULT_MESSAGE);
          firstFrame = false;
          panel.setRemote(panel.remote, current);
          break;
        case 'clock':
          current = '';
          firstFrame = false;
          clock.start();
          break;
        case 'config':
          panel.setRemote(frame.config, current);
          break;
        case 'error':
          console.warn('[FlipBoard]', frame.message);
          panel.setRemote(panel.remote, current);
          break;
      }
    },
    (status) => {
      if (status === 'connected') {
        clearTimeout(offlineTimer);
        offlineTimer = null;
        statusEl.hidden = true;
      } else if (!offlineTimer && statusEl.hidden) {
        // one timer across reconnect attempts, so the badge does appear
        offlineTimer = setTimeout(() => { statusEl.hidden = false; offlineTimer = null; }, 4000);
      }
      if (status !== 'connected') panel.setRemote(null);
    }
  );

  if (demo) new DemoComposer(document.getElementById('footer'), receiver);
});
