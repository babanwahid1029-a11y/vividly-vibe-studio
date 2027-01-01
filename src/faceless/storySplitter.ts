import type { ArtStyleId, CaptionStyleId, ColorGradeId, MusicTrackId, VoicePersonaId } from "./types";

export interface StoryCategoryPreset {
  id: string;
  label: string;
  niche: string;
  themeKeywords: string;
  artStyle: ArtStyleId;
  captionStyle: CaptionStyleId;
  colorGrade: ColorGradeId;
  voicePersona: VoicePersonaId;
  musicTrack: MusicTrackId;
  tags: string[];
}

export const STORY_CATEGORY_PRESETS: StoryCategoryPreset[] = [
  {
    id: "scary",
    label: "Terrifying Story",
    niche: "Scary Stories",
    themeKeywords: "dark eerie night shadow",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    tags: ["#scarystories", "#horrortok", "#creepy", "#storytime"],
  },
  {
    id: "mythology",
    label: "Mythology",
    niche: "Mythology",
    themeKeywords: "ancient greek temple storm",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    tags: ["#mythology", "#ancientmyths", "#legends", "#storytime"],
  },
  {
    id: "history-war",
    label: "History & War",
    niche: "History",
    themeKeywords: "historic battlefield castle ancient",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "documentary",
    musicTrack: "lost-horizon",
    tags: ["#history", "#warhistory", "#documentary", "#historyfacts"],
  },
  {
    id: "children",
    label: "Children's / Bedtime",
    niche: "Children's Stories",
    themeKeywords: "magical fairy tale forest animals",
    artStyle: "3d-pixar",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "warm-storyteller",
    musicTrack: "lost-horizon",
    tags: ["#bedtimestory", "#kidsstory", "#fairytale", "#storytime"],
  },
  {
    id: "heist",
    label: "Famous Heist / Crime",
    niche: "Famous Heists",
    themeKeywords: "bank vault night mystery",
    artStyle: "dark-realism",
    captionStyle: "bold-yellow",
    colorGrade: "cold-noir",
    voicePersona: "crime-eric",
    musicTrack: "momentum-hook",
    tags: ["#truecrime", "#famousheists", "#mystery", "#storytime"],
  },
  {
    id: "anime",
    label: "Anime / Sci-Fi",
    niche: "Anime Stories",
    themeKeywords: "cyberpunk neon city night",
    artStyle: "vibrant-anime",
    captionStyle: "neon-violet",
    colorGrade: "neon-vivid",
    voicePersona: "viral-hook",
    musicTrack: "tokyo-2am",
    tags: ["#animestory", "#scifi", "#cyberpunk", "#storytime"],
  },
  {
    id: "kindness",
    label: "Acts of Kindness",
    niche: "Acts of Kindness",
    themeKeywords: "heartwarming sunrise people helping",
    artStyle: "cinematic-4k",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "warm-storyteller",
    musicTrack: "tokyo-2am",
    tags: ["#actsofkindness", "#wholesome", "#inspiring", "#storytime"],
  },
  {
    id: "custom",
    label: "Any Topic (Custom)",
    niche: "Viral Stories",
    themeKeywords: "cinematic dramatic landscape",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "cinematic",
    voicePersona: "news-punch",
    musicTrack: "momentum-hook",
    tags: ["#storytime", "#viralstory", "#fyp", "#shorts"],
  },
];

export interface SplitStoryPart {
  partNumber: number;
  totalParts: number;
  title: string;
  hook: string;
  scenes: [string, string, string, string];
  sceneVisualQueries: [string, string, string, string];
}

const STOP_WORDS = new Set([
  "the", "and", "that", "have", "for", "not", "with", "you", "this", "but", "his", "from", "they", "were", "been",
  "have", "their", "what", "when", "make", "like", "just", "know", "take", "into", "year", "your", "good", "some",
  "could", "them", "than", "then", "look", "only", "come", "over", "think", "also", "back", "after", "work", "first",
  "well", "even", "want", "because", "these", "give", "most", "very", "there", "where", "would", "about", "which",
  "through", "still", "never", "always", "every", "thing", "things", "something", "nothing", "anything", "everything",
  "someone", "anyone", "everyone", "nobody", "before", "while", "until", "again", "around", "inside", "outside",
  "suddenly", "slowly", "quickly", "quietly", "really", "actually", "literally", "started", "began", "looked",
  "heard", "felt", "thought", "said", "told", "asked", "replied", "whispered", "shouted", "walked", "turned",
  "stood", "went", "came", "made", "took", "found", "knew", "realized", "noticed", "remember", "follow", "part",
  "finale", "story", "next", "right", "below", "subscribe", "watch", "happened", "shocked", "moment", "seconds",
  "minutes", "hours", "days", "years", "today", "tonight", "once", "upon", "time", "long", "little", "small", "great",
  "large", "huge", "more", "much", "many", "such", "those", "here", "does", "did", "was", "are", "had", "has", "will",
  "can", "out", "off", "down", "all", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
]);

const HIGH_VISUAL_WORDS = new Set([
  "forest", "woods", "cabin", "house", "mansion", "castle", "palace", "temple", "church", "cathedral", "mosque",
  "basement", "attic", "hallway", "corridor", "door", "window", "stairs", "staircase", "mirror", "bedroom", "kitchen",
  "hospital", "asylum", "school", "library", "museum", "gallery", "bank", "vault", "tunnel", "bridge", "tower",
  "mountain", "volcano", "lava", "cave", "canyon", "cliff", "desert", "dune", "island", "beach", "ocean", "sea",
  "river", "lake", "waterfall", "pool", "swimming", "snow", "blizzard", "rain", "storm", "lightning", "thunder",
  "fog", "mist", "fire", "flames", "smoke", "ash", "moon", "stars", "galaxy", "space", "planet", "sun", "sunrise",
  "sunset", "night", "midnight", "city", "street", "alley", "subway", "train", "station", "airport", "plane",
  "ship", "boat", "submarine", "car", "truck", "road", "highway", "battlefield", "war", "soldier", "army", "tank",
  "knight", "warrior", "sword", "shield", "spear", "arrow", "cannon", "bomb", "trench", "fortress", "king", "queen",
  "emperor", "pharaoh", "pyramid", "roman", "viking", "samurai", "ninja", "titan", "god", "zeus", "dragon", "monster",
  "ghost", "shadow", "skeleton", "skull", "graveyard", "cemetery", "coffin", "demon", "vampire", "wolf", "bear",
  "lion", "tiger", "eagle", "owl", "raven", "crow", "cat", "dog", "puppy", "kitten", "bunny", "rabbit", "fox", "deer",
  "horse", "whale", "shark", "dolphin", "butterfly", "bird", "baby", "child", "children", "princess", "prince", "fairy",
  "wizard", "magic", "lantern", "candle", "lamp", "clock", "watch", "compass", "map", "book", "scroll", "letter",
  "bottle", "diamond", "gold", "crown", "treasure", "chest", "ring", "key", "lock", "camera", "phone", "computer",
  "robot", "neon", "garden", "flower", "tree", "park", "bakery", "bread", "violin", "piano", "music", "stage", "crowd",
  "painting", "frame", "statue", "ruins", "harbor", "lighthouse", "farm", "barn", "village", "camp", "tent", "campfire",
]);

/**
 * Extracts crisp 2-3 word concrete visual search terms from ANY narration sentence so the
 * server's CC0 / Public-Domain photography engine pulls a background that matches what is being said!
 */
export function extractVisualQueryFromSentence(sentence: string, fallbackTheme = "cinematic dramatic scene"): string {
  const words = sentence
    .toLowerCase()
    .replace(/[^a-z0-9\s'-]/g, " ")
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ""))
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  const visualHits: string[] = [];
  const nounHits: string[] = [];
  const seen = new Set<string>();

  for (const w of words) {
    if (seen.has(w)) continue;
    seen.add(w);
    if (HIGH_VISUAL_WORDS.has(w)) {
      visualHits.push(w);
    } else if (!/^\d+$/.test(w)) {
      nounHits.push(w);
    }
  }

  const themeTokens = fallbackTheme
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  const chosen = [...visualHits.slice(0, 3)];
  if (chosen.length < 2) {
    for (const n of nounHits) {
      if (chosen.length >= 2) break;
      chosen.push(n);
    }
  }
  if (chosen.length < 2) {
    for (const t of themeTokens) {
      if (chosen.length >= 2) break;
      if (!chosen.includes(t)) chosen.push(t);
    }
  }
  return chosen.slice(0, 3).join(" ") || fallbackTheme;
}

function splitIntoCleanSentences(rawText: string): string[] {
  const normalized = rawText
    .replace(/\r\n?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
  if (!normalized) return [];

  // Split by paragraph breaks and sentence-ending punctuation
  const rawSegments: string[] = [];
  for (const para of normalized.split("\n")) {
    const cleanPara = para.replace(/\s+/g, " ").trim();
    if (!cleanPara) continue;
    const sentences = cleanPara.match(/[^.!?]+(?:[.!?]+["'”’]?|$)/g) || [cleanPara];
    for (const s of sentences) {
      const trimmed = s.trim();
      if (trimmed) rawSegments.push(trimmed);
    }
  }

  // Split overly long sentences (> 26 words) cleanly on commas/semicolons/dashes so every scene reads naturally!
  const refined: string[] = [];
  for (const seg of rawSegments) {
    const words = seg.split(/\s+/).filter(Boolean);
    if (words.length <= 26) {
      refined.push(seg);
      continue;
    }
    const clauses = seg.split(/(?<=[,;—–])\s+/).filter(Boolean);
    let buf = "";
    for (const cl of clauses) {
      const candidate = buf ? `${buf} ${cl}` : cl;
      if (candidate.split(/\s+/).length > 22 && buf) {
        refined.push(buf.trim());
        buf = cl;
      } else {
        buf = candidate;
      }
    }
    if (buf.trim()) refined.push(buf.trim());
  }

  // If the user pasted a giant run-on sentence with zero punctuation, chunk cleanly every ~16 words
  const finalOut: string[] = [];
  for (const item of refined) {
    const w = item.split(/\s+/).filter(Boolean);
    if (w.length <= 28) {
      finalOut.push(item);
    } else {
      for (let i = 0; i < w.length; i += 16) {
        finalOut.push(w.slice(i, i + 16).join(" "));
      }
    }
  }
  return finalOut;
}

export function recommendPartCount(rawText: string): number {
  const words = rawText.trim().split(/\s+/).filter(Boolean).length;
  if (words <= 55) return 1;
  if (words <= 115) return 2;
  if (words <= 180) return 3;
  // ~55-65 words per crisp 28-38s Short -> 1,000 chars (~180 words) = 3-4 parts; 3,000 chars (~550 words) = 8-10 parts!
  return Math.max(2, Math.min(12, Math.round(words / 58)));
}

/**
 * Splits ANY pasted story text into 1..15 sequential multi-part vertical episodes (Part 1 -> Part 2 -> ... -> Part N Finale),
 * preserving 100% of the user's story across 4 narrated scenes per part + exact per-scene visual search keywords!
 */
export function splitStoryIntoParts(options: {
  rawText: string;
  title?: string;
  requestedParts: number | "auto";
  categoryPreset: StoryCategoryPreset;
  addCliffhangerCta?: boolean;
}): SplitStoryPart[] {
  const { rawText, title, requestedParts, categoryPreset, addCliffhangerCta = true } = options;
  const sentences = splitIntoCleanSentences(rawText);
  if (!sentences.length) return [];

  const totalWords = sentences.join(" ").split(/\s+/).filter(Boolean).length;
  const partCount =
    requestedParts === "auto"
      ? recommendPartCount(rawText)
      : Math.max(1, Math.min(15, Math.floor(requestedParts)));

  // Derive a punchy title from the first sentence if user didn't enter one
  const cleanTitle =
    (title || "").trim() ||
    sentences[0]
      .replace(/[^a-zA-Z0-9\s'-]/g, "")
      .split(/\s+/)
      .slice(0, 7)
      .join(" ")
      .trim() ||
    `${categoryPreset.label} Story`;

  // Ensure we have enough granular chunks so every part gets real story sentences (never blank!)
  let units = [...sentences];
  const minUnitsNeeded = partCount * (addCliffhangerCta && partCount > 1 ? 3 : 4);
  if (units.length < minUnitsNeeded && totalWords >= minUnitsNeeded * 4) {
    // Re-chunk cleanly by word budget across all words so even a short story can cleanly become 5, 6, or 10 parts!
    const allWords = sentences.join(" ").split(/\s+/).filter(Boolean);
    const perUnit = Math.max(4, Math.ceil(allWords.length / minUnitsNeeded));
    units = [];
    for (let i = 0; i < allWords.length; i += perUnit) {
      units.push(allWords.slice(i, i + perUnit).join(" "));
    }
  }

  // Distribute story units evenly by word weight across `partCount` parts
  const partBuckets: string[][] = Array.from({ length: partCount }, () => []);
  const targetWordsPerPart = totalWords / partCount;
  let curPart = 0;
  let curWords = 0;

  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    const uWords = u.split(/\s+/).filter(Boolean).length;
    const remainingParts = partCount - 1 - curPart;
    const remainingUnits = units.length - i;

    if (
      curPart < partCount - 1 &&
      partBuckets[curPart].length > 0 &&
      (curWords + uWords * 0.5 > targetWordsPerPart || remainingUnits <= remainingParts)
    ) {
      curPart++;
      curWords = 0;
    }
    partBuckets[curPart].push(u);
    curWords += uWords;
  }

  // Guarantee no empty bucket if story was very short
  for (let p = 0; p < partCount; p++) {
    if (!partBuckets[p].length) {
      partBuckets[p].push(units[Math.min(units.length - 1, p)] || sentences[0]);
    }
  }

  return partBuckets.map((bucket, idx) => {
    const partNumber = idx + 1;
    const isFinal = partNumber === partCount;
    const wantCtaSlot = addCliffhangerCta && partCount > 1;
    const storySlots = wantCtaSlot ? 3 : 4;

    // Pack bucket's sentences into `storySlots` balanced scenes
    let sceneLines: string[] = [];
    if (bucket.length <= storySlots) {
      // Split longest sentence if needed to fill all story slots cleanly
      const expanded = [...bucket];
      while (expanded.length < storySlots) {
        let longestIdx = 0;
        for (let k = 1; k < expanded.length; k++) {
          if (expanded[k].length > expanded[longestIdx].length) longestIdx = k;
        }
        const words = expanded[longestIdx].split(/\s+/).filter(Boolean);
        if (words.length < 8) break;
        const mid = Math.ceil(words.length / 2);
        expanded.splice(longestIdx, 1, words.slice(0, mid).join(" "), words.slice(mid).join(" "));
      }
      sceneLines = expanded;
    } else {
      // Merge consecutive sentences evenly into `storySlots` scenes
      const perSlot = bucket.length / storySlots;
      for (let s = 0; s < storySlots; s++) {
        const start = Math.floor(s * perSlot);
        const end = s === storySlots - 1 ? bucket.length : Math.floor((s + 1) * perSlot);
        sceneLines.push(bucket.slice(start, Math.max(start + 1, end)).join(" "));
      }
    }

    // Add Part 2+ lead-in naturally on scene 1 if multi-part
    if (partCount > 1 && partNumber > 1 && !/^part\s+/i.test(sceneLines[0])) {
      sceneLines[0] = isFinal
        ? `Part ${partNumber} finale — ${sceneLines[0]}`
        : `Part ${partNumber} — ${sceneLines[0]}`;
    }

    // Pad or add cliffhanger CTA as scene 4
    if (wantCtaSlot) {
      const cta = isFinal
        ? "That is how the story ended — follow right now so you never miss our next multi-part series."
        : `Follow right now for Part ${partNumber + 1} — what happens next will blow your mind.`;
      while (sceneLines.length < 3) {
        sceneLines.push(sceneLines[sceneLines.length - 1]);
      }
      sceneLines = [...sceneLines.slice(0, 3), cta];
    } else {
      while (sceneLines.length < 4) {
        sceneLines.push(
          isFinal
            ? "Follow right now so you never miss our next story."
            : `Follow right now for Part ${partNumber + 1}.`,
        );
      }
      sceneLines = sceneLines.slice(0, 4);
    }

    const scenes = sceneLines as [string, string, string, string];
    // Extract exact concrete visual search keywords from each scene; for CTA beat, inherit Scene 3's story context!
    const q0 = extractVisualQueryFromSentence(scenes[0], categoryPreset.themeKeywords);
    const q1 = extractVisualQueryFromSentence(scenes[1], categoryPreset.themeKeywords);
    const q2 = extractVisualQueryFromSentence(scenes[2], categoryPreset.themeKeywords);
    const q3 = wantCtaSlot
      ? extractVisualQueryFromSentence(scenes[2] + " " + scenes[0], categoryPreset.themeKeywords)
      : extractVisualQueryFromSentence(scenes[3], categoryPreset.themeKeywords);

    const partTitle =
      partCount === 1
        ? cleanTitle
        : isFinal
          ? `${cleanTitle} (Part ${partNumber} Finale)`
          : `${cleanTitle} (Part ${partNumber})`;

    return {
      partNumber,
      totalParts: partCount,
      title: partTitle,
      hook: scenes[0].slice(0, 96),
      scenes,
      sceneVisualQueries: [q0, q1, q2, q3],
    };
  });
}
