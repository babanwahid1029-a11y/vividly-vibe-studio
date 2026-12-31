import { apiUrl } from "../lib/autopilot";
import { VOICE_PERSONAS } from "./data";
import type { MusicTrackId, VoicePersonaId } from "./types";

/**
 * Unified Web Audio Studio Mixer:
 * - Synthesizes 5 100% No-Copyright procedural music tracks + scene transition swoosh SFX
 * - Provides guaranteed audible HTMLAudioElement playback for Neural AI & My Own Voice previews/playback
 *   AND Web Audio AudioBuffer mixing into MediaStreamAudioDestinationNode for .webm exports!
 */
class FacelessMusicEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private destinationStream: MediaStreamAudioDestinationNode | null = null;
  private analyser: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  private schedulerTimer: number | null = null;
  private previewStopTimer: number | null = null;
  private nextNoteTime = 0;
  private currentStep = 0;
  private activeTrack: MusicTrackId | null = null;
  private isPlaying = false;
  private volume = 0.45;
  private muted = false;
  private voiceVolume = 1.0;
  private voiceMuted = false;

  public ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 1.0;

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.muted ? 0 : this.volume;

      this.musicDuckGain = this.ctx.createGain();
      this.musicDuckGain.gain.value = 1.0;

      this.voiceGain = this.ctx.createGain();
      this.voiceGain.gain.value = this.voiceMuted ? 0 : this.voiceVolume;

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.42;

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 64;
      this.analyser.smoothingTimeConstant = 0.78;

      this.destinationStream = this.ctx.createMediaStreamDestination();

      this.musicGain.connect(this.musicDuckGain);
      this.musicDuckGain.connect(this.masterGain);
      this.voiceGain.connect(this.masterGain);
      this.sfxGain.connect(this.masterGain);

      this.masterGain.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.masterGain.connect(this.destinationStream);

      const len = this.ctx.sampleRate * 0.6;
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

  public getVoiceOutputNode(): GainNode {
    this.ensureContext();
    return this.voiceGain!;
  }

  public setDucking(active: boolean): void {
    if (!this.musicDuckGain || !this.ctx) return;
    this.musicDuckGain.gain.setTargetAtTime(active ? 0.42 : 1.0, this.ctx.currentTime, 0.08);
  }

  public setVoiceVolume(v: number): void {
    this.voiceVolume = Math.max(0, Math.min(1.4, v));
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceMuted ? 0 : this.voiceVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setVoiceMuted(m: boolean): void {
    this.voiceMuted = m;
    if (this.voiceGain && this.ctx) {
      this.voiceGain.gain.setTargetAtTime(this.voiceMuted ? 0 : this.voiceVolume, this.ctx.currentTime, 0.03);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.03);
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
    if (!this.analyser) {
      return Array.from({ length: barCount }, () => 0.08);
    }
    const freq = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(freq);
    const out: number[] = [];
    for (let i = 0; i < barCount; i++) {
      const idx = Math.min(freq.length - 1, Math.floor((i / barCount) * (freq.length * 0.72)));
      out.push(Math.max(0.08, Math.min(1, freq[idx] / 205)));
    }
    return out;
  }

  public playTransitionSfx(): void {
    const ctx = this.ensureContext();
    if (!this.sfxGain || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(360, now);
    bp.frequency.exponentialRampToValueAtTime(1600, now + 0.14);
    bp.frequency.exponentialRampToValueAtTime(280, now + 0.3);
    bp.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.1);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now);
    src.stop(now + 0.34);

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(115, now + 0.04);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.22);
    og.gain.setValueAtTime(0.35, now + 0.04);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(this.sfxGain);
    osc.start(now + 0.04);
    osc.stop(now + 0.26);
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
    const stepDur = 60 / this.bpmFor(this.activeTrack) / 4;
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
    if (!this.ctx || !this.musicGain) return;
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
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.04);
  }

  private playKick(time: number, gainLevel = 0.52, startHz = 135, endHz = 42, decay = 0.22) {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + decay * 0.65);
    g.gain.setValueAtTime(gainLevel, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + decay + 0.02);
  }

  private playHat(time: number, gainLevel = 0.11, dur = 0.05, hpFreq = 7200) {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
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
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + dur + 0.01);
  }

  private playSnare(time: number, gainLevel = 0.16) {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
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
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.16);
  }

  private triggerStep(track: MusicTrackId, step: number, t: number, d: number) {
    const bar = Math.floor(step / 16);
    const beatStep = step % 16;

    if (track === "olympus-rise") {
      const roots = [38, 34, 36, 33];
      const chords = [
        [62, 65, 69],
        [58, 62, 65],
        [60, 64, 67],
        [57, 61, 64],
      ];
      if (beatStep % 2 === 0) {
        this.playTone(this.midiToFreq(roots[bar]), t, d * 1.85, "sawtooth", beatStep % 4 === 0 ? 0.24 : 0.16, 520, 0.01);
      }
      if (beatStep === 0) {
        chords[bar].forEach((m) => this.playTone(this.midiToFreq(m), t, d * 15.5, "sawtooth", 0.075, 1150, 0.22));
      }
      if (beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14) {
        this.playKick(t, 0.46, 130, 38, 0.24);
      }
      if (beatStep % 2 === 1) this.playHat(t, 0.08, 0.045, 7600);
      return;
    }

    if (track === "midnight-fog") {
      if (beatStep === 0 || beatStep === 3) this.playKick(t, beatStep === 0 ? 0.44 : 0.28, 86, 34, 0.26);
      if (beatStep === 0) {
        const drone = bar % 2 === 0 ? 36 : 35;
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
      const chords = [
        [53, 57, 60, 64],
        [52, 55, 59, 62],
        [50, 53, 57, 60],
        [48, 52, 55, 59],
      ];
      if (beatStep === 0 || beatStep === 10) {
        const vol = beatStep === 0 ? 0.095 : 0.065;
        chords[bar].forEach((m, idx) =>
          this.playTone(this.midiToFreq(m), t + idx * 0.015, d * 6.5, "triangle", vol, 1250, 0.025),
        );
      }
      if (beatStep === 0 || beatStep === 10) this.playKick(t, 0.35, 105, 44, 0.19);
      if (beatStep === 4 || beatStep === 12) this.playSnare(t, 0.12);
      if (beatStep % 2 === 0) {
        const swing = beatStep % 4 === 2 ? 0.018 : 0;
        this.playHat(t + swing, beatStep % 4 === 0 ? 0.075 : 0.05, 0.04, 5800);
      }
      return;
    }

    if (track === "momentum-hook") {
      const arps = [
        [69, 72, 76, 81],
        [65, 69, 72, 77],
        [60, 64, 67, 72],
        [67, 71, 74, 79],
      ];
      const bassNotes = [45, 41, 48, 43];
      this.playTone(this.midiToFreq(arps[bar][beatStep % 4]), t, d * 1.35, "triangle", 0.14, 3400, 0.005);
      if (beatStep % 4 === 0 || beatStep === 14) {
        this.playTone(this.midiToFreq(bassNotes[bar]), t, d * 2.2, "sawtooth", 0.2, 680, 0.008);
      }
      if (beatStep % 4 === 0) this.playKick(t, 0.48, 145, 44, 0.18);
      if (beatStep === 4 || beatStep === 12) this.playSnare(t, 0.15);
      if (beatStep % 2 === 1) this.playHat(t, 0.085, 0.038, 8200);
      return;
    }

    if (track === "lost-horizon") {
      const padChords = [
        [48, 55, 62],
        [45, 52, 59],
        [41, 48, 55],
        [43, 50, 57],
      ];
      const harpScale = [60, 62, 64, 67, 69, 72, 74, 76, 79];
      if (beatStep === 0) {
        padChords[bar].forEach((m) => this.playTone(this.midiToFreq(m), t, d * 16.5, "sine", 0.085, 1600, 0.45));
      }
      if (beatStep % 2 === 0) {
        const idx = (bar * 3 + Math.floor(beatStep / 2)) % harpScale.length;
        const freq = this.midiToFreq(harpScale[idx]);
        this.playTone(freq, t, d * 4.2, "triangle", 0.12, 3200, 0.006);
        this.playTone(freq, t + d * 1.5, d * 3.0, "sine", 0.045, 2200, 0.008);
      }
    }
  }
}

export const musicEngine = new FacelessMusicEngine();

/**
 * Bulletproof Studio Narrator Engine:
 * - Uses native HTMLAudioElement (created synchronously on user gesture!) for live Test / Speak / Studio playback
 *   so audio ALWAYS plays loud & clear across Chrome/Edge/Safari even with 24kHz MP3 streams!
 * - Also caches decoded AudioBuffers for MediaRecorder .webm exports so exported files include voice + music!
 * - Graceful automatic fallback to window.speechSynthesis if backend TTS is offline.
 */
class FacelessVoiceEngine {
  private volume = 1.0;
  private muted = false;
  private activeAudioEl: HTMLAudioElement | null = null;
  private activeBufferSrc: AudioBufferSourceNode | null = null;
  private blobUrlCache = new Map<string, string>();
  private bufferCache = new Map<string, AudioBuffer>();
  private speaking = false;
  private speakToken = 0;
  private keepAliveTimer: number | null = null;
  private pendingSpeakTimer: number | null = null;

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    musicEngine.setVoiceVolume(this.volume);
    if (this.activeAudioEl) {
      this.activeAudioEl.volume = this.muted ? 0 : this.volume;
    }
  }

  public setMuted(m: boolean): void {
    this.muted = m;
    musicEngine.setVoiceMuted(m);
    if (m) this.stop();
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  private async fetchVoiceBlob(text: string, personaId: VoicePersonaId, customVoiceFile?: string): Promise<Blob | null> {
    try {
      let res: Response;
      if (customVoiceFile) {
        res = await fetch(apiUrl(`/api/faceless/voice/${encodeURIComponent(customVoiceFile)}`));
      } else {
        const effPersona = personaId === "my-voice" ? "deep-cinematic" : personaId;
        res = await fetch(apiUrl("/api/faceless/tts"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: text.trim(), voicePersona: effPersona }),
        });
      }
      if (!res.ok) return null;
      const blob = await res.blob();
      return blob.size > 400 ? blob : null;
    } catch {
      return null;
    }
  }

  public async loadAudioBuffer(text: string, personaId: VoicePersonaId, customVoiceFile?: string): Promise<AudioBuffer | null> {
    const ctx = musicEngine.ensureContext();
    if (ctx.state === "suspended") await ctx.resume();
    const cacheKey = customVoiceFile ? `custom:${customVoiceFile}` : `tts:${personaId}:${text.trim()}`;
    const cached = this.bufferCache.get(cacheKey);
    if (cached) return cached;

    try {
      const blob = await this.fetchVoiceBlob(text, personaId, customVoiceFile);
      if (!blob) return null;
      const arr = await blob.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      this.bufferCache.set(cacheKey, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  public playBuffer(buf: AudioBuffer, onEnd?: () => void): void {
    if (this.muted) return;
    const ctx = musicEngine.ensureContext();
    void ctx.resume();
    this.stopAudioNodesOnly();

    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(musicEngine.getVoiceOutputNode());
    this.activeBufferSrc = src;
    this.speaking = true;
    musicEngine.setDucking(true);

    src.onended = () => {
      if (this.activeBufferSrc === src) {
        this.activeBufferSrc = null;
        this.speaking = false;
        musicEngine.setDucking(false);
        onEnd?.();
      }
    };
    src.start(0);
  }

  public speak(
    text: string,
    personaId: VoicePersonaId,
    onEnd?: () => void,
    customVoiceFile?: string,
    onStart?: () => void,
  ): void {
    if (this.muted || (!text.trim() && !customVoiceFile)) return;
    musicEngine.unlock();
    this.stop();
    const myToken = ++this.speakToken;

    // Create HTMLAudioElement synchronously inside the user click gesture!
    const audioEl = new Audio();
    audioEl.preload = "auto";
    audioEl.volume = Math.max(0.15, Math.min(1, this.volume));
    this.activeAudioEl = audioEl;

    const cacheKey = customVoiceFile ? `custom:${customVoiceFile}` : `tts:${personaId}:${text.trim()}`;

    const playBlobUrl = async (url: string) => {
      if (myToken !== this.speakToken || this.muted) return;
      audioEl.src = url;
      audioEl.onplay = () => {
        if (myToken !== this.speakToken) return;
        this.speaking = true;
        musicEngine.setDucking(true);
        onStart?.();
      };
      audioEl.onended = () => {
        if (this.activeAudioEl === audioEl) {
          this.activeAudioEl = null;
          this.speaking = false;
          musicEngine.setDucking(false);
          onEnd?.();
        }
      };
      audioEl.onerror = () => {
        if (myToken !== this.speakToken) return;
        this.speaking = false;
        musicEngine.setDucking(false);
        this.speakWebSpeechFallback(text, personaId, onEnd, onStart);
      };
      try {
        await audioEl.play();
      } catch {
        if (myToken === this.speakToken) {
          this.speakWebSpeechFallback(text, personaId, onEnd, onStart);
        }
      }
    };

    const cachedUrl = this.blobUrlCache.get(cacheKey);
    if (cachedUrl) {
      void playBlobUrl(cachedUrl);
      return;
    }

    void this.fetchVoiceBlob(text, personaId, customVoiceFile).then((blob) => {
      if (myToken !== this.speakToken || this.muted) return;
      if (blob) {
        const url = URL.createObjectURL(blob);
        this.blobUrlCache.set(cacheKey, url);
        if (this.blobUrlCache.size > 40) {
          const oldestKey = this.blobUrlCache.keys().next().value;
          if (oldestKey) {
            const oldUrl = this.blobUrlCache.get(oldestKey);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            this.blobUrlCache.delete(oldestKey);
          }
        }
        void playBlobUrl(url);
      } else {
        this.speakWebSpeechFallback(text, personaId, onEnd, onStart);
      }
    });
  }

  private speakWebSpeechFallback(text: string, personaId: VoicePersonaId, onEnd?: () => void, onStart?: () => void): void {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      onEnd?.();
      return;
    }
    const synth = window.speechSynthesis;
    const persona = VOICE_PERSONAS.find((p) => p.id === personaId) || VOICE_PERSONAS[0];

    const doSpeak = () => {
      const utter = new SpeechSynthesisUtterance(text.trim());
      const voices = synth.getVoices();
      const english = voices.filter((v) => /^en/i.test(v.lang));
      if (english.length) utter.voice = english[0];
      utter.pitch = persona.pitch;
      utter.rate = persona.rate;
      utter.volume = Math.max(0.15, Math.min(1, this.volume));
      utter.onstart = () => {
        this.speaking = true;
        musicEngine.setDucking(true);
        onStart?.();
        this.keepAliveTimer = window.setInterval(() => {
          if (!synth.speaking) return;
          synth.pause();
          synth.resume();
        }, 9500);
      };
      utter.onend = () => {
        this.speaking = false;
        musicEngine.setDucking(false);
        this.clearWebSpeechTimers();
        onEnd?.();
      };
      utter.onerror = () => {
        this.speaking = false;
        musicEngine.setDucking(false);
        this.clearWebSpeechTimers();
        onEnd?.();
      };
      synth.resume();
      synth.speak(utter);
    };

    if (synth.speaking || synth.pending) {
      synth.cancel();
      this.pendingSpeakTimer = window.setTimeout(doSpeak, 45);
    } else {
      doSpeak();
    }
  }

  private stopAudioNodesOnly(): void {
    if (this.activeAudioEl) {
      try {
        this.activeAudioEl.onplay = null;
        this.activeAudioEl.onended = null;
        this.activeAudioEl.onerror = null;
        this.activeAudioEl.pause();
        this.activeAudioEl.currentTime = 0;
      } catch {
        /* ignore */
      }
      this.activeAudioEl = null;
    }
    if (this.activeBufferSrc) {
      try {
        this.activeBufferSrc.onended = null;
        this.activeBufferSrc.stop();
      } catch {
        /* ignore */
      }
      this.activeBufferSrc = null;
    }
  }

  public stop(): void {
    this.speakToken++;
    this.stopAudioNodesOnly();
    this.clearWebSpeechTimers();
    this.speaking = false;
    musicEngine.setDucking(false);
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }

  private clearWebSpeechTimers(): void {
    if (this.keepAliveTimer !== null) {
      clearInterval(this.keepAliveTimer);
      this.keepAliveTimer = null;
    }
    if (this.pendingSpeakTimer !== null) {
      clearTimeout(this.pendingSpeakTimer);
      this.pendingSpeakTimer = null;
    }
  }
}

export const voiceEngine = new FacelessVoiceEngine();

export async function uploadCustomVoiceClip(blob: Blob, fileName = "my-voice.webm"): Promise<{ fileName: string; url: string }> {
  const res = await fetch(apiUrl("/api/faceless/voice-upload"), {
    method: "POST",
    headers: {
      "Content-Type": blob.type || "audio/webm",
      "X-Voice-Filename": encodeURIComponent(fileName),
    },
    body: blob,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Could not upload voice clip.");
  return data as { fileName: string; url: string };
}
