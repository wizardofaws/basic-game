(function (root) {
  'use strict';

  const PENTATONIC_HZ = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.muted = false;
    }

    setMuted(muted) {
      this.muted = Boolean(muted);
    }

    unlock() {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    playTone(freq, duration, type, volume, delay) {
      if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime + (delay || 0);
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume || 0.08, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    }

    playCatch(combo) {
      const note = PENTATONIC_HZ[(combo - 1) % PENTATONIC_HZ.length];
      this.playTone(note, 0.22, 'sine', 0.09, 0);
      this.playTone(note * 2, 0.14, 'triangle', 0.03, 0.01);
    }

    playStarCatch() {
      this.playTone(783.99, 0.2, 'sine', 0.09, 0);
      this.playTone(987.77, 0.22, 'sine', 0.09, 0.055);
      this.playTone(1318.5, 0.3, 'triangle', 0.08, 0.11);
    }

    playMiss() {
      this.playTone(210, 0.18, 'triangle', 0.06, 0);
      this.playTone(155, 0.22, 'sine', 0.05, 0.05);
    }

    playIcicleHit() {
      this.playTone(165, 0.16, 'sawtooth', 0.06, 0);
      this.playTone(115, 0.24, 'triangle', 0.08, 0.04);
    }
  }

  root.SnowCatchAudio = new SoundEngine();
}(window));
