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

  const titleBox = await page
    .waitForSelector('ytcp-social-suggestions-textbox#title-textarea #textbox, #title-textarea #textbox, #textbox', {
      visible: true,
      timeout: 45_000,
    })
    .catch(() => null);

  if (!titleBox) {
    return { status: "error", message: "YouTube Studio upload dialog did not open after selecting the file." };
  }

  await sleep(1500);
  const cleanBaseTitle = String(title || "").replace(/(^|\s)#shorts\b/gi, "").replace(/\s+/g, " ").trim();
  const shortTitle = `${cleanBaseTitle.slice(0, 92)} #Shorts`.trim();
  const shortDesc = /(^|\s)#shorts\b/i.test(description)
    ? description
    : `${description ? `${description}\n\n` : ""}#Shorts`;

  log("YouTube Shorts: filling title, #Shorts metadata & description…");
  await titleBox.click({ clickCount: 3 });
  await page.keyboard.down("Control");
  await page.keyboard.press("KeyA");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(shortTitle, { delay: 12 });

  const descBox = await page.$('ytcp-social-suggestions-textbox#description-textarea #textbox, #description-textarea #textbox');
  if (descBox && shortDesc) {
    await descBox.click();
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
    await audienceBtn.click();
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

  for (let step = 0; step < 3; step++) {
    const nextBtn = await page.$("#next-button");
    if (!nextBtn) break;
    await nextBtn.click();
    await sleep(1400);
  }

  const visName =
    visibility === "private" ? "PRIVATE" : visibility === "unlisted" ? "UNLISTED" : "PUBLIC";
  const visRadio = await page
    .waitForSelector(`tp-yt-paper-radio-button[name="${visName}"]`, { visible: true, timeout: 15_000 })
    .catch(() => null);
  if (visRadio) {
    await visRadio.click();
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
 * Publishes an MP4 to TikTok Studio as a Normal Video post (strips #Shorts tag).
 */
async function publishToTikTokStudio(page, { videoPath, caption, visibility }, log) {
  log("TikTok Normal Video: opening tiktok.com/tiktokstudio/upload…");
  await page.goto("https://www.tiktok.com/tiktokstudio/upload", {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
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

  await sleep(2000);
  // Strip YouTube's #Shorts tag so TikTok receives a native normal video caption + hashtags.
  const cleanTikTokCaption = String(caption || "")
    .replace(/\B#shorts?\b/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);

  log("TikTok Normal Video: writing caption & hashtags…");
  await editor.click();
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
  return {
    status: "published",
    message: `Posted as Normal TikTok Video (${visibility === "private" ? "only you" : "everyone"}).`,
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
          { videoPath: ttPath, caption: tiktokCaption, visibility },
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
    const needsUser =
      results.youtube?.status === "needs_login" ||
      results.tiktok?.status === "needs_login" ||
      results.youtube?.status === "error" ||
      results.tiktok?.status === "error";
    if (!needsUser) {
      await sleep(3500);
      await browser.close().catch(() => {});
    } else {
      log("Keeping the Studio Chrome window open so you can review or complete any prompt.");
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
            await sleep(3500);
          } else {
            await clickByText(page, ["a", "tp-yt-paper-icon-item", "span"], ["^Customi[sz]ation$"]);
            await sleep(3000);
          }

          // Upload Banner & Profile Picture via YouTube Studio file inputs
          const fileInputs = await page.$$('input[type="file"]');
          if (fileInputs.length >= 2 && existsSync(bannerPath)) {
            log("YouTube Branding: uploading Vividly Vibe 2560×1440 banner…");
            await fileInputs[0].uploadFile(bannerPath);
            await sleep(2500);
            await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
            await sleep(1800);

            log("YouTube Branding: uploading Vividly Vibe profile logo…");
            const refreshedInputs = await page.$$('input[type="file"]');
            const picInput = refreshedInputs[1] || refreshedInputs[0];
            if (picInput) {
              await picInput.uploadFile(logoPath);
              await sleep(2500);
              await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
              await sleep(1800);
            }
          } else if (fileInputs.length === 1) {
            log("YouTube Branding: uploading Vividly Vibe logo…");
            await fileInputs[0].uploadFile(logoPath);
            await sleep(2500);
            await clickByText(page, ["ytcp-button", "button"], ["^Done$"]);
            await sleep(1800);
          }

          log("YouTube Branding: clicking Publish…");
          const pubClicked = await clickByText(page, ["ytcp-button#publish-button", "#publish-button", "button"], [
            "^Publish$",
          ]);
          await sleep(3500);
          results.youtube = {
            status: pubClicked ? "published" : "error",
            message: pubClicked
              ? "Vividly Vibe logo & banner published on YouTube Studio!"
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
        log("TikTok Branding: opening TikTok profile…");
        await page.goto("https://www.tiktok.com/profile", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await sleep(3500);

        if (/\/login/i.test(page.url())) {
          log("TikTok Branding: sign-in required — please sign in inside Chrome (waiting up to 90s)…");
          const deadline = Date.now() + 90_000;
          while (Date.now() < deadline && /\/login/i.test(page.url())) {
            await sleep(2000);
          }
          if (/\/login/i.test(page.url())) {
            results.tiktok = { status: "needs_login", message: "Sign in to TikTok first." };
          } else {
            await page.goto("https://www.tiktok.com/profile", { waitUntil: "domcontentloaded", timeout: 45_000 });
            await sleep(3000);
          }
        }

        if (!results.tiktok) {
          log("TikTok Branding: opening Edit profile…");
          await clickByText(page, ["button", "a", "div[role='button']"], ["Edit profile"]);
          await sleep(2500);

          const avatarInput = await page
            .waitForSelector('input[type="file"][accept*="image"], input[type="file"]', { timeout: 15_000 })
            .catch(() => null);

          if (!avatarInput) {
            results.tiktok = {
              status: "error",
              message: "Opened TikTok Profile — click Edit Profile and select public/brand/vividly-vibe-logo.png.",
            };
          } else {
            log("TikTok Branding: uploading Vividly Vibe logo…");
            await avatarInput.uploadFile(logoPath);
            await sleep(2500);
            await clickByText(page, ["button"], ["^Apply$", "^Confirm$"]);
            await sleep(1500);
            const saved = await clickByText(page, ["button"], ["^Save$"]);
            await sleep(3000);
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
