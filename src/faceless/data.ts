import type {
  ArtStyleId,
  CaptionStyleId,
  ColorGradeId,
  Episode,
  FacelessState,
  MusicTrackId,
  Series,
  SocialAccount,
  SocialPlatformId,
  VoicePersonaId,
} from "./types";

export const STORAGE_KEY = "faceless_studio_state_v1";

export const USER_DEFAULT_HASHTAGS = "#kurd #slemany #kurdistan #erbil #hawler #suli #suly";

export interface NichePreset {
  id: string;
  name: string;
  tagline: string;
  defaultArt: ArtStyleId;
  defaultCaption: CaptionStyleId;
  defaultVoice: VoicePersonaId;
  defaultTrack: MusicTrackId;
  defaultGrade: ColorGradeId;
  tags: string[];
}

export const NICHE_PRESETS: NichePreset[] = [
  {
    id: "mythology",
    name: "Mythology",
    tagline: "Ancient gods, forbidden prophecies & epic battles",
    defaultArt: "cinematic-4k",
    defaultCaption: "bold-yellow",
    defaultVoice: "deep-cinematic",
    defaultTrack: "olympus-rise",
    defaultGrade: "warm-gold",
    tags: ["#mythology", "#greekmythology", "#ancientgods", "#shorts", "#fyp"],
  },
  {
    id: "scary-stories",
    name: "Scary Stories",
    tagline: "Midnight encounters, true creepypasta & eerie twists",
    defaultArt: "dark-realism",
    defaultCaption: "crimson-thriller",
    defaultVoice: "suspense",
    defaultTrack: "midnight-fog",
    defaultGrade: "cold-noir",
    tags: ["#scarystories", "#horrortok", "#creepy", "#truescary", "#fyp"],
  },
  {
    id: "anime-stories",
    name: "Anime Stories",
    tagline: "Cyberpunk legends, hidden powers & plot twists",
    defaultArt: "vibrant-anime",
    defaultCaption: "neon-violet",
    defaultVoice: "viral-hook",
    defaultTrack: "tokyo-2am",
    defaultGrade: "neon-vivid",
    tags: ["#animestory", "#animeedit", "#cyberpunk", "#shorts", "#fyp"],
  },
  {
    id: "history",
    name: "History",
    tagline: "Untold empires, battlefield miracles & forgotten rulers",
    defaultArt: "oil-painting",
    defaultCaption: "minimal-white",
    defaultVoice: "documentary",
    defaultTrack: "lost-horizon",
    defaultGrade: "warm-gold",
    tags: ["#history", "#ancienthistory", "#historyfacts", "#documentary", "#fyp"],
  },
  {
    id: "famous-heists",
    name: "Famous Heists",
    tagline: "Mastermind vaults, impossible escapes & million-dollar mysteries",
    defaultArt: "dark-realism",
    defaultCaption: "bold-yellow",
    defaultVoice: "viral-hook",
    defaultTrack: "momentum-hook",
    defaultGrade: "cold-noir",
    tags: ["#famousheists", "#truecrime", "#mystery", "#storytime", "#fyp"],
  },
  {
    id: "biblical-stories",
    name: "Biblical Stories",
    tagline: "Timeless parables, ancient miracles & faith journeys",
    defaultArt: "oil-painting",
    defaultCaption: "minimal-white",
    defaultVoice: "deep-cinematic",
    defaultTrack: "lost-horizon",
    defaultGrade: "warm-gold",
    tags: ["#biblicalstories", "#faith", "#ancient", "#inspirational", "#fyp"],
  },
  {
    id: "viral-stories",
    name: "Viral Stories",
    tagline: "Unbelievable real-life twists people cannot stop sharing",
    defaultArt: "cinematic-4k",
    defaultCaption: "neon-violet",
    defaultVoice: "viral-hook",
    defaultTrack: "momentum-hook",
    defaultGrade: "cinematic",
    tags: ["#viralstory", "#didyouknow", "#mindblown", "#storytime", "#fyp"],
  },
  {
    id: "acts-of-kindness",
    name: "Acts of Kindness",
    tagline: "Heartwarming strangers, second chances & restored faith",
    defaultArt: "cinematic-4k",
    defaultCaption: "minimal-white",
    defaultVoice: "documentary",
    defaultTrack: "tokyo-2am",
    defaultGrade: "warm-gold",
    tags: ["#actsofkindness", "#wholesome", "#faithinhumanity", "#inspiring", "#fyp"],
  },
];

export const ART_STYLES: Array<{
  id: ArtStyleId;
  name: string;
  subtitle: string;
  badge: string;
  gradient: string;
}> = [
  {
    id: "cinematic-4k",
    name: "Cinematic 4K",
    subtitle: "Photorealistic sunbeams, epic depth & golden embers",
    badge: "Most Popular",
    gradient: "from-amber-500/30 via-orange-600/20 to-zinc-900",
  },
  {
    id: "3d-pixar",
    name: "3D Animated (Pixar)",
    subtitle: "Real-time 3D camera orbit, glowing floating crystals & studio lighting",
    badge: "3D Engine",
    gradient: "from-sky-500/35 via-violet-600/30 to-fuchsia-900/40",
  },
  {
    id: "3d-lego",
    name: "3D Brick World (Lego)",
    subtitle: "3D isometric stacked blocks, glossy studio rim lights & 3D parallax",
    badge: "3D Engine",
    gradient: "from-yellow-500/35 via-red-500/25 to-blue-900/40",
  },
  {
    id: "dark-realism",
    name: "Dark Realism",
    subtitle: "Midnight fog, moonlit silhouettes & thriller grit",
    badge: "High Retention",
    gradient: "from-slate-600/30 via-red-950/35 to-zinc-950",
  },
  {
    id: "vibrant-anime",
    name: "Vibrant Anime",
    subtitle: "Neon skyline glow, cel-shaded drama & petals",
    badge: "Gen-Z Hit",
    gradient: "from-violet-500/35 via-fuchsia-500/25 to-cyan-500/20",
  },
  {
    id: "oil-painting",
    name: "Classical Oil Painting",
    subtitle: "Chiaroscuro brushstrokes, baroque warmth & texture",
    badge: "Editorial",
    gradient: "from-yellow-700/30 via-amber-900/30 to-stone-950",
  },
];

export const CAPTION_STYLES: Array<{
  id: CaptionStyleId;
  name: string;
  sample: string;
  previewClass: string;
}> = [
  {
    id: "bold-yellow",
    name: "Bold Yellow Pop",
    sample: "ZEUS NEVER FORGAVE",
    previewClass: "text-yellow-300 font-black tracking-tight drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]",
  },
  {
    id: "neon-violet",
    name: "Neon Violet Box",
    sample: "THE PORTAL OPENED",
    previewClass: "bg-violet-600/90 text-white font-extrabold px-2.5 py-0.5 rounded-md shadow-[0_0_16px_rgba(139,92,246,0.7)]",
  },
  {
    id: "minimal-white",
    name: "Minimal Clean White",
    sample: "Rome fell in one night",
    previewClass: "text-white font-semibold tracking-wide bg-black/55 px-2.5 py-0.5 rounded-md",
  },
  {
    id: "crimson-thriller",
    name: "Crimson Thriller",
    sample: "DO NOT LOOK BEHIND",
    previewClass: "text-red-400 font-black uppercase tracking-wider drop-shadow-[0_2px_8px_rgba(220,38,38,0.8)]",
  },
];

export const COLOR_GRADES: Array<{ id: ColorGradeId; name: string; swatch: string }> = [
  { id: "cinematic", name: "Cinematic", swatch: "from-sky-500 to-amber-500" },
  { id: "warm-gold", name: "Warm Gold", swatch: "from-amber-400 to-orange-600" },
  { id: "cold-noir", name: "Cold Noir", swatch: "from-slate-400 to-indigo-900" },
  { id: "neon-vivid", name: "Neon Vivid", swatch: "from-violet-500 to-fuchsia-500" },
];

export const VOICE_PERSONAS: Array<{
  id: VoicePersonaId;
  name: string;
  description: string;
  pitch: number;
  rate: number;
  sampleLine: string;
  badge: string;
}> = [
  {
    id: "deep-cinematic",
    name: "Christopher · Deep Cinematic",
    description: "Free Neural AI trailer baritone for myths & legends",
    pitch: 0.8,
    rate: 0.94,
    sampleLine: "Before time had a name, three titans forged a weapon even Zeus feared.",
    badge: "Free Neural AI",
  },
  {
    id: "suspense",
    name: "Ryan · Suspense Thriller",
    description: "Free Neural AI eerie British narrator for mysteries & horror",
    pitch: 0.84,
    rate: 0.89,
    sampleLine: "At three twelve AM, the hallway camera detected footsteps outside my locked door.",
    badge: "Free Neural AI",
  },
  {
    id: "viral-hook",
    name: "Andrew · Viral Hook",
    description: "Free Neural AI fast punchy reader built for 3-second retention",
    pitch: 1.04,
    rate: 1.06,
    sampleLine: "Stop scrolling! You are about to hear the most unbelievable twist ever caught on record.",
    badge: "Free Neural AI",
  },
  {
    id: "documentary",
    name: "Sonia · Documentary",
    description: "Free Neural AI crisp storyteller for history & true stories",
    pitch: 0.98,
    rate: 0.97,
    sampleLine: "In the winter of 1453, an empire that stood for a thousand years changed forever.",
    badge: "Free Neural AI",
  },
  {
    id: "warm-storyteller",
    name: "Brian · Warm Storyteller",
    description: "Free Neural AI smooth natural voice for viral & kindness stories",
    pitch: 0.94,
    rate: 0.98,
    sampleLine: "One quiet moment of kindness changed a stranger's life forever.",
    badge: "Free Neural AI",
  },
  {
    id: "news-punch",
    name: "Guy · Punchy Facts",
    description: "Free Neural AI energetic narrator for mind-blowing facts & science",
    pitch: 1.0,
    rate: 1.04,
    sampleLine: "Scientists just discovered something under the ocean that rewrites human history.",
    badge: "Free Neural AI",
  },
  {
    id: "story-emma",
    name: "Emma · Expressive Story",
    description: "Free Neural AI warm female narrator for viral & anime stories",
    pitch: 1.02,
    rate: 1.0,
    sampleLine: "She bought a four dollar thrift frame and found a two million dollar masterpiece hidden inside.",
    badge: "Free Neural AI",
  },
  {
    id: "crime-eric",
    name: "Eric · True Crime & Heists",
    description: "Free Neural AI gritty narrator for famous heists & mysteries",
    pitch: 0.9,
    rate: 0.95,
    sampleLine: "They bypassed ten layers of diamond vault security using nothing but a can of hairspray.",
    badge: "Free Neural AI",
  },
  {
    id: "my-voice",
    name: "My Own Voice",
    description: "Record your own voice via mic or upload an MP3/WAV narration",
    pitch: 1.0,
    rate: 1.0,
    sampleLine: "Record or upload your own voice sample in the Voice Lab.",
    badge: "Custom Mic",
  },
];

export function getStaticVoiceSampleUrl(id: VoicePersonaId): string | null {
  if (id === "my-voice") return null;
  return `${import.meta.env.BASE_URL}faceless-voices/${id}.wav`;
}

export const MUSIC_TRACKS: Array<{
  id: MusicTrackId;
  name: string;
  genre: string;
  bpm: number;
  mood: string;
}> = [
  { id: "olympus-rise", name: "Olympus Rise", genre: "Cinematic Pulse", bpm: 100, mood: "Epic · Bass Ostinato" },
  { id: "midnight-fog", name: "Midnight Fog", genre: "Dark Thriller", bpm: 76, mood: "Eerie · Heartbeat & Chimes" },
  { id: "tokyo-2am", name: "Tokyo 2AM", genre: "Lo-Fi Chill Beat", bpm: 84, mood: "Warm · Jazzy 7th Chords" },
  { id: "momentum-hook", name: "Momentum Hook", genre: "Upbeat Viral", bpm: 116, mood: "Energetic · Plucked Arp" },
  { id: "lost-horizon", name: "Lost Horizon", genre: "Ambient Harp", bpm: 88, mood: "Ethereal · Pentatonic Harp" },
];

export const LANGUAGES = ["English (US)", "English (UK)", "Spanish", "French", "German", "Arabic", "Kurdish (Sorani)"];

const SCRIPT_BANK: Record<string, Array<{ title: string; hook: string; scenes: [string, string, string, string] }>> = {
  Mythology: [
    {
      title: "The God Zeus Secretly Feared",
      hook: "Even Zeus refused to speak this titan's name…",
      scenes: [
        "Even Zeus, king of Olympus, trembled when the sky turned black over Mount Othrys.",
        "Deep beneath Tartarus slept Typhon, a storm-born giant taller than the highest peaks.",
        "With one roar he scattered the Olympians across the Nile until only Athena stood firm.",
        "In the final clash under Mount Etna, Zeus buried the monster whose fire still erupts today.",
      ],
    },
    {
      title: "Why Poseidon Cursed Atlantis",
      hook: "One broken oath sank an entire golden empire…",
      scenes: [
        "Atlantis was built as a paradise of rings, bronze towers, and endless ocean wealth.",
        "Every ten years its kings swore a sacred oath before Poseidon's golden altar.",
        "When greed blinded their hearts, they marched to conquer Athens and mocked the sea.",
        "In a single violent night of waves and thunder, Poseidon reclaimed the island forever.",
      ],
    },
    {
      title: "The Secret of Hades' Invisible Helm",
      hook: "This one relic won the war of the gods…",
      scenes: [
        "Before the lightning bolt existed, the Cyclopes forged an even deadlier secret weapon.",
        "The Helm of Darkness made Hades completely invisible to both mortals and immortal eyes.",
        "Slipping past the Titan guards, he shattered their weapons before dawn even broke.",
        "Without that unseen shadow, Olympus would never have ruled the heavens.",
      ],
    },
  ],
  "Scary Stories": [
    {
      title: "The Cabin Camera at 3:12 AM",
      hook: "Never check the backyard camera twice at 3 AM…",
      scenes: [
        "My cabin motion sensor buzzed at three twelve AM during a silent blizzard in Maine.",
        "On the live feed, a tall figure stood frozen outside the porch staring straight into the lens.",
        "I locked every bolt and checked the snow at sunrise, expecting deep footprints in the yard.",
        "There wasn't a single mark outside, only wet boot prints leading down my basement stairs.",
      ],
    },
    {
      title: "The Last Train That Never Stopped",
      hook: "Five passengers boarded the 11:59 train—only four stepped off…",
      scenes: [
        "On a rainy November night, I boarded the final subway car with four silent strangers.",
        "Halfway through the tunnel, the lights flickered out and the station names turned blank.",
        "A voice whispered my exact childhood address from the empty seat directly across from me.",
        "When the doors finally hissed open, the platform clock showed I had been missing for three hours.",
      ],
    },
    {
      title: "Don't Answer the Knock After Midnight",
      hook: "It sounded exactly like my sister's voice…",
      scenes: [
        "Three soft knocks echoed from the front porch while the wind howled through the pines.",
        "My sister called out asking me to unlock the latch because she had forgotten her keys.",
        "My hand was already turning the deadbolt when my phone lit up with a FaceTime call.",
        "It was my sister calling from her college dorm two hundred miles away—telling me not to open it.",
      ],
    },
  ],
  "Anime Stories": [
    {
      title: "The Zero-Rank Swordsman of Neo-Tokyo",
      hook: "Everyone laughed at his rusted blade until the sky split…",
      scenes: [
        "Above the neon rain of Sector Nine, the academy ranked Ren dead last without a single spark.",
        "When a crimson rift tore open the Shibuya skyline, every S-rank hero froze in terror.",
        "Ren stepped forward, drew his cracked iron blade, and whispered one forbidden technique.",
        "In a single violet flash, the storm vanished and every guild finally learned his real name.",
      ],
    },
    {
      title: "The Girl Who Remembered Tomorrow",
      hook: "She had sixty seconds to save a stranger from destiny…",
      scenes: [
        "Every time the midnight train passed the sakura bridge, Hana saw tomorrow's disaster first.",
        "Tonight her vision showed the glowing clocktower collapsing right over the lantern festival.",
        "Sprinting across neon rooftops, she raced the final chime with sparks trailing her shoes.",
        "One second before midnight, she caught the falling core and rewrote the entire city's fate.",
      ],
    },
  ],
  History: [
    {
      title: "The Library That Cost Us 1,000 Years",
      hook: "What humanity lost in one fire still haunts historians…",
      scenes: [
        "In ancient Alexandria stood half a million scrolls gathered from every ship that docked.",
        "Scholars there calculated the Earth's circumference and sketched early steam engines in ink.",
        "Through centuries of siege, fire, and neglect, priceless blueprints vanished into golden ash.",
        "Historians still wonder how far ahead our world would be if those doors had never burned.",
      ],
    },
    {
      title: "How One Soldier Delayed an Empire",
      hook: "One wooden bridge held back an entire army…",
      scenes: [
        "At Stamford Bridge in 1066, an exhausted northern force faced a surprise English charge.",
        "A single towering warrior stepped onto the narrow timber crossing holding only a battle axe.",
        "For nearly an hour he turned back wave after wave while his allies formed a shield wall.",
        "Even his enemies recorded his courage in their chronicles centuries after the battle ended.",
      ],
    },
  ],
  "Famous Heists": [
    {
      title: "The 100-Million Diamond Vault Trick",
      hook: "They beat ten layers of security with a roll of hairspray…",
      scenes: [
        "Beneath Antwerp's diamond district sat a vault protected by radar, heat sensors, and steel.",
        "For two years, a quiet Italian tenant rented an office upstairs and studied every guard shift.",
        "Using simple hairspray on infrared beams and tape over light switches, his crew walked right in.",
        "By Monday morning, over one hundred million dollars in gems had vanished without a single alarm.",
      ],
    },
  ],
  "Biblical Stories": [
    {
      title: "Five Smooth Stones Against a Giant",
      hook: "Nobody believed a shepherd could stand in that valley…",
      scenes: [
        "For forty days an armored champion challenged the entire valley while seasoned soldiers hid.",
        "A young shepherd refused the king's heavy bronze armor and walked down to the clear stream.",
        "He chose five smooth river stones, trusting quiet courage over the size of the blade.",
        "With one fearless swing of his sling, the giant fell and the valley echoed with victory.",
      ],
    },
  ],
  "Viral Stories": [
    {
      title: "The Lost Painting Bought for $4",
      hook: "A thrift store frame hid a museum masterpiece…",
      scenes: [
        "At a rainy Sunday flea market, a shopper paid four dollars just for an old wooden frame.",
        "Back home, the cardboard backing tore loose and revealed a folded canvas tucked inside.",
        "Art experts froze when carbon tests matched a vanished nineteenth-century masterwork.",
        "Six months later that four-dollar find auctioned for over two million dollars.",
      ],
    },
  ],
  "Acts of Kindness": [
    {
      title: "The Diner Tip That Changed a Life",
      hook: "One quiet conversation turned a stranger's hardest week around…",
      scenes: [
        "A single mom working the double night shift smiled through exhaustion to serve an elderly guest.",
        "He noticed her patched shoes and gently asked what she dreamed of studying one day.",
        "When she returned to clear his coffee mug, an envelope sat folded beneath the napkin.",
        "Inside was enough to cover her nursing tuition and a note reading: never stop helping others.",
      ],
    },
  ],
};

export function generateScriptForNiche(
  niche: string,
  customTopic = "",
  variationIndex = 0,
): { title: string; hook: string; scenes: [string, string, string, string]; hashtags: string; postCaption: string } {
  const cleanTopic = customTopic.trim();
  const preset = NICHE_PRESETS.find((n) => n.name.toLowerCase() === niche.toLowerCase());
  const bank = SCRIPT_BANK[preset?.name || ""] || SCRIPT_BANK["Viral Stories"];
  const picked = bank[Math.abs(variationIndex) % bank.length];

  const baseTags = preset ? preset.tags : ["#facelessreels", "#storytime", "#viral", "#shorts", "#fyp"];
  const hashtags = Array.from(new Set([...USER_DEFAULT_HASHTAGS.split(" "), ...baseTags])).join(" ");

  if (cleanTopic) {
    const title = cleanTopic.length > 52 ? `${cleanTopic.slice(0, 49)}…` : cleanTopic;
    const hook = `Wait until you hear the truth about ${cleanTopic}…`;
    const scenes: [string, string, string, string] = [
      `Most people have no idea what really happened with ${cleanTopic}.`,
      `It began quietly, hidden behind details that almost everyone missed at first glance.`,
      `Then one unexpected turning point changed the entire story in a matter of seconds.`,
      `Follow for Part 2 and drop your thoughts on ${cleanTopic} in the comments below.`,
    ];
    return {
      title,
      hook,
      scenes,
      hashtags,
      postCaption: `${hook} Follow @VividlyVibe for daily stories! 👇 ${hashtags}`,
    };
  }

  return {
    title: picked.title,
    hook: picked.hook,
    scenes: [...picked.scenes] as [string, string, string, string],
    hashtags,
    postCaption: `${picked.hook} Follow @VividlyVibe for Part 2! 👇 ${hashtags}`,
  };
}

export function generateMultiPartScripts(
  niche: string,
  customTopic = "",
  totalParts = 3,
): Array<{ partNumber: number; totalParts: number; title: string; hook: string; scenes: [string, string, string, string]; hashtags: string; postCaption: string }> {
  const base = generateScriptForNiche(niche, customTopic, 0);
  const subject = customTopic.trim() || base.title;
  const preset = NICHE_PRESETS.find((n) => n.name.toLowerCase() === niche.toLowerCase());
  const baseTags = preset ? preset.tags : ["#facelessreels", "#storytime", "#viral", "#shorts", "#fyp"];
  const hashtags = Array.from(new Set([...USER_DEFAULT_HASHTAGS.split(" "), ...baseTags, "#part1", "#series"])).join(" ");

  const parts: Array<{ partNumber: number; totalParts: number; title: string; hook: string; scenes: [string, string, string, string]; hashtags: string; postCaption: string }> = [
    {
      partNumber: 1,
      totalParts,
      title: `${subject} (Part 1)`,
      hook: `Part 1: Everything started with one warning nobody believed…`,
      scenes: [
        base.scenes[0],
        base.scenes[1],
        `Nobody realized the real threat had already crossed the threshold in the dark.`,
        `Follow right now for Part 2 — what happened thirty seconds later changed everything.`,
      ],
      hashtags,
      postCaption: `PART 1 of ${totalParts}: ${base.hook} Follow @VividlyVibe for Part 2! 👇 ${hashtags}`,
    },
    {
      partNumber: 2,
      totalParts,
      title: `${subject} (Part 2)`,
      hook: `Part 2: The exact moment everything went wrong…`,
      scenes: [
        `Part two — continuing straight from where we left off.`,
        base.scenes[2],
        `Every witness froze as the impossible twist unfolded right in front of them.`,
        `Tap follow for the Part 3 Finale — you will never guess how this ends.`,
      ],
      hashtags: hashtags.replace("#part1", "#part2"),
      postCaption: `PART 2 of ${totalParts}: Things just took an insane turn! Follow @VividlyVibe for Part 3 Finale 👇 ${hashtags.replace("#part1", "#part2")}`,
    },
    {
      partNumber: 3,
      totalParts,
      title: `${subject} (Part 3 · Finale)`,
      hook: `Part 3 Finale: The shocking ending nobody saw coming…`,
      scenes: [
        `Part three finale — here is how the legend finally ended.`,
        base.scenes[3],
        `To this day, people still debate what really happened in those final moments.`,
        `Drop your rating from one to ten below and follow for tomorrow's new three-part story.`,
      ],
      hashtags: hashtags.replace("#part1", "#part3"),
      postCaption: `PART 3 FINALE: Did you see that ending coming?! Comment 1–10 & follow @VividlyVibe 👇 ${hashtags.replace("#part1", "#part3")}`,
    },
  ];
  return parts.slice(0, Math.max(1, Math.min(3, totalParts)));
}

export function buildSrtFromEpisode(ep: Episode): string {
  const fmt = (sec: number) => {
    const s = Math.floor(sec);
    const ms = Math.round((sec - s) * 1000);
    const hh = String(Math.floor(s / 3600)).padStart(2, "0");
    const mm = String(Math.floor((s % 3600) / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${hh}:${mm}:${ss},${String(ms).padStart(3, "0")}`;
  };
  return ep.scenes
    .map((line, i) => `${i + 1}\n${fmt(i * 4)} --> ${fmt((i + 1) * 4)}\n${line.trim()}\n`)
    .join("\n");
}

export function createInitialFacelessState(): FacelessState {
  const now = new Date().toISOString();

  const sMyth: Series = {
    id: "ser-mythology",
    title: "Olympus Untold",
    niche: "Mythology",
    customTopic: "",
    duration: "30–40s",
    language: "English (US)",
    cadence: "Daily",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    tiktokSoundUrl: "",
    platforms: ["tiktok", "youtube"],
    publishTime: "18:00",
    publishMode: "autopilot",
    active: true,
    createdAt: now,
  };

  const sScary: Series = {
    id: "ser-scary",
    title: "3AM Unexplained",
    niche: "Scary Stories",
    customTopic: "",
    duration: "30–40s",
    language: "English (US)",
    cadence: "Daily",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    tiktokSoundUrl: "",
    platforms: ["tiktok", "instagram", "youtube"],
    publishTime: "21:30",
    publishMode: "autopilot",
    active: true,
    createdAt: now,
  };

  const sAnime: Series = {
    id: "ser-anime",
    title: "Neo-Tokyo Legends",
    niche: "Anime Stories",
    customTopic: "",
    duration: "30–40s",
    language: "English (US)",
    cadence: "Twice Daily",
    artStyle: "vibrant-anime",
    captionStyle: "neon-violet",
    colorGrade: "neon-vivid",
    voicePersona: "viral-hook",
    musicTrack: "tokyo-2am",
    tiktokSoundUrl: "",
    platforms: ["tiktok", "youtube"],
    publishTime: "16:00",
    publishMode: "autopilot",
    active: true,
    createdAt: now,
  };

  const sHistory: Series = {
    id: "ser-history",
    title: "Lost Empires Archive",
    niche: "History",
    customTopic: "",
    duration: "60–70s",
    language: "English (UK)",
    cadence: "3x Weekly",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "documentary",
    musicTrack: "lost-horizon",
    tiktokSoundUrl: "",
    platforms: ["youtube", "instagram"],
    publishTime: "20:00",
    publishMode: "review",
    active: true,
    createdAt: now,
  };

  const m1 = generateScriptForNiche("Mythology", "", 0);
  const sc1 = generateScriptForNiche("Scary Stories", "", 0);
  const an1 = generateScriptForNiche("Anime Stories", "", 0);
  const hi1 = generateScriptForNiche("History", "", 0);
  const m2 = generateScriptForNiche("Mythology", "", 1);

  const episodes: Episode[] = [
    {
      id: "ep-myth-1",
      seriesId: sMyth.id,
      number: 1,
      title: m1.title,
      hook: m1.hook,
      artStyle: "cinematic-4k",
      captionStyle: "bold-yellow",
      colorGrade: "warm-gold",
      voicePersona: "deep-cinematic",
      musicTrack: "olympus-rise",
      scenes: m1.scenes,
      postCaption: m1.postCaption,
      hashtags: m1.hashtags,
      status: "Ready",
      scheduledFor: "Today · 18:00",
      createdAt: now,
      seed: 101,
    },
    {
      id: "ep-scary-1",
      seriesId: sScary.id,
      number: 1,
      title: sc1.title,
      hook: sc1.hook,
      artStyle: "dark-realism",
      captionStyle: "crimson-thriller",
      colorGrade: "cold-noir",
      voicePersona: "suspense",
      musicTrack: "midnight-fog",
      scenes: sc1.scenes,
      postCaption: sc1.postCaption,
      hashtags: sc1.hashtags,
      status: "Scheduled",
      scheduledFor: "Today · 21:30",
      createdAt: now,
      seed: 202,
    },
    {
      id: "ep-anime-1",
      seriesId: sAnime.id,
      number: 1,
      title: an1.title,
      hook: an1.hook,
      artStyle: "vibrant-anime",
      captionStyle: "neon-violet",
      colorGrade: "neon-vivid",
      voicePersona: "viral-hook",
      musicTrack: "tokyo-2am",
      scenes: an1.scenes,
      postCaption: an1.postCaption,
      hashtags: an1.hashtags,
      status: "Scheduled",
      scheduledFor: "Tomorrow · 16:00",
      createdAt: now,
      seed: 303,
    },
    {
      id: "ep-history-1",
      seriesId: sHistory.id,
      number: 1,
      title: hi1.title,
      hook: hi1.hook,
      artStyle: "oil-painting",
      captionStyle: "minimal-white",
      colorGrade: "warm-gold",
      voicePersona: "documentary",
      musicTrack: "lost-horizon",
      scenes: hi1.scenes,
      postCaption: hi1.postCaption,
      hashtags: hi1.hashtags,
      status: "Ready",
      scheduledFor: "Tomorrow · 20:00",
      createdAt: now,
      seed: 404,
    },
    {
      id: "ep-myth-2",
      seriesId: sMyth.id,
      number: 2,
      title: m2.title,
      hook: m2.hook,
      artStyle: "cinematic-4k",
      captionStyle: "bold-yellow",
      colorGrade: "cinematic",
      voicePersona: "deep-cinematic",
      musicTrack: "olympus-rise",
      scenes: m2.scenes,
      postCaption: m2.postCaption,
      hashtags: m2.hashtags,
      status: "Posted",
      scheduledFor: "Yesterday · 18:00",
      createdAt: now,
      seed: 505,
    },
  ];

  const accounts: Record<SocialPlatformId, SocialAccount> = {
    tiktok: {
      id: "tiktok",
      name: "TikTok",
      connected: true,
      handle: "@vividly.vibe",
      followers: "Connected · Auto-Post Active",
    },
    instagram: {
      id: "instagram",
      name: "Instagram Reels",
      connected: false,
      handle: "",
      followers: "Not connected",
    },
    youtube: {
      id: "youtube",
      name: "YouTube Shorts",
      connected: true,
      handle: "@VividlyVibe-16",
      followers: "Connected · Auto-Post Active",
    },
  };

  return {
    series: [sMyth, sScary, sAnime, sHistory],
    episodes,
    accounts,
    selectedSeriesId: sMyth.id,
    selectedEpisodeId: "ep-myth-1",
  };
}

export function loadFacelessState(): FacelessState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialFacelessState();
    const parsed = JSON.parse(raw) as Partial<FacelessState>;
    if (!Array.isArray(parsed.series) || !parsed.series.length || !Array.isArray(parsed.episodes)) {
      return createInitialFacelessState();
    }
    const fallback = createInitialFacelessState();
    return {
      series: parsed.series,
      episodes: parsed.episodes,
      accounts: { ...fallback.accounts, ...(parsed.accounts || {}) },
      selectedSeriesId: parsed.selectedSeriesId || parsed.series[0].id,
      selectedEpisodeId: parsed.selectedEpisodeId || parsed.episodes[0]?.id || fallback.selectedEpisodeId,
    };
  } catch {
    return createInitialFacelessState();
  }
}

export function saveFacelessState(state: FacelessState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* quota ignored */
  }
}
