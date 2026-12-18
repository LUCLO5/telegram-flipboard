/* ─────────────────────────────────────────────────────────────────────────
 *  SoundEngine.js
 *  Synthesised split-flap rattle (Web Audio, no audio files).
 *  Browsers only allow audio after a user gesture, so the context is created
 *  (and resumed, for iOS Safari) on the first click, tap or key press.
 * ─────────────────────────────────────────────────────────────────────────*/
class SoundEngine {
  constructor({ enabled = true, volume = 0.6 } = {}) {
    this.ctx     = null;
    this.master  = null;
    this.noise   = null;
    this.enabled = enabled;
    this.volume  = volume;
    this._initOnInteraction();
  }

  get isMuted() { return !this.enabled; }

  setEnabled(on) { this.enabled = on; }

  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  /** A short single click, used as feedback in Settings. */
  click() { this.rattle(60, 1); }

  /**
   * A rattle of clicks spread over `durationMs`, denser when more tiles flip.
   */
  rattle(durationMs, tileCount = 40) {
    if (!this.enabled || !this.ctx) return;
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    try {
      const t0     = this.ctx.currentTime + 0.01;
      const dur    = Math.min(durationMs, 2500) / 1000;
      const clicks = Math.max(1, Math.min(70, Math.round(dur * 55 * Math.min(1, tileCount / 30))));
      for (let i = 0; i < clicks; i++) {
        const t = t0 + (dur * i) / clicks + Math.random() * 0.012;
        this._clack(t, 0.5 + Math.random() * 0.5);
      }
    } catch (_) { /* audio can fail silently */ }
  }

  // ── Private ──────────────────────────────────────────────────────────────

  _initOnInteraction() {
    const init = () => {
      if (!this.ctx) {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        this.ctx = new Ctx();
        this.master = this.ctx.createGain();
        this.master.gain.value = this.volume;
        this.master.connect(this.ctx.destination);

        const len = Math.floor(this.ctx.sampleRate * 0.05);
        this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noise.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      }
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    };
    ['pointerdown', 'keydown', 'touchend'].forEach(ev =>
      document.addEventListener(ev, init, { passive: true }));
  }

  _clack(t, strength) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.5;

    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1800 + Math.random() * 1400;
    band.Q.value = 1.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.35 * strength, t + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

    src.connect(band).connect(gain).connect(this.master);
    src.start(t);
    src.stop(t + 0.05);
  }
}
