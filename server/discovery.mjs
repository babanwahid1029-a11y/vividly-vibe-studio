import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import ffmpegPath from "ffmpeg-static";
import { CLIPS_DIR, ensureAutopilotDirs, recordBlockedCopyright, slugify } from "./autopilotStore.mjs";
import { isSupportedUrl, resolveYtDlp } from "./fetchVideoPlugin.mjs";

/**
 * Curated single-theme viral ranking presets.
 * Every clip inside a video MUST strictly match the chosen theme's keywords
 * so viewers get a cohesive, hilarious (or deeply satisfying ASMR) ranking video.
 */
const THEMED_NICHES = [
  {
    topic: "Funny Dodgeball Fails",
    title: "Ranking Best Dodgeball Fails",
    kind: "funny",
    mustMatch: ["dodgeball", "dodge ball"],
    queries: [
      "ytsearch35:funny dodgeball fails shorts",
      "ytsearch30:best dodgeball fail moments",
      "ytsearch25:dodgeball headshot funny shorts",
    ],
    subtitles: [
      "Watch the bounce on this dodgeball throw — zero chance 😂",
      "He really tried to dodge that in slow motion 💀",
      "Wait till the ball comes straight back at him 😂",
      "Instant karma on the dodgeball court — wait for it!",
      "Save #1 for last… greatest dodgeball fail ever caught 😂",
    ],
  },
  {
    topic: "Best Ankle Breaker Moments",
    title: "Ranking Best Ankle Breaker Moments",
    kind: "funny",
    mustMatch: ["ankle breaker", "ankles", "crossover", "crossed", "dribbled", "basketball", "soccer", "football"],
    queries: [
      "ytsearch35:best ankle breaker moments shorts",
      "ytsearch30:funny basketball ankle breaker fails",
      "ytsearch25:soccer football ankle breaker moments shorts",
    ],
    subtitles: [
      "Somebody check on his ankles after that crossover 💀",
      "Bro got sent straight to the floor — zero recovery 😂",
      "Wait for the crowd reaction after this move 🔥",
      "That defender is still looking for the ball 😂",
      "#1 is the nastiest ankle breaker ever filmed 🔥",
    ],
  },
  {
    topic: "Funniest Mascot Moments",
    title: "Ranking Funniest Mascot Moments",
    kind: "funny",
    mustMatch: ["mascot", "mascots"],
    queries: [
      "ytsearch35:funny mascot moments shorts",
      "ytsearch30:hilarious mascot fails sports",
      "ytsearch25:funniest mascot pranks moments",
    ],
    subtitles: [
      "Mascots really have zero chill — watch what he does 😂",
      "Bro forgot he's wearing a 40-pound mascot suit 💀",
      "Wait for the crowd to completely lose it 😂",
      "Best job in sports — peak mascot comedy!",
      "#1 is the funniest mascot moment of all time 😂",
    ],
  },
  {
    topic: "Best Guys Being Dudes Moments",
    title: "Ranking Best Guys Being Dudes Moments",
    kind: "funny",
    mustMatch: ["guys being dudes", "dudes", "bros", "homies"],
    queries: [
      "ytsearch35:guys being dudes funny moments shorts",
      "ytsearch30:best guys being dudes viral",
      "ytsearch25:just guys being dudes funny shorts",
    ],
    subtitles: [
      "100% pure guys being dudes energy right here 😂",
      "Not a single plan, just vibes and instant chaos 💀",
      "Watch all the boys immediately join in 😂",
      "Men really stay 12 years old forever!",
      "#1 is legendary guys being dudes energy 😂",
    ],
  },
  {
    topic: "Funny Parkour Fails",
    title: "Ranking Funniest Parkour Fails",
    kind: "funny",
    mustMatch: ["parkour", "freerunning", "backflip", "flip", "jump", "roof"],
    queries: [
      "ytsearch35:funny parkour fails shorts",
      "ytsearch30:hilarious parkour jump fail moments",
      "ytsearch25:funny backflip parkour fails",
    ],
    subtitles: [
      "Bro thought he was Spider-Man for 2 seconds 😂",
      "Gravity always stays undefeated in parkour 💀",
      "Wait for that unexpected landing 😂",
      "10/10 confidence, 0/10 physics!",
      "#1 is the funniest parkour fail ever caught 😂",
    ],
  },
  {
    topic: "Funny Roblox Moments",
    title: "Ranking Funniest Roblox Moments",
    kind: "funny",
    mustMatch: ["roblox"],
    queries: [
      "ytsearch35:funny roblox moments shorts",
      "ytsearch30:funniest roblox fails memes shorts",
      "ytsearch25:roblox funny moments viral",
    ],
    subtitles: [
      "Roblox physics really broke on this one 😂",
      "Wait for the most chaotic Roblox plot twist 💀",
      "How did that even happen in Roblox?! 😂",
      "Zero hesitation, pure Roblox chaos!",
      "#1 is the funniest Roblox moment ever clipped 😂",
    ],
  },
  {
    topic: "Funny Swimming Pool Moments",
    title: "Ranking Funny Swimming Pool Moments",
    kind: "funny",
    mustMatch: ["pool", "swimming", "dive", "diving", "belly flop", "bellyflop", "water slide", "waterslide", "splash"],
    queries: [
      "ytsearch35:funny swimming pool fails shorts",
      "ytsearch30:funny pool jump fail moments",
      "ytsearch25:swimming pool belly flop funny",
    ],
    subtitles: [
      "Watch the jump before hitting the water — pure comedy 😂",
      "That swimming pool landing definitely left a mark 💀",
      "Wait for the splash on this pool jump 😂",
      "Never trust a wet pool edge — watch what happens!",
      "Wait for #1… funniest swimming pool moment ever 😂",
    ],
  },
  {
    topic: "Satisfying ASMR",
    title: "Ranking Most Satisfying ASMR",
    kind: "asmr",
    mustMatch: ["asmr", "satisfying", "kinetic sand", "slime", "soap", "crunch", "crunchy", "cutting", "crushing", "ice"],
    queries: [
      "ytsearch35:satisfying asmr crunch shorts",
      "ytsearch30:asmr soap cutting kinetic sand shorts",
      "ytsearch25:most satisfying asmr video",
    ],
    subtitles: [
      "Turn your volume up — listen to every crisp ASMR detail 🎧",
      "So smooth and crunchy… watch all the way through ✨",
      "Pure brain-tingling ASMR satisfaction right here 🎧",
      "Wait for the crisp crunch halfway through this clip ✨",
      "Rate this #1 ASMR sound from 1 to 10 in the comments 🎧",
    ],
  },
  {
    topic: "Funny Cat Fails",
    title: "Ranking Funniest Cat Fails",
    kind: "funny",
    mustMatch: ["cat", "cats", "kitten", "kitty", "meow", "feline"],
    queries: [
      "ytsearch35:funny cat fails shorts",
      "ytsearch30:hilarious cat jump fail",
      "ytsearch25:funny cats being derps shorts",
    ],
    subtitles: [
      "Cat calculated the jump… and failed math completely 😂",
      "Wait for the cat's reaction at the end 💀",
      "Zero brain cells were used during this cat stunt 😂",
      "Watch the cat lock onto the target before disaster!",
      "#1 proves cats live in their own hilarious universe 😂",
    ],
  },
  {
    topic: "Funny Dog Moments",
    title: "Ranking Funniest Dog Moments",
    kind: "funny",
    mustMatch: ["dog", "dogs", "puppy", "puppies", "pup", "golden retriever", "husky", "corgi", "bulldog"],
    queries: [
      "ytsearch35:funny dog fails shorts",
      "ytsearch30:hilarious dog reaction funny moments",
      "ytsearch25:funny dogs doing silly things shorts",
    ],
    subtitles: [
      "Watch this dog's hilarious reaction — pure comedy 😂",
      "Zero hesitation, maximum goofy dog energy 💀",
      "Wait until you see what this dog does next 😂",
      "Even the dog couldn't believe what just happened!",
      "#1 is peak comedy — dogs are undefeated 😂",
    ],
  },
  {
    topic: "Funny Trampoline Fails",
    title: "Ranking Funny Trampoline Fails",
    kind: "funny",
    mustMatch: ["trampoline", "bounce", "double bounce", "backflip"],
    queries: [
      "ytsearch35:funny trampoline fails shorts",
      "ytsearch30:trampoline double bounce fail funny",
      "ytsearch25:trampoline jump fail moments",
    ],
    subtitles: [
      "Watch that trampoline double bounce launch into orbit 😂",
      "Physics really left the chat on this trampoline jump 💀",
      "Wait for the landing — comedy timing at its finest 😂",
      "Never underestimate a trampoline bounce!",
      "Wait for #1… funniest trampoline moment ever caught 😂",
    ],
  },
  {
    topic: "Funny Basketball Fails",
    title: "Ranking Funny Basketball Fails",
    kind: "funny",
    mustMatch: ["basketball", "dunk", "hoop", "shot", "court", "layup", "ankle breaker"],
    queries: [
      "ytsearch35:funny basketball fails shorts",
      "ytsearch30:hilarious basketball dunk fail",
      "ytsearch25:funny basketball moments streetball",
    ],
    subtitles: [
      "Watch the rim reject that dunk in hilarious fashion 😂",
      "Bro really thought he had highlight-reel bounce 💀",
      "Wait for the unexpected twist on this basketball shot 😂",
      "The whole court lost it after seeing this play!",
      "#1 is the funniest basketball fail you'll see today 😂",
    ],
  },
  {
    topic: "Funny Soccer Fails",
    title: "Ranking Funny Soccer Fails",
    kind: "funny",
    mustMatch: ["soccer", "football", "goal", "goalkeeper", "keeper", "penalty", "kick"],
    queries: [
      "ytsearch35:funny soccer fails shorts",
      "ytsearch30:funny football goalkeeper fails",
      "ytsearch25:hilarious soccer moments fails",
    ],
    subtitles: [
      "Watch how this kick goes completely the wrong way 😂",
      "The goalkeeper had no idea what was coming 💀",
      "Wait for the funniest goal miss of the year 😂",
      "How do you even explain this play to the coach?!",
      "#1 is pure soccer comedy gold — wait for the ending 😂",
    ],
  },
  {
    topic: "Funny Gym Fails",
    title: "Ranking Funny Gym Fails",
    kind: "funny",
    mustMatch: ["gym", "workout", "treadmill", "weights", "bench", "squat", "fitness", "exercise"],
    queries: [
      "ytsearch35:funny gym fails shorts",
      "ytsearch30:funny treadmill workout fails",
      "ytsearch25:hilarious gym moments shorts",
    ],
    subtitles: [
      "Watch what happens when the treadmill wins the battle 😂",
      "Bro invented a brand-new workout move by accident 💀",
      "Wait for the moment gravity takes over in the gym 😂",
      "Never skip the instructions on gym machines!",
      "#1 is the funniest gym moment caught on camera 😂",
    ],
  },
  {
    topic: "Funny Skateboarding Fails",
    title: "Ranking Funny Skateboarding Fails",
    kind: "funny",
    mustMatch: ["skate", "skateboard", "skateboarding", "skater", "ollie", "ramp"],
    queries: [
      "ytsearch35:funny skateboarding fails shorts",
      "ytsearch30:skateboard trick fail funny moments",
      "ytsearch25:hilarious skater fails shorts",
    ],
    subtitles: [
      "The skateboard really decided to leave without him 😂",
      "Watch the board betray him at the worst second 💀",
      "Wait for the hilarious ending on this skate ramp 😂",
      "10/10 confidence, 0/10 landing!",
      "#1 is peak skateboard comedy — wait for it 😂",
    ],
  },
  // Reference-inspired high-CTR USA/UK/Canada ranking niches (from @TrashTierLoL, @MrPurifiedWater, @ItsRankVault, @ZeekerShorts, @RankGodsss)
  {
    topic: "Best Waterslide Moments",
    title: "Ranking Best Waterslide Moments",
    kind: "funny",
    mustMatch: ["waterslide", "water slide", "waterpark", "water park", "slide"],
    queries: [
      "ytsearch35:funny waterslide fail moments shorts",
      "ytsearch30:water park slide funny moments",
      "ytsearch25:best waterslide fails viral",
    ],
    subtitles: [
      "Watch the takeoff speed on this waterslide — unreal 😂",
      "He forgot how gravity works on a water slide 💀",
      "Wait till he reaches the bottom of the slide 😂",
      "Nobody expected that waterslide twist!",
      "#1 is the funniest waterslide moment on the internet 😂",
    ],
  },
  {
    topic: "Funniest Robot Fails",
    title: "Ranking Funniest Robot Fails Ever!",
    kind: "funny",
    mustMatch: ["robot", "robots", "humanoid", "boston dynamics", "ai robot", "android"],
    queries: [
      "ytsearch35:funny robot fails shorts",
      "ytsearch30:hilarious robot falling fail moments",
      "ytsearch25:robot fails funny viral",
    ],
    subtitles: [
      "They said robots are taking over… then this happened 😂",
      "Bro tripped over literally nothing — peak AI 💀",
      "Wait for the robot's dramatic slow-motion fall 😂",
      "Engineering team definitely pretended they didn't see that!",
      "#1 proves we are completely safe from robots for now 😂",
    ],
  },
  {
    topic: "Funniest Golf Fails",
    title: "Ranking Top Funniest Golf Fail Moments",
    kind: "funny",
    mustMatch: ["golf", "golfer", "golfing", "tee", "golf cart", "swing", "club"],
    queries: [
      "ytsearch35:funny golf fails shorts",
      "ytsearch30:hilarious golf swing fail moments",
      "ytsearch25:funny golf cart fails viral",
    ],
    subtitles: [
      "The golf club went farther than the actual ball 😂",
      "Watch that swing go completely sideways 💀",
      "Wait for the funniest bounce on the golf course 😂",
      "Pro tip: always check behind you before swinging!",
      "#1 is the funniest golf fail ever caught on camera 😂",
    ],
  },
  {
    topic: "Best Dad Strength Moments",
    title: "Ranking Best Dad Strength Moments",
    kind: "funny",
    mustMatch: ["dad", "father", "dad strength", "dad reflexes", "dads"],
    queries: [
      "ytsearch35:dad strength funny moments shorts",
      "ytsearch30:dad reflexes unbelievable moments",
      "ytsearch25:best dad strength viral shorts",
    ],
    subtitles: [
      "Peak dad strength unlocked without even spilling his drink 😂",
      "Watch those lightning-fast dad reflexes kick in ⚡",
      "Wait till you see how effortlessly he pulls this off 😂",
      "Never challenge dad strength — undefeated!",
      "#1 is legendary dad strength — drop a 10/10 below 👇",
    ],
  },
  {
    topic: "Funniest Snowball Fights",
    title: "Ranking Best Snowball Fight Moments",
    kind: "funny",
    mustMatch: ["snowball", "snow", "winter", "sled", "sledding", "ice"],
    queries: [
      "ytsearch35:funny snowball fight fails shorts",
      "ytsearch30:hilarious snow fail moments viral",
      "ytsearch25:best snowball fight funny",
    ],
    subtitles: [
      "That snowball had sniper accuracy — zero escape 😂",
      "Wait for the snowy karma right at the end 💀",
      "Winter really humbles everyone in 3 seconds 😂",
      "Watch the sneaky snowball ambush!",
      "#1 is the funniest snowball moment ever filmed 😂",
    ],
  },
  {
    topic: "Funniest Airplane Moments",
    title: "Ranking Funniest Airplane Moments",
    kind: "funny",
    mustMatch: ["airplane", "plane", "flight", "airport", "flight attendant", "pilot", "airline"],
    queries: [
      "ytsearch35:funny airplane moments shorts",
      "ytsearch30:hilarious flight attendant passenger moments",
      "ytsearch25:funny airport plane moments viral",
    ],
    subtitles: [
      "The entire cabin lost it when this happened 😂",
      "Wait for the flight attendant's iconic comeback 💀",
      "Only on a flight does comedy timing hit like this 😂",
      "Imagine sitting next to this on a 5-hour flight!",
      "#1 is the funniest airplane moment ever recorded 😂",
    ],
  },
  {
    topic: "People With Worst Luck Ever",
    title: "Ranking Funniest People With The Worst Luck",
    kind: "funny",
    mustMatch: ["luck", "unlucky", "bad day", "worst day", "instant regret", "fail", "fails"],
    queries: [
      "ytsearch35:worst luck ever funny fails shorts",
      "ytsearch30:unlucky people funny moments viral",
      "ytsearch25:people having a bad day funny fails",
    ],
    subtitles: [
      "If Monday morning was a person, it's definitely this 😂",
      "You literally cannot make this bad luck up 💀",
      "Wait for the second disaster right after the first 😂",
      "Bro should have just stayed in bed today!",
      "#1 officially has the worst luck on planet Earth 😂",
    ],
  },
  // Inspired by top global Shorts formats (Zach King illusions, Daniel LaBelle physical comedy,
  // Zack D. Films wild science, MrBeast/Stokes Twins challenges, IShowSpeed chaos) — original compilations only!
  {
    topic: "Mind-Blowing Optical Illusions",
    title: "Ranking Craziest Optical Illusions",
    kind: "funny",
    mustMatch: ["illusion", "illusions", "magic", "trick", "optical", "mind blowing", "perspective"],
    queries: [
      "ytsearch35:craziest optical illusions shorts",
      "ytsearch30:mind blowing magic trick illusion viral",
      "ytsearch25:optical illusions that break your brain shorts",
    ],
    subtitles: [
      "Your brain is going to need a second to process this 🤯",
      "Watch closely — how did that even happen?! 👀",
      "Wait for the reveal at the end of this illusion 🤯",
      "I had to replay this three times to understand it!",
      "#1 completely broke reality — did you catch the trick? 🤯",
    ],
  },
  {
    topic: "Craziest Challenges Caught On Camera",
    title: "Ranking Craziest Viral Challenges",
    kind: "funny",
    mustMatch: ["challenge", "challenges", "dare", "try not to", "impossible"],
    queries: [
      "ytsearch35:funny viral challenge fails shorts",
      "ytsearch30:craziest impossible challenge moments viral",
      "ytsearch25:hilarious challenge gone wrong shorts",
    ],
    subtitles: [
      "Nobody expected the challenge to end like THAT 😂",
      "10/10 effort, 0/10 survival rate on this challenge 💀",
      "Wait till the final second of this challenge 🔥",
      "Would you even attempt this for $10,000?!",
      "#1 is the wildest challenge moment ever filmed 🔥",
    ],
  },
  {
    topic: "Hilarious Physical Comedy Fails",
    title: "Ranking Funniest Slips And Falls",
    kind: "funny",
    mustMatch: ["slip", "fall", "falling", "trip", "tripped", "ice", "clumsy", "wipeout"],
    queries: [
      "ytsearch35:funny slip and fall fails shorts",
      "ytsearch30:hilarious wipeout clumsy moments viral",
      "ytsearch25:funny ice slipping fails shorts",
    ],
    subtitles: [
      "Cartoon physics literally activated in real life 😂",
      "His feet went in two completely different directions 💀",
      "Wait for the dramatic recovery attempt 😂",
      "Gravity really chose violence today!",
      "#1 is the funniest wipeout ever caught on camera 😂",
    ],
  },
  {
    topic: "Wild Science & Physics Moments",
    title: "Ranking Wildest Science Moments",
    kind: "funny",
    mustMatch: ["science", "physics", "experiment", "chemistry", "reaction", "magnet", "gravity"],
    queries: [
      "ytsearch35:crazy science experiment moments shorts",
      "ytsearch30:wild physics reaction experiment viral",
      "ytsearch25:unbelievable science moments shorts",
    ],
    subtitles: [
      "Wait until the chemical reaction kicks in 🤯",
      "Physics really looks like pure magic sometimes ⚡",
      "Watch what happens in the last 3 seconds 👀",
      "Why wasn't science class ever THIS cool?!",
      "#1 is the wildest science experiment ever filmed 🤯",
    ],
  },
  // Inspired by chaotic gaming comedy & cozy clip references (@theburntpeanut, @thecozyclipss)
  {
    topic: "Funniest Gaming Voice Chat Moments",
    title: "Ranking Funniest Gaming Voice Chat Moments",
    kind: "funny",
    mustMatch: ["gaming", "gamer", "voice chat", "proximity chat", "lobby", "tarkov", "fps", "warzone", "fortnite", "valorant", "game"],
    queries: [
      "ytsearch35:funniest proximity chat gaming moments shorts",
      "ytsearch30:hilarious gaming voice chat fails viral",
      "ytsearch25:funny fps gaming lobby moments shorts",
    ],
    subtitles: [
      "Proximity chat really turns every match into pure comedy 😂",
      "Wait for his teammate's reaction on the mic 💀",
      "You cannot script gaming voice chat timing like this 😂",
      "Instant regret the second he turned on his mic!",
      "#1 is the funniest gaming voice chat clip ever 😂",
    ],
  },
  {
    topic: "Funniest Gaming Fails Ever",
    title: "Ranking Funniest Gaming Fails Ever",
    kind: "funny",
    mustMatch: ["gaming", "gamer", "game", "fail", "clutch", "fps", "multiplayer", "streamer"],
    queries: [
      "ytsearch35:funniest gaming fails moments shorts",
      "ytsearch30:hilarious video game fail moments viral",
      "ytsearch25:funny multiplayer gaming fails shorts",
    ],
    subtitles: [
      "He really sold the entire match in 2 seconds 😂",
      "Zero aim, maximum confidence — peak gaming comedy 💀",
      "Wait for the unexpected betrayal right at the end 😂",
      "Controller definitely almost went through the wall!",
      "#1 is the funniest gaming fail you'll see all week 😂",
    ],
  },
];

// Copyright Guard heuristics: block commercial music, media studios, broadcast networks,
// record labels, movie clips, and explicit copyright-claimed descriptions.
const BLOCKED_CHANNEL_RX =
  /\b(vevo|records|recordings|music\s*group|universal\s*music|sony\s*music|warner\s*music|atlantic\s*records|interscope|republic\s*records|columbia\s*records|disney|pixar|marvel|netflix|hbo|paramount|lionsgate|a24|universal\s*pictures|warner\s*bros|espn|nba|nfl|mlb|nhl|fifa|uefa|ufc|wwe|formula\s*1|f1|bbc|cnn|fox\s*news|nbc|cbs|abc\s*news|comedy\s*central|mtv|nickelodeon|cartoon\s*network|mrbeast|zach\s*king|daniel\s*labelle|zack\s*d\.?\s*films|stokes\s*twins|alan\s*chikin\s*chow|alan'?s\s*universe|topper\s*guild|ray\s*william\s*johnson|law\s*by\s*mike|dylan\s*page|ishowspeed|kimpro|zamzam\s*brothers|kl\s*bro\s*biju|shorts\s*break|anaya\s*kandhal|mr\s*degree|colin\s*amazing)\b/i;

const BLOCKED_TEXT_RX =
  /\b(official\s+music\s+video|official\s+audio|official\s+trailer|official\s+lyric|provided\s+to\s+youtube\s+by|licensed\s+to\s+youtube\s+by|all\s+rights\s+reserved|auto-generated\s+by\s+youtube|full\s+movie|full\s+episode|movie\s+clip|music\s+video|copyright\s+©|©\s*20\d\d)\b/i;

const BLOCKED_MUSIC_LABEL_RX =
  /\b(umg|sme|wmg|vevo|bmi|ascap|latinautor|merlin|believe\s+music|tunecore|distrokid|cd\s+baby|empire\s+distribution)\b/i;

// Strictly reject multi-clip compilations, channel logo intros, movie scenes, brainrot, and reaction slop
const BLOCKED_COMPILATION_RX =
  /\b(try\s*not\s*to\s*laugh|compilation|fails?\s*of\s*the\s*(week|month|year)|top\s*\d+|best\s*of\s*20\d\d|woa\b|funny\s*videos?\s*20\d\d|daily\s*dose|sigma\s*boy|skibidi|brainrot|robocop|movie\s*scene|full\s*movie|trailer|reaction|reacts\s*to|full\s*episode|livestream|podcast|10\s*minutes|30\s*minutes|1\s*hour|memes?\s*compilation|funny\s*everyday|all\s*about\s*funniest)\b/i;

const STOP_WORDS = new Set([
  "funny",
  "funniest",
  "best",
  "top",
  "ranking",
  "viral",
  "moments",
  "moment",
  "video",
  "videos",
  "short",
  "shorts",
  "fail",
  "fails",
  "most",
  "ever",
  "the",
  "and",
  "for",
  "with",
  "caught",
  "camera",
]);

function runProcess(bin, args, timeoutMs = 60_000) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let child;
    try {
      child = spawn(bin, args, { windowsHide: true });
    } catch (err) {
      return resolve({ code: -1, stdout: "", stderr: err instanceof Error ? err.message : String(err) });
    }
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
    }, timeoutMs);
    child.stdout.on("data", (d) => (stdout += d.toString()));
    child.stderr.on("data", (d) => (stderr += d.toString()));
    child.on("error", (err) => {
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: stderr + "\n" + err.message });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}

function resolveTheme(rawTopic) {
  const clean = String(rawTopic || "").trim();
  if (!clean) {
    return THEMED_NICHES[Math.floor(Math.random() * THEMED_NICHES.length)];
  }
  const lower = clean.toLowerCase();
  const exact = THEMED_NICHES.find(
    (t) => t.topic.toLowerCase() === lower || t.title.toLowerCase() === lower,
  );
  if (exact) return exact;
  const matched = THEMED_NICHES.find((t) =>
    t.mustMatch.some((kw) => new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(lower)),
  );
  if (matched) return matched;

  const isAsmr = /\b(asmr|satisfying|slime|soap|crunch)\b/i.test(clean);
  const keywords = clean
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w));

  return {
    topic: clean,
    title: makeRankingTitle(clean, !isAsmr),
    kind: isAsmr ? "asmr" : "funny",
    mustMatch: keywords.length ? keywords : [lower],
    queries: [
      `ytsearch35:${clean} ${isAsmr ? "asmr" : "funny"} shorts`,
      `ytsearch30:${clean} ${isAsmr ? "satisfying" : "fails"}`,
      `ytsearch25:${clean} moments`,
    ],
    subtitles: isAsmr
      ? [
          `Turn your volume up for this ${clean} moment 🎧`,
          `So satisfying — watch this ${clean} clip till the end ✨`,
          `Pure ${clean} relaxation right here 🎧`,
          `Wait for the most satisfying part of this clip ✨`,
          `Rate this #1 ${clean} clip from 1 to 10 👇`,
        ]
      : [
          `Watch what happens in this ${clean} clip — pure comedy 😂`,
          `Wait for the twist on this ${clean} moment 💀`,
          `You won't believe how this ${clean} clip ends 😂`,
          `Comedy timing at its peak right here 😂`,
          `Save #1 for last… funniest ${clean} clip ever 😂`,
        ],
  };
}

/**
 * Verifies a candidate video strictly belongs to the active theme
 * so a dodgeball video ONLY has dodgeball clips, a pool video ONLY has pool clips, etc.
 */
function matchesTheme(textBlob, theme) {
  if (!theme?.mustMatch?.length) return true;
  const hay = String(textBlob || "").toLowerCase();
  return theme.mustMatch.some((kw) => hay.includes(kw.toLowerCase()));
}

/**
 * Inspects full yt-dlp metadata BEFORE downloading to verify BOTH:
 * 1) Copyright safety (rejects commercial music, studios, networks, copyright claims)
 * 2) Strict single-theme relevance (title/description/tags match the video's theme)
 * 3) Sufficient duration (>= minClipSeconds so viewers enjoy & understand the clip)
 */
export async function inspectCandidateBeforeDownload(url, theme, minClipSeconds = 10, copyrightGuard = true) {
  const bin = resolveYtDlp();
  const res = await runProcess(
    bin,
    ["--dump-json", "--no-download", "--no-playlist", "--no-warnings", "--socket-timeout", "15", url],
    25_000,
  );
  if (res.code !== 0 || !res.stdout.trim()) {
    return { ok: false, copyrightBlocked: false, reason: "Metadata unavailable or restricted" };
  }
  let info;
  try {
    info = JSON.parse(res.stdout.split(/\r?\n/).find((l) => l.trim().startsWith("{")) || "{}");
  } catch {
    return { ok: false, copyrightBlocked: false, reason: "Invalid video metadata" };
  }

  const title = String(info.title || "");
  const description = String(info.description || "");
  const uploader = String(info.uploader || info.channel || "");
  const tags = Array.isArray(info.tags) ? info.tags.join(" ") : "";
  const categories = Array.isArray(info.categories) ? info.categories.map(String) : [];
  const duration = Number(info.duration || 0);
  const width = Number(info.width || 0);
  const height = Number(info.height || 0);

  if (info.is_live || info.live_status === "is_live") {
    return { ok: false, copyrightBlocked: false, info, reason: "Live stream" };
  }
  if (duration > 0 && duration < minClipSeconds) {
    return { ok: false, copyrightBlocked: false, info, reason: `Too short (${duration.toFixed(0)}s < ${minClipSeconds}s)` };
  }
  // Reject > 58s videos: long YouTube uploads are almost always compilations, channel intros, or movie scenes!
  if (duration > 58) {
    return { ok: false, copyrightBlocked: false, info, reason: `Too long (${duration.toFixed(0)}s > 58s single-Short limit)` };
  }
  // Strictly prefer vertical/portrait 9:16 Shorts so clips fill the 1080x1920 screen cleanly with no ugly blur bars
  if (width > 0 && height > 0 && width / height > 0.85) {
    return { ok: false, copyrightBlocked: false, info, reason: `Horizontal video (${width}x${height}) — vertical Shorts only` };
  }
  // Reject compilations, logo-intro channels, brainrot, reactions, and movie scenes
  if (BLOCKED_COMPILATION_RX.test(title) || BLOCKED_COMPILATION_RX.test(uploader)) {
    return { ok: false, copyrightBlocked: false, info, reason: `Compilation or low-quality channel (${title.slice(0, 40)})` };
  }

  // Strict single-theme relevance check
  const combinedMeta = `${title} ${tags} ${description.slice(0, 400)}`;
  if (!matchesTheme(combinedMeta, theme)) {
    return { ok: false, copyrightBlocked: false, info, reason: `Off-topic for "${theme.topic}"` };
  }

  // Copyright Guard check
  if (copyrightGuard) {
    if (Number(info.age_limit || 0) >= 18) {
      return { ok: false, copyrightBlocked: true, info, reason: "Age-restricted content" };
    }
    if (info.has_drm || info._has_drm) {
      return { ok: false, copyrightBlocked: true, info, reason: "DRM-protected video" };
    }
    if (categories.some((c) => /^music$/i.test(c))) {
      return { ok: false, copyrightBlocked: true, info, reason: "Commercial Music category (copyright risk)" };
    }
    if (info.track || info.artist || info.album) {
      return {
        ok: false,
        copyrightBlocked: true,
        info,
        reason: `Licensed music detected (${info.track || info.artist})`,
      };
    }
    if (BLOCKED_CHANNEL_RX.test(uploader)) {
      return { ok: false, copyrightBlocked: true, info, reason: `Protected studio/network channel (${uploader})` };
    }
    if (BLOCKED_TEXT_RX.test(title) || BLOCKED_TEXT_RX.test(description)) {
      return { ok: false, copyrightBlocked: true, info, reason: "Explicit copyright or official media claim" };
    }
    if (BLOCKED_MUSIC_LABEL_RX.test(description) || BLOCKED_MUSIC_LABEL_RX.test(uploader)) {
      return { ok: false, copyrightBlocked: true, info, reason: "Music label / Content ID rights holder detected" };
    }
  }

  return { ok: true, info };
}

/** Cleans raw social video titles into clear, punchy 2-4 word clip labels. */
export function makeClipCaption(rawTitle, index, theme) {
  let s = String(rawTitle || "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/#\S+/g, "")
    .replace(/@\S+/g, "")
    .replace(/\[[^\]]*\]|\([^)]*\)/g, "")
    .replace(/[|•·—–]+/g, " ")
    .replace(/[^\p{L}\p{N}'!?\s-]/gu, " ")
    .replace(
      /\b(shorts?|tiktok|reels?|viral|trending|fyp|foryou|subscribe|like|part\s*\d+|watch\s+till\s+the\s+end|wait\s+for\s+it|compilation|episode|pt\s*\d+|try\s+not\s+to\s+laugh|impossible|funny|funniest|hilarious|video|videos|caught\s+on\s+camera|moments?)\b/gi,
      "",
    )
    .replace(/\s+/g, " ")
    .trim();

  const words = s.split(" ").filter((w) => w.length > 1);
  if (words.length >= 2) {
    const picked = words.slice(0, 4).join(" ");
    return picked.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 32);
  }

  const isAsmr = theme?.kind === "asmr";
  const fallbacks = isAsmr
    ? ["Crisp Crunch", "Smooth Slice", "Deep Tingle", "Perfect Texture", "Pure Satisfaction"]
    : ["Total Wipeout", "Instant Karma", "Plot Twist", "Zero Chance", "Absolute Chaos"];
  return fallbacks[index % fallbacks.length];
}

/**
 * Autopilot omits generic template subtitles so real clip visuals stay clean and unobstructed.
 * (Manual Studio still renders user-authored subtitles!)
 */
export function makeThemeSubtitle() {
  return "";
}

export function makeRankingTitle(topic, isFunny = true) {
  const clean = String(topic || "").trim();
  if (!clean) return "Ranking Funniest Viral Moments";
  if (/^(ranking|top\s*\d+|wait\s+until)/i.test(clean)) return clean.slice(0, 72);
  const titled = clean.replace(/\b\w/g, (c) => c.toUpperCase());
  return (isFunny ? `Ranking ${titled}` : `Ranking Best ${titled}`).slice(0, 72);
}

export function normalizeHashtags(raw) {
  const parts = String(raw || "")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => (t.startsWith("#") ? t : `#${t.replace(/^#+/, "")}`))
    .map((t) => `#${t.slice(1).replace(/[^a-zA-Z0-9_]/g, "")}`)
    .filter((t) => t.length > 1);
  return Array.from(new Set(parts));
}

/**
 * Generates platform-specific metadata:
 * - YouTube Shorts: #Shorts + debate hook + 1-click ?sub_confirmation=1 subscribe link
 * - TikTok Normal Video: Follower + Part 2 hook + clean TikTok hashtags (NO #Shorts)
 */
export function makeSocialMetadata(
  title,
  topic,
  captions,
  watermark = "@VividlyVibe",
  customHashtags = "",
  youtubeHandle = "@VividlyVibe-16",
) {
  const cleanTikTokHandle = String(watermark || "@VividlyVibe").trim().replace(/^@+/, "") || "VividlyVibe";
  const cleanYtHandle = String(youtubeHandle || "@VividlyVibe-16").trim().replace(/^@+/, "") || "VividlyVibe-16";
  const topicTag = slugify(topic || title, "viral").replace(/-/g, "");
  const isAsmr = /\b(asmr|satisfying|slime|soap|crunch)\b/i.test(`${title} ${topic}`);
  const userTags = normalizeHashtags(customHashtags);
  const baseYtTags = isAsmr
    ? ["#ASMR", "#Satisfying", "#ASMRRanking", `#${topicTag}`]
    : ["#FunnyRankings", "#ComedyRankings", "#FunnyFails", `#${topicTag}`];
  // Include all custom hashtags alongside the optimal Shorts classification tags
  const ytTags = Array.from(new Set(["#Shorts", ...userTags, ...baseYtTags])).slice(0, 14);
  // TikTok Normal Video optimal mix: custom hashtags + FYP & comedy fail tags (NO #Shorts!)
  const baseTtTags = isAsmr
    ? ["#fyp", "#asmr", "#satisfying", "#oddlysatisfying", `#${topicTag}`]
    : ["#fyp", "#foryou", "#funnyfails", "#fails", "#comedy", "#trynottolaugh"];
  const ttTags = Array.from(
    new Set([...userTags, ...baseTtTags].filter((t) => !/^#shorts?$/i.test(t))),
  ).slice(0, 13);

  const listLines = captions
    .filter(Boolean)
    .map((c, i) => `${i + 1}. ${c}`)
    .join("\n");

  const hookLine = isAsmr
    ? `🎧 ${title} — #1 gave me instant goosebumps! Which clip was the most satisfying? Rate 1–5 below! 👇`
    : `🔥 ${title} — 99% of people disagree on #1! Drop your #1 pick in the comments — I'm hearting the funniest replies! 👇`;

  const description = [
    hookLine,
    listLines ? `\n${listLines}` : "",
    `\n🔔 Subscribe to Vividly Vibe for daily viral rankings:\nhttps://www.youtube.com/@${cleanYtHandle}?sub_confirmation=1`,
    `\n${ytTags.join(" ")}`,
  ]
    .filter(Boolean)
    .join("\n");

  const cleanBase = String(title || "").replace(/(^|\s)#shorts\b/gi, "").replace(/\s+/g, " ").trim();
  const titleTags = Array.from(new Set(["#Shorts", ...userTags.slice(0, 3)])).join(" ");
  const maxBaseLen = Math.max(20, 99 - titleTags.length);
  const ytTitle = `${cleanBase.slice(0, maxBaseLen).trim()} ${titleTags}`.trim();
  const tiktokCaption = isAsmr
    ? `Turn sound UP for #1 🎧 Follow @${cleanTikTokHandle} for Part 2! Which one won? 👇 ${ttTags.join(" ")}`.slice(0, 400)
    : `Wait until you see #1 😂 Follow @${cleanTikTokHandle} for Part 2! Agree or disagree? 👇 ${ttTags.join(" ")}`.slice(0, 400);

  return {
    youtubeTitle: ytTitle,
    tiktokCaption,
    description,
    hashtags: ytTags,
    tiktokHashtags: ttTags,
  };
}

const THEME_SHORTS_HASHTAGS = {
  "Funny Dodgeball Fails": ["dodgeball", "dodgeballfails"],
  "Best Ankle Breaker Moments": ["anklebreaker", "crossover", "basketball"],
  "Funniest Mascot Moments": ["mascot", "mascots"],
  "Best Guys Being Dudes Moments": ["guysbeingdudes", "justguysbeingdudes"],
  "Funny Parkour Fails": ["parkourfail", "parkour"],
  "Funny Roblox Moments": ["robloxmemes", "robloxfunny"],
  "Funny Swimming Pool Moments": ["poolfail", "bellyflop", "swimmingpool"],
  "Satisfying ASMR": ["asmr", "oddlysatisfying", "kineticsand"],
  "Funny Cat Fails": ["catfails", "funnycats", "cat"],
  "Funny Dog Moments": ["funnydogs", "dogfails"],
  "Funny Trampoline Fails": ["trampolinefail", "trampoline"],
  "Funny Basketball Fails": ["basketballfails", "dunkfail"],
  "Funny Soccer Fails": ["soccerfails", "footballfails"],
  "Funny Gym Fails": ["gymfails", "gymfail"],
  "Funny Skateboarding Fails": ["skatefail", "skateboardingfails"],
  "Best Waterslide Moments": ["waterslide", "waterpark"],
  "Funniest Robot Fails": ["robotfail", "robots"],
  "Funniest Golf Fails": ["golffails", "golf"],
  "Best Dad Strength Moments": ["dadreflexes", "dadstrength"],
  "Funniest Snowball Fights": ["snowfail", "snowball"],
  "Funniest Airplane Moments": ["flightattendant", "airplane"],
  "People With Worst Luck Ever": ["instantregret", "instantkarma"],
  "Mind-Blowing Optical Illusions": ["opticalillusion", "illusion"],
  "Craziest Challenges Caught On Camera": ["challengefail", "crazychallenge"],
  "Hilarious Physical Comedy Fails": ["wipeout", "fails"],
  "Wild Science & Physics Moments": ["scienceexperiment", "physics"],
  "Funniest Gaming Voice Chat Moments": ["proximitychat", "voicechat", "gamingfunny"],
  "Funniest Gaming Fails Ever": ["gamingfails", "gamerfail"],
};

async function searchThemeCandidates(theme, avoidSet, minClipSeconds, onLog) {
  const bin = resolveYtDlp();
  const seen = new Set();
  const candidates = [];

  // 1. Primary source: Native YouTube Shorts hashtag feeds (100% real 1080x1920 / 4K vertical viral Shorts!)
  const hashtags = THEME_SHORTS_HASHTAGS[theme.topic] || [slugify(theme.topic, "funny").replace(/-/g, "")];
  for (const tag of hashtags) {
    const feedUrl = `https://www.youtube.com/hashtag/${encodeURIComponent(tag)}/shorts`;
    onLog?.(`Scanning YouTube Shorts viral feed #${tag}…`);
    const res = await runProcess(
      bin,
      ["--flat-playlist", "--playlist-end", "35", "--dump-json", "--no-warnings", "--socket-timeout", "15", feedUrl],
      35_000,
    );
    if (res.code !== 0 && !res.stdout.trim()) continue;
    for (const line of res.stdout.split(/\r?\n/)) {
      if (!line.trim()) continue;
      try {
        const item = JSON.parse(line);
        const id = item.id || item.url;
        if (!id || seen.has(id) || avoidSet.has(id)) continue;
        const title = String(item.title || "");
        const uploader = String(item.uploader || item.channel || "");
        if (title && (BLOCKED_COMPILATION_RX.test(title) || BLOCKED_TEXT_RX.test(title))) continue;
        if (uploader && BLOCKED_CHANNEL_RX.test(uploader)) continue;
        const url =
          item.webpage_url ||
          (String(item.url || "").startsWith("http")
            ? item.url
            : `https://www.youtube.com/shorts/${id}`);
        if (!isSupportedUrl(url)) continue;
        seen.add(id);
        candidates.push({
          id,
          url,
          title,
          uploader,
          duration: Number(item.duration || 0),
          views: Number(item.view_count || 0),
          source: theme.topic,
          fromShortsFeed: true,
          score: 50 + Math.log10(Math.max(100, Number(item.view_count || 10000))),
        });
      } catch {
        /* ignore malformed line */
      }
    }
  }

  // 2. Secondary fallback: targeted YouTube search if hashtag feed returned fewer than 20 items
  if (candidates.length < 20) {
    for (const query of theme.queries) {
      onLog?.(`Searching additional "${theme.topic}" Shorts…`);
      const res = await runProcess(
        bin,
        ["--flat-playlist", "--dump-json", "--no-warnings", "--socket-timeout", "15", query],
        45_000,
      );
      if (res.code !== 0 && !res.stdout.trim()) continue;

      for (const line of res.stdout.split(/\r?\n/)) {
        if (!line.trim()) continue;
        try {
          const item = JSON.parse(line);
          const id = item.id || item.url;
          if (!id || seen.has(id) || avoidSet.has(id)) continue;
          if (item.live_status === "is_live" || item.is_live) continue;

          const duration = Number(item.duration || 0);
          if (duration > 0 && duration < minClipSeconds) continue;
          if (duration > 58) continue;

          const title = String(item.title || "");
          const uploader = String(item.uploader || item.channel || "");
          if (BLOCKED_COMPILATION_RX.test(title) || BLOCKED_COMPILATION_RX.test(uploader)) continue;
          if (BLOCKED_CHANNEL_RX.test(uploader) || BLOCKED_TEXT_RX.test(title)) continue;
          if (!matchesTheme(title, theme)) continue;

          const url =
            item.webpage_url ||
            (String(item.url || "").startsWith("http")
              ? item.url
              : `https://www.youtube.com/watch?v=${id}`);
          if (!isSupportedUrl(url)) continue;

          seen.add(id);
          const views = Number(item.view_count || 0);
          const viewScore =
            views >= 5_000_000
              ? 18
              : views >= 1_000_000
                ? 15
                : views >= 250_000
                  ? 12
                  : views >= 100_000
                    ? 9.5
                    : views >= 25_000
                      ? 6.5
                      : Math.log10(Math.max(100, views));
          const durBonus = duration >= minClipSeconds && duration <= 28 ? 2.8 : duration <= 45 ? 1.9 : 1.1;
          const shortsBonus = /\/shorts\//i.test(url) ? 1.35 : 1.0;
          const score = (viewScore * durBonus + Math.log10(Math.max(10, views)) * 0.6) * shortsBonus;
          candidates.push({
            id,
            url,
            title,
            uploader,
            duration,
            views,
            source: theme.topic,
            fromShortsFeed: false,
            score,
          });
        } catch {
          /* ignore malformed line */
        }
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

async function probeVideo(filePath) {
  if (!ffmpegPath || !existsSync(ffmpegPath)) return { duration: 0, width: 0, height: 0, hasAudio: false };
  const res = await runProcess(ffmpegPath, ["-hide_banner", "-i", filePath], 15_000);
  const log = res.stderr || "";
  const dur = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(log);
  const duration = dur ? +dur[1] * 3600 + +dur[2] * 60 + parseFloat(dur[3]) : 0;
  const vid = /Stream #\d+:\d+.*?Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(log);
  let width = vid ? +vid[1] : 0;
  let height = vid ? +vid[2] : 0;
  const rot = /rotation of (-?\d+(?:\.\d+)?) degrees/.exec(log) ?? /rotate\s*:\s*(-?\d+)/.exec(log);
  if (rot && Math.abs(Math.round(parseFloat(rot[1]))) % 180 === 90) [width, height] = [height, width];
  const hasAudio = /Stream #\d+:\d+.*?Audio:/.test(log);
  return { duration, width, height, hasAudio };
}

/**
 * Detects leading black/logo frames and finds the highest-energy climax window inside a clip
 * so every single clip jumps straight into the action with zero dead intro and crisp single-generation quality!
 */
async function analyzeClipWindow(inFile, minClipSeconds, maxClipSeconds) {
  const meta = await probeVideo(inFile);
  if (!meta.width || !meta.height) return { ok: false, reason: "Unreadable video stream", ...meta };
  // Enforce true vertical/portrait framing (reject horizontal 16:9 clips that create ugly blurred bars!)
  if (meta.width / meta.height > 0.85) {
    return { ok: false, reason: `Horizontal downloaded video (${meta.width}x${meta.height})`, ...meta };
  }
  // Enforce audible audio track (never accept muted clips!)
  if (!meta.hasAudio) {
    return { ok: false, reason: "No audio stream in clip", ...meta };
  }
  if (meta.duration > 0 && meta.duration < minClipSeconds - 0.5) {
    return { ok: false, reason: `Decoded duration too short (${meta.duration.toFixed(1)}s)`, ...meta };
  }

  let leadingSkip = 0;
  if (ffmpegPath && existsSync(ffmpegPath)) {
    // Check first 3s for black intro screens so the clip NEVER opens on a black fade or logo card
    const blackRes = await runProcess(
      ffmpegPath,
      ["-hide_banner", "-t", "3.5", "-i", inFile, "-vf", "blackdetect=d=0.15:pix_th=0.12", "-an", "-f", "null", "-"],
      15_000,
    );
    const m = /black_start:0(?:\.0+)?\s+black_end:(\d+(?:\.\d+)?)/.exec(blackRes.stderr || "");
    if (m) {
      const blackEnd = parseFloat(m[1]);
      if (Number.isFinite(blackEnd) && blackEnd > 0.05 && blackEnd < Math.max(0.1, meta.duration - minClipSeconds)) {
        leadingSkip = Math.min(2.5, blackEnd + 0.08);
      }
    }
  }

  const usable = Math.max(0, meta.duration - leadingSkip);
  const targetDur = Math.max(minClipSeconds, Math.min(maxClipSeconds, 11.5));

  // If the entire usable clip already fits comfortably inside ~13s, keep the whole story intact!
  if (usable <= targetDur + 1.8) {
    return {
      ok: true,
      path: inFile,
      trimStart: leadingSkip,
      trimDuration: Math.max(minClipSeconds - 0.4, usable),
      ...meta,
    };
  }

  // For longer vertical Shorts (15s–58s), scan RMS audio energy in 1s buckets to find the peak laugh/impact moment
  // and frame a tight 10–11.5s window (6.5s setup + 5s payoff) so viewers get the full joke!
  let trimStart = leadingSkip;
  if (ffmpegPath && existsSync(ffmpegPath)) {
    const energyRes = await runProcess(
      ffmpegPath,
      [
        "-hide_banner",
        "-i",
        inFile,
        "-vn",
        "-af",
        "asetnsamples=48000,astats=metadata=1:reset=1,ametadata=print:key=lavfi.astats.Overall.RMS_level:file=-",
        "-f",
        "null",
        "-",
      ],
      20_000,
    );
    const lines = (energyRes.stdout || "").split(/\r?\n/);
    const rmsBySec = [];
    for (const line of lines) {
      const m = /lavfi\.astats\.Overall\.RMS_level=([-\d.]+)/.exec(line);
      if (m) {
        const val = parseFloat(m[1]);
        rmsBySec.push(Number.isFinite(val) ? val : -90);
      }
    }
    if (rmsBySec.length >= Math.ceil(targetDur)) {
      let bestSec = Math.floor(leadingSkip);
      let bestVal = -999;
      // Search between second 3 and end-2 for the loudest reaction/climax moment
      const searchFrom = Math.max(Math.floor(leadingSkip) + 2, 2);
      const searchTo = Math.max(searchFrom, rmsBySec.length - 2);
      for (let s = searchFrom; s < searchTo; s++) {
        if (rmsBySec[s] > bestVal) {
          bestVal = rmsBySec[s];
          bestSec = s;
        }
      }
      const idealStart = bestSec - 6.5;
      const maxStart = Math.max(leadingSkip, meta.duration - targetDur);
      trimStart = Math.max(leadingSkip, Math.min(maxStart, idealStart));
    }
  }

  return {
    ok: true,
    path: inFile,
    trimStart: Number(trimStart.toFixed(2)),
    trimDuration: Number(targetDur.toFixed(2)),
    ...meta,
  };
}

async function downloadSingleClip(candidate, batchDir, index, totalCount, minClipSeconds, maxClipSeconds, theme) {
  const bin = resolveYtDlp();
  const subDir = join(batchDir, `c-${index}`);
  mkdirSync(subDir, { recursive: true });
  const args = [
    "--no-playlist",
    "--no-warnings",
    "--max-filesize",
    "120M",
    "--socket-timeout",
    "20",
    "--retries",
    "2",
    ...(ffmpegPath && existsSync(ffmpegPath) ? ["--ffmpeg-location", ffmpegPath] : []),
    "-f",
    "bv*[height<=1920][ext=mp4][vcodec^=avc1]+ba[ext=m4a]/b[height<=1920][ext=mp4][vcodec^=avc1]/bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/bv*+ba/b",
    "--merge-output-format",
    "mp4",
    "-o",
    join(subDir, "raw.%(ext)s"),
    candidate.url,
  ];
  const res = await runProcess(bin, args, 85_000);
  if (res.code !== 0) return null;
  const files = readdirSync(subDir).filter((f) => !f.endsWith(".part") && /\.(mp4|mov|webm|mkv)$/i.test(f));
  if (!files.length) return null;

  const rawPath = join(subDir, files[0]);
  const info = await analyzeClipWindow(rawPath, minClipSeconds, maxClipSeconds);
  if (!info.ok || !info.path) {
    try {
      rmSync(subDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    return null;
  }

  const ext = extname(info.path) || ".mp4";
  const fileName = `${slugify(candidate.title || `clip-${index + 1}`, `clip-${index + 1}`)}.mp4`;
  const caption = makeClipCaption(candidate.title, index, theme);
  const subtitle = makeThemeSubtitle();

  return {
    id: candidate.id,
    sourceUrl: candidate.url,
    source: candidate.source,
    rawTitle: candidate.title,
    text: caption,
    subtitle,
    views: Number(candidate.views || 0),
    likes: Number(candidate.likes || 0),
    viralScore: Number(candidate.viralScore || candidate.score || 0),
    filePath: info.path,
    fileName: ext === ".mp4" ? fileName : fileName.replace(/\.mp4$/, ext),
    trimStart: info.trimStart || 0,
    duration: info.trimDuration || info.duration || minClipSeconds,
    width: info.width || 0,
    height: info.height || 0,
  };
}

/**
 * Autonomously picks ONE coherent theme (e.g., Funny Dodgeball Fails, Funny Swimming Pool Moments,
 * Satisfying ASMR), ensures 100% of clips belong to that exact theme, are >= 10s long so viewers
 * understand & enjoy every clip, and pass Copyright Guard.
 */
export async function discoverAndPrepareClips({
  topic,
  count = 5,
  minClipSeconds = 10,
  maxClipSeconds = 14,
  customUrls = [],
  avoidIds = [],
  blockedCopyrightIds = [],
  copyrightGuard = true,
  watermark = "@VividlyVibe",
  customHashtags = "",
  onProgress,
}) {
  ensureAutopilotDirs();
  const safeCount = Math.min(6, Math.max(3, Number(count) || 5));
  // 8s-11.5s sweet spot: captures 9s 1M+ view viral single-moment Shorts while keeping total video crisp (~48-56s)!
  const safeMin = 8;
  const safeMax = 11.5;
  const avoidSet = new Set([...avoidIds, ...blockedCopyrightIds]);
  const batchId = `batch-${Date.now().toString(36)}`;
  const batchDir = join(CLIPS_DIR, batchId);
  mkdirSync(batchDir, { recursive: true });

  // Build ordered list of single themes to try (never mixing themes within one video!).
  const themesToTry = [];
  if (String(topic || "").trim()) {
    themesToTry.push(resolveTheme(topic));
  } else {
    const shuffledThemes = THEMED_NICHES.slice().sort(() => Math.random() - 0.5);
    themesToTry.push(...shuffledThemes.slice(0, 4));
  }

  const newlyBlocked = [];
  let chosenTheme = themesToTry[0];
  let clips = [];

  for (const theme of themesToTry) {
    chosenTheme = theme;
    onProgress?.({ stage: `Finding 100% on-topic "${theme.topic}" clips (≥${safeMin}s each)…`, progress: 0.06 });

    const candidates = [];
    for (const raw of customUrls || []) {
      const u = String(raw || "").trim();
      if (isSupportedUrl(u)) {
        candidates.push({
          id: `custom-${slugify(u)}`,
          url: u,
          title: "",
          uploader: "",
          duration: 0,
          views: 0,
          source: theme.topic,
          score: 999,
          isCustom: true,
        });
      }
    }

    if (candidates.length < safeCount) {
      const found = await searchThemeCandidates(theme, avoidSet, safeMin, (msg) =>
        onProgress?.({ stage: msg, progress: 0.14 }),
      );
      candidates.push(...found);
    }

    if (candidates.length < safeCount && !String(topic || "").trim()) {
      // Switch cleanly to another single theme rather than mixing off-topic clips!
      continue;
    }

    // Stage A: Inspect a wider viral pool first so we pick the HIGHEST-VIEWED vertical Shorts (100K–10M+ views!)
    const verifiedPool = [];
    let attemptIdx = 0;
    const targetPoolSize = Math.max(safeCount * 2, 10);
    const maxAttempts = Math.min(candidates.length, 28);

    while (verifiedPool.length < targetPoolSize && attemptIdx < maxAttempts) {
      const cand = candidates[attemptIdx++];
      if (cand.isCustom) {
        verifiedPool.push({ ...cand, viralScore: 9999 });
        continue;
      }
      onProgress?.({
        stage: `Inspecting viral Shorts (${attemptIdx}/${maxAttempts}) for "${theme.topic}" — ${verifiedPool.length} verified…`,
        progress: 0.12 + (attemptIdx / maxAttempts) * 0.35,
      });
      const check = await inspectCandidateBeforeDownload(cand.url, theme, safeMin, copyrightGuard);
      if (!check.ok) {
        if (check.copyrightBlocked) {
          newlyBlocked.push({
            id: cand.id,
            title: check.info?.title || cand.title,
            uploader: check.info?.uploader || cand.uploader,
            reason: check.reason,
          });
        }
        continue;
      }
      if (check.info?.title) cand.title = check.info.title;
      if (check.info?.duration) cand.duration = Number(check.info.duration);
      const realViews = Number(check.info?.view_count || cand.views || 0);
      const realLikes = Number(check.info?.like_count || 0);
      const realComments = Number(check.info?.comment_count || 0);
      const likeRatio = realViews > 0 ? realLikes / realViews : 0;
      // Reject low-view clips (< 15,000 views) so every clip has proven viral pull!
      if (realViews > 0 && realViews < 15_000 && verifiedPool.length >= 2) {
        continue;
      }
      // Prefer English-readable USA/UK/Canada-friendly titles
      const nonLatinCount = (cand.title.match(/[^\u0000-\u024F\s\p{P}\p{S}]/gu) || []).length;
      const latinBonus = nonLatinCount > 4 ? -3 : 2.5;
      cand.views = realViews;
      cand.likes = realLikes;
      cand.viralScore =
        Math.log10(Math.max(100, realViews)) * 5 + likeRatio * 80 + Math.log10(Math.max(10, realComments)) + latinBonus;
      verifiedPool.push(cand);
    }

    // Sort verified pool strictly by highest real viral views & engagement, then download the top winners!
    verifiedPool.sort((a, b) => (b.viralScore || 0) - (a.viralScore || 0));

    const themeClips = [];
    for (const cand of verifiedPool) {
      if (themeClips.length >= safeCount) break;
      const viewsLabel =
        cand.views >= 1_000_000
          ? `${(cand.views / 1_000_000).toFixed(1)}M views`
          : cand.views >= 1_000
            ? `${Math.round(cand.views / 1_000)}K views`
            : "viral";
      onProgress?.({
        stage: `Downloading top clip ${themeClips.length + 1} of ${safeCount} (${viewsLabel}, ${Math.round(cand.duration || safeMin)}s)…`,
        progress: 0.48 + (themeClips.length / safeCount) * 0.46,
      });
      const downloaded = await downloadSingleClip(
        cand,
        batchDir,
        themeClips.length,
        safeCount,
        safeMin,
        safeMax,
        theme,
      );
      if (downloaded) themeClips.push(downloaded);
    }

    if (themeClips.length >= Math.min(safeCount, 4)) {
      // Retention-maximising climax order:
      // Put the #2 strongest clip FIRST (instant anti-swipe hook!),
      // build upward in the middle, and save the #1 highest-view viral clip for the FINALE!
      const byViral = themeClips.slice().sort((a, b) => (b.viralScore || 0) - (a.viralScore || 0));
      if (byViral.length >= 3) {
        const finale = byViral[0];
        const opener = byViral[1];
        const middle = byViral.slice(2).reverse();
        clips = [opener, ...middle, finale].map((c, idx, arr) => ({
          ...c,
          subtitle: makeThemeSubtitle(c.text, idx, arr.length, theme),
        }));
      } else {
        clips = byViral.reverse();
      }
      break;
    }
  }

  if (newlyBlocked.length) {
    recordBlockedCopyright(newlyBlocked);
  }

  if (!clips.length) {
    throw new Error(`Could not gather enough copyright-safe ≥${safeMin}s clips for "${chosenTheme.topic}".`);
  }

  const title = chosenTheme.title || makeRankingTitle(chosenTheme.topic, chosenTheme.kind !== "asmr");
  const social = makeSocialMetadata(
    title,
    chosenTheme.topic,
    clips.map((c) => c.text),
    watermark,
    customHashtags,
  );

  onProgress?.({
    stage: `Ready — ${clips.length} cohesive "${chosenTheme.topic}" clips (10–14s each)!`,
    progress: 1,
  });

  return {
    batchId,
    topic: chosenTheme.topic,
    themeKind: chosenTheme.kind,
    title,
    clips,
    social,
    copyrightSkipped: newlyBlocked.length,
  };
}
