import { VOICE_PERSONAS } from "./data";
import type { MusicTrackId, VoicePersonaId } from "./types";

/**
 * 100% Procedural Multi-Instrument Web Audio API Music Synthesizer.
 * Zero external audio files — routed through a master GainNode into BOTH:
 * 1. audioCtx.destination (live speaker playback)
 * 2. MediaStreamAudioDestinationNode (for MediaRecorder .webm export with full music!)
 * 3. AnalyserNode (drives the live animated Equalizer HUD)
 */
class FacelessMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private destinationStream: MediaStreamAudioDestinationNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private schedulerTimer: number | null = null;
  private previewStopTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private activeTrack: MusicTrackId | null = null;
  private isPlaying = false;
  private volume = 0.55;
  private muted = false;

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;

      this.destinationStream = this.ctx.createMediaStreamDestination();

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.masterGain.connect(this.destinationStream);

      // Build reusable white-noise buffer for crisp hi-hats & snares
      const len = this.ctx.sampleRate * 0.5;
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.noiseBuffer = buf;
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public getRecordingStream(): MediaStream {
    this.ensureContext();
    return this.destinationStream!.stream;
  }

  public getPlayingTrack(): MusicTrackId | null {
    return this.isPlaying ? this.activeTrack : null;
  }

  public getEqualizerBars(barCount = 12): number[] {
    if (!this.analyser || !this.isPlaying || this.muted) {
      return Array.from({ length: barCount }, () => 0.08);
    }
    const freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(freq);
    const out: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const idx = Math.min(freq.length - 1, Math.floor((i / barCount) * (freq.length * 0.7)));
      out.push(Math.max(0.1, Math.min(1, freq[idx] / 210)));
    }
    return out;
  }

  public start(trackId: MusicTrackId): void {
    this.clearPreviewTimer();
    const ctx = this.ensureContext();
    if (this.isPlaying && this.activeTrack === trackId) return;
    this.stop();
    this.activeTrack = trackId;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = ctx.currentTime + 0.04;
    this.schedulerTimer = window.setInterval(() => this.schedulerTick(), 25);
  }

  public togglePreview(trackId: MusicTrackId, onEnded?: () => void): boolean {
    if (this.isPlaying && this.activeTrack === trackId) {
      this.stop();
      return false;
    }
    this.start(trackId);
    this.previewStopTimer = window.setTimeout(() => {
      this.stop();
      onEnded?.();
    }, 7000);
    return true;
  }

  public stop(): void {
    this.clearPreviewTimer();
    if (this.schedulerTimer !== null) {
      clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    this.isPlaying = false;
    this.activeTrack = null;
  }

  private clearPreviewTimer(): void {
    if (this.previewStopTimer !== null) {
      clearTimeout(this.previewStopTimer);
      this.previewStopTimer = null;
    }
  }

  private bpmFor(trackId: MusicTrackId): number {
    switch (trackId) {
      case "olympus-rise":
        return 100;
      case "midnight-fog":
        return 76;
      case "tokyo-2am":
        return 84;
      case "momentum-hook":
        return 116;
      case "lost-horizon":
        return 88;
    }
  }

  private schedulerTick(): void {
    if (!this.ctx || !this.isPlaying || !this.activeTrack) return;
    const stepDur = 60 / this.bpmFor(this.activeTrack) / 4; // 16th-note resolution
    while (this.nextNoteTime < this.ctx.currentTime + 0.14) {
      this.triggerStep(this.activeTrack, this.currentStep, this.nextNoteTime, stepDur);
      this.nextNoteTime += stepDur;
      this.currentStep = (this.currentStep + 1) % 64;
    }
  }

  private midiToFreq(m: number): number {
    return 440 * Math.pow(2, (m - 69) / 12);
  }

  private playTone(
    freq: number,
    time: number,
    dur: number,
    type: OscillatorType,
    gainLevel: number,
    cutoff = 2400,
    attack = 0.012,
  ) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, time);
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(cutoff, time);

    g.gain.setValueAtTime(0.0001, time);
    g.gain.linearRampToValueAtTime(gainLevel, time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + Math.max(attack + 0.02, dur));

    osc.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  private playKick(time: number, gainLevel = 0.55, startHz = 135, endHz = 42, decay = 0.22) {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + decay * 0.65);
    g.gain.setValueAtTime(gainLevel, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(time);
    osc.stop(time + decay + 0.02);
  }

  private playHat(time: number, gainLevel = 0.12, dur = 0.055, hpFreq = 7200) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(hpFreq, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainLevel, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playSnare(time: number, gainLevel = 0.18) {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(1900, time);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainLevel, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(time);
    src.stop(time + 0.16);
  }

  private triggerStep(track: MusicTrackId, step: number, t: number, d: number) {
    const bar = Math.floor(step / 16); // 0..3
    const beatStep = step % 16;

    if (track === "olympus-rise") {
      // 100 BPM Cinematic Pulse: Dm -> Bb -> C -> A bass ostinato + minor strings + epic kick/hat
      const roots = [38, 34, 36, 33]; // D2, Bb1, C2, A1
      const chords = [
        [62, 65, 69], // Dm
        [58, 62, 65], // Bb
        [60, 64, 67], // C
        [57, 61, 64], // A
      ];
      if (beatStep % 2 === 0) {
        const accent = beatStep % 4 === 0 ? 0.24 : 0.16;
        this.playTone(this.midiToFreq(roots[bar]), t, d * 1.85, "sawtooth", accent, 520, 0.01);
      }
      if (beatStep === 0) {
        chords[bar].forEach((m) => this.playTone(this.midiToFreq(m), t, d * 15.5, "sawtooth", 0.075, 1150, 0.22));
      }
      if (beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14) {
        this.playKick(t, 0.48, 130, 38, 0.24);
      }
      if (beatStep % 2 === 1) {
        this.playHat(t, 0.08, 0.045, 7600);
      }
      return;
    }

    if (track === "midnight-fog") {
      // 76 BPM Dark Thriller: heartbeat double-kick, low C cello drone, eerie minor chimes
      if (beatStep === 0 || beatStep === 3) {
        this.playKick(t, beatStep === 0 ? 0.46 : 0.3, 86, 34, 0.26);
      }
      if (beatStep === 0) {
        const drone = bar % 2 === 0 ? 36 : 35; // C2 -> B1 tension
        this.playTone(this.midiToFreq(drone), t, d * 16, "sawtooth", 0.16, 260, 0.35);
        this.playTone(this.midiToFreq(drone + 12), t, d * 16, "triangle", 0.07, 420, 0.4);
      }
      const chimeMap: Record<number, number> = { 4: 75, 10: 72, 22: 79, 30: 74, 38: 75, 52: 71, 58: 72 };
      if (chimeMap[step]) {
        const f = this.midiToFreq(chimeMap[step]);
        this.playTone(f, t, d * 7.5, "sine", 0.13, 3800, 0.008);
        this.playTone(f * 2.01, t, d * 4.5, "triangle", 0.045, 4200, 0.006);
      }
      return;
    }

    if (track === "tokyo-2am") {
      // 84 BPM Lo-Fi Chill: warm Rhodes 7th chords (Fmaj7 -> Em7 -> Dm7 -> Cmaj7), soft kick/hat
      const chords = [
        [53, 57, 60, 64], // Fmaj7
        [52, 55, 59, 62], // Em7
        [50, 53, 57, 60], // Dm7
        [48, 52, 55, 59], // Cmaj7
      ];
      if (beatStep === 0 || beatStep === 10) {
        const vol = beatStep === 0 ? 0.095 : 0.065;
        chords[bar].forEach((m, idx) =>
          this.playTone(this.midiToFreq(m), t + idx * 0.015, d * 6.5, "triangle", vol, 1250, 0.025),
        );
      }
      if (beatStep === 0 || beatStep === 10) {
        this.playKick(t, 0.36, 105, 44, 0.19);
      }
      if (beatStep === 4 || beatStep === 12) {
        this.playSnare(t, 0.12);
      }
      if (beatStep % 2 === 0) {
        const swing = beatStep % 4 === 2 ? 0.018 : 0;
        this.playHat(t + swing, beatStep % 4 === 0 ? 0.075 : 0.05, 0.04, 5800);
      }
      return;
    }

    if (track === "momentum-hook") {
      // 116 BPM Upbeat Viral: plucked arp (Am -> F -> C -> G), punchy bass, crisp percussion
      const arps = [
        [69, 72, 76, 81], // Am
        [65, 69, 72, 77], // F
        [60, 64, 67, 72], // C
        [67, 71, 74, 79], // G
      ];
      const bassNotes = [45, 41, 48, 43]; // A2, F2, C3, G2
      const arpNote = arps[bar][beatStep % 4];
      this.playTone(this.midiToFreq(arpNote), t, d * 1.35, "triangle", 0.14, 3400, 0.005);
      if (beatStep % 4 === 0 || beatStep === 14) {
        this.playTone(this.midiToFreq(bassNotes[bar]), t, d * 2.2, "sawtooth", 0.21, 680, 0.008);
      }
      if (beatStep % 4 === 0) {
        this.playKick(t, 0.5, 145, 44, 0.18);
      }
      if (beatStep === 4 || beatStep === 12) {
        this.playSnare(t, 0.16);
      }
      if (beatStep % 2 === 1) {
        this.playHat(t, 0.09, 0.038, 8200);
      }
      return;
    }

    if (track === "lost-horizon") {
      // 88 BPM Ambient Harp: shimmering open-fifth pad + cascading pentatonic harp plucks
      const padChords = [
        [48, 55, 62], // C5/9
        [45, 52, 59], // A5/9
        [41, 48, 55], // F5/9
        [43, 50, 57], // G5/9
      ];
      const harpScale = [60, 62, 64, 67, 69, 72, 74, 76, 79]; // C major pentatonic
      if (beatStep === 0) {
        padChords[bar].forEach((m) => this.playTone(this.midiToFreq(m), t, d * 16.5, "sine", 0.085, 1600, 0.45));
      }
      if (beatStep % 2 === 0) {
        const idx = (bar * 3 + Math.floor(beatStep / 2)) % harpScale.length;
        const freq = this.midiToFreq(harpScale[idx]);
        this.playTone(freq, t, d * 4.2, "triangle", 0.12, 3200, 0.006);
        // Subtle echo pluck
        this.playTone(freq, t + d * 1.5, d * 3.0, "sine", 0.045, 2200, 0.008);
      }
    }
  }
}

/**
 * Web Speech API Voiceover Engine.
 * - Unlocks synchronously inside click handlers
 * - Avoids Chrome's cancel-then-speak silent race condition
 * - Uses a Chrome keepalive resume() timer while speaking
 * - Matches natural system voices to each persona's pitch & rate
 */
class FacelessVoiceEngine {
  private volume = 0.9;
  private muted = false;
  private keepAliveTimer: number | null = null;
  private pendingSpeakTimer: number | null = null;
  private speaking = false;

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (m) this.stop();
  }

  public isSpeaking(): boolean {
    return this.speaking || (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.speaking);
  }

  private pickVoice(personaId: VoicePersonaId): SpeechSynthesisVoice | null {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    const english = voices.filter((v) => /^en/i.test(v.lang));
    const pool = english.length ? english : voices;

    const preferPatterns: Record<VoicePersonaId, RegExp[]> = {
      "deep-cinematic": [/guy|christopher|andrew|brian|daniel|george|google uk english male|male/i, /natural|neural|online/i],
      suspense: [/ryan|eric|stephen|daniel|google uk english male|david/i, /natural|neural/i],
      "viral-hook": [/aria|jenny|samantha|google us english|andrew|mark/i, /natural|neural/i],
      documentary: [/libby|sonia|brian|george|google uk english|arthur|daniel/i, /natural|neural/i],
    };

    for (const rx of preferPatterns[personaId]) {
      const hit = pool.find((v) => rx.test(v.name));
      if (hit) return hit;
    }
    return pool.find((v) => /natural|online|google/i.test(v.name)) || pool[0];
  }

  /**
   * Call synchronously inside click handlers to unlock speechSynthesis and speak immediately.
   */
  public speak(text: string, personaId: VoicePersonaId, onEnd?: () => void): void {
    if (this.muted || !text.trim()) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const synth = window.speechSynthesis;

    this.clearTimers();
    const persona = VOICE_PERSONAS.find((p) => p.id === personaId) || VOICE_PERSONAS[0];

    const doSpeak = () => {
      const utter = new SpeechSynthesisUtterance(text.trim());
      const voice = this.pickVoice(personaId);
      if (voice) utter.voice = voice;
      utter.pitch = persona.pitch;
      utter.rate = persona.rate;
      utter.volume = Math.max(0.05, Math.min(1, this.volume));

      utter.onstart = () => {
        this.speaking = true;
        this.startKeepAlive();
      };
      utter.onend = () => {
        this.speaking = false;
        this.clearKeepAlive();
        onEnd?.();
      };
      utter.onerror = () => {
        this.speaking = false;
        this.clearKeepAlive();
        onEnd?.();
      };

      synth.resume();
      synth.speak(utter);
    };

    // Avoid Chrome's cancel()-then-immediate-speak() swallow bug:
    // If nothing is currently speaking, speak synchronously inside the user gesture!
    if (synth.speaking || synth.pending) {
      synth.cancel();
      this.pendingSpeakTimer = window.setTimeout(doSpeak, 45);
    } else {
      doSpeak();
    }
  }

  public stop(): void {
    this.clearTimers();
    this.speaking = false;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  private startKeepAlive(): void {
    this.clearKeepAlive();
    this.keepAliveTimer = window.setInterval(() => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const synth = window.speechSynthesis;
      if (!synth.speaking) {
        this.clearKeepAlive();
        return;
      }
      synth.pause();
      synth.resume();
    }, 9500);
  }

  private clearKeepAlive(): void {
    if (this.keepAliveTimer !== null) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
  }

  private clearTimers(): void {
    this.clearKeepAlive();
    if (this.pendingSpeakTimer !== null) {
      clearTimeout(this.pendingSpeakTimer);
      this.pendingSpeakTimer = null;
    }
  }
}

export const musicEngine = new FacelessMusicEngine();
export const voiceEngine = new FacelessVoiceEngine();
