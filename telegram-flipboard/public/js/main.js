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
    root.dataset.theme = settings.get('theme');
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
  const panel = new SettingsPanel(settings, { sound, onFullscreen: toggleFullscreen });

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

  const STATUS = {
    connecting:   'Connecting…',
    connected:    'Live',
    disconnected: 'Offline, retrying',
  };

  let firstMessage = true;
  new TelegramReceiver(
    (text) => {
      // The first message is just the board catching up; skip the noise
      show(text, !firstMessage || text !== CONSTANTS.DEFAULT_MESSAGE);
      firstMessage = false;
    },
    (status) => {
      statusEl.className = `status ${status}`;
      statusEl.querySelector('.status-text').textContent = STATUS[status];
    }
  );
});
