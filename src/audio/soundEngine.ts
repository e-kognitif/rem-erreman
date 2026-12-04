// Web Audio API Procedural Sound Engine — Serene Nature Soundscape & Smooth Wind Ambient

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  private isPaused: boolean = false;
  private ambientGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private isAmbientRunning: boolean = false;
  private bgmTimer: number | null = null;
  private birdTimer: number | null = null;
  private stepIdx: number = 0;

  private getContext(): AudioContext | null {
    if (this.isMuted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended' && !this.isPaused) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.ctx) {
      if (muted) {
        this.ctx.suspend().catch(() => {});
      } else if (!this.isPaused) {
        this.ctx.resume().catch(() => {});
      }
    }
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public setPaused(paused: boolean) {
    this.isPaused = paused;
    if (!this.ctx) return;
    if (paused) {
      this.ctx.suspend().catch(() => {});
    } else if (!this.isMuted) {
      this.ctx.resume().catch(() => {});
    }
  }

  public startSoundscape() {
    this.startVillageAmbient();
  }

  public setDucked(ducked: boolean) {
    if (!this.ctx || !this.bgmGain) return;
    const now = this.ctx.currentTime;
    const target = ducked ? 0.025 : 0.065;
    this.bgmGain.gain.setTargetAtTime(target, now, 0.25);
  }

  // Serene nature backsound + silky-smooth multi-layered wind ambient
  public startVillageAmbient() {
    if (this.isAmbientRunning || this.isMuted) return;
    const ctx = this.getContext();
    if (!ctx) return;

    try {
      // 1. Generate smooth pink-brown noise buffer (5 seconds loop) for organic wind & leaf rustle
      const bufferSize = ctx.sampleRate * 5;
      const noiseBuffer = ctx.createBuffer(2, bufferSize, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const output = noiseBuffer.getChannelData(ch);
        let b0 = 0;
        let b1 = 0;
        let b2 = 0;
        let b3 = 0;
        let b4 = 0;
        let b5 = 0;
        let b6 = 0;
        for (let i = 0; i < bufferSize; i++) {
          const white = Math.random() * 2 - 1;
          b0 = 0.99886 * b0 + white * 0.0555179;
          b1 = 0.99332 * b1 + white * 0.0750759;
          b2 = 0.96900 * b2 + white * 0.1538520;
          b3 = 0.86650 * b3 + white * 0.3104856;
          b4 = 0.55000 * b4 + white * 0.5329522;
          b5 = -0.7616 * b5 - white * 0.0168980;
          const pink = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.035;
          b6 = white * 0.115926;
          // Cross-fade loop edges smoothly
          const edgeFade =
            i < 2400 ? i / 2400 : i > bufferSize - 2400 ? (bufferSize - i) / 2400 : 1;
          output[i] = pink * edgeFade;
        }
      }

      // Layer A: Deep warm valley breeze (lowpass 240 Hz with slow 0.07 Hz breathing LFO)
      const deepWindSource = ctx.createBufferSource();
      deepWindSource.buffer = noiseBuffer;
      deepWindSource.loop = true;

      const deepWindFilter = ctx.createBiquadFilter();
      deepWindFilter.type = 'lowpass';
      deepWindFilter.frequency.value = 230;
      deepWindFilter.Q.value = 0.45;

      const deepLfo = ctx.createOscillator();
      deepLfo.type = 'sine';
      deepLfo.frequency.value = 0.065; // ~15s gentle swell
      const deepLfoGain = ctx.createGain();
      deepLfoGain.gain.value = 85;
      deepLfo.connect(deepLfoGain);
      deepLfoGain.connect(deepWindFilter.frequency);

      // Layer B: Soft canopy leaf whisper (soft bandpass 420 Hz with slow amplitude swell)
      const leafWindSource = ctx.createBufferSource();
      leafWindSource.buffer = noiseBuffer;
      leafWindSource.loop = true;

      const leafFilter = ctx.createBiquadFilter();
      leafFilter.type = 'lowpass';
      leafFilter.frequency.value = 480;
      leafFilter.Q.value = 0.35;

      const leafGain = ctx.createGain();
      leafGain.gain.value = 0.25;

      const leafSwellLfo = ctx.createOscillator();
      leafSwellLfo.type = 'sine';
      leafSwellLfo.frequency.value = 0.11; // ~9s gentle leaf breeze
      const leafSwellDepth = ctx.createGain();
      leafSwellDepth.gain.value = 0.14;
      leafSwellLfo.connect(leafSwellDepth);
      leafSwellDepth.connect(leafGain.gain);

      this.ambientGain = ctx.createGain();
      this.ambientGain.gain.setValueAtTime(0.001, ctx.currentTime);
      this.ambientGain.gain.exponentialRampToValueAtTime(0.032, ctx.currentTime + 2.5);

      deepWindSource.connect(deepWindFilter);
      deepWindFilter.connect(this.ambientGain);

      leafWindSource.connect(leafFilter);
      leafFilter.connect(leafGain);
      leafGain.connect(this.ambientGain);

      this.ambientGain.connect(ctx.destination);

      deepWindSource.start();
      leafWindSource.start();
      deepLfo.start();
      leafSwellLfo.start();

      this.isAmbientRunning = true;
      this.startSereneNatureBgm();
    } catch {
      // Ignore audio autoplay blocked
    }
  }

  private triggerNatureBirdChirp(ctx: AudioContext, dest: AudioNode) {
    if (this.isMuted || this.isPaused || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    const calls = 1 + Math.floor(Math.random() * 3);
    const baseFreq = 1650 + Math.random() * 750;

    for (let i = 0; i < calls; i++) {
      const t0 = now + i * (0.16 + Math.random() * 0.08);
      const dur = 0.09 + Math.random() * 0.06;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';

      const fStart = baseFreq * (0.96 + Math.random() * 0.1);
      const fPeak = fStart * (1.14 + Math.random() * 0.12);
      const fEnd = fStart * (0.92 + Math.random() * 0.08);

      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.45);
      osc.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);

      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(0.022, t0 + dur * 0.25);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
  }

  // Serene Nusantara Pentatonic Nature Soundscape (Suling bamboo pad + gentle angklung/kalimba droplets + birdsong)
  private startSereneNatureBgm() {
    if (this.bgmTimer !== null) return;
    const ctx = this.getContext();
    if (!ctx) return;

    this.bgmGain = ctx.createGain();
    this.bgmGain.gain.value = 0.065;
    this.bgmGain.connect(ctx.destination);

    // Pelog / Sunda-Madura serene pentatonic frequencies (D4, E4, F#4, A4, B4, D5, E5, F#5)
    const sereneNotes = [
      293.66, // D4
      329.63, // E4
      369.99, // F#4
      440.00, // A4
      493.88, // B4
      587.33, // D5
      659.25, // E5
      440.00, // A4
      369.99, // F#4
      329.63, // E4
      293.66, // D4
      246.94, // B3
    ];

    const warmPadRoots = [146.83, 164.81, 185.00, 146.83]; // D3, E3, F#3, D3

    const playSereneCycle = () => {
      if (this.isMuted || this.isPaused || !this.ctx || !this.bgmGain) return;
      if (this.ctx.state !== 'running') return;

      const now = this.ctx.currentTime;
      const step = this.stepIdx % sereneNotes.length;
      const noteFreq = sereneNotes[step];

      // 1. Soft bamboo chime / kalimba water droplet every cycle (~1.8s)
      if (Math.random() < 0.82) {
        const osc = this.ctx.createOscillator();
        const overtone = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sine';
        osc.frequency.setValueAtTime(noteFreq, now);

        overtone.type = 'triangle';
        overtone.frequency.setValueAtTime(noteFreq * 2, now);

        const overtoneGain = this.ctx.createGain();
        overtoneGain.gain.setValueAtTime(0.08, now);
        overtoneGain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1100, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.18, now + 0.08);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.4);

        osc.connect(filter);
        overtone.connect(overtoneGain);
        overtoneGain.connect(filter);
        filter.connect(gain);
        gain.connect(this.bgmGain);

        osc.start(now);
        overtone.start(now);
        osc.stop(now + 2.5);
        overtone.stop(now + 0.5);
      }

      // 2. Breath-like bamboo suling / warm nature drone pad every 3 steps (~5.4s)
      if (step % 3 === 0) {
        const padRoot = warmPadRoots[Math.floor(step / 3) % warmPadRoots.length];
        const padIntervals = [1, 1.5]; // Root + fifth
        padIntervals.forEach((mult) => {
          if (!this.ctx || !this.bgmGain) return;
          const padOsc = this.ctx.createOscillator();
          const padFilter = this.ctx.createBiquadFilter();
          const padGain = this.ctx.createGain();

          padOsc.type = 'sine';
          padOsc.frequency.setValueAtTime(padRoot * mult, now);

          padFilter.type = 'lowpass';
          padFilter.frequency.setValueAtTime(480, now);

          padGain.gain.setValueAtTime(0.0001, now);
          padGain.gain.linearRampToValueAtTime(0.11, now + 1.8);
          padGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.6);

          padOsc.connect(padFilter);
          padFilter.connect(padGain);
          padGain.connect(this.bgmGain);

          padOsc.start(now);
          padOsc.stop(now + 5.7);
        });
      }

      this.stepIdx++;
    };

    // Slow, meditative 1800ms step interval
    this.bgmTimer = window.setInterval(playSereneCycle, 1800);

    // Gentle morning/village birdsong every 4.5s
    this.birdTimer = window.setInterval(() => {
      if (!this.ctx || !this.bgmGain || this.isMuted || this.isPaused) return;
      if (Math.random() < 0.65) {
        this.triggerNatureBirdChirp(this.ctx, this.bgmGain);
      }
    }, 4500);
  }

  public playUiClick() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(680, now + 0.055);

    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playDoorToggle(open: boolean) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(open ? 180 : 260, now);
    osc.frequency.exponentialRampToValueAtTime(open ? 290 : 140, now + 0.16);

    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playHideRustle() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bufferSize = ctx.sampleRate * 0.22;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.sin((i / bufferSize) * Math.PI);
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(680, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
  }

  public playSprintBoost() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(310, now);
    osc.frequency.exponentialRampToValueAtTime(590, now + 0.16);

    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playCaughtAlert() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [392.0, 349.23];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.11;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.21);
    });
  }

  public playFoundFanfare() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [440, 554.37, 659.25];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.1, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playPause(paused = true) {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(paused ? 480 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(paused ? 320 : 520, now + 0.12);
    gain.gain.setValueAtTime(0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  public playCorrect() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    });
  }

  public playWrong() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [293.66, 246.94];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.13;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }

  public playVictory() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chord = [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.11, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.65);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.68);
    });
  }

  public playFruitThrow() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.12);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playFruitHit() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.16);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  public playPalSuccess() {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [587.33, 739.99, 880, 1174.66];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.08;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.13, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.45);
    });
  }
}

export const soundEngine = new SoundEngine();
