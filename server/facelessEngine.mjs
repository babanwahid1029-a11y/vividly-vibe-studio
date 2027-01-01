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
import { FACELESS_ART_CACHE_DIR, FACELESS_TTS_CACHE_DIR, ensureFacelessDirs } from "./facelessStore.mjs";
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
    sample: "Before time had a name, three titans forged a weapon even Zeus feared.",
  },
  suspense: {
    voice: "en-GB-RyanNeural",
    rate: "-8%",
    pitch: "-6Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: -2,
    label: "Ryan · Suspense Thriller",
    sample: "At three twelve AM, the hallway camera detected footsteps outside my locked door.",
  },
  "viral-hook": {
    voice: "en-US-AndrewNeural",
    rate: "+4%",
    pitch: "+0Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: 1,
    label: "Andrew · Viral Hook",
    sample: "Stop scrolling! You are about to hear the most unbelievable twist ever caught on record.",
  },
  documentary: {
    voice: "en-GB-SoniaNeural",
    rate: "-3%",
    pitch: "+0Hz",
    sapiVoice: "Microsoft Zira Desktop",
    sapiRate: 0,
    label: "Sonia · Documentary",
    sample: "In the winter of 1453, an empire that stood for a thousand years changed forever.",
  },
  "warm-storyteller": {
    voice: "en-US-BrianNeural",
    rate: "-2%",
    pitch: "-2Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: 0,
    label: "Brian · Warm Storyteller",
    sample: "One quiet moment of kindness changed a stranger's life forever.",
  },
  "news-punch": {
    voice: "en-US-GuyNeural",
    rate: "+4%",
    pitch: "+0Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: 1,
    label: "Guy · Punchy Facts",
    sample: "Scientists just discovered something under the ocean that rewrites human history.",
  },
  "story-emma": {
    voice: "en-US-AriaNeural",
    rate: "+0%",
    pitch: "+0Hz",
    sapiVoice: "Microsoft Zira Desktop",
    sapiRate: 0,
    label: "Emma · Expressive Story",
    sample: "She bought a four dollar thrift frame and found a two million dollar masterpiece hidden inside.",
  },
  "crime-eric": {
    voice: "en-US-EricNeural",
    rate: "-4%",
    pitch: "-3Hz",
    sapiVoice: "Microsoft David Desktop",
    sapiRate: -1,
    label: "Eric · True Crime & Heists",
    sample: "They bypassed ten layers of diamond vault security using nothing but a can of hairspray.",
  },
};

export const FACELESS_SCRIPT_BANK = [
  // === MYTHOLOGY (Cinematic 4K · Christopher Deep Cinematic · Olympus Rise) ===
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
    sceneVisuals: ["local:myth-1.jpg", "local:myth-2.jpg", "local:myth-3.jpg", "query:volcano lava eruption night"],
    partScripts: {
      1: {
        scenes: [
          "Even Zeus, king of Olympus, gripped his golden thunderbolt on the mountain peak as black lightning tore the sky above his marble temple.",
          "Deep beneath the cracked earth, a monstrous titan made of roaring magma and storm clouds named Typhon had just awakened.",
          "Taller than Mount Olympus itself, Typhon's burning roar shook the heavens and sent even the immortal gods retreating in terror.",
          "Zeus knew one mistake meant the fall of Olympus — follow right now for Part 2 to see who dared stand against him.",
        ],
        visuals: ["local:myth-1.jpg", "local:myth-2.jpg", "local:myth-2.jpg", "local:myth-1.jpg"],
      },
      2: {
        scenes: [
          "Part two — as the fire giant Typhon stormed across the heavens, every Olympian fled in terror except one fearless warrior.",
          "Standing alone on the crashing sea cliffs in gleaming bronze armor, Athena gripped her spear and Gorgon shield without flinching.",
          "She called out to Zeus above the roaring ocean waves, reminding him that Olympus would fall forever if its king did not fight back.",
          "Her challenge ignited Zeus's fury — tap follow for the Part 3 Finale to witness the final clash that still erupts today.",
        ],
        visuals: ["local:myth-2.jpg", "local:myth-3.jpg", "local:myth-3.jpg", "local:myth-1.jpg"],
      },
      3: {
        scenes: [
          "Part three finale — Zeus returned through the storm clouds and hurled a hundred blinding golden thunderbolts straight down at Typhon.",
          "The lava titan roared back with hurricanes of fire, turning the entire mountain horizon into molten ash and thunder.",
          "With one final shattering strike, Zeus hurled Mount Etna right on top of Typhon, trapping the monster beneath a roaring volcano forever.",
          "Even today, legend says Mount Etna's glowing eruptions are Typhon still fighting below — follow for tomorrow's next three-part myth.",
        ],
        visuals: ["local:myth-1.jpg", "local:myth-2.jpg", "query:volcano lava eruption night", "local:myth-3.jpg"],
      },
    },
    tags: ["#mythology", "#greekmythology", "#ancientgods", "#storytime"],
  },
  {
    niche: "Mythology",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    title: "Why Poseidon Sank Atlantis in One Night",
    hook: "One broken oath erased a golden empire beneath the sea…",
    scenes: [
      "Atlantis stood as a golden fortress of bronze rings, crystal canals, and endless wealth.",
      "Every decade its kings swore a sacred oath before Poseidon's towering sea temple.",
      "When pride blinded their rulers, they marched to conquer Athens and mocked the ocean god.",
      "In a single night of earthquakes and tidal waves, Poseidon pulled Atlantis beneath the abyss forever.",
    ],
    sceneVisuals: ["local:history-4.jpg", "query:greek temple ocean statue", "local:myth-3.jpg", "query:ocean storm waves"],
    tags: ["#mythology", "#atlantis", "#poseidon", "#ancientmyths"],
  },
  {
    niche: "Mythology",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "cinematic",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    title: "The Secret Weapon Hades Used to Win the War",
    hook: "This invisible relic defeated the Titans before dawn…",
    scenes: [
      "Before Zeus ever held the thunderbolt, the Cyclopes forged an even deadlier secret relic.",
      "The Helm of Darkness turned Hades completely invisible to both mortals and immortal Titans.",
      "Slipping silently behind enemy lines, he shattered the Titans' weapons before sunrise.",
      "Without Hades' unseen shadow strike, Olympus would never have ruled the heavens.",
    ],
    sceneVisuals: ["local:myth-1.jpg", "query:ancient greek helmet bronze", "local:myth-2.jpg", "local:myth-3.jpg"],
    tags: ["#mythology", "#hades", "#greekmyths", "#legends"],
  },
  {
    niche: "Mythology",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "olympus-rise",
    title: "The Curse of Prometheus and the Stolen Fire",
    hook: "One forbidden spark gave humanity everything and cost him eternity…",
    scenes: [
      "When humanity shivered in endless winter, Zeus forbade the gods from sharing sacred fire.",
      "Prometheus climbed Mount Olympus under storm clouds and hid a single glowing ember in a reed.",
      "With that stolen spark, mortals forged iron, lit cities, and rose beyond the beasts.",
      "Enraged, Zeus chained Prometheus to the cliffs of Caucasus—yet the fire could never be taken back.",
    ],
    sceneVisuals: ["local:myth-1.jpg", "query:fire flames embers dark", "query:blacksmith iron forge fire", "query:mountain cliff storm clouds"],
    tags: ["#mythology", "#prometheus", "#zeus", "#epicstories"],
  },

  // === SCARY STORIES (Dark Realism · Ryan Suspense Thriller · Midnight Fog) ===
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
    sceneVisuals: ["local:scary-1.jpg", "local:scary-2.jpg", "local:scary-3.jpg", "local:scary-4.jpg"],
    partScripts: {
      1: {
        scenes: [
          "At three twelve AM, my phone buzzed with a motion alert from our isolated log cabin buried deep inside a freezing Maine forest.",
          "I opened the porch security camera and froze — a tall dark silhouette was standing motionless in the snow right below our wooden steps.",
          "It never knocked, never moved an inch, and never turned away — it just stood staring dead center into the porch camera lens.",
          "I locked every bolt inside the cabin — follow right now for Part 2 because what I saw at sunrise still gives me chills.",
        ],
        visuals: ["local:scary-1.jpg", "local:scary-2.jpg", "local:scary-4.jpg", "local:scary-1.jpg"],
      },
      2: {
        scenes: [
          "Part two — for forty terrifying minutes I watched that dark figure outside my snowy cabin porch until the security feed cut to black.",
          "When pale blue sunrise finally broke over the frozen pine trees, I slowly unlocked the door expecting deep boot tracks across the yard.",
          "My stomach dropped instantly — the entire field of fresh snow from our wooden porch to the dark trees was completely smooth and untouched.",
          "Nothing had walked away into the forest — tap follow for the Part 3 Finale to hear where the footprints actually led.",
        ],
        visuals: ["local:scary-2.jpg", "local:scary-3.jpg", "local:scary-3.jpg", "local:scary-4.jpg"],
      },
      3: {
        scenes: [
          "Part three finale — staring across the spotless snow outside our cabin porch, I tried to convince myself the security camera had glitched.",
          "Then I stepped back inside the quiet cabin and noticed a glistening trail of melted snow water across the wooden hallway floor.",
          "The wet boot prints did not start at the front door — they started inside the coat closet and led straight down my open basement stairs.",
          "I grabbed my keys, sprinted to my truck, and never went back inside — follow now for tonight's next terrifying three-part story.",
        ],
        visuals: ["local:scary-3.jpg", "local:scary-1.jpg", "local:scary-4.jpg", "local:scary-2.jpg"],
      },
    },
    tags: ["#scarystories", "#horrortok", "#creepy", "#truescary"],
  },
  {
    niche: "Scary Stories",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    title: "Never Answer the Knock After Midnight",
    hook: "It sounded exactly like my sister's voice on the porch…",
    scenes: [
      "Three slow knocks echoed across the wooden porch while freezing wind rattled the pines.",
      "My sister's voice begged me to unlock the deadbolt because she had lost her house keys.",
      "My hand was already turning the brass lock when my phone suddenly lit up with a video call.",
      "It was my sister calling from her dorm two hundred miles away—whispering not to open the door.",
    ],
    sceneVisuals: ["local:scary-1.jpg", "local:scary-2.jpg", "query:wooden door lock night", "local:scary-4.jpg"],
    tags: ["#scarystories", "#horrorstory", "#midnight", "#creepy"],
  },
  {
    niche: "Scary Stories",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    title: "The Last Subway Train That Never Stopped",
    hook: "Five passengers boarded at 11:59 PM—only four stepped off…",
    scenes: [
      "On a storm-soaked Friday night, I stepped onto the final midnight train with four silent riders.",
      "Halfway through the tunnel, every bulb flickered out and the digital station signs went blank.",
      "A cold voice whispered my childhood street address from the empty seat directly across from me.",
      "When the steel doors finally hissed open, the platform clock showed three hours had vanished.",
    ],
    sceneVisuals: ["query:subway train night", "query:underground subway tunnel dark", "query:empty train seats night", "query:vintage station clock"],
    tags: ["#scarystories", "#creepypasta", "#paranormal", "#thriller"],
  },
  {
    niche: "Scary Stories",
    artStyle: "dark-realism",
    captionStyle: "crimson-thriller",
    colorGrade: "cold-noir",
    voicePersona: "suspense",
    musicTrack: "midnight-fog",
    title: "The Forest Ranger Who Found a Staircase",
    hook: "Rangers have one strict rule deep in the woods: never climb it…",
    scenes: [
      "Seven miles off the nearest trail, a veteran park ranger spotted pristine stone stairs in the fog.",
      "No ruined walls, no foundation—just twelve polished steps rising straight into the dead pine trees.",
      "Every radio channel dissolved into static the moment his boot touched the bottom stone step.",
      "Search teams found his compass spinning wildly beside the empty clearing two mornings later.",
    ],
    sceneVisuals: ["query:foggy forest pine trees", "query:stone steps forest", "local:scary-3.jpg", "query:antique brass compass"],
    tags: ["#scarystories", "#unexplained", "#mystery", "#horrortok"],
  },

  // === ANIME STORIES (Vibrant Anime · Andrew Viral Hook · Tokyo 2AM) ===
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
    sceneVisuals: ["local:anime-1.jpg", "local:anime-2.jpg", "local:anime-3.jpg", "local:anime-4.jpg"],
    tags: ["#animestory", "#animeedit", "#cyberpunk", "#viralstory"],
  },
  {
    niche: "Anime Stories",
    artStyle: "vibrant-anime",
    captionStyle: "neon-violet",
    colorGrade: "neon-vivid",
    voicePersona: "story-emma",
    musicTrack: "tokyo-2am",
    title: "The Girl Who Remembered Tomorrow",
    hook: "She had sixty seconds to rewrite the city's destiny…",
    scenes: [
      "Every night the express train crossed the sakura bridge, Hana saw tomorrow's disaster first.",
      "Tonight her vision showed the central tower shattering right above the glowing lantern festival.",
      "Sprinting across rain-slicked neon rooftops, she raced the final bell with sparks trailing her heels.",
      "One heartbeat before midnight, she caught the falling core and saved ten thousand lives.",
    ],
    sceneVisuals: ["local:anime-1.jpg", "local:anime-2.jpg", "local:anime-4.jpg", "local:anime-3.jpg"],
    tags: ["#animestory", "#anime", "#shonen", "#storytime"],
  },
  {
    niche: "Anime Stories",
    artStyle: "vibrant-anime",
    captionStyle: "neon-violet",
    colorGrade: "neon-vivid",
    voicePersona: "viral-hook",
    musicTrack: "momentum-hook",
    title: "The Shadow Hacker Who Shut Down the Sky",
    hook: "One line of code broke the invincible empire in three seconds…",
    scenes: [
      "In the year 2099, an orbital AI controlled every neon gate, memory chip, and citizen in Tokyo.",
      "High on a forgotten billboard tower, a masked teenager plugged in an antique silver deck.",
      "While hunter drones closed in from every direction, his fingers flew across the final firewall.",
      "At midnight every hologram went dark, and for the first time in fifty years, the city saw real stars.",
    ],
    sceneVisuals: ["local:anime-1.jpg", "local:anime-2.jpg", "local:anime-3.jpg", "local:anime-4.jpg"],
    tags: ["#animestory", "#cyberpunk", "#scifi", "#viral"],
  },

  // === HISTORY (Classical Oil Painting · Sonia Documentary · Lost Horizon) ===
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
    sceneVisuals: ["local:history-1.jpg", "local:history-2.jpg", "local:history-3.jpg", "local:history-4.jpg"],
    tags: ["#history", "#ancienthistory", "#historyfacts", "#documentary"],
  },
  {
    niche: "History",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "documentary",
    musicTrack: "lost-horizon",
    title: "One Lone Soldier Who Held Back an Entire Army",
    hook: "One wooden bridge stood between an army and total defeat…",
    scenes: [
      "At Stamford Bridge in 1066, an exhausted northern army faced a sudden English charge.",
      "A single towering warrior stepped onto the narrow timber crossing armed only with a battle axe.",
      "For nearly an hour he turned back wave after wave while his comrades formed a shield wall.",
      "Even his fiercest enemies recorded his bravery in royal chronicles centuries after the battle.",
    ],
    sceneVisuals: ["query:medieval stone bridge river", "query:viking axe shield warrior", "query:medieval knight armour battle", "local:history-4.jpg"],
    tags: ["#history", "#medievalhistory", "#warriors", "#historyfacts"],
  },
  {
    niche: "History",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "documentary",
    musicTrack: "lost-horizon",
    title: "The Secret Code That Built Ancient Rome's Concrete",
    hook: "Two thousand years later, Roman harbors still outlast modern steel…",
    scenes: [
      "Modern concrete crumbles within decades, yet Roman sea walls stand unbroken after two millennia.",
      "For centuries engineers wondered why ocean waves actually made Roman stone stronger over time.",
      "Scientists recently discovered Roman builders mixed volcanic ash with hot quicklime crystals.",
      "Whenever a crack forms and seawater enters, the ancient stone literally heals itself shut.",
    ],
    sceneVisuals: ["query:roman ruins colosseum", "query:ancient stone harbor sea", "query:volcanic rock stone", "local:history-4.jpg"],
    tags: ["#history", "#romanempire", "#ancientsecrets", "#facts"],
  },

  // === FAMOUS HEISTS (Dark Realism · Eric True Crime · Momentum Hook) ===
  {
    niche: "Famous Heists",
    artStyle: "dark-realism",
    captionStyle: "bold-yellow",
    colorGrade: "cold-noir",
    voicePersona: "crime-eric",
    musicTrack: "momentum-hook",
    title: "The 100-Million Diamond Vault Trick",
    hook: "They beat ten layers of security with a roll of hairspray…",
    scenes: [
      "Beneath Antwerp's diamond district sat a vault protected by radar, heat sensors, and steel.",
      "For two years, a quiet tenant rented an office upstairs and studied every guard shift.",
      "Using simple hairspray on infrared beams and tape over light switches, his crew walked right in.",
      "By Monday morning, over one hundred million dollars in gems vanished without a single alarm.",
    ],
    sceneVisuals: ["query:bank vault steel door", "query:dark city office building night", "query:vault lock steel safe", "query:diamonds gemstones jewels"],
    tags: ["#famousheists", "#truecrime", "#mystery", "#storytime"],
  },
  {
    niche: "Famous Heists",
    artStyle: "dark-realism",
    captionStyle: "bold-yellow",
    colorGrade: "cold-noir",
    voicePersona: "crime-eric",
    musicTrack: "momentum-hook",
    title: "The 500-Million Museum Heist Never Solved",
    hook: "Two fake police officers walked out with masterpieces in 81 minutes…",
    scenes: [
      "After midnight in Boston, two men in police uniforms buzzed a quiet museum's side door.",
      "Claiming they were answering a disturbance call, they convinced the night guard to step aside.",
      "In eighty-one minutes they cut thirteen priceless Rembrandt and Vermeer canvases from their frames.",
      "More than thirty years later, the empty frames still hang on the wall waiting for their return.",
    ],
    sceneVisuals: ["query:art museum building night", "query:museum gallery hall", "query:art museum painting", "query:antique gold picture frame"],
    tags: ["#famousheists", "#unsolved", "#truecrime", "#history"],
  },
  {
    niche: "Famous Heists",
    artStyle: "dark-realism",
    captionStyle: "bold-yellow",
    colorGrade: "cold-noir",
    voicePersona: "crime-eric",
    musicTrack: "momentum-hook",
    title: "The Tunnel Dug Straight Under a Central Bank",
    hook: "A fake landscaping company hid a 250-foot secret tunnel…",
    scenes: [
      "Three blocks from Brazil's Central Bank, polite newcomers opened a quiet synthetic grass shop.",
      "Every week trucks hauled away bags of dirt while neighbors praised their busy business.",
      "Hidden beneath the shop floor was an air-conditioned tunnel reinforced with timber and steel.",
      "Over one weekend they broke straight through the vault floor and vanished with seventy million dollars.",
    ],
    sceneVisuals: ["query:historic bank building architecture", "query:underground tunnel excavation", "query:mine tunnel wooden beams", "query:bank vault steel door"],
    tags: ["#famousheists", "#heist", "#mystery", "#mindblown"],
  },

  // === VIRAL STORIES (Cinematic 4K · Brian / Guy · Momentum Hook) ===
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
    sceneVisuals: ["local:viral-1.jpg", "query:antique picture frame canvas", "query:classic oil painting art", "query:art museum gallery"],
    tags: ["#viralstory", "#didyouknow", "#mindblown", "#storytime"],
  },
  {
    niche: "Viral Stories",
    artStyle: "cinematic-4k",
    captionStyle: "bold-yellow",
    colorGrade: "cinematic",
    voicePersona: "news-punch",
    musicTrack: "momentum-hook",
    title: "The Man Who Survived Being Struck by Lightning Seven Times",
    hook: "Statistically the odds were one in a septillion…",
    scenes: [
      "Virginia park ranger Roy Sullivan lived a quiet life until a watchtower bolt struck him in 1942.",
      "Over the next thirty-five years, lightning chased him inside trucks, fishing boats, and his own yard.",
      "Seven separate strikes burned his hat, melted his boots, and entered the Guinness World Records.",
      "Against unimaginable odds, he walked away from every single bolt and lived to tell the tale.",
    ],
    sceneVisuals: ["query:forest lookout tower mountain", "query:lightning storm night", "query:thunderstorm dark clouds", "query:dramatic mountain sunset sky"],
    tags: ["#viralstory", "#unbelievable", "#facts", "#didyouknow"],
  },
  {
    niche: "Viral Stories",
    artStyle: "cinematic-4k",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "warm-storyteller",
    musicTrack: "tokyo-2am",
    title: "The Message in a Bottle Found 132 Years Later",
    hook: "Thrown from a German ship in 1886—discovered on an Australian beach…",
    scenes: [
      "Walking barefoot along a quiet Australian dune, a beachcomber spotted an antique glass gin bottle.",
      "Curled tightly inside was a damp printed note tied with string, dated June twelfth, 1886.",
      "Maritime museums traced it back to a German sailing barque conducting an ocean current experiment.",
      "After drifting across open oceans for 132 years, it became the oldest message in a bottle ever found.",
    ],
    sceneVisuals: ["query:message bottle beach", "query:old glass bottle vintage paper", "query:tall sailing ship ocean", "query:sunrise ocean waves beach"],
    tags: ["#viralstory", "#ocean", "#history", "#amazing"],
  },

  // === ACTS OF KINDNESS (Cinematic 4K · Brian Warm Storyteller · Tokyo 2AM) ===
  {
    niche: "Acts of Kindness",
    artStyle: "cinematic-4k",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "warm-storyteller",
    musicTrack: "tokyo-2am",
    title: "The Baker Who Kept the Lights On Every Winter Night",
    hook: "One warm loaf of bread changed an entire neighborhood forever…",
    scenes: [
      "Every freezing winter night in a quiet town, an elderly baker left warm loaves outside his glowing shop window.",
      "He never put up a camera or a sign, just a small wooden basket filled with fresh bread for anyone who needed it.",
      "Ten years later, when a sudden fire damaged his tiny bakery, hundreds of neighbors arrived before sunrise to rebuild it.",
      "The first brick was laid by a young chef who whispered that those winter loaves had saved his family as a child.",
    ],
    sceneVisuals: ["query:artisan bakery bread warm", "query:fresh baked bread wooden basket", "query:community hands helping work", "query:smiling chef kitchen bakery"],
    tags: ["#actsofkindness", "#wholesome", "#heartwarming", "#storytime"],
  },
  {
    niche: "Acts of Kindness",
    artStyle: "cinematic-4k",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "warm-storyteller",
    musicTrack: "lost-horizon",
    title: "The Stranger Who Paid for a Boy's Violin Lessons",
    hook: "A quiet melody on a rainy sidewalk changed two lives forever…",
    scenes: [
      "Outside a rainy subway entrance, a nine-year-old boy practiced scales on a cracked wooden violin with one missing string.",
      "A retired orchestra violinist stopped under his umbrella, listened for ten full minutes, and gently tuned the worn instrument.",
      "Every Saturday for the next six years, the elderly musician gave the boy free private lessons inside his sunlit living room.",
      "Years later, on opening night at Carnegie Hall, the young soloist dedicated his standing ovation to the empty front-row seat.",
    ],
    sceneVisuals: ["query:violin wood instrument close", "query:rainy city street umbrella", "query:music sheet piano sunlit room", "query:concert hall orchestra stage"],
    tags: ["#actsofkindness", "#inspiring", "#wholesome", "#faithinhumanity"],
  },

  // === BIBLICAL STORIES (Classical Oil Painting · Christopher Deep Cinematic · Lost Horizon) ===
  {
    niche: "Biblical Stories",
    artStyle: "oil-painting",
    captionStyle: "minimal-white",
    colorGrade: "warm-gold",
    voicePersona: "deep-cinematic",
    musicTrack: "lost-horizon",
    title: "The Shepherd Boy Who Faced a Nine-Foot Giant",
    hook: "Five smooth stones and unshakable courage silenced an entire army…",
    scenes: [
      "Across the dusty Valley of Elah, an entire army froze for forty days before a towering bronze-armored champion.",
      "Only a young shepherd refused to turn back, kneeling calmly beside a clear stream to pick five smooth river stones.",
      "Stepping onto the battlefield with nothing but a leather sling, he met the giant's thunderous laughter in total silence.",
      "With one swift spin and a single stone, the impossible victory echoed across three thousand years of human history.",
    ],
    sceneVisuals: ["query:desert valley mountains ancient", "query:smooth river stones water stream", "query:ancient bronze armor shield", "query:golden sunrise desert hills"],
    tags: ["#biblicalstories", "#ancienthistory", "#faith", "#inspirational"],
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
 * Expands raw Microsoft Neural TTS WordBoundary events (which may group dates/numbers like "September 25th, 1066")
 * into crisp single-word millisecond-accurate timing tokens: [{ text, start, end }].
 */
function expandWordBoundaries(rawEvents = []) {
  const tokens = [];
  for (const ev of rawEvents) {
    const startSec = Number(ev.start);
    const endSec = Math.max(startSec + 0.04, Number(ev.end));
    const rawText = String(ev.text || "").replace(/[—–]/g, " ").trim();
    if (!rawText || /^[-—–•|.,!?;:]+$/.test(rawText)) continue;
    const parts = rawText.split(/\s+/).filter((wd) => wd && !/^[-—–•|]+$/.test(wd));
    if (parts.length <= 1) {
      tokens.push({ text: parts[0] || rawText, start: startSec, end: endSec });
      continue;
    }
    // Sub-divide a multi-word boundary (e.g. "September 25th, 1066") proportionally by spoken weight inside its exact span
    const weights = parts.map((wd) => {
      const digits = (wd.match(/\d/g) || []).length;
      const letters = (wd.match(/[a-zA-Z]/g) || []).length;
      return Math.max(2, letters + digits * 2.4 + 1);
    });
    const sum = weights.reduce((a, b) => a + b, 0) || 1;
    let cur = startSec;
    const span = endSec - startSec;
    parts.forEach((wd, i) => {
      const d = (weights[i] / sum) * span;
      const next = i === parts.length - 1 ? endSec : cur + d;
      tokens.push({ text: wd, start: Number(cur.toFixed(4)), end: Number(next.toFixed(4)) });
      cur = next;
    });
  }
  return tokens;
}

/**
 * Fallback punctuation-aware word timing estimator (used only when custom recorded voice or offline SAPI5 has no WordBoundary stream).
 */
function estimatePunctuationWordTimings(text, speechDur) {
  const words = String(text || "")
    .replace(/[—–]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((wd) => wd && !/^[-—–•|]+$/.test(wd));
  if (!words.length) return [];
  const weights = words.map((wd) => {
    const core = wd.replace(/[^a-zA-Z0-9]/g, "");
    const digits = (core.match(/\d/g) || []).length;
    const pause = /[.!?]["'”’]?$/.test(wd) ? 4.8 : /[,;:]["'”’]?$/.test(wd) ? 2.4 : 0;
    return Math.max(2.5, core.length + digits * 2.2 + 1.4) + pause;
  });
  const totalW = weights.reduce((a, b) => a + b, 0) || 1;
  // Reserve 0.06s natural lead-in and 0.14s tail silence typical of voice recordings
  const activeSpan = Math.max(0.6, speechDur - 0.18);
  let cur = 0.05;
  return words.map((wd, idx) => {
    const dur = (weights[idx] / totalW) * activeSpan;
    const item = { text: wd, start: Number(cur.toFixed(4)), end: Number((cur + dur).toFixed(4)) };
    cur += dur;
    return item;
  });
}

/**
 * Synthesizes natural, 100% free no-copyright neural voice audio as broadcast-loud 48kHz Stereo PCM WAV
 * PLUS real millisecond-accurate Microsoft Neural TTS WordBoundary timestamps (.words.json)
 * so burned-in subtitles stay locked within ±15ms of every spoken syllable!
 */
export async function synthesizeNeuralVoice(text, personaId = "deep-cinematic", opts = {}) {
  ensureFacelessDirs();
  const cleanText = String(text || "").replace(/\s+/g, " ").trim();
  if (!cleanText) throw new Error("Voice text is empty.");

  const { strictVoice = false, overrideSpec = null } = opts || {};
  const profile = NEURAL_VOICE_MAP[personaId] || NEURAL_VOICE_MAP["deep-cinematic"];
  const primarySpec = overrideSpec || { voice: profile.voice, rate: profile.rate, pitch: profile.pitch };

  const buildCachePath = (spec) => {
    const key = createHash("sha1")
      .update(`wav48v3|${spec.voice}|${spec.rate}|${spec.pitch}|${cleanText}`)
      .digest("hex");
    return {
      key,
      cacheWavPath: join(FACELESS_TTS_CACHE_DIR, `${key}.wav`),
      cacheWordsPath: join(FACELESS_TTS_CACHE_DIR, `${key}.words.json`),
      tmpMp3Path: join(FACELESS_TTS_CACHE_DIR, `${key}.tmp.mp3`),
    };
  };

  const readCachedWords = (wordsPath) => {
    try {
      if (existsSync(wordsPath)) {
        const arr = JSON.parse(readFileSync(wordsPath, "utf8"));
        if (Array.isArray(arr) && arr.length) return arr;
      }
    } catch {
      /* ignore */
    }
    return null;
  };

  const primaryCache = buildCachePath(primarySpec);
  if (existsSync(primaryCache.cacheWavPath) && statSync(primaryCache.cacheWavPath).size > 2000) {
    const cachedWords = readCachedWords(primaryCache.cacheWordsPath);
    if (cachedWords) {
      return {
        filePath: primaryCache.cacheWavPath,
        contentType: "audio/wav",
        engine: "neural-cache",
        voiceName: primarySpec.voice,
        voiceLabel: profile.label,
        wordTimings: cachedWords,
      };
    }
  }

  // Primary: Free Microsoft Neural AI Voice with exact WordBoundary metadata enabled!
  const neuralAttempts = strictVoice
    ? [primarySpec, primarySpec, primarySpec]
    : [
        primarySpec,
        primarySpec,
        { voice: "en-US-ChristopherNeural", rate: "-4%", pitch: "-3Hz" },
        { voice: "en-GB-RyanNeural", rate: "-4%", pitch: "-3Hz" },
      ];

  for (let attempt = 0; attempt < neuralAttempts.length; attempt++) {
    const cur = neuralAttempts[attempt];
    const targetCache = buildCachePath(cur);
    if (attempt > 0 && existsSync(targetCache.cacheWavPath) && statSync(targetCache.cacheWavPath).size > 2000) {
      const cachedWords = readCachedWords(targetCache.cacheWordsPath);
      if (cachedWords) {
        return {
          filePath: targetCache.cacheWavPath,
          contentType: "audio/wav",
          engine: "neural-cache",
          voiceName: cur.voice,
          voiceLabel: profile.label,
          wordTimings: cachedWords,
        };
      }
    }
    let tts = null;
    try {
      tts = new MsEdgeTTS();
      await tts.setMetadata(cur.voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, {
        wordBoundaryEnabled: true,
      });
      const { audioStream, metadataStream } = tts.toStream(cleanText, { rate: cur.rate, pitch: cur.pitch });
      const rawWordEvents = [];
      if (metadataStream) {
        metadataStream.on("data", (chunk) => {
          try {
            const parsed = JSON.parse(chunk.toString());
            const list = Array.isArray(parsed?.Metadata) ? parsed.Metadata : [];
            for (const item of list) {
              if (item?.Type === "WordBoundary" && item?.Data) {
                const start = Number(item.Data.Offset || 0) / 1e7;
                const dur = Number(item.Data.Duration || 0) / 1e7;
                const wd = item.Data.text?.Text || "";
                if (wd) rawWordEvents.push({ text: wd, start, end: start + dur });
              }
            }
          } catch {
            /* ignore partial JSON chunk */
          }
        });
        metadataStream.on("error", () => {});
      }
      const chunks = [];
      for await (const chunk of audioStream) chunks.push(chunk);
      try {
        tts.close();
      } catch {
        /* ignore */
      }
      const buf = Buffer.concat(chunks);
      if (buf.length > 1000) {
        writeFileSync(targetCache.tmpMp3Path, buf);
        const conv = await runFfmpeg(
          [
            "-hide_banner",
            "-y",
            "-i",
            targetCache.tmpMp3Path,
            "-af",
            "loudnorm=I=-14:TP=-1.5:LRA=9",
            "-ar",
            "48000",
            "-ac",
            "2",
            "-c:a",
            "pcm_s16le",
            targetCache.cacheWavPath,
          ],
          20_000,
        );
        try {
          rmSync(targetCache.tmpMp3Path, { force: true });
        } catch {
          /* ignore */
        }
        if (conv.code === 0 && existsSync(targetCache.cacheWavPath) && statSync(targetCache.cacheWavPath).size > 2000) {
          const wordTimings = expandWordBoundaries(rawWordEvents);
          if (wordTimings.length) {
            writeFileSync(targetCache.cacheWordsPath, JSON.stringify(wordTimings), "utf8");
          }
          return {
            filePath: targetCache.cacheWavPath,
            contentType: "audio/wav",
            engine: "neural",
            voiceName: cur.voice,
            voiceLabel: profile.label,
            wordTimings: wordTimings.length ? wordTimings : null,
          };
        }
      }
    } catch {
      try {
        tts?.close();
      } catch {
        /* ignore */
      }
      try {
        rmSync(targetCache.tmpMp3Path, { force: true });
      } catch {
        /* ignore */
      }
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }

  if (strictVoice) {
    throw new Error(`Strict neural voice synthesis failed for ${primarySpec.voice}`);
  }

  // Offline Fallback: Windows SAPI5 System.Speech -> 48kHz Stereo WAV (cached under its own SAPI key, never primary neural key!)
  const sapiCache = buildCachePath({ voice: `sapi:${profile.sapiVoice}`, rate: String(profile.sapiRate), pitch: "0" });
  const tmpRawWav = join(FACELESS_TTS_CACHE_DIR, `${sapiCache.key}.raw.wav`);
  const safeText = cleanText.replace(/'/g, "''");
  const psScript = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; try { $s.SelectVoice('${profile.sapiVoice}') } catch {}; $s.Rate = ${profile.sapiRate}; $s.SetOutputToWaveFile('${tmpRawWav.replace(/'/g, "''")}'); $s.Speak('${safeText}'); $s.Dispose()`;
  await new Promise((resolve) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-Command", psScript], { windowsHide: true });
    child.on("close", resolve);
    child.on("error", resolve);
  });

  if (existsSync(tmpRawWav) && statSync(tmpRawWav).size > 1000) {
    await runFfmpeg(
      ["-hide_banner", "-y", "-i", tmpRawWav, "-af", "loudnorm=I=-14:TP=-1.5:LRA=9", "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", sapiCache.cacheWavPath],
      20_000,
    );
    try {
      rmSync(tmpRawWav, { force: true });
    } catch {
      /* ignore */
    }
    if (existsSync(sapiCache.cacheWavPath) && statSync(sapiCache.cacheWavPath).size > 2000) {
      return {
        filePath: sapiCache.cacheWavPath,
        contentType: "audio/wav",
        engine: "windows-sapi",
        voiceName: `sapi:${profile.sapiVoice}`,
        voiceLabel: profile.label,
      };
    }
  }

  throw new Error("Could not synthesize narrator audio.");
}

/**
 * Saves & normalizes the user's recorded/uploaded "My Own Voice" master sample as a crisp 48kHz stereo WAV
 * and returns its measured duration & loudness so the Voice Lab can display real voice stats.
 */
export async function normalizeUploadedVoice(rawPath, outWavPath) {
  const conv = await runFfmpeg(
    [
      "-hide_banner",
      "-y",
      "-i",
      rawPath,
      "-af",
      "highpass=f=75,loudnorm=I=-14:TP=-1.5:LRA=9",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-c:a",
      "pcm_s16le",
      outWavPath,
    ],
    25_000,
  );
  if (conv.code !== 0 || !existsSync(outWavPath)) {
    return { ok: false, duration: 0 };
  }
  const duration = await probeAudioDuration(outWavPath);
  return { ok: true, duration: Number(duration.toFixed(2)) };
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
 * Resolves a scene-matched visual to a data URI (zero credits, 100% copyright-free):
 * - "local:<filename>" -> bespoke 8K 9:16 artwork in public/faceless-art/
 * - "query:<keywords>" -> CC0 / Public Domain high-res image via Openverse API, cached permanently on disk
 * Always falls back cleanly to local bespoke artwork if offline.
 */
async function resolveSceneVisualDataUri(visualSpec, artStyle, sceneIdx) {
  ensureFacelessDirs();
  const artPrefixMap = {
    "cinematic-4k": "myth",
    "dark-realism": "scary",
    "vibrant-anime": "anime",
    "oil-painting": "history",
  };
  const fallbackLocal = () => {
    const prefix = artPrefixMap[artStyle] || "myth";
    const idx = prefix === "myth" && (sceneIdx % 4) === 3 ? 1 : (sceneIdx % 4) + 1;
    const f = join(root, "public", "faceless-art", `${prefix}-${idx}.jpg`);
    return existsSync(f) ? `data:image/jpeg;base64,${readFileSync(f).toString("base64")}` : "";
  };

  if (!visualSpec || typeof visualSpec !== "string") return fallbackLocal();

  if (visualSpec.startsWith("local:")) {
    const rel = visualSpec.slice(6).replace(/[^a-zA-Z0-9._-]/g, "");
    const f = join(root, "public", "faceless-art", rel);
    if (existsSync(f)) {
      const buf = readFileSync(f);
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      return `data:${isPng ? "image/png" : "image/jpeg"};base64,${buf.toString("base64")}`;
    }
    return fallbackLocal();
  }

  if (visualSpec.startsWith("query:")) {
    const rawTerm = visualSpec.slice(6).trim();
    if (!rawTerm) return fallbackLocal();
    const key = createHash("sha1").update(`openverse_cc0_v1|${rawTerm.toLowerCase()}`).digest("hex");
    const cachedPath = join(FACELESS_ART_CACHE_DIR, `${key}.img`);
    if (existsSync(cachedPath) && statSync(cachedPath).size > 8000) {
      const buf = readFileSync(cachedPath);
      const isPng = buf[0] === 0x89 && buf[1] === 0x50;
      return `data:${isPng ? "image/png" : "image/jpeg"};base64,${buf.toString("base64")}`;
    }

    const words = rawTerm.split(/\s+/).filter(Boolean);
    const queries = [rawTerm, ...(words.length > 2 ? [words.slice(0, 2).join(" ")] : [])];

    for (const q of queries) {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 8000);
        const resp = await fetch(
          `https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&license=cc0,pdm&page_size=6`,
          { headers: { "User-Agent": "VividlyVibeStudio/1.0" }, signal: ctrl.signal },
        );
        clearTimeout(timer);
        if (!resp.ok) continue;
        const json = await resp.json();
        const candidates = (json.results || [])
          .filter((x) => x.url && (x.width || 0) >= 550 && (x.height || 0) >= 550)
          .sort((a, b) => {
            // Prefer vertical/portrait high-res images so minimal cropping is needed for 9:16!
            const aPort = (a.height || 1) >= (a.width || 1) ? 1 : 0;
            const bPort = (b.height || 1) >= (b.width || 1) ? 1 : 0;
            if (bPort !== aPort) return bPort - aPort;
            return (b.width || 0) * (b.height || 0) - (a.width || 0) * (a.height || 0);
          });

        for (const cand of candidates.slice(0, 3)) {
          try {
            const ic = new AbortController();
            const it = setTimeout(() => ic.abort(), 9000);
            const imgResp = await fetch(cand.url, { headers: { "User-Agent": "VividlyVibeStudio/1.0" }, signal: ic.signal });
            clearTimeout(it);
            if (!imgResp.ok) continue;
            const arr = Buffer.from(await imgResp.arrayBuffer());
            const isJpg = arr.length > 8000 && arr[0] === 0xff && arr[1] === 0xd8;
            const isPng = arr.length > 8000 && arr[0] === 0x89 && arr[1] === 0x50;
            if (!isJpg && !isPng) continue;
            writeFileSync(cachedPath, arr);
            return `data:${isPng ? "image/png" : "image/jpeg"};base64,${arr.toString("base64")}`;
          } catch {
            /* try next candidate */
          }
        }
      } catch {
        /* try shorter fallback query */
      }
    }
  }

  return fallbackLocal();
}

/**
 * Renders 4 ultra-HD (1240x2204) art-directed scene backdrops + word-by-word animated caption PNGs
 * using headless Chrome Canvas, matching each scene's exact story visuals & caption themes.
 */
async function renderFacelessArtAndCaptions(
  workDir,
  {
    artStyle,
    captionStyle,
    colorGrade,
    scenes,
    sceneVisuals = [],
    seed,
    watermark,
    sceneDurations,
    sceneSpeechDurations = [],
    sceneWordTimings = [],
    sceneAudioDelaySec = 0.12,
    partNumber = 0,
    totalParts = 0,
  },
) {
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

    // 1. Load story-matched 9:16 artworks (bespoke 8K AI art + cached CC0 Public Domain photography) & apply color grade + cinema vignette
    const bgPaths = [];
    for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
      const artDataUri =
        artStyle === "3d-pixar" || artStyle === "3d-lego"
          ? ""
          : await resolveSceneVisualDataUri(sceneVisuals?.[sceneIdx], artStyle, sceneIdx);

      const dataUrl = await page.evaluate(
        async ({ artDataUri, artStyle, colorGrade, sceneIdx, seed }) => {
          const canvas = document.getElementById("bg");
          const ctx = canvas.getContext("2d");
          const w = canvas.width;
          const h = canvas.height;
          ctx.clearRect(0, 0, w, h);

          if (artStyle === "3d-pixar" || artStyle === "3d-lego") {
            let s = ((seed + sceneIdx * 71) % 2147483647) || 1;
            const rand = () => {
              s = (s * 16807) % 2147483647;
              return (s - 1) / 2147483646;
            };
            const cx = w / 2;
            const cy = h * 0.44;
            const fov = 1150;
            const sky = ctx.createLinearGradient(0, 0, 0, h);
            if (artStyle === "3d-pixar") {
              sky.addColorStop(0, "#0c1445");
              sky.addColorStop(0.4, "#312e81");
              sky.addColorStop(0.74, "#9333ea");
              sky.addColorStop(1, "#09090b");
            } else {
              sky.addColorStop(0, "#0f172a");
              sky.addColorStop(0.42, "#1d4ed8");
              sky.addColorStop(0.76, "#f59e0b");
              sky.addColorStop(1, "#0f172a");
            }
            ctx.fillStyle = sky;
            ctx.fillRect(0, 0, w, h);

            const aura = ctx.createRadialGradient(cx, cy, 40, cx, cy, w * 0.72);
            aura.addColorStop(0, artStyle === "3d-pixar" ? "rgba(244,114,182,0.48)" : "rgba(250,204,21,0.45)");
            aura.addColorStop(0.45, "rgba(139,92,246,0.22)");
            aura.addColorStop(1, "rgba(0,0,0,0)");
            ctx.fillStyle = aura;
            ctx.fillRect(0, 0, w, h);

            // Perspective 3D studio floor grid
            ctx.strokeStyle = artStyle === "3d-pixar" ? "rgba(167,139,250,0.22)" : "rgba(251,191,36,0.24)";
            ctx.lineWidth = 3;
            for (let gz = 1; gz <= 10; gz++) {
              const py = cy + (520 * fov) / (gz * 190 + 480);
              ctx.beginPath();
              ctx.moveTo(0, py);
              ctx.lineTo(w, py);
              ctx.stroke();
            }
            for (let gx = -6; gx <= 6; gx++) {
              ctx.beginPath();
              ctx.moveTo(cx + gx * 64, cy + 165);
              ctx.lineTo(cx + gx * 360, h);
              ctx.stroke();
            }

            const palette =
              artStyle === "3d-pixar"
                ? [
                    ["#8b5cf6", "#f5d0fe"],
                    ["#06b6d4", "#cffafe"],
                    ["#ec4899", "#fbcfe8"],
                    ["#f59e0b", "#fef3c7"],
                  ]
                : [
                    ["#ef4444", "#fca5a5"],
                    ["#facc15", "#fef08a"],
                    ["#3b82f6", "#93c5fd"],
                    ["#22c55e", "#86efac"],
                  ];

            const objs = [];
            for (let i = 0; i < 18; i++) {
              const ang = rand() * Math.PI * 2 + sceneIdx * 0.9;
              const rad = 160 + rand() * 420;
              const c = palette[i % palette.length];
              objs.push({
                x: Math.cos(ang) * rad,
                y: (rand() - 0.5) * 680,
                z: Math.sin(ang) * rad + 620,
                size: 62 + rand() * 94,
                color: c[0],
                hi: c[1],
                hero: false,
              });
            }
            objs.push({ x: 0, y: -30, z: 540, size: 240, color: artStyle === "3d-pixar" ? "#a855f7" : "#facc15", hi: "#ffffff", hero: true });
            objs.sort((a, b) => b.z - a.z);

            for (const o of objs) {
              const sc = fov / Math.max(160, o.z);
              const sx = cx + o.x * sc;
              const sy = cy + o.y * sc;
              const r = o.size * sc;
              ctx.save();
              if (artStyle === "3d-pixar") {
                const g = ctx.createRadialGradient(sx - r * 0.32, sy - r * 0.34, r * 0.08, sx, sy, r);
                g.addColorStop(0, o.hi);
                g.addColorStop(0.36, o.color);
                g.addColorStop(1, "#0b0718");
                ctx.shadowColor = o.color;
                ctx.shadowBlur = o.hero ? 72 : 30;
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(sx, sy, r, 0, Math.PI * 2);
                ctx.fill();
                if (o.hero) {
                  ctx.shadowBlur = 0;
                  ctx.strokeStyle = "rgba(253,224,71,0.88)";
                  ctx.lineWidth = 9;
                  ctx.beginPath();
                  ctx.ellipse(sx, sy, r * 1.48, r * 0.38, 0.22 * (sceneIdx % 2 ? 1 : -1), 0, Math.PI * 2);
                  ctx.stroke();
                }
              } else {
                const bw = r * 1.25;
                const bh = r * 0.78;
                ctx.fillStyle = o.color;
                ctx.fillRect(sx - bw / 2, sy - bh / 2, bw, bh);
                ctx.fillStyle = o.hi;
                ctx.beginPath();
                ctx.moveTo(sx - bw / 2, sy - bh / 2);
                ctx.lineTo(sx - bw * 0.32, sy - bh * 0.78);
                ctx.lineTo(sx + bw * 0.68, sy - bh * 0.78);
                ctx.lineTo(sx + bw / 2, sy - bh / 2);
                ctx.closePath();
                ctx.fill();
                ctx.fillStyle = "rgba(0,0,0,0.34)";
                ctx.beginPath();
                ctx.moveTo(sx + bw / 2, sy - bh / 2);
                ctx.lineTo(sx + bw * 0.68, sy - bh * 0.78);
                ctx.lineTo(sx + bw * 0.68, sy + bh * 0.22);
                ctx.lineTo(sx + bw / 2, sy + bh / 2);
                ctx.closePath();
                ctx.fill();
              }
              ctx.restore();
            }
          } else if (artDataUri) {
            await new Promise((resolve) => {
              const img = new Image();
              img.onload = () => {
                const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
                const dw = img.naturalWidth * s;
                const dh = img.naturalHeight * s;
                ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
                resolve();
              };
              img.onerror = resolve;
              img.src = artDataUri;
            });
          } else {
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, "#18181b");
            g.addColorStop(0.5, "#3b0764");
            g.addColorStop(1, "#09090b");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }

          // Color grade & cinema vignette for broadcast legibility
          ctx.save();
          if (colorGrade === "warm-gold") {
            ctx.globalCompositeOperation = "soft-light";
            ctx.fillStyle = "rgba(251,191,36,0.22)";
            ctx.fillRect(0, 0, w, h);
          } else if (colorGrade === "cold-noir") {
            ctx.globalCompositeOperation = "color";
            ctx.fillStyle = "rgba(30,58,138,0.24)";
            ctx.fillRect(0, 0, w, h);
          } else if (colorGrade === "neon-vivid") {
            ctx.globalCompositeOperation = "overlay";
            const g = ctx.createLinearGradient(0, 0, w, h);
            g.addColorStop(0, "rgba(168,85,247,0.22)");
            g.addColorStop(1, "rgba(236,72,153,0.22)");
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, w, h);
          }
          ctx.restore();

          const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.26, w * 0.5, h * 0.5, h * 0.68);
          vig.addColorStop(0, "rgba(0,0,0,0)");
          vig.addColorStop(1, "rgba(0,0,0,0.58)");
          ctx.fillStyle = vig;
          ctx.fillRect(0, 0, w, h);

          return canvas.toDataURL("image/jpeg", 0.92);
        },
        { artDataUri, artStyle, colorGrade, sceneIdx, seed },
      );
      const p = join(workDir, `scene-bg-${sceneIdx}.jpg`);
      writeFileSync(p, Buffer.from(dataUrl.split(",")[1], "base64"));
      bgPaths.push(p);
    }

    // 2. Render crisp 1080x1920 word-by-word highlighted caption overlays locked to EXACT 30fps neural WordBoundary frames!
    const sceneCaptionCues = [];
    for (let sceneIdx = 0; sceneIdx < scenes.length; sceneIdx++) {
      const fullDur = sceneDurations[sceneIdx] || 4.0;
      const totalFrames = Math.max(1, Math.round(fullDur * FPS));
      const speechDur = Math.max(1.0, sceneSpeechDurations?.[sceneIdx] || fullDur - 0.35);

      const rawTimings =
        Array.isArray(sceneWordTimings?.[sceneIdx]) && sceneWordTimings[sceneIdx].length
          ? sceneWordTimings[sceneIdx]
          : estimatePunctuationWordTimings(scenes[sceneIdx], speechDur);

      const words = rawTimings.map((t) => t.text);
      const cues = [];
      const chunkSize = 3; // Crisp 3-word viral Shorts cadence (zero edge clipping + effortless reading speed!)

      // Partition [0, totalFrames] into exact, contiguous integer-frame intervals aligned to each word's exact spoken onset!
      // Shift by sceneAudioDelaySec (+0.12s for adelay=120|120) so visual highlight flips on the EXACT frame the narrator starts each word.
      const startFrames = rawTimings.map((t, idx) => {
        if (idx === 0) return 0;
        const exactF = Math.round((Number(t.start) + sceneAudioDelaySec) * FPS);
        return Math.max(1, Math.min(totalFrames - 1, exactF));
      });
      // Enforce strictly increasing integer frames so FFmpeg concat demuxer has ZERO cumulative drift and ZERO dropped words!
      for (let i = 1; i < startFrames.length; i++) {
        if (startFrames[i] <= startFrames[i - 1]) {
          startFrames[i] = Math.min(totalFrames - 1, startFrames[i - 1] + 1);
        }
      }

      for (let wIdx = 0; wIdx < words.length; wIdx++) {
        const sFrame = startFrames[wIdx];
        const eFrame = wIdx === words.length - 1 ? totalFrames : Math.max(sFrame + 1, startFrames[wIdx + 1]);
        const cueFrames = Math.max(1, eFrame - sFrame);

        const chunkIdx = Math.floor(wIdx / chunkSize);
        const visible = words.slice(chunkIdx * chunkSize, chunkIdx * chunkSize + chunkSize);
        const activeInChunk = wIdx - chunkIdx * chunkSize;

        const dataUrl = await page.evaluate(
          ({ visible, activeInChunk, captionStyle, watermark, isLastScene, partNumber, totalParts }) => {
            const canvas = document.getElementById("cap");
            const ctx = canvas.getContext("2d");
            const w = canvas.width;
            const h = canvas.height;
            ctx.clearRect(0, 0, w, h);

            const fontFamily = '"Inter Variable", "Inter", system-ui, sans-serif';
            // Multi-part series pill badge ("PART 1 OF 3" / "PART 3 · FINALE")
            if (partNumber && totalParts && totalParts > 1) {
              ctx.save();
              const badgeLabel =
                partNumber === totalParts ? `PART ${partNumber} · FINALE` : `PART ${partNumber} OF ${totalParts}`;
              ctx.font = `900 34px ${fontFamily}`;
              const tw = ctx.measureText(badgeLabel).width;
              ctx.fillStyle = "rgba(139, 92, 246, 0.94)";
              ctx.beginPath();
              ctx.roundRect(54, 150, tw + 52, 66, 999);
              ctx.fill();
              ctx.lineWidth = 4;
              ctx.strokeStyle = "#fde047";
              ctx.stroke();
              ctx.fillStyle = "#ffffff";
              ctx.textBaseline = "middle";
              ctx.textAlign = "left";
              ctx.fillText(badgeLabel, 80, 184);
              ctx.restore();
            }
            const uppercase = captionStyle === "bold-yellow" || captionStyle === "neon-violet" || captionStyle === "crimson-thriller";
            const display = visible.map((wd) => (uppercase ? wd.toUpperCase() : wd));

            const maxW = w - 180;
            const weight = captionStyle === "minimal-white" ? 700 : 900;
            let baseSize = captionStyle === "minimal-white" ? 58 : 66;

            // Auto-shrink font size slightly if any single long hyphenated word or line would approach the screen edge
            const measureLayout = (sz) => {
              ctx.font = `${weight} ${sz}px ${fontFamily}`;
              const sp = Math.max(22, ctx.measureText(" ").width * 1.5);
              const lns = [[]];
              let cw = 0;
              display.forEach((text, i) => {
                const ww = ctx.measureText(text).width;
                if (cw > 0 && cw + sp + ww > maxW && lns.length < 2) {
                  lns.push([]);
                  cw = 0;
                }
                lns[lns.length - 1].push({ text, active: i === activeInChunk, width: ww });
                cw += (cw > 0 ? sp : 0) + ww;
              });
              const widestLine = Math.max(
                0,
                ...lns.map((ln) => ln.reduce((a, b) => a + b.width, 0) + sp * Math.max(0, ln.length - 1)),
              );
              return { lines: lns, spaceW: sp, widestLine };
            };

            let layout = measureLayout(baseSize);
            while (layout.widestLine > maxW && baseSize > 44) {
              baseSize -= 4;
              layout = measureLayout(baseSize);
            }
            const { lines, spaceW } = layout;
            ctx.font = `${weight} ${baseSize}px ${fontFamily}`;
            ctx.textBaseline = "middle";
            ctx.textAlign = "left";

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

            // Clean brand & follow CTA stamp in safe zone (no raw emoji glyphs that can fail to render in headless Chromium)
            ctx.save();
            ctx.textAlign = "center";
            ctx.font = `800 32px ${fontFamily}`;
            ctx.lineWidth = 7;
            ctx.strokeStyle = "rgba(0,0,0,0.85)";
            const nextPartCta =
              partNumber && totalParts && partNumber < totalParts
                ? `FOLLOW ${watermark} FOR PART ${partNumber + 1}`
                : `FOLLOW & SUBSCRIBE ${watermark}`;
            const tag = isLastScene ? nextPartCta : watermark;
            ctx.strokeText(tag, w / 2, h - 290);
            ctx.fillStyle = isLastScene ? "#fde047" : "rgba(255,255,255,0.68)";
            ctx.fillText(tag, w / 2, h - 290);
            ctx.restore();

            return canvas.toDataURL("image/png");
          },
          { visible, activeInChunk, captionStyle, watermark, isLastScene: sceneIdx === scenes.length - 1, partNumber, totalParts },
        );

        const capPath = join(workDir, `cap-${sceneIdx}-${wIdx}.png`);
        writeFileSync(capPath, Buffer.from(dataUrl.split(",")[1], "base64"));
        cues.push({
          path: capPath,
          frames: cueFrames,
          start: Number((sFrame / FPS).toFixed(6)),
          end: Number((eFrame / FPS).toFixed(6)),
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
  partNumber = 0,
  totalParts = 0,
  artStyle = "cinematic-4k",
  captionStyle = "bold-yellow",
  colorGrade = "warm-gold",
  voicePersona = "deep-cinematic",
  musicTrack = "olympus-rise",
  musicVolume = 0.28,
  sfxEnabled = true,
  scenes = [],
  sceneVisuals = [],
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
    // 1. Synthesize (or load custom user) voiceover for every scene with Episode-Level Voice Consistency Lock!
    // Every single scene in an episode MUST use the exact same narrator voice (zero mid-video voice switching!).
    const requestedPersona = voicePersona === "my-voice" ? "deep-cinematic" : voicePersona;
    const requestedProfile = NEURAL_VOICE_MAP[requestedPersona] || NEURAL_VOICE_MAP["deep-cinematic"];
    const voiceCandidateSpecs = [
      { voice: requestedProfile.voice, rate: requestedProfile.rate, pitch: requestedProfile.pitch },
      { voice: "en-US-ChristopherNeural", rate: "-4%", pitch: "-3Hz" },
      { voice: "en-GB-RyanNeural", rate: "-4%", pitch: "-3Hz" },
    ];

    let voiceTracks = [];
    let sceneDurations = [];
    let sceneSpeechDurations = [];
    let sceneWordTimings = [];
    let voiceEngineUsed = "neural";
    let lockedVoiceName = requestedProfile.voice;
    const SCENE_AUDIO_DELAY_SEC = 0.12;

    const allCustomProvided =
      scenes.length > 0 && scenes.every((_, idx) => customVoicePaths?.[idx] && existsSync(customVoicePaths[idx]));

    if (allCustomProvided) {
      voiceEngineUsed = "my-voice";
      lockedVoiceName = "my-voice";
      for (let i = 0; i < scenes.length; i++) {
        onProgress?.({ stage: `Loading your recorded voice for Scene ${i + 1}/${scenes.length}…`, progress: 0.06 + i * 0.06 });
        const voicePath = customVoicePaths[i];
        const rawDur = await probeAudioDuration(voicePath);
        const padded = Math.max(3.8, rawDur + 0.45);
        const exactFrames = Math.ceil(padded * FPS);
        const exactDur = exactFrames / FPS;
        voiceTracks.push({ path: voicePath, rawDur, exactDur, exactFrames });
        sceneDurations.push(exactDur);
        sceneSpeechDurations.push(rawDur);
        sceneWordTimings.push(null);
      }
    } else {
      let synthesizedAll = false;
      for (let cIdx = 0; cIdx < voiceCandidateSpecs.length; cIdx++) {
        const spec = voiceCandidateSpecs[cIdx];
        try {
          const tempTracks = [];
          const tempDurs = [];
          const tempSpeech = [];
          const tempWords = [];
          let eng = "neural";
          for (let i = 0; i < scenes.length; i++) {
            onProgress?.({
              stage: `Synthesizing consistent narrator (${spec.voice.replace("en-US-", "").replace("en-GB-", "").replace("Neural", "")}) for Scene ${i + 1}/${scenes.length}…`,
              progress: 0.06 + i * 0.06,
            });
            const customPath = customVoicePaths?.[i] && existsSync(customVoicePaths[i]) ? customVoicePaths[i] : null;
            let voicePath = customPath;
            let wordsForScene = null;
            if (voicePath) {
              eng = "my-voice";
            } else {
              const res = await synthesizeNeuralVoice(scenes[i], requestedPersona, { strictVoice: true, overrideSpec: spec });
              voicePath = res.filePath;
              eng = res.engine;
              wordsForScene = res.wordTimings || null;
            }
            const rawDur = await probeAudioDuration(voicePath);
            const padded = Math.max(3.8, rawDur + 0.45);
            const exactFrames = Math.ceil(padded * FPS);
            const exactDur = exactFrames / FPS;
            tempTracks.push({ path: voicePath, rawDur, exactDur, exactFrames });
            tempDurs.push(exactDur);
            tempSpeech.push(rawDur);
            tempWords.push(wordsForScene);
          }
          voiceTracks = tempTracks;
          sceneDurations = tempDurs;
          sceneSpeechDurations = tempSpeech;
          sceneWordTimings = tempWords;
          voiceEngineUsed = eng;
          lockedVoiceName = spec.voice;
          synthesizedAll = true;
          break;
        } catch {
          // If this neural voice dropped a scene, retry the ENTIRE episode on the next single locked neural voice!
        }
      }

      if (!synthesizedAll) {
        // Last resort offline fallback: synthesize all scenes consistently via Windows SAPI5
        for (let i = 0; i < scenes.length; i++) {
          const res = await synthesizeNeuralVoice(scenes[i], requestedPersona, { strictVoice: false });
          const rawDur = await probeAudioDuration(res.filePath);
          const padded = Math.max(3.8, rawDur + 0.45);
          const exactFrames = Math.ceil(padded * FPS);
          const exactDur = exactFrames / FPS;
          voiceTracks.push({ path: res.filePath, rawDur, exactDur, exactFrames });
          sceneDurations.push(exactDur);
          sceneSpeechDurations.push(rawDur);
          sceneWordTimings.push(res.wordTimings || null);
          voiceEngineUsed = res.engine;
          lockedVoiceName = res.voiceName || "offline";
        }
      }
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
      sceneVisuals,
      seed,
      watermark,
      sceneDurations,
      sceneSpeechDurations,
      sceneWordTimings,
      sceneAudioDelaySec: SCENE_AUDIO_DELAY_SEC,
      partNumber,
      totalParts,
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

      // Build exact integer-frame FFmpeg concat list (ZERO cumulative rounding drift across the entire scene!)
      const capListPath = join(workDir, `caps-${i}.txt`);
      const capLines = [];
      cues.forEach((cue) => {
        const dur = (Math.max(1, cue.frames || 1) / FPS).toFixed(6);
        capLines.push(`file '${cue.path.replace(/'/g, "'\\''")}'`);
        capLines.push(`duration ${dur}`);
      });
      if (cues.length) {
        capLines.push(`file '${cues[cues.length - 1].path.replace(/'/g, "'\\''")}'`);
      }
      writeFileSync(capListPath, capLines.join("\n"), "utf8");

      const delayMs = Math.round(SCENE_AUDIO_DELAY_SEC * 1000);
      const inputs = ["-i", bgPaths[i], "-i", vt.path, "-f", "concat", "-safe", "0", "-i", capListPath];
      const filterParts = [
        `[0:v]zoompan=z='min(1.14,1+0.13*on/${frames})':x='${panExprX}':y='${panExprY}':d=${frames}:s=${W}x${H}:fps=${FPS},fade=t=in:st=0:d=0.14,setsar=1[vbg]`,
        `[2:v]fps=${FPS},format=rgba[vcap]`,
        `[vbg][vcap]overlay=0:0:format=auto:shortest=1,format=yuv420p[vout]`,
        // Voice WAV is already broadcast-normalized (-14 LUFS) at synthesis time — skip redundant loudnorm so there is ZERO lookahead latency!
        `[1:a:0]aresample=${SR}:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,adelay=${delayMs}|${delayMs},apad=whole_dur=${dStr},atrim=0:${dStr}[aout]`,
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
    const ttCta =
      totalParts > 1 && partNumber === totalParts
        ? `Did you see that finale coming?! Follow ${watermark} for tomorrow's new 3-part story 👇`
        : totalParts > 1 && partNumber === 2
          ? `Plot twist hits hard! Follow ${watermark} for the Part 3 Finale 👇`
          : `Wait for the ending! Follow ${watermark} for Part 2 👇`;
    const social = {
      youtubeTitle: `${cleanTitle} #Shorts ${userTags.slice(0, 3).join(" ")}`.trim().slice(0, 99),
      tiktokCaption: `${cleanTitle} — ${ttCta} ${ttTags.join(" ")}`.slice(0, 400),
      description: `✨ ${cleanTitle}\n\n${scenes.join(" ")}\n\n🔔 Subscribe for daily faceless stories:\nhttps://www.youtube.com/@${cleanYtHandle}?sub_confirmation=1\n\n${ytTags.join(" ")}`,
      hashtags: ytTags,
      tiktokHashtags: ttTags,
    };

    const size = statSync(outPath).size;
    onProgress?.({
      stage: `QA Passed (${qa.width}×${qa.height}, ${qa.duration}s, A/V drift ${qa.avDriftMs}ms, ${qa.meanVolumeDb}dB, voice=${voiceEngineUsed}:${lockedVoiceName})!`,
      progress: 1,
    });

    return {
      filePath: outPath,
      fileName,
      size,
      duration: totalDuration,
      sceneDurations,
      voiceEngineUsed,
      lockedVoiceName,
      qa,
      social,
    };
  } finally {
    cleanup();
  }
}
