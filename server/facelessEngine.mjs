import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import puppeteer from "puppeteer-core";
import { EXPORTS_DIR, ensureAutopilotDirs, slugify } from "./autopilotStore.mjs";
import { findChromeExecutable } from "./chromeLocator.mjs";
import { normalizeHashtags } from "./discovery.mjs";
import { FACELESS_TTS_CACHE_DIR, ensureFacelessDirs } from "./facelessStore.mjs";
import { verifyRenderedVideo } from "./serverRenderer.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const W = 1080;
const H = 1920;
const FPS = 30;
const SR = 48000;

/**
 * 100% Free, No-Copyright Natural Neural AI Reader Personas (powered by msedge-tts)
 * with automatic offline Windows SAPI5 fallback if internet is unavailable.
 */
export const NEURAL_VOICE_MAP = {
  "deep-cinematic": {
    voice: "en-US-ChristopherNeural",
    rate: "-6%",
    pitch: "-5Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: -1,
    label: "Christopher · Deep Cinematic",
  },
  suspense: {
    voice: "en-GB-RyanNeural",
    rate: "-8%",
    pitch: "-6Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: -2,
    label: "Ryan · Suspense Thriller",
  },
  "viral-hook": {
    voice: "en-US-AndrewMultilingualNeural",
    rate: "+5%",
    pitch: "+2Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: 1,
    label: "Andrew · Viral Hook",
  },
  documentary: {
    voice: "en-GB-SoniaNeural",
    rate: "-3%",
    pitch: "+0Hz",
    sapiVoice: "Microsoft Zira Desktop",
    sapiRate: 0,
    label: "Sonia · Documentary",
  },
  "warm-storyteller": {
    voice: "en-US-BrianNeural",
    rate: "-2%",
    pitch: "-2Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: 0,
    label: "Brian · Warm Storyteller",
  },
};

export const FACELESS_SCRIPT_BANK = [
  {
    niche: "Mythology",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    title: "The Titan Even Zeus Feared",
    hook: "Even Zeus refused to speak this titan's name…",
    scenes: [
      "Even Zeus, king of Olympus, trembled when the sky turned black over Mount Othrys.",
      "Deep beneath Tartarus slept Typhon, a storm-born giant taller than the highest peaks.",
      "With one roar he scattered the Olympians across the Nile until only Athena stood firm.",
      "In the final clash under Mount Etna, Zeus buried the monster whose fire still erupts today.",
    ],
    tags: ["#mythology", "#greekmythology", "#ancientgods", "#storytime"],
  },
  {
    niche: "Scary Stories",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    title: "The Cabin Camera at 3:12 AM",
    hook: "Never check the backyard camera twice at 3 AM…",
    scenes: [
      "My cabin motion sensor buzzed at three twelve AM during a silent blizzard in Maine.",
      "On the live feed, a tall figure stood frozen outside the porch staring straight into the lens.",
      "I locked every bolt and checked the snow at sunrise, expecting deep footprints in the yard.",
      "There was not a single mark outside, only wet boot prints leading down my basement stairs.",
    ],
    tags: ["#scarystories", "#horrortok", "#creepy", "#truescary"],
  },
  {
    niche: "Anime Stories",
    artStyle: "vibrant-anime",
    captionStyle: "neon-violet",
    colorGrade: "neon-vivid",
    voicePersona: "viral-hook",
    musicTrack: "tokyo-2am",
    title: "The Zero-Rank Swordsman of Neo-Tokyo",
    hook: "Everyone laughed at his rusted blade until the sky split…",
    scenes: [
      "Above the neon rain of Sector Nine, the academy ranked Ren dead last without a single spark.",
      "When a crimson rift tore open the Shibuya skyline, every S-rank hero froze in terror.",
      "Ren stepped forward, drew his cracked iron blade, and whispered one forbidden technique.",
      "In a single violet flash, the storm vanished and every guild finally learned his real name.",
    ],
    tags: ["#animestory", "#animeedit", "#cyberpunk", "#viralstory"],
  },
  {
    niche: "History",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "documentary",
    musicTrack: "lost-horizon",
    title: "The Library That Cost Us 1,000 Years",
    hook: "What humanity lost in one fire still haunts historians…",
    scenes: [
      "In ancient Alexandria stood half a million scrolls gathered from every ship that docked.",
      "Scholars there calculated the Earth's circumference and sketched early steam engines in ink.",
      "Through centuries of siege, fire, and neglect, priceless blueprints vanished into golden ash.",
      "Historians still wonder how far ahead our world would be if those doors had never burned.",
    ],
    tags: ["#history", "#ancienthistory", "#historyfacts", "#documentary"],
  },
  {
    niche: "Famous Heists",
    artStyle: "dark-realism",
    captionStyle: "bold-yellow",
    colorGrade: "cold-noir",
    voicePersona: "viral-hook",
    musicTrack: "momentum-hook",
    title: "The 100-Million Diamond Vault Trick",
    hook: "They beat ten layers of security with a roll of hairspray…",
    scenes: [
      "Beneath Antwerp's diamond district sat a vault protected by radar, heat sensors, and steel.",
      "For two years, a quiet tenant rented an office upstairs and studied every guard shift.",
      "Using simple hairspray on infrared beams and tape over light switches, his crew walked right in.",
      "By Monday morning, over one hundred million dollars in gems vanished without a single alarm.",
    ],
    tags: ["#famousheists", "#truecrime", "#mystery", "#storytime"],
  },
  {
    niche: "Viral Stories",
    artStyle: "cinematic-4k",
    captionStyle: "neon-violet",
    colorGrade: "cinematic",
    voicePersona: "warm-storyteller",
    musicTrack: "momentum-hook",
    title: "The Lost Painting Bought for $4",
    hook: "A thrift store frame hid a museum masterpiece…",
    scenes: [
      "At a rainy Sunday flea market, a shopper paid four dollars just for an old wooden frame.",
      "Back home, the cardboard backing tore loose and revealed a folded canvas tucked inside.",
      "Art experts froze when carbon tests matched a vanished nineteenth-century masterwork.",
      "Six months later that four-dollar find auctioned for over two million dollars.",
    ],
    tags: ["#viralstory", "#didyouknow", "#mindblown", "#storytime"],
  },
];

function runFfmpeg(args, timeoutMs = 240_000) {
  return new Promise((resolve) => {
    if (!ffmpegPath || !existsSync(ffmpegPath)) {
      return resolve({ code: -1, stderr: "ffmpeg-static binary not found." });
    }
    let stderr = "";
    const child = spawn(ffmpegPath, args, { windowsHide: true });
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.stderr.on("data", (d) => {
      stderr += d.toString();
      if (stderr.length > 48000) stderr = stderr.slice(-24000);
    });
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stderr: stderr + "\n" + err.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stderr });
    });
  });
}

async function probeAudioDuration(filePath) {
  const res = await runFfmpeg(["-hide_banner", "-i", filePath, "-map", "0:a:0", "-vn", "-f", "null", "-"], 25_000);
  const matches = [...(res.stderr || "").matchAll(/time=(\d+):(\d+):(\d+(?:\.\d+)?)/g)];
  if (matches.length) {
    const last = matches[matches.length - 1];
    return +last[1] * 3600 + +last[2] * 60 + parseFloat(last[3]);
  }
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(res.stderr || "");
  return dur ? +dur[1] * 3600 + +dur[2] * 60 + parseFloat(dur[3]) : 4.0;
}

/**
 * Synthesizes natural, 100% free no-copyright neural voice audio (.mp3) with disk cache
 * and automatic offline Windows SAPI5 fallback.
 */
export async function synthesizeNeuralVoice(text, personaId = "deep-cinematic") {
  ensureFacelessDirs();
  const cleanText = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleanText) throw new Error("Voice text is empty.");

  const profile = NEURAL_VOICE_MAP[personaId] || NEURAL_VOICE_MAP["deep-cinematic"];
  const key = createHash("sha1")
    .update(`${profile.voice}|${profile.rate}|${profile.pitch}|${cleanText}`)
    .digest("hex");
  const cachePath = join(FACELESS_TTS_CACHE_DIR, `${key}.mp3`);

  if (existsSync(cachePath) && statSync(cachePath).size > 1000) {
    return { filePath: cachePath, engine: "neural-cache", voiceLabel: profile.label };
  }

  // Primary: Free Microsoft Neural AI Voice (msedge-tts)
  try {
    const tts = new MsEdgeTTS();
    await tts.setMetadata(profile.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleanText, { rate: profile.rate, pitch: profile.pitch });
    const chunks = [];
    for await (const chunk of audioStream) chunks.push(chunk);
    const buf = Buffer.concat(chunks);
    if (buf.length > 1000) {
      writeFileSync(cachePath, buf);
      return { filePath: cachePath, engine: "neural", voiceLabel: profile.label };
    }
  } catch {
    /* fallback below */
  }

  // Offline Fallback: Windows SAPI5 System.Speech -> MP3
  const tmpWav = join(FACELESS_TTS_CACHE_DIR, `${key}.wav`);
  const safeText = cleanText.replace(/'/g, "''");
  const psScript = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; try { $s.SelectVoice('${profile.sapiVoice}') } catch {}; $s.Rate = ${profile.sapiRate}; $s.SetOutputToWaveFile('${tmpWav.replace(/'/g, "''")}'); $s.Speak('${safeText}'); $s.Dispose()`;
  await new Promise((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-Command", psScript], { windowsHide: true });
    child.on("close", resolve);
    child.on("error", resolve);
  });

  if (existsSync(tmpWav) && statSync(tmpWav).size > 1000) {
    await runFfmpeg(["-hide_banner", "-y", "-i", tmpWav, "-c:a", "libmp3lame", "-b:a", "128k", cachePath], 20_000);
    try {
      rmSync(tmpWav, { force: true });
    } catch {
      /* ignore */
    }
    if (existsSync(cachePath) && statSync(cachePath).size > 500) {
      return { filePath: cachePath, engine: "windows-sapi", voiceLabel: profile.label };
    }
  }

  throw new Error("Could not synthesize narrator audio.");
}

/**
 * Pure JavaScript 48kHz Stereo DSP Synthesizer for all 5 100% No-Copyright Music Tracks
 * + Soft Transition Whoosh SFX at every scene cut!
 * Zero external audio files.
 */
export function synthesizeProceduralMusicWav(trackId, durationSec, sceneCutTimes = [], sfxEnabled = true, outWavPath) {
  const totalSamples = Math.ceil(durationSec * SR);
  const left = new Float32Array(totalSamples);
  const right = new Float32Array(totalSamples);

  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const bpmMap = {
    "olympus-rise": 100,
    "midnight-fog": 76,
    "tokyo-2am": 84,
    "momentum-hook": 116,
    "lost-horizon": 88,
  };
  const bpm = bpmMap[trackId] || 100;
  const stepDur = 60 / bpm / 4; // 16th note
  const totalSteps = Math.ceil(durationSec / stepDur);

  const addTone = (startSec, durSec, freq, amp, wave = "sine", pan = 0, attack = 0.015) => {
    const s0 = Math.max(0, Math.floor(startSec * SR));
    const len = Math.floor(durSec * SR);
    const s1 = Math.min(totalSamples, s0 + len);
    const lGain = amp * Math.cos(((pan + 1) * Math.PI) / 4);
    const rGain = amp * Math.sin(((pan + 1) * Math.PI) / 4);
    const attSamples = Math.max(1, Math.floor(attack * SR));
    for (let i = s0; i < s1; i++) {
      const k = i - s0;
      const t = k / SR;
      const env = k < attSamples ? k / attSamples : Math.exp((-4.2 * (k - attSamples)) / Math.max(1, len - attSamples));
      const phase = 2 * Math.PI * freq * t;
      let sample = 0;
      if (wave === "sine") {
        sample = Math.sin(phase);
      } else if (wave === "triangle") {
        sample = (2 / Math.PI) * Math.asin(Math.sin(phase));
      } else if (wave === "warm-saw") {
        // Band-limited warm saw (4 harmonics = lush & zero harsh aliasing)
        sample =
          Math.sin(phase) * 0.6 +
          Math.sin(phase * 2) * 0.28 +
          Math.sin(phase * 3) * 0.14 +
          Math.sin(phase * 4) * 0.07;
      }
      const v = sample * env;
      left[i] += v * lGain;
      right[i] += v * rGain;
    }
  };

  const addKick = (startSec, amp = 0.42, startHz = 128, endHz = 40, decay = 0.22) => {
    const s0 = Math.max(0, Math.floor(startSec * SR));
    const len = Math.floor(decay * SR);
    const s1 = Math.min(totalSamples, s0 + len);
    let phase = 0;
    for (let i = s0; i < s1; i++) {
      const u = (i - s0) / Math.max(1, len);
      const freq = endHz + (startHz - endHz) * Math.exp(-8 * u);
      phase += (2 * Math.PI * freq) / SR;
      const v = Math.sin(phase) * Math.exp(-5.2 * u) * amp;
      left[i] += v;
      right[i] += v;
    }
  };

  let noiseSeed = 1337;
  const nextNoise = () => {
    noiseSeed = (noiseSeed * 16807) % 2147483647;
    return (noiseSeed / 1073741823.5) - 1;
  };

  const addHat = (startSec, amp = 0.06, dur = 0.045) => {
    const s0 = Math.max(0, Math.floor(startSec * SR));
    const len = Math.floor(dur * SR);
    const s1 = Math.min(totalSamples, s0 + len);
    let prev = 0;
    for (let i = s0; i < s1; i++) {
      const u = (i - s0) / Math.max(1, len);
      const n = nextNoise();
      const hp = n - prev * 0.85;
      prev = n;
      const v = hp * Math.exp(-8 * u) * amp;
      left[i] += v * 0.8;
      right[i] += v * 1.1;
    }
  };

  for (let step = 0; step < totalSteps; step++) {
    const t = step * stepDur;
    const bar = Math.floor((step % 64) / 16);
    const beatStep = step % 16;

    if (trackId === "olympus-rise") {
      const roots = [38, 34, 36, 33];
      const chords = [
        [62, 65, 69],
        [58, 62, 65],
        [60, 64, 67],
        [57, 61, 64],
      ];
      if (beatStep % 2 === 0) {
        addTone(t, stepDur * 1.8, midi(roots[bar]), beatStep % 4 === 0 ? 0.24 : 0.16, "warm-saw", 0, 0.01);
      }
      if (beatStep === 0) {
        chords[bar].forEach((m, idx) =>
          addTone(t, stepDur * 15.5, midi(m), 0.085, "warm-saw", (idx - 1) * 0.35, 0.22),
        );
      }
      if (beatStep === 0 || beatStep === 6 || beatStep === 8 || beatStep === 14) {
        addKick(t, 0.4, 125, 38, 0.22);
      }
      if (beatStep % 2 === 1) addHat(t, 0.055, 0.04);
    } else if (trackId === "midnight-fog") {
      if (beatStep === 0 || beatStep === 3) addKick(t, beatStep === 0 ? 0.4 : 0.25, 84, 34, 0.25);
      if (beatStep === 0) {
        const drone = bar % 2 === 0 ? 36 : 35;
        addTone(t, stepDur * 16, midi(drone), 0.17, "warm-saw", -0.1, 0.35);
        addTone(t, stepDur * 16, midi(drone + 12), 0.075, "triangle", 0.15, 0.4);
      }
      const chimes = { 4: 75, 10: 72, 22: 79, 30: 74, 38: 75, 52: 71, 58: 72 };
      const cNote = chimes[step % 64];
      if (cNote) {
        addTone(t, stepDur * 7.5, midi(cNote), 0.13, "sine", 0.25, 0.008);
        addTone(t, stepDur * 4.5, midi(cNote) * 2.008, 0.04, "triangle", -0.25, 0.006);
      }
    } else if (trackId === "tokyo-2am") {
      const chords = [
        [53, 57, 60, 64],
        [52, 55, 59, 62],
        [50, 53, 57, 60],
        [48, 52, 55, 59],
      ];
      if (beatStep === 0 || beatStep === 10) {
        const vol = beatStep === 0 ? 0.1 : 0.068;
        chords[bar].forEach((m, idx) =>
          addTone(t + idx * 0.015, stepDur * 6.5, midi(m), vol, "triangle", (idx - 1.5) * 0.2, 0.025),
        );
      }
      if (beatStep === 0 || beatStep === 10) addKick(t, 0.34, 100, 44, 0.18);
      if (beatStep % 2 === 0) addHat(t, 0.05, 0.038);
    } else if (trackId === "momentum-hook") {
      const arps = [
        [69, 72, 76, 81],
        [65, 69, 72, 77],
        [60, 64, 67, 72],
        [67, 71, 74, 79],
      ];
      const bass = [45, 41, 48, 43];
      addTone(t, stepDur * 1.35, midi(arps[bar][beatStep % 4]), 0.13, "triangle", (beatStep % 2 ? 0.25 : -0.25), 0.006);
      if (beatStep % 4 === 0 || beatStep === 14) addTone(t, stepDur * 2.2, midi(bass[bar]), 0.2, "warm-saw", 0, 0.008);
      if (beatStep % 4 === 0) addKick(t, 0.42, 138, 44, 0.18);
      if (beatStep % 2 === 1) addHat(t, 0.06, 0.035);
    } else {
      // lost-horizon (88 BPM Ambient Harp)
      const pads = [
        [48, 55, 62],
        [45, 52, 59],
        [41, 48, 55],
        [43, 50, 57],
      ];
      const scale = [60, 62, 64, 67, 69, 72, 74, 76, 79];
      if (beatStep === 0) {
        pads[bar].forEach((m, idx) => addTone(t, stepDur * 16.5, midi(m), 0.085, "sine", (idx - 1) * 0.3, 0.45));
      }
      if (beatStep % 2 === 0) {
        const f = midi(scale[(bar * 3 + Math.floor(beatStep / 2)) % scale.length]);
        addTone(t, stepDur * 4.2, f, 0.12, "triangle", 0.2, 0.006);
        addTone(t + stepDur * 1.5, stepDur * 3.0, f, 0.045, "sine", -0.25, 0.008);
      }
    }
  }

  // Soft cinematic swoosh + bass-hit transition SFX at every scene boundary
  if (sfxEnabled) {
    for (const cutSec of sceneCutTimes) {
      if (cutSec <= 0.1 || cutSec >= durationSec - 0.1) continue;
      const start = Math.max(0, cutSec - 0.14);
      const len = Math.floor(0.32 * SR);
      const s0 = Math.floor(start * SR);
      const s1 = Math.min(totalSamples, s0 + len);
      let lp = 0;
      for (let i = s0; i < s1; i++) {
        const u = (i - s0) / Math.max(1, len);
        const bell = Math.sin(Math.PI * u);
        const n = nextNoise();
        lp = lp * 0.78 + n * 0.22;
        const v = lp * bell * 0.18;
        left[i] += v;
        right[i] += v;
      }
      addKick(cutSec, 0.22, 110, 42, 0.18);
    }
  }

  // Smooth fade-in (0.2s) & fade-out (0.6s) + soft limiter + 16-bit Stereo PCM WAV header
  const fadeIn = Math.floor(0.2 * SR);
  const fadeOut = Math.floor(0.6 * SR);
  const dataBytes = totalSamples * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // Stereo
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataBytes, 40);

  for (let i = 0; i < totalSamples; i++) {
    let env = 1;
    if (i < fadeIn) env = i / fadeIn;
    else if (i > totalSamples - fadeOut) env = Math.max(0, (totalSamples - i) / fadeOut);
    const l = Math.tanh(left[i] * env * 1.15);
    const r = Math.tanh(right[i] * env * 1.15);
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 44 + i * 4 + 2);
  }

  writeFileSync(outWavPath, buf);
  return outWavPath;
}

function fontDataUri(relPath) {
  const full = join(root, relPath);
  if (!existsSync(full)) return "";
  return `data:font/woff2;base64,${readFileSync(full).toString("base64")}`;
}

/**
 * Renders 4 ultra-HD (1240x2204) art-directed scene backdrops + word-by-word animated caption PNGs
 * using headless Chrome Canvas, matching FacelessStudio's exact visual styles and caption themes.
 */
async function renderFacelessArtAndCaptions(workDir, { artStyle, captionStyle, colorGrade, scenes, seed, watermark, sceneDurations }) {
  const interUri = fontDataUri("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2");
  const html = `<!doctype html><html><head><meta charset="utf-8" /><style>
    ${interUri ? `@font-face { font-family: "Inter Variable"; src: url("${interUri}") format("woff2"); font-weight: 100 900; font-display: block; }` : ""}
    body { margin: 0; background: transparent; }
  </style></head><body>
    <canvas id="bg" width="1240" height="2204"></canvas>
    <canvas id="cap" width="1080" height="1920"></canvas>
  </body></html>`;

  const browser = await puppeteer.launch({
    executablePath: findChromeExecutable(),
    headless: true,
    args: ["--no-sandbox", "--disable-gpu"],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
      try {
        await document.fonts.load('900 72px "Inter Variable"', "ZEUS NEVER FORGAVE");
      } catch {
        /* ignore */
      }
    });

    // 1. Render 4 ultra-HD atmospheric scene backdrops
    const bgPaths = [];
    for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
      const dataUrl = await page.evaluate(
        ({ artStyle, colorGrade, sceneIdx, seed }) => {
          const canvas = document.getElementById("bg");
          const ctx = canvas.getContext("2d");
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          let s = ((seed + sceneIdx * 53) % 2147483647) || 1;
          const rand = () => {
            s = (s * 16807) % 2147483647;
            return (s - 1) / 2147483646;
          };

          if (artStyle === "cinematic-4k") {
            const pals = [
              ["#140a1e", "#3d1638", "#b45309", "#f59e0b"],
              ["#090d1f", "#1e3a5f", "#c2410c", "#fbbf24"],
              ["#1a0910", "#581c38", "#9a3412", "#fde047"],
              ["#0c1220", "#312e81", "#be185d", "#fb923c"],
            ];
            const pal = pals[sceneIdx % pals.length];
            const sky = ctx.createLinearGradient(0, 0, 0, h);
            sky.addColorStop(0, pal[0]);
            sky.addColorStop(0.38, pal[1]);
            sky.addColorStop(0.74, pal[2]);
            sky.addColorStop(1, "#09070c");
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, h);

            const sunX = w * (0.34 + ((sceneIdx * 0.16) % 0.36));
            const sunY = h * 0.31;
            const sun = ctx.createRadialGradient(sunX, sunY, 24, sunX, sunY, w * 0.72);
            sun.addColorStop(0, "rgba(255,245,205,0.95)");
            sun.addColorStop(0.22, "rgba(251,191,36,0.48)");
            sun.addColorStop(0.62, "rgba(217,119,6,0.14)");
            sun.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = sun;
            ctx.fillRect(0, 0, w, h);

            ctx.save();
            ctx.translate(sunX, sunY);
            for (let i = 0; i < 10; i++) {
              const ang = (i / 10) * Math.PI * 2 + sceneIdx * 0.25;
              ctx.rotate(ang);
              const beam = ctx.createLinearGradient(0, 0, 0, h * 0.88);
              beam.addColorStop(0, "rgba(254,240,138,0.15)");
              beam.addColorStop(1, "rgba(254,240,138,0)");
              ctx.fillStyle = beam;
              ctx.beginPath();
              ctx.moveTo(-26, 0);
              ctx.lineTo(26, 0);
              ctx.lineTo(110, h * 0.85);
              ctx.lineTo(-110, h * 0.85);
              ctx.closePath();
              ctx.fill();
              ctx.rotate(-ang);
            }
            ctx.restore();

            ctx.fillStyle = "rgba(18,12,24,0.78)";
            ctx.beginPath();
            ctx.moveTo(0, h);
            ctx.lineTo(0, h * 0.62);
            ctx.lineTo(w * 0.22, h * 0.47);
            ctx.lineTo(w * 0.46, h * 0.58);
            ctx.lineTo(w * 0.72, h * 0.43);
            ctx.lineTo(w, h * 0.57);
            ctx.lineTo(w, h);
            ctx.closePath();
            ctx.fill();

            ctx.fillStyle = "#0b0811";
            ctx.fillRect(0, h * 0.75, w, h * 0.25);
            for (let i = 0; i < 5; i++) {
              const cx = w * (0.12 + i * 0.19);
              const ch = h * (0.2 + ((i + sceneIdx) % 2) * 0.05);
              ctx.fillRect(cx - 26, h * 0.76 - ch, 52, ch);
              ctx.fillRect(cx - 38, h * 0.76 - ch - 20, 76, 20);
            }

            for (let i = 0; i < 75; i++) {
              const px = rand() * w;
              const py = rand() * h;
              const r = 2.5 + rand() * 6;
              ctx.fillStyle = i % 3 === 0 ? "rgba(254,243,199,0.85)" : "rgba(251,146,60,0.7)";
              ctx.beginPath();
              ctx.arc(px, py, r, 0, Math.PI * 2);
              ctx.fill();
            }
          } else if (artStyle === "dark-realism") {
            const bg = ctx.createLinearGradient(0, 0, 0, h);
            bg.addColorStop(0, "#05070d");
            bg.addColorStop(0.45, sceneIdx % 2 === 0 ? "#0f172a" : "#1a0b12");
            bg.addColorStop(1, "#030306");
            ctx.fillStyle = bg;
            ctx.fillRect(0, 0, w, h);

            const mx = w * (0.72 - (sceneIdx % 2) * 0.44);
            const my = h * 0.22;
            const halo = ctx.createRadialGradient(mx, my, 22, mx, my, w * 0.6);
            halo.addColorStop(0, "rgba(226,232,240,0.92)");
            halo.addColorStop(0.18, "rgba(148,163,184,0.32)");
            halo.addColorStop(0.55, "rgba(127,29,29,0.14)");
            halo.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = halo;
            ctx.fillRect(0, 0, w, h);

            ctx.fillStyle = "#06080f";
            for (let i = 0; i < 18; i++) {
              const tx = (i / 17) * w;
              const tw = 44 + rand() * 66;
              const th = h * (0.45 + rand() * 0.34);
              ctx.beginPath();
              ctx.moveTo(tx, h - th);
              ctx.lineTo(tx - tw, h);
              ctx.lineTo(tx + tw, h);
              ctx.closePath();
              ctx.fill();
            }

            const pulse = ctx.createRadialGradient(w * 0.5, h * 0.56, 16, w * 0.5, h * 0.56, w * 0.55);
            pulse.addColorStop(0, "rgba(220,38,38,0.22)");
            pulse.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = pulse;
            ctx.fillRect(0, 0, w, h);

            ctx.strokeStyle = "rgba(203,213,225,0.24)";
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            for (let i = 0; i < 85; i++) {
              const rx = rand() * w;
              const ry = rand() * h;
              ctx.moveTo(rx, ry);
              ctx.lineTo(rx - 14, ry + 56);
            }
            ctx.stroke();
          } else if (artStyle === "vibrant-anime") {
            const sky = ctx.createLinearGradient(0, 0, w * 0.4, h);
            if (sceneIdx % 2 === 0) {
              sky.addColorStop(0, "#12072b");
              sky.addColorStop(0.36, "#4c1d95");
              sky.addColorStop(0.68, "#db2777");
              sky.addColorStop(1, "#0f172a");
            } else {
              sky.addColorStop(0, "#0b102c");
              sky.addColorStop(0.4, "#312e81");
              sky.addColorStop(0.7, "#06b6d4");
              sky.addColorStop(1, "#09090b");
            }
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, h);

            const glow = ctx.createRadialGradient(w * 0.5, h * 0.34, 48, w * 0.5, h * 0.34, 520);
            glow.addColorStop(0, "rgba(245,208,254,0.95)");
            glow.addColorStop(0.3, "rgba(217,70,239,0.46)");
            glow.addColorStop(0.65, "rgba(56,189,248,0.18)");
            glow.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = glow;
            ctx.fillRect(0, 0, w, h);

            for (let i = 0; i < 12; i++) {
              const bw = 92 + rand() * 98;
              const bh = h * (0.24 + rand() * 0.28);
              const bx = i * (w / 10) - 20;
              const by = h - bh;
              ctx.fillStyle = i % 2 === 0 ? "#0d091a" : "#150e2b";
              ctx.fillRect(bx, by, bw, bh);
              ctx.fillStyle = i % 2 === 0 ? "rgba(34,211,238,0.7)" : "rgba(232,121,249,0.7)";
              ctx.fillRect(bx, by, 6, bh);
              for (let wy = by + 32; wy < h - 80; wy += 48) {
                if (rand() > 0.35) {
                  ctx.fillStyle = rand() > 0.5 ? "rgba(56,189,248,0.72)" : "rgba(244,114,182,0.72)";
                  ctx.fillRect(bx + 20, wy, bw - 40, 12);
                }
              }
            }
            for (let i = 0; i < 52; i++) {
              ctx.save();
              ctx.translate(rand() * w, rand() * h);
              ctx.rotate(rand() * Math.PI);
              ctx.fillStyle = i % 2 === 0 ? "rgba(244,114,182,0.85)" : "rgba(167,139,250,0.85)";
              ctx.beginPath();
              ctx.ellipse(0, 0, 15, 7, 0, 0, Math.PI * 2);
              ctx.fill();
              ctx.restore();
            }
          } else {
            const sky = ctx.createLinearGradient(0, 0, 0, h);
            sky.addColorStop(0, "#1c130d");
            sky.addColorStop(0.35, sceneIdx % 2 === 0 ? "#452715" : "#292524");
            sky.addColorStop(0.68, "#92400e");
            sky.addColorStop(1, "#120c08");
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, h);

            const warm = ctx.createRadialGradient(w * 0.52, h * 0.36, 36, w * 0.52, h * 0.36, w * 0.72);
            warm.addColorStop(0, "rgba(254,243,199,0.84)");
            warm.addColorStop(0.32, "rgba(217,119,6,0.44)");
            warm.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = warm;
            ctx.fillRect(0, 0, w, h);

            for (let i = 0; i < 45; i++) {
              ctx.fillStyle = i % 3 === 0 ? "rgba(253,230,138,0.13)" : "rgba(120,53,15,0.22)";
              ctx.beginPath();
              ctx.ellipse(rand() * w, rand() * h * 0.62, 130 + rand() * 200, 26 + rand() * 44, (rand() - 0.5) * 0.35, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = "#160e09";
            ctx.fillRect(0, h * 0.68, w, h * 0.32);
            ctx.strokeStyle = "rgba(245,158,11,0.32)";
            ctx.lineWidth = 8;
            for (let i = 0; i < 3; i++) {
              ctx.beginPath();
              ctx.arc(w * (0.2 + i * 0.3), h * 0.66, 135, Math.PI, 0);
              ctx.stroke();
            }
          }

          // Color grade & cinema vignette
          ctx.save();
          if (colorGrade === "warm-gold") {
            ctx.globalCompositeOperation = "soft-light";
            ctx.fillStyle = "rgba(251,191,36,0.28)";
            ctx.fillRect(0, 0, w, h);
          } else if (colorGrade === "cold-noir") {
            ctx.globalCompositeOperation = "color";
            ctx.fillStyle = "rgba(30,58,138,0.32)";
            ctx.fillRect(0, 0, w, h);
          } else if (colorGrade === "neon-vivid") {
            ctx.globalCompositeOperation = "overlay";
            const g = ctx.createLinearGradient(0, 0, w, h);
            g.addColorStop(0, "rgba(168,85,247,0.28)");
            g.addColorStop(1, "rgba(236,72,153,0.28)");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }
          ctx.restore();

          const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, h * 0.66);
          vig.addColorStop(0, "rgba(0,0,0,0)");
          vig.addColorStop(1, "rgba(0,0,0,0.62)");
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, w, h);

          return canvas.toDataURL("image/png");
        },
        { artStyle, colorGrade, sceneIdx, seed },
      );
      const p = join(workDir, `scene-bg-${sceneIdx}.png`);
      writeFileSync(p, Buffer.from(dataUrl.split(",")[1], "base64"));
      bgPaths.push(p);
    }

    // 2. Render crisp 1080x1920 word-by-word highlighted caption overlays timed to exact voice duration!
    const sceneCaptionCues = [];
    for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
      const words = String(scenes[sceneIdx] || "").trim().split(/\s+/).filter(Boolean);
      const dur = sceneDurations[sceneIdx] || 4.0;
      const cues = [];
      const chunkSize = 4;
      const stepDur = dur / Math.max(1, words.length);

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const chunkIdx = Math.floor(wIdx / chunkSize);
        const visible = words.slice(chunkIdx * chunkSize, chunkIdx * chunkSize + chunkSize);
        const activeInChunk = wIdx - chunkIdx * chunkSize;

        const dataUrl = await page.evaluate(
          ({ visible, activeInChunk, captionStyle, watermark, isLastScene }) => {
            const canvas = document.getElementById("cap");
            const ctx = canvas.getContext("2d");
            const w = canvas.width;
            const h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            const fontFamily = '"Inter Variable", "Inter", system-ui, sans-serif';
            const uppercase = captionStyle === "bold-yellow" || captionStyle === "neon-violet" || captionStyle === "crimson-thriller";
            const display = visible.map((wd) => (uppercase ? wd.toUpperCase() : wd));

            const baseSize = captionStyle === "minimal-white" ? 60 : 68;
            ctx.font = `${captionStyle === "minimal-white" ? 700 : 900} ${baseSize}px ${fontFamily}`;
            ctx.textBaseline = "middle";
            ctx.textAlign = "left";

            const maxW = w - 140;
            const spaceW = Math.max(24, ctx.measureText(" ").width * 1.55);
            const lines = [[]];
            let curW = 0;
            display.forEach((text, i) => {
              const ww = ctx.measureText(text).width;
              if (curW > 0 && curW + spaceW + ww > maxW && lines.length < 2) {
                lines.push([]);
                curW = 0;
              }
              lines[lines.length - 1].push({ text, active: i === activeInChunk, width: ww });
              curW += (curW > 0 ? spaceW : 0) + ww;
            });

            const lineH = baseSize * 1.38;
            const blockH = lines.length * lineH;
            const centerY = h * 0.69;
            const startY = centerY - blockH / 2 + lineH / 2;

            if (captionStyle === "minimal-white") {
              const widest = Math.max(...lines.map((ln) => ln.reduce((a, b) => a + b.width, 0) + spaceW * Math.max(0, ln.length - 1)));
              ctx.fillStyle = "rgba(9,9,11,0.74)";
              ctx.beginPath();
              ctx.roundRect((w - widest) / 2 - 40, centerY - blockH / 2 - 26, widest + 80, blockH + 52, 28);
              ctx.fill();
              ctx.strokeStyle = "rgba(255,255,255,0.16)";
              ctx.lineWidth = 3;
              ctx.stroke();
            }

            lines.forEach((line, lIdx) => {
              const totalW = line.reduce((a, b) => a + b.width, 0) + spaceW * Math.max(0, line.length - 1);
              let x = (w - totalW) / 2;
              const y = startY + lIdx * lineH;
              line.forEach((tok) => {
                const cx = x + tok.width / 2;
                ctx.save();
                if (tok.active) {
                  ctx.translate(cx, y);
                  ctx.scale(1.06, 1.06);
                  ctx.translate(-cx, -y);
                }
                if (captionStyle === "neon-violet" && tok.active) {
                  ctx.fillStyle = "rgba(139,92,246,0.95)";
                  ctx.shadowColor = "rgba(217,70,239,0.85)";
                  ctx.shadowBlur = 28;
                  ctx.beginPath();
                  ctx.roundRect(x - 18, y - baseSize * 0.62, tok.width + 36, baseSize * 1.24, 18);
                  ctx.fill();
                  ctx.shadowBlur = 0;
                }
                ctx.lineJoin = "round";
                ctx.lineWidth = captionStyle === "minimal-white" ? 8 : 14;
                ctx.strokeStyle = "rgba(0,0,0,0.95)";
                ctx.strokeText(tok.text, x, y);
                ctx.fillStyle =
                  captionStyle === "bold-yellow"
                    ? tok.active
                      ? "#fde047"
                      : "#ffffff"
                    : captionStyle === "neon-violet"
                      ? tok.active
                        ? "#ffffff"
                        : "#e4e4e7"
                      : captionStyle === "crimson-thriller"
                        ? tok.active
                          ? "#ef4444"
                          : "#f4f4f5"
                        : tok.active
                          ? "#a78bfa"
                          : "#ffffff";
                ctx.fillText(tok.text, x, y);
                ctx.restore();
                x += tok.width + spaceW;
              });
            });

            // Clean brand & follow CTA stamp in safe zone
            ctx.save();
            ctx.textAlign = "center";
            ctx.font = `800 32px ${fontFamily}`;
            ctx.lineWidth = 7;
            ctx.strokeStyle = "rgba(0,0,0,0.85)";
            const tag = isLastScene ? `FOLLOW & SUBSCRIBE ${watermark} 🔔` : watermark;
            ctx.strokeText(tag, w / 2, h - 290);
            ctx.fillStyle = isLastScene ? "#fde047" : "rgba(255,255,255,0.68)";
            ctx.fillText(tag, w / 2, h - 290);
            ctx.restore();

            return canvas.toDataURL("image/png");
          },
          { visible, activeInChunk, captionStyle, watermark, isLastScene: sceneIdx === scenes.length - 1 },
        );

        const capPath = join(workDir, `cap-${sceneIdx}-${wIdx}.png`);
        writeFileSync(capPath, Buffer.from(dataUrl.split(",")[1], "base64"));
        cues.push({
          path: capPath,
          start: Number((wIdx * stepDur).toFixed(3)),
          end: Number(((wIdx + 1) * stepDur).toFixed(3)),
        });
      }
      sceneCaptionCues.push(cues);
    }

    return { bgPaths, sceneCaptionCues };
  } finally {
    await browser.close().catch(() => {});
  }
}

/**
 * Renders a complete, broadcast-grade 1080x1920 30fps Faceless Episode MP4:
 * - Real Free Neural AI Voice (or user's recorded My Own Voice)
 * - Exact speech-paced scenes (never cuts off a word!)
 * - 100% No-Copyright procedural stereo soundtrack with automatic voice ducking
 * - Soft transition swoosh SFX on every scene cut
 * - Word-by-word animated captions in the chosen caption style
 * - Automatic Pre-Publish QA Gate verifying resolution, A/V sync, loudness & black frames
 */
export async function renderFacelessEpisodeOnServer({
  title,
  niche,
  artStyle = "cinematic-4k",
  captionStyle = "bold-yellow",
  colorGrade = "warm-gold",
  voicePersona = "deep-cinematic",
  musicTrack = "olympus-rise",
  musicVolume = 0.28,
  sfxEnabled = true,
  scenes = [],
  customVoicePaths = [], // Optional per-scene custom recorded voice files (for "my-voice")
  watermark = "@VividlyVibe",
  customHashtags = "#kurd #slemany #kurdistan #erbil #hawler #suli #suly",
  youtubeHandle = "@VividlyVibe-16",
  onProgress,
}) {
  ensureAutopilotDirs();
  ensureFacelessDirs();
  if (!scenes.length) throw new Error("At least one scene script is required.");

  const workDir = mkdtempSync(join(tmpdir(), "rsm-faceless-"));
  const cleanup = () => {
    try {
      rmSync(workDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  };

  try {
    // 1. Synthesize (or load custom user) voiceover for every scene & measure exact duration
    const voiceTracks = [];
    const sceneDurations = [];
    let voiceEngineUsed = "neural";

    for (let i = 0; i < scenes.length; i++) {
      onProgress?.({ stage: `Synthesizing narrator voice for Scene ${i + 1}/${scenes.length}…`, progress: 0.06 + i * 0.06 });
      let voicePath = customVoicePaths?.[i] && existsSync(customVoicePaths[i]) ? customVoicePaths[i] : null;
      if (voicePath) {
        voiceEngineUsed = "my-voice";
      } else {
        const res = await synthesizeNeuralVoice(scenes[i], voicePersona === "my-voice" ? "deep-cinematic" : voicePersona);
        voicePath = res.filePath;
        voiceEngineUsed = res.engine;
      }
      const rawDur = await probeAudioDuration(voicePath);
      // Snap each scene to exact 30fps integer frames with natural 0.45s breathing room (minimum 3.8s per scene)
      const padded = Math.max(3.8, rawDur + 0.45);
      const exactFrames = Math.ceil(padded * FPS);
      const exactDur = exactFrames / FPS;
      voiceTracks.push({ path: voicePath, rawDur, exactDur, exactFrames });
      sceneDurations.push(exactDur);
    }

    const totalDuration = sceneDurations.reduce((a, b) => a + b, 0);
    const cutTimes = [];
    let acc = 0;
    for (let i = 0; i < sceneDurations.length - 1; i++) {
      acc += sceneDurations[i];
      cutTimes.push(acc);
    }

    // 2. Render ultra-HD procedural art scenes & word-by-word highlighted caption overlays
    onProgress?.({ stage: "Rendering 1080×1920 artwork & word-by-word captions…", progress: 0.34 });
    const seed = Math.abs(createHash("md5").update(title || "faceless").digest().readInt32BE(0)) % 9000 + 100;
    const { bgPaths, sceneCaptionCues } = await renderFacelessArtAndCaptions(workDir, {
      artStyle,
      captionStyle,
      colorGrade,
      scenes,
      seed,
      watermark,
      sceneDurations,
    });

    // 3. Render each scene video segment with smooth Ken Burns zoompan + word-timed captions + normalized voice PCM
    const segPaths = [];
    for (let i = 0; i < scenes.length; i++) {
      onProgress?.({
        stage: `Animating Ken Burns & syncing voice for Scene ${i + 1}/${scenes.length}…`,
        progress: 0.45 + (i / scenes.length) * 0.32,
      });
      const vt = voiceTracks[i];
      const cues = sceneCaptionCues[i];
      const segPath = join(workDir, `fseg-${i}.mkv`);

      // Smooth Ken Burns zoompan on single still 1240x2204 art (NO -loop 1 -> 10x faster!) + concat caption stream (1 single overlay!)
      const frames = vt.exactFrames;
      const panExprX = i % 2 === 0 ? `iw/2-(iw/zoom/2)+on*0.28` : `iw/2-(iw/zoom/2)-on*0.28`;
      const panExprY = i < 2 ? `ih/2-(ih/zoom/2)-on*0.18` : `ih/2-(ih/zoom/2)+on*0.18`;
      const dStr = vt.exactDur.toFixed(6);

      // Build lightweight FFmpeg concat list for this scene's timed word-by-word caption PNGs
      const capListPath = join(workDir, `caps-${i}.txt`);
      const capLines = [];
      cues.forEach((cue) => {
        const dur = Math.max(0.05, Number((cue.end - cue.start).toFixed(4)));
        capLines.push(`file '${cue.path.replace(/'/g, "'\\''")}'`);
        capLines.push(`duration ${dur}`);
      });
      if (cues.length) {
        capLines.push(`file '${cues[cues.length - 1].path.replace(/'/g, "'\\''")}'`);
      }
      writeFileSync(capListPath, capLines.join("\n"), "utf8");

      const inputs = ["-i", bgPaths[i], "-i", vt.path, "-f", "concat", "-safe", "0", "-i", capListPath];
      const filterParts = [
        `[0:v]zoompan=z='min(1.14,1+0.13*on/${frames})':x='${panExprX}':y='${panExprY}':d=${frames}:s=${W}x${H}:fps=${FPS},fade=t=in:st=0:d=0.14,setsar=1[vbg]`,
        `[2:v]fps=${FPS},format=rgba[vcap]`,
        `[vbg][vcap]overlay=0:0:format=auto:shortest=1,format=yuv420p[vout]`,
        // Voice audio normalized cleanly to -14 LUFS and exact frame-locked PCM sample length
        `[1:a:0]aresample=${SR}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=120|120,loudnorm=I=-14:TP=-1.5:LRA=9,apad=whole_dur=${dStr},atrim=0:${dStr}[aout]`,
      ];

      const res = await runFfmpeg([
        "-hide_banner",
        "-y",
        ...inputs,
        "-filter_complex",
        filterParts.join(";"),
        "-map",
        "[vout]",
        "-map",
        "[aout]",
        "-t",
        dStr,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "18",
        "-r",
        String(FPS),
        "-pix_fmt",
        "yuv420p",
        "-c:a",
        "pcm_s16le",
        "-ar",
        String(SR),
        "-ac",
        "2",
        segPath,
      ]);

      if (res.code !== 0 || !existsSync(segPath)) {
        const tail = res.stderr.split(/\r?\n/).filter(Boolean).slice(-5).join(" ");
        throw new Error(`Failed rendering Faceless scene ${i + 1}: ${tail}`);
      }
      segPaths.push(segPath);
    }

    // 4. Synthesize 100% No-Copyright Stereo Procedural Music + Transition Swoosh SFX WAV
    onProgress?.({ stage: `Synthesizing no-copyright "${musicTrack}" soundtrack & SFX…`, progress: 0.8 });
    const musicWavPath = join(workDir, "soundtrack.wav");
    synthesizeProceduralMusicWav(musicTrack, totalDuration, cutTimes, sfxEnabled, musicWavPath);

    // 5. Final Sync-Locked Master Assembly (Concat all scenes + Auto-Ducked Music under Crystal-Clear Voice!)
    onProgress?.({ stage: "Mixing Voice + Ducked Music & assembling 1080×1920 master…", progress: 0.86 });
    if (!existsSync(EXPORTS_DIR)) mkdirSync(EXPORTS_DIR, { recursive: true });
    const fileName = `faceless-${slugify(title || niche || "episode")}-${Date.now().toString(36)}.mp4`;
    const outPath = join(EXPORTS_DIR, fileName);

    const concatInputs = [];
    const concatTags = [];
    segPaths.forEach((p, idx) => {
      concatInputs.push("-i", p);
      concatTags.push(`[${idx}:v:0][${idx}:a:0]`);
    });
    const musicIdx = segPaths.length;
    concatInputs.push("-i", musicWavPath);

    const bgGain = Math.max(0.08, Math.min(0.6, Number(musicVolume) || 0.28)).toFixed(3);
    const totalStr = totalDuration.toFixed(6);
    // Sidechain ducking: music sits warmly under voice and ducks cleanly whenever narrator speaks!
    const masterFilter =
      `${concatTags.join("")}concat=n=${segPaths.length}:v=1:a=1[vout][voice_raw];` +
      `[voice_raw]asplit=2[voice_mix][voice_sc];` +
      `[${musicIdx}:a:0]volume=${bgGain},atrim=0:${totalStr},asetpts=PTS-STARTPTS[mus_base];` +
      `[mus_base][voice_sc]sidechaincompress=threshold=0.04:ratio=4.5:attack=15:release=240[mus_ducked];` +
      `[voice_mix][mus_ducked]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95,apad=whole_dur=${totalStr},atrim=0:${totalStr}[aout]`;

    const masterRes = await runFfmpeg([
      "-hide_banner",
      "-y",
      ...concatInputs,
      "-filter_complex",
      masterFilter,
      "-map",
      "[vout]",
      "-map",
      "[aout]",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "19",
      "-profile:v",
      "high",
      "-r",
      String(FPS),
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      String(SR),
      "-ac",
      "2",
      "-movflags",
      "+faststart",
      outPath,
    ]);

    if (masterRes.code !== 0 || !existsSync(outPath)) {
      const tail = masterRes.stderr.split(/\r?\n/).filter(Boolean).slice(-5).join(" ");
      throw new Error(`Failed assembling Faceless master MP4: ${tail}`);
    }

    // 6. Mandatory Pre-Publish Quality Assurance Gate
    onProgress?.({ stage: "Running Pre-Publish QA check (A/V sync, loudness & visuals)…", progress: 0.94 });
    const qa = await verifyRenderedVideo(outPath);
    if (!qa.passed) {
      throw new Error(`Faceless Pre-Publish QA failed: ${qa.issues.join(" | ")}`);
    }

    const userTags = normalizeHashtags(customHashtags);
    const nicheTag = `#${slugify(niche || "story", "story").replace(/-/g, "")}`;
    const ytTags = Array.from(new Set(["#Shorts", ...userTags, nicheTag, "#FacelessReels", "#Storytime", "#Viral"])).slice(0, 14);
    const ttTags = Array.from(new Set([...userTags, "#fyp", "#foryou", nicheTag, "#storytime", "#faceless"])).slice(0, 13);
    const cleanYtHandle = String(youtubeHandle || "@VividlyVibe-16").replace(/^@+/, "");
    const cleanTitle = String(title || "Faceless Story").trim();
    const social = {
      youtubeTitle: `${cleanTitle} #Shorts ${userTags.slice(0, 3).join(" ")}`.trim().slice(0, 99),
      tiktokCaption: `${cleanTitle} — Wait for the ending! Follow ${watermark} for Part 2 👇 ${ttTags.join(" ")}`.slice(0, 400),
      description: `✨ ${cleanTitle}\n\n${scenes.join(" ")}\n\n🔔 Subscribe for daily faceless stories:\nhttps://www.youtube.com/@${cleanYtHandle}?sub_confirmation=1\n\n${ytTags.join(" ")}`,
      hashtags: ytTags,
      tiktokHashtags: ttTags,
    };

    const size = statSync(outPath).size;
    onProgress?.({
      stage: `QA Passed (${qa.width}×${qa.height}, ${qa.duration}s, A/V drift ${qa.avDriftMs}ms, ${qa.meanVolumeDb}dB, voice=${voiceEngineUsed})!`,
      progress: 1,
    });

    return {
      filePath: outPath,
      fileName,
      size,
      duration: totalDuration,
      sceneDurations,
      voiceEngineUsed,
      qa,
      social,
    };
  } finally {
    cleanup();
  }
}
