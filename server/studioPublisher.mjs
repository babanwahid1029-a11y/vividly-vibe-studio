import { existsSync } from "node:fs";
import puppeteer from "puppeteer-core";
import { CHROME_PROFILE_DIR, ensureAutopilotDirs } from "./autopilotStore.mjs";
import { findChromeExecutable } from "./chromeLocator.mjs";

let activeBrowser = null;
let browserMode = null; // "login" | "publish" | "brand" | null

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function isBrowserOpen() {
  return Boolean(activeBrowser && activeBrowser.connected);
}

async function launchStudioBrowser(mode, headless = false) {
  ensureAutopilotDirs();
  if (isBrowserOpen()) {
    if (browserMode === "login" && mode === "login") return activeBrowser;
    throw new Error(
      "The Studio Chrome window is already open. Please finish signing in and close that Chrome window first, then try again.",
    );
  }
  const browser = await puppeteer.launch({
    executablePath: findChromeExecutable(),
    headless,
    userDataDir: CHROME_PROFILE_DIR,
    defaultViewport: null,
    args: [
      "--start-maximized",
      "--disable-blink-features=AutomationControlled",
      "--no-first-run",
      "--no-default-browser-check",
    ],
    ignoreDefaultArgs: ["--enable-automation"],
  });
  activeBrowser = browser;
  browserMode = mode;
  browser.on("disconnected", () => {
    if (activeBrowser === browser) {
      activeBrowser = null;
      browserMode = null;
    }
  });
  return browser;
}

/**
 * Opens a visible persistent Chrome window to YouTube Studio or TikTok Studio
 * so the user can sign in once. Cookies persist in %LOCALAPPDATA%/RankingShortsMaker/chrome-profile.
 */
export async function openStudioLogin(platform) {
  const url =
    platform === "tiktok"
      ? "https://www.tiktok.com/tiktokstudio/upload"
      : "https://studio.youtube.com";
  const browser = await launchStudioBrowser("login", false);
  const pages = await browser.pages();
  const page = pages[0] && pages[0].url() === "about:blank" ? pages[0] : await browser.newPage();
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45_000 }).catch(() => {});
  await page.bringToFront().catch(() => {});
  return {
    ok: true,
    platform,
    url,
    message:
      platform === "tiktok"
        ? "TikTok Studio opened in Chrome. Sign in to your TikTok account, then close the Chrome window when done."
        : "YouTube Studio opened in Chrome. Sign in to your YouTube channel, then close the Chrome window when done.",
  };
}

/**
 * Checks whether YouTube and TikTok login cookies exist in the persistent Chrome profile.
 */
export async function checkStudioSessions() {
  ensureAutopilotDirs();
  if (isBrowserOpen()) {
    try {
      const pages = await activeBrowser.pages();
      const page = pages[0];
      if (page) {
        const client = await page.createCDPSession();
        const { cookies } = await client.send("Network.getAllCookies");
        await client.detach().catch(() => {});
        return evaluateCookies(cookies, true);
      }
    } catch {
      return {
        browserOpen: true,
        youtube: { connected: false, detail: "Sign-in window is currently open" },
        tiktok: { connected: false, detail: "Sign-in window is currently open" },
      };
    }
  }

  let browser;
  try {
    browser = await launchStudioBrowser("check", true);
    const page = (await browser.pages())[0] || (await browser.newPage());
    const client = await page.createCDPSession();
    const { cookies } = await client.send("Network.getAllCookies");
    await client.detach().catch(() => {});
    return evaluateCookies(cookies, false);
  } catch (err) {
    return {
      browserOpen: false,
      youtube: { connected: false, detail: err instanceof Error ? err.message : "Could not check profile" },
      tiktok: { connected: false, detail: "Not checked" },
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
  }
}

function evaluateCookies(cookies, browserOpen) {
  const nowSec = Date.now() / 1000;
  const active = (cookies || []).filter((c) => !c.expires || c.expires === -1 || c.expires > nowSec);

  const ytAuth = active.some(
    (c) =>
      (c.domain.includes("youtube.com") || c.domain.includes("google.com")) &&
      ["SID", "SAPISID", "__Secure-3PSID", "LOGIN_INFO"].includes(c.name),
  );
  const ttAuth = active.some(
    (c) =>
      c.domain.includes("tiktok.com") &&
      ["sessionid", "sessionid_ss", "sid_tt", "uid_tt"].includes(c.name),
  );

  return {
    browserOpen,
    youtube: {
      connected: ytAuth,
      detail: ytAuth ? "YouTube Studio session saved" : "Not connected — click Connect YouTube",
    },
    tiktok: {
      connected: ttAuth,
      detail: ttAuth ? "TikTok Studio session saved" : "Not connected — click Connect TikTok",
    },
  };
}

async function clickByText(page, selectors, textPatterns) {
  return page.evaluate(
    (sels, patterns) => {
      const regexes = patterns.map((p) => new RegExp(p, "i"));
      for (const sel of sels) {
        const els = Array.from(document.querySelectorAll(sel));
        for (const el of els) {
          const style = window.getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden" || el.offsetParent === null) continue;
          const txt = (el.innerText || el.textContent || el.getAttribute("aria-label") || "").trim();
          if (regexes.some((rx) => rx.test(txt))) {
            el.click();
            return txt;
          }
        }
      }
      return null;
    },
    selectors,
    textPatterns,
  );
}

/**
 * Publishes a vertical <=60s MP4 to YouTube Studio as a YouTube Short (#Shorts enforced).
 */
async function publishToYouTubeStudio(page, { videoPath, title, description, visibility, madeForKids }, log) {
  log("YouTube Shorts: opening studio.youtube.com…");
  await page.goto("https://studio.youtube.com", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await sleep(3000);

  if (/accounts\.google\.com/i.test(page.url())) {
    log("YouTube Studio: sign-in required. Waiting up to 90s for you to sign in inside Chrome…");
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline && /accounts\.google\.com/i.test(page.url())) {
      await sleep(2000);
    }
    if (/accounts\.google\.com/i.test(page.url())) {
      return { status: "needs_login", message: "Please click Connect YouTube and sign in first." };
    }
    await sleep(3000);
  }

  log("YouTube Shorts: opening Upload dialog…");
  let fileInput = await page.$('input[type="file"][name="Filedata"], input[type="file"]');
  if (!fileInput) {
    const uploadIcon = await page.$("#upload-icon, ytcp-button#create-icon");
    if (uploadIcon) {
      await uploadIcon.click();
      await sleep(1200);
      await clickByText(page, ["tp-yt-paper-item", "ytcp-text-menu tp-yt-paper-item", "a", "button"], [
        "^Upload videos?$",
      ]);
      await sleep(1500);
    }
    fileInput = await page
      .waitForSelector('input[type="file"][name="Filedata"], input[type="file"]', { timeout: 20_000 })
      .catch(() => null);
  }

  if (!fileInput) {
    return {
      status: "error",
      message: "Could not locate YouTube Studio's upload button. Ensure your channel is created and signed in.",
    };
  }

  log("YouTube Shorts: uploading MP4…");
  await fileInput.uploadFile(videoPath);

  await sleep(2500);
  const limitMsg = await page
    .evaluate(() => {
      const txt = document.body?.innerText || "";
      if (/daily upload limit reached|too many videos|upload limit/i.test(txt)) {
        const line = txt.split(/\r?\n/).find((l) => /daily upload limit|upload limit|too many videos/i.test(l));
        return (line || "YouTube daily upload limit reached (rolling 24h cap).").trim().slice(0, 180);
      }
      return null;
    })
    .catch(() => null);
  if (limitMsg) {
    return {
      status: "rate_limited",
      message: `${limitMsg} (TikTok still publishes normally; YouTube will resume automatically when your 24h rolling window opens.)`,
    };
  }

  const titleBox = await page
    .waitForSelector('ytcp-social-suggestions-textbox#title-textarea #textbox, #title-textarea #textbox', {
      visible: true,
      timeout: 45_000,
    })
    .catch(() => null);

  if (!titleBox) {
    const capCheck = await page
      .evaluate(() => (/daily upload limit|upload limit|reached your daily/i.test(document.body?.innerText || "") ? "YouTube 24h daily upload limit reached — TikTok still posts normally; YouTube resumes automatically." : null))
      .catch(() => null);
    return { status: capCheck ? "rate_limited" : "error", message: capCheck || "YouTube Studio upload dialog did not open after selecting the file." };
  }

  await sleep(1500);
  const hasShorts = /(^|\s)#shorts\b/i.test(String(title || ""));
  const shortTitle = hasShorts ? String(title).trim().slice(0, 100) : `${String(title || "").trim().slice(0, 92)} #Shorts`.trim();
  const shortDesc = /(^|\s)#shorts\b/i.test(description)
    ? description
    : `${description ? `${description}\n\n` : ""}#Shorts`;

  log("YouTube Shorts: filling title, #Shorts metadata & description…");
  await titleBox.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
  await titleBox.click({ clickCount: 3 });
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(shortTitle, { delay: 12 });

  const descBox = await page.$('ytcp-social-suggestions-textbox#description-textarea #textbox, #description-textarea #textbox');
  if (descBox && shortDesc) {
    await descBox.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await descBox.click().catch(() => descBox.evaluate((el) => el.focus()));
    await page.keyboard.down("Control");
    await page.keyboard.press("KeyA");
    await page.keyboard.up("Control");
    await page.keyboard.press("Backspace");
    await page.keyboard.type(shortDesc.slice(0, 4800), { delay: 6 });
  }

  const audienceSelector = madeForKids
    ? 'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_MFK"]'
    : 'tp-yt-paper-radio-button[name="VIDEO_MADE_FOR_KIDS_NOT_MFK"]';
  const audienceBtn = await page.$(audienceSelector);
  if (audienceBtn) {
    await audienceBtn.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await audienceBtn.click().catch(() => audienceBtn.evaluate((el) => el.click()));
    await sleep(500);
  }

  // Tier-1 USA/UK/Canada signal: set Video Language -> English (United States) under "Show more" if visible.
  try {
    const expanded = await clickByText(page, ["ytcp-button#toggle-button", "button"], ["^Show more$"]);
    if (expanded) {
      await sleep(900);
      const langOpened = await clickByText(
        page,
        ["ytcp-form-language-input ytcp-dropdown-trigger", "ytcp-dropdown-trigger", "button"],
        ["Video language", "Select", "Not applicable"],
      );
      if (langOpened) {
        await sleep(700);
        await clickByText(page, ["tp-yt-paper-item", "yt-formatted-string"], [
          "^English \\(United States\\)$",
          "^English$",
        ]);
        await sleep(500);
      }
    }
  } catch {
    /* non-blocking metadata enhancement */
  }

  // Check if YouTube displayed a daily upload cap banner after upload started
  const midCapMsg = await page
    .evaluate(() => {
      const txt = document.body?.innerText || "";
      if (/daily upload limit reached|too many videos|reached your daily/i.test(txt)) {
        const line = txt.split(/\r?\n/).find((l) => /daily upload limit|reached your daily|too many videos/i.test(l));
        return (line || "YouTube daily upload limit reached.").trim().slice(0, 180);
      }
      return null;
    })
    .catch(() => null);
  if (midCapMsg) {
    return { status: "rate_limited", message: `${midCapMsg} (TikTok still published cleanly; YouTube resumes automatically when 24h cap resets.)` };
  }

  for (let step = 0; step < 3; step++) {
    const nextBtn = await page.$("#next-button");
    if (!nextBtn) break;
    await nextBtn.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    const isVisible = await nextBtn.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && !el.hasAttribute("disabled");
    }).catch(() => false);
    if (!isVisible) break;
    await nextBtn.click().catch(() => nextBtn.evaluate((el) => el.click()));
    await sleep(1400);
  }

  const visName =
    visibility === "private" ? "PRIVATE" : visibility === "unlisted" ? "UNLISTED" : "PUBLIC";
  const visRadio = await page
    .waitForSelector(`tp-yt-paper-radio-button[name="${visName}"]`, { visible: true, timeout: 15_000 })
    .catch(() => null);
  if (visRadio) {
    await visRadio.evaluate((el) => el.scrollIntoView({ block: "center" })).catch(() => {});
    await visRadio.click().catch(() => visRadio.evaluate((el) => el.click()));
    await sleep(800);
  }

  log("YouTube Shorts: waiting for upload processing…");
  const uploadDeadline = Date.now() + 180_000;
  while (Date.now() < uploadDeadline) {
    const progressText = await page
      .evaluate(() => {
        const el = document.querySelector(".progress-label, ytcp-video-upload-progress");
        return (el?.textContent || "").trim();
      })
      .catch(() => "");
    if (progressText && /uploading\s+\d+%/i.test(progressText)) {
      await sleep(2500);
      continue;
    }
    const doneDisabled = await page
      .evaluate(() => {
        const btn = document.querySelector("#done-button");
        return !btn || btn.hasAttribute("disabled") || btn.getAttribute("aria-disabled") === "true";
      })
      .catch(() => true);
    if (!doneDisabled) break;
    await sleep(2000);
  }

  const doneBtn = await page.$("#done-button");
  if (!doneBtn) {
    return { status: "error", message: "Could not find the Publish/Save button in YouTube Studio." };
  }

  log(`YouTube Shorts: publishing (${visName.toLowerCase()})…`);
  await doneBtn.click();
  await sleep(4500);

  const publishedUrl = await page
    .evaluate(() => {
      const a = document.querySelector('a[href*="youtu.be/"], a[href*="youtube.com/shorts/"]');
      return a ? a.getAttribute("href") : null;
    })
    .catch(() => null);

  log(`YouTube Shorts: published${publishedUrl ? ` (${publishedUrl})` : ""}!`);
  return {
    status: "published",
    url: publishedUrl,
    message: `Published as YouTube Short (${visName.toLowerCase()}).`,
  };
}

/**
 * Attaches a trending viral TikTok sound inside TikTok Studio's built-in Sounds editor
 * as a subtle background bed (e.g. -24 dB) while keeping the video's main audio
 * (narrator voice + main soundtrack) loud and crystal-clear on top at 0 dB (100%)!
 * Never throws or blocks publishing if TikTok's editor layout changes.
 */
async function attachTikTokViralSound(page, { backgroundDb = -24, searchQuery = "" } = {}, log = () => {}) {
  const clampedDb = Math.max(-45, Math.min(-6, Math.round(Number(backgroundDb) || -24)));
  try {
    log(`TikTok Viral Sound: opening Sounds editor to layer viral music at ${clampedDb} dB under your main audio…`);
    const openedSounds = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button.editor-entrance, button, [role='button']"));
      const s = btns.find((b) => /^\s*sounds\s*$/i.test((b.innerText || b.textContent || "").trim()));
      if (s) {
        s.scrollIntoView({ block: "center" });
        s.click();
        return true;
      }
      return false;
    });
    if (!openedSounds) {
      log("TikTok Viral Sound: Sounds button not visible on this upload — continuing with main audio.");
      return { attached: false, soundName: null, backgroundDb: clampedDb };
    }

    // Wait for TikTok Studio's Sounds editor panel to mount
    await sleep(4500);

    // Dismiss one-time "Phone mode / Got it" popup if present
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll("button")).find((el) =>
        /^\s*got it\s*$/i.test((el.innerText || el.textContent || "").trim()),
      );
      if (b) b.click();
    });
    await sleep(900);

    // Optional search query (otherwise use TikTok's top trending "For You" viral sounds!)
    const cleanQuery = String(searchQuery || "").trim();
    if (cleanQuery) {
      const searchInput = await page.$('input[placeholder*="Search sounds" i], input[placeholder*="Search" i]');
      if (searchInput) {
        await searchInput.click();
        await page.keyboard.down("Control");
        await page.keyboard.press("KeyA");
        await page.keyboard.up("Control");
        await page.keyboard.type(cleanQuery, { delay: 20 });
        await page.keyboard.press("Enter");
        await sleep(3000);
      }
    }

    // Locate visible circular "+" buttons in the left Sounds drawer (For You viral tracks)
    const plusBtns = await page.evaluate(() => {
      return Array.from(document.querySelectorAll("button, [role='button']"))
        .map((el) => {
          const r = el.getBoundingClientRect();
          const cls = (el.className || "").toString();
          const row = el.closest("div[class*='item' i], li, div")?.parentElement || el.parentElement;
          const rowText = (row?.innerText || "").replace(/\s+/g, " ").trim().slice(0, 70);
          return {
            x: Math.round(r.x),
            y: Math.round(r.y),
            w: Math.round(r.width),
            h: Math.round(r.height),
            cls,
            rowText,
          };
        })
        .filter(
          (b) =>
            b.w >= 20 &&
            b.w <= 48 &&
            b.h >= 20 &&
            b.h <= 48 &&
            b.x >= 240 &&
            b.x <= 450 &&
            b.y >= 200 &&
            b.y <= 680 &&
            /shape-rounded|Button__root/i.test(b.cls),
        );
    });

    if (!plusBtns.length) {
      log("TikTok Viral Sound: no trending sound buttons loaded — cancelling editor cleanly.");
      await clickByText(page, ["button"], ["^\\s*Cancel\\s*$"]);
      await sleep(1500);
      return { attached: false, soundName: null, backgroundDb: clampedDb };
    }

    // Pick among the top 5 viral trending sounds so posts rotate fresh trending audio!
    const topChoices = plusBtns.slice(0, Math.min(5, plusBtns.length));
    const chosen = topChoices[Math.floor(Math.random() * topChoices.length)];
    await page.mouse.click(chosen.x + chosen.w / 2, chosen.y + chosen.h / 2);
    await sleep(3200);

    // Read the newly attached track name from the timeline bar if visible
    const trackName = await page
      .evaluate((fallback) => {
        const rightTitle = document.querySelector(".Editor__rightPropSettingPanel");
        const timelineAudio = Array.from(document.querySelectorAll("div, span"))
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { t: (el.innerText || "").trim(), y: r.y, x: r.x, h: r.height };
          })
          .find((item) => item.y > 700 && item.x > 60 && item.x < 350 && item.h < 40 && item.t.length > 1 && item.t.length < 48);
        return timelineAudio?.t || fallback || (rightTitle ? "Trending Viral Sound" : "Trending Viral Sound");
      }, chosen.rowText)
      .catch(() => chosen.rowText || "Trending Viral Sound");

    // Set the added viral sound's Volume (dB) input in the right Audio panel to backgroundDb (e.g. -24 dB),
    // keeping our main video's original voice + soundtrack untouched on top at 0 dB (100%)!
    const volInput = await page
      .waitForSelector(".Editor__rightPropSettingPanel input.PropSettingInput__input, .PropSettingPanel__wrap input[type='text']", {
        visible: true,
        timeout: 8000,
      })
      .catch(() => null);

    let volumeAdjusted = false;
    if (volInput) {
      await volInput.click({ clickCount: 3 });
      await page.keyboard.down("Control");
      await page.keyboard.press("KeyA");
      await page.keyboard.up("Control");
      await page.keyboard.press("Backspace");
      await page.keyboard.type(String(clampedDb), { delay: 25 });
      await page.keyboard.press("Enter");
      await sleep(800);
      volumeAdjusted = true;
    } else {
      // Fallback: drag/click the Volume slider track near the left-low background level (-24 dB in [-60..20] = 45%)
      const sliderRect = await page.evaluate(() => {
        const s = document.querySelector(".Editor__rightPropSettingPanel [role='slider']");
        if (!s) return null;
        const r = s.getBoundingClientRect();
        return { x: r.x, y: r.y, w: r.width, h: r.height };
      });
      if (sliderRect && sliderRect.w > 20) {
        const pct = Math.max(0.15, Math.min(0.65, (clampedDb + 60) / 80));
        await page.mouse.click(sliderRect.x + sliderRect.w * pct, sliderRect.y + sliderRect.h / 2);
        await sleep(800);
        volumeAdjusted = true;
      }
    }

    log(
      `TikTok Viral Sound: added "${trackName}" (${volumeAdjusted ? `${clampedDb} dB background bed` : "attached"} under your 100% main audio) — saving edit…`,
    );

    // Click the top-right pink "Save" button (strictly y < 100 so we never click "Save draft")
    const savedEdit = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll("button"));
      const saveBtn = btns.find((b) => {
        const r = b.getBoundingClientRect();
        return r.y < 100 && r.width > 40 && /^\s*save\s*$/i.test((b.innerText || b.textContent || "").trim());
      });
      if (saveBtn) {
        saveBtn.click();
        return true;
      }
      return false;
    });

    if (!savedEdit) {
      log("TikTok Viral Sound: Save button not found — exiting editor cleanly.");
      await clickByText(page, ["button"], ["^\\s*Cancel\\s*$"]);
      await sleep(1500);
      return { attached: false, soundName: null, backgroundDb: clampedDb };
    }

    // Wait for TikTok Studio to finish saving the sound edit and return to the Upload screen
    await sleep(3500);
    await page
      .waitForSelector('.public-DraftEditor-content[contenteditable="true"], [contenteditable="true"]', {
        visible: true,
        timeout: 25_000,
      })
      .catch(() => null);
    await sleep(1500);
    log(`TikTok Viral Sound: saved "${trackName}" at ${clampedDb} dB in background (main voice & music on top at 0 dB)!`);
    return { attached: true, soundName: trackName, backgroundDb: clampedDb };
  } catch (err) {
    log(`TikTok Viral Sound: skipped (${err instanceof Error ? err.message : String(err)}) — keeping main audio.`);
    // Ensure we aren't stuck inside the editor modal
    await clickByText(page, ["button"], ["^\\s*Cancel\\s*$"]).catch(() => {});
    await sleep(1200);
    return { attached: false, soundName: null, backgroundDb: clampedDb };
  }
}

/**
 * Publishes an MP4 to TikTok Studio as a Normal Video post (strips #Shorts tag)
 * and optionally attaches a trending viral TikTok sound quietly in the background (-24 dB)
 * beneath the video's main audio (100% / 0 dB).
 */
async function publishToTikTokStudio(
  page,
  { videoPath, caption, visibility, tiktokViralSound = true, tiktokViralSoundDb = -24, tiktokViralSoundQuery = "" },
  log,
) {
  log("TikTok Normal Video: opening tiktok.com/tiktokstudio/upload…");
  try {
    await page.goto("https://www.tiktok.com/tiktokstudio/upload", {
      waitUntil: "domcontentloaded",
      timeout: 75_000,
    });
  } catch {
    log("TikTok Normal Video: retrying upload page navigation…");
    await page.goto("https://www.tiktok.com/tiktokstudio/upload", {
      waitUntil: "domcontentloaded",
      timeout: 75_000,
    });
  }
  await sleep(3500);

  if (/\/login/i.test(page.url())) {
    log("TikTok Studio: sign-in required. Waiting up to 90s for you to sign in inside Chrome…");
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline && /\/login/i.test(page.url())) {
      await sleep(2000);
    }
    if (/\/login/i.test(page.url())) {
      return { status: "needs_login", message: "Please click Connect TikTok and sign in first." };
    }
    await page.goto("https://www.tiktok.com/tiktokstudio/upload", {
      waitUntil: "domcontentloaded",
      timeout: 45_000,
    });
    await sleep(3000);
  }

  // Ensure standard Video mode (not Photo / Carousel mode) if tab exists.
  await clickByText(page, ['button[role="tab"]', "button"], ["^\\s*Video\\s*$"]);
  await sleep(600);

  let fileInput = await page
    .waitForSelector('input[type="file"][accept*="video"], input[type="file"]', { timeout: 25_000 })
    .catch(() => null);

  if (!fileInput) {
    const hasCaptcha = await page
      .evaluate(() => /verify|captcha|puzzle/i.test(document.body.innerText || ""))
      .catch(() => false);
    if (hasCaptcha) {
      log("TikTok Studio: security check detected — please complete it in the Chrome window (waiting up to 90s)…");
      fileInput = await page
        .waitForSelector('input[type="file"][accept*="video"], input[type="file"]', { timeout: 90_000 })
        .catch(() => null);
    }
  }

  if (!fileInput) {
    return {
      status: "error",
      message: "Could not locate TikTok Studio's video upload input. Check that you are signed in to TikTok Studio.",
    };
  }

  log("TikTok Normal Video: uploading MP4…");
  await fileInput.uploadFile(videoPath);

  const editor = await page
    .waitForSelector('.public-DraftEditor-content[contenteditable="true"], [contenteditable="true"]', {
      visible: true,
      timeout: 60_000,
    })
    .catch(() => null);

  if (!editor) {
    return { status: "error", message: "TikTok Studio caption editor did not load after uploading the video." };
  }

  await sleep(2500);

  // Layer a viral trending TikTok sound quietly in the background (-24 dB) under our 100% main audio BEFORE writing caption!
  let viralSoundResult = null;
  if (tiktokViralSound !== false) {
    viralSoundResult = await attachTikTokViralSound(
      page,
      { backgroundDb: tiktokViralSoundDb, searchQuery: tiktokViralSoundQuery },
      log,
    );
  }

  // Re-query caption editor after returning from TikTok Sounds editor so DOM reference is fresh
  const liveEditor =
    (await page
      .waitForSelector('.public-DraftEditor-content[contenteditable="true"], [contenteditable="true"]', {
        visible: true,
        timeout: 20_000,
      })
      .catch(() => null)) || editor;

  // Strip YouTube's #Shorts tag so TikTok receives a native normal video caption + all custom & viral hashtags.
  const cleanTikTokCaption = String(caption || "")
    .replace(/\B#shorts?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);

  log("TikTok Normal Video: writing caption & hashtags…");
  await liveEditor.click();
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(cleanTikTokCaption, { delay: 14 });
  await sleep(1000);

  if (visibility === "private") {
    log("TikTok Normal Video: setting visibility to Only you…");
    await clickByText(page, ['button[role="combobox"]', '[data-e2e*="select"]', "div[role='button']"], [
      "Everyone",
      "Public",
    ]);
    await sleep(600);
    await clickByText(page, ['[role="option"]', "div", "span"], ["Only you", "Private"]);
    await sleep(600);
  }

  log("TikTok Normal Video: waiting for upload processing to finish…");
  const deadline = Date.now() + 180_000;
  let postReady = false;
  while (Date.now() < deadline) {
    const state = await page
      .evaluate(() => {
        const btns = Array.from(document.querySelectorAll("button"));
        const post = btns.find((b) => /^\s*post\s*$/i.test(b.innerText || b.textContent || ""));
        if (!post) return { found: false, disabled: true };
        const disabled =
          post.disabled ||
          post.getAttribute("aria-disabled") === "true" ||
          post.getAttribute("data-disabled") === "true";
        return { found: true, disabled };
      })
      .catch(() => ({ found: false, disabled: true }));
    if (state.found && !state.disabled) {
      postReady = true;
      break;
    }
    await sleep(2500);
  }

  if (!postReady) {
    return {
      status: "error",
      message: "TikTok's Post button did not enable in time. You can click Post manually in the open Chrome window.",
    };
  }

  log("TikTok Normal Video: clicking Post…");
  await clickByText(page, ["button"], ["^\\s*Post\\s*$"]);
  await sleep(5000);

  await clickByText(page, ["button"], ["^\\s*Post now\\s*$", "^\\s*Continue to post\\s*$"]);
  await sleep(3000);

  log("TikTok Normal Video: posted successfully!");
  const soundNote = viralSoundResult?.attached
    ? ` + Viral BG sound "${viralSoundResult.soundName}" (${viralSoundResult.backgroundDb} dB under main audio)`
    : "";
  return {
    status: "published",
    viralSound: viralSoundResult,
    message: `Posted as Normal TikTok Video (${visibility === "private" ? "only you" : "everyone"})${soundNote}.`,
  };
}

/**
 * Publishes an exported MP4 to YouTube Shorts and/or TikTok Normal Video.
 */
export async function publishToStudios({
  videoPath,
  tiktokVideoPath,
  youtubeTitle,
  tiktokCaption,
  description,
  visibility = "public",
  madeForKids = false,
  platforms = { youtube: true, tiktok: true },
  tiktokViralSound = true,
  tiktokViralSoundDb = -24,
  tiktokViralSoundQuery = "",
  onLog,
}) {
  if (!videoPath || !existsSync(videoPath)) {
    throw new Error("Exported MP4 file could not be found on disk.");
  }
  const wantYT = Boolean(platforms?.youtube);
  const wantTT = Boolean(platforms?.tiktok);
  if (!wantYT && !wantTT) {
    throw new Error("Select at least one platform (YouTube or TikTok) to publish.");
  }

  const log = (msg) => onLog?.(msg);
  const results = {};
  const browser = await launchStudioBrowser("publish", false);

  try {
    const pages = await browser.pages();
    const page = pages[0] || (await browser.newPage());

    if (wantYT) {
      try {
        results.youtube = await publishToYouTubeStudio(
          page,
          { videoPath, title: youtubeTitle, description, visibility, madeForKids },
          log,
        );
      } catch (err) {
        results.youtube = {
          status: "error",
          message: err instanceof Error ? err.message : String(err),
        };
      }
    }

    if (wantTT) {
      try {
        const ttPath = tiktokVideoPath && existsSync(tiktokVideoPath) ? tiktokVideoPath : videoPath;
        results.tiktok = await publishToTikTokStudio(
          page,
          {
            videoPath: ttPath,
            caption: tiktokCaption,
            visibility,
            tiktokViralSound,
            tiktokViralSoundDb,
            tiktokViralSoundQuery,
          },
          log,
        );
      } catch (err) {
        results.tiktok = {
          status: "error",
          message: err instanceof Error ? err.message : String(err),
        };
      }
    }
  } finally {
    const needsLogin =
      results.youtube?.status === "needs_login" ||
      results.tiktok?.status === "needs_login";
    if (!needsLogin) {
      await sleep(3000);
      await browser.close().catch(() => {});
    } else {
      log("Keeping the Studio Chrome window open so you can sign in.");
    }
  }

  return results;
}

/**
 * Applies the Vividly Vibe profile picture and YouTube channel banner directly
 * to YouTube Studio Customization and TikTok Profile inside the persistent Chrome session.
 */
export async function applyChannelBranding({
  logoPath,
  bannerPath,
  platforms = { youtube: true, tiktok: true },
  onLog,
}) {
  if (!existsSync(logoPath)) throw new Error("Vividly Vibe logo file not found.");
  const log = (msg) => onLog?.(msg);
  const results = {};
  const browser = await launchStudioBrowser("brand", false);

  try {
    const pages = await browser.pages();
    const page = pages[0] || (await browser.newPage());

    // 1. YouTube Studio -> Customization -> Profile (Banner + Profile Picture)
    if (platforms.youtube) {
      try {
        log("YouTube Branding: opening YouTube Studio…");
        await page.goto("https://studio.youtube.com", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await sleep(3500);

        if (/accounts\.google\.com/i.test(page.url())) {
          log("YouTube Branding: sign-in required — please sign in inside Chrome (waiting up to 90s)…");
          const deadline = Date.now() + 90_000;
          while (Date.now() < deadline && /accounts\.google\.com/i.test(page.url())) {
            await sleep(2000);
          }
          if (/accounts\.google\.com/i.test(page.url())) {
            results.youtube = { status: "needs_login", message: "Sign in to YouTube Studio first." };
          }
        }

        if (!results.youtube) {
          // Navigate directly to the channel's Customization -> Profile page
          const match = /\/channel\/([^/?#]+)/.exec(page.url());
          if (match) {
            await page.goto(`https://studio.youtube.com/channel/${match[1]}/editing/profile`, {
              waitUntil: "domcontentloaded",
              timeout: 45_000,
            });
            await sleep(4000);
          } else {
            await clickByText(page, ["a", "tp-yt-paper-icon-item", "span"], ["^Customi[sz]ation$"]);
            await sleep(3500);
          }

          // Helper to upload an image via YouTube Studio's banner/picture file chooser
          const uploadYtImage = async (sectionLabel, filePath) => {
            if (!existsSync(filePath)) return false;
            const [fileChooser] = await Promise.all([
              page.waitForFileChooser({ timeout: 12_000 }).catch(() => null),
              page.evaluate((label) => {
                const headings = Array.from(document.querySelectorAll("h3, h2, .section-title, .label, span, div"));
                const anchor = headings.find((el) => new RegExp(`^\\s*${label}\\s*$`, "i").test((el.textContent || "").trim()));
                const container = anchor?.closest("ytcp-channel-editing-image-section, .section, .image-section") || anchor?.parentElement?.parentElement;
                if (!container) return false;
                const btn = Array.from(container.querySelectorAll("ytcp-button, button")).find((b) =>
                  /^(upload|change)$/i.test((b.innerText || b.textContent || "").trim()),
                );
                if (btn) {
                  btn.click();
                  return true;
                }
                return false;
              }, sectionLabel),
            ]);
            if (!fileChooser) return false;
            await fileChooser.accept([filePath]);
            await sleep(2800);
            await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
            await sleep(2000);
            return true;
          };

          log("YouTube Branding: uploading Vividly Vibe 2560×1440 Banner image…");
          const bannerOk = await uploadYtImage("Banner image", bannerPath);
          log(bannerOk ? "YouTube Branding: Banner staged!" : "YouTube Branding: Banner button not matched, trying fallback…");

          log("YouTube Branding: uploading Vividly Vibe Profile Picture…");
          const picOk = await uploadYtImage("Picture", logoPath);
          log(picOk ? "YouTube Branding: Profile Picture staged!" : "YouTube Branding: Picture button not matched, trying fallback…");

          // Fallback to raw input[type="file"] if fileChooser wasn't triggered
          if (!bannerOk || !picOk) {
            const fileInputs = await page.$$('input[type="file"]');
            if (!bannerOk && fileInputs[0] && existsSync(bannerPath)) {
              await fileInputs[0].uploadFile(bannerPath);
              await sleep(2800);
              await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
              await sleep(2000);
            }
            if (!picOk && (fileInputs[1] || fileInputs[0])) {
              await (fileInputs[1] || fileInputs[0]).uploadFile(logoPath);
              await sleep(2800);
              await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
              await sleep(2000);
            }
          }

          log("YouTube Branding: clicking Publish…");
          await sleep(1000);
          const pubClicked = await clickByText(page, ["ytcp-button#publish-button", "#publish-button", "button"], [
            "^Publish$",
          ]);
          await sleep(4500);
          results.youtube = {
            status: pubClicked ? "published" : "error",
            message: pubClicked
              ? "Vividly Vibe logo & 2560×1440 banner published on YouTube Studio!"
              : "Uploaded assets — click Publish in the open YouTube Studio tab to confirm.",
          };
        }
      } catch (err) {
        results.youtube = { status: "error", message: err instanceof Error ? err.message : String(err) };
      }
    }

    // 2. TikTok Profile -> Edit profile -> Upload Avatar
    if (platforms.tiktok) {
      try {
        log("TikTok Branding: opening TikTok Studio to locate your profile…");
        await page.goto("https://www.tiktok.com/tiktokstudio", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await sleep(3500);

        if (/\/login/i.test(page.url())) {
          log("TikTok Branding: sign-in required — please sign in inside Chrome (waiting up to 90s)…");
          const deadline = Date.now() + 90_000;
          while (Date.now() < deadline && /\/login/i.test(page.url())) {
            await sleep(2000);
          }
          if (/\/login/i.test(page.url())) {
            results.tiktok = { status: "needs_login", message: "Sign in to TikTok first." };
          }
        }

        if (!results.tiktok) {
          // Discover user's @handle from TikTok Studio page or cookies/links
          const profileHref = await page.evaluate(() => {
            const links = Array.from(document.querySelectorAll('a[href*="/@"]'));
            const match = links.find((a) => /tiktok\.com\/@[a-zA-Z0-9._-]+/i.test(a.href));
            return match ? match.href : null;
          });

          const targetUrl = profileHref || "https://www.tiktok.com/profile";
          log(`TikTok Branding: opening profile (${targetUrl})…`);
          await page.goto(targetUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
          await sleep(4500);

          log("TikTok Branding: clicking Edit profile…");
          const editBtn = await page
            .waitForSelector('[data-e2e="edit-profile-entrance"], button[aria-label*="Edit profile" i]', {
              timeout: 20_000,
            })
            .catch(() => null);
          if (editBtn) {
            await editBtn.click();
          } else {
            await clickByText(page, ["button", "a", "div[role='button']"], ["Edit profile"]);
          }
          await sleep(3000);

          const avatarInput = await page
            .waitForSelector('input[type="file"][accept*="image"], input[type="file"]', { timeout: 20_000 })
            .catch(() => null);

          if (!avatarInput) {
            results.tiktok = {
              status: "error",
              message: "Opened TikTok Profile — click Edit Profile and select public/brand/vividly-vibe-logo.png.",
            };
          } else {
            log("TikTok Branding: uploading Vividly Vibe 1024×1024 profile photo…");
            await avatarInput.uploadFile(logoPath);
            await sleep(3500);
            await clickByText(page, ["button"], ["^Apply$", "^Confirm$"]);
            await sleep(2500);
            const saved = await clickByText(page, ["button"], ["^Save$"]);
            await sleep(4000);
            results.tiktok = {
              status: saved ? "published" : "error",
              message: saved
                ? "Vividly Vibe profile logo saved on TikTok!"
                : "Logo uploaded — click Save in the open TikTok window to confirm.",
            };
          }
        }
      } catch (err) {
        results.tiktok = { status: "error", message: err instanceof Error ? err.message : String(err) };
      }
    }
  } finally {
    const needsUser =
      results.youtube?.status !== "published" || (platforms.tiktok && results.tiktok?.status !== "published");
    if (!needsUser) {
      await sleep(3000);
      await browser.close().catch(() => {});
    } else {
      log("Keeping Chrome open so you can review or confirm the branding update.");
    }
  }

  return results;
}
