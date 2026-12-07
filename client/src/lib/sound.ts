class SoundEngine {
  private ctx: AudioContext | null = null;
  enabled = true;
  sfxVolume = 0.7;

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTone(freq: number, duration: number, type: OscillatorType = 'triangle', gainScale = 0.2) {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(this.sfxVolume * gainScale, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  playBatHit() {
    this.playTone(220, 0.08, 'triangle', 0.25);
  }

  playBoundary() {
    this.playTone(523.25, 0.14, 'sine', 0.25);
    setTimeout(() => this.playTone(659.25, 0.18, 'sine', 0.25), 90);
  }

  playSix() {
    this.playTone(523.25, 0.12, 'sine', 0.28);
    setTimeout(() => this.playTone(659.25, 0.12, 'sine', 0.28), 80);
    setTimeout(() => this.playTone(783.99, 0.25, 'sine', 0.3), 160);
  }

  playWicket() {
    this.playTone(280, 0.14, 'sawtooth', 0.2);
    setTimeout(() => this.playTone(150, 0.28, 'sawtooth', 0.24), 110);
  }

  playVictory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      setTimeout(() => this.playTone(f, 0.24, 'triangle', 0.28), idx * 120);
    });
  }
}

export const soundEngine = new SoundEngine();
