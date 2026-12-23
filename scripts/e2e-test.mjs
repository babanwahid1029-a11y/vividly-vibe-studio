// End-to-end test of the real workflow in headless Chrome:
// generates real test clips, uploads via drag & drop, adds sections with PLUS,
// types text, shuffles, exports through FFmpeg.wasm, downloads and verifies the MP4,
// then resets. Usage: start `npm run preview`, then `npm run test:e2e`.
import puppeteer from "puppeteer-core";
import { mkdirSync, readdirSync, statSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";

const URL = process.env.APP_URL || "http://localhost:4173/";
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const OUT = resolve("test-output");
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });

const log = (...a) => console.log("[e2e]", ...a);
const assert = (c, m) => {
  if (!c) throw new Error("ASSERTION FAILED: " + m);
  log("✓", m);
};

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--autoplay-policy=no-user-gesture-required", "--window-size=1440,1000"],
  defaultViewport: { width: 1440, height: 1000 },
});
const page = await browser.newPage();
page.on("console", (m) => (m.type() === "error" || m.text().startsWith("[ffmpeg]")) && log("console:", m.text()));
page.on("pageerror", (e) => log("page error:", e.message));
const cdp = await page.createCDPSession();
await cdp.send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: OUT });

await page.goto(URL, { waitUntil: "networkidle0" });
assert(await page.evaluate(() => crossOriginIsolated), "page is cross-origin isolated");
assert((await page.$$(".clip-card")).length === 1, "starts with exactly one video section");

await page.type("#main-title", "Ranking Best Dodgeball Fails");

// Generate real WebM clips in the page (canvas + optional audio tone).
await page.evaluate(async () => {
  async function makeClip(name, w, h, seconds, colour, withAudio) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d");
    const stream = c.captureStream(30);
    let ac;
    if (withAudio) {
      ac = new AudioContext();
      const osc = ac.createOscillator();
      osc.frequency.value = 440;
      const dest = ac.createMediaStreamDestination();
      osc.connect(dest);
      osc.start();
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
    }
    const rec = new MediaRecorder(stream, { mimeType: withAudio ? "video/webm;codecs=vp8,opus" : "video/webm;codecs=vp8" });
    const chunks = [];
    rec.ondataavailable = (e) => chunks.push(e.data);
    const start = performance.now();
    const draw = () => {
      const t = (performance.now() - start) / 1000;
      ctx.fillStyle = colour;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(w / 2 + Math.sin(t * 3) * w * 0.3, h / 2, Math.min(w, h) * 0.12, 0, Math.PI * 2);
      ctx.fill();
      ctx.font = `bold ${Math.round(h / 8)}px sans-serif`;
      ctx.fillText(name, 20, h - 30);
    };
    const iv = setInterval(draw, 33);
    draw();
    rec.start(200);
    await new Promise((r) => setTimeout(r, seconds * 1000));
    rec.stop();
    await new Promise((r) => (rec.onstop = r));
    clearInterval(iv);
    ac?.close();
    return new File(chunks, `${name}.webm`, { type: "video/webm" });
  }
  window.__clips = [
    await makeClip("landscape", 1280, 720, 2, "#c0392b", true),
    await makeClip("vertical", 720, 1280, 2, "#2471a3", false),
    await makeClip("square", 640, 640, 1.5, "#1e8449", true),
  ];
});
log("generated 3 test clips");

async function dropInto(cardIndex, clipIndex) {
  await page.evaluate(
    (ci, k) => {
      const zone = document.querySelectorAll(".clip-card")[ci].querySelector(".dropzone");
      const dt = new DataTransfer();
      dt.items.add(window.__clips[k]);
      zone.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    },
    cardIndex,
    clipIndex,
  );
  await page
    .waitForFunction((ci) => document.querySelectorAll(".clip-card")[ci]?.querySelector(".clip-media"), { timeout: 10000 }, cardIndex)
    .catch(async (e) => {
      await page.screenshot({ path: join(OUT, "fail-drop.png") });
      log("drop failed; clip sizes:", await page.evaluate(() => window.__clips.map((f) => f.size + " " + f.type)));
      log("toast:", await page.evaluate(() => document.querySelector(".toast")?.textContent));
      throw e;
    });
}

const texts = ["The Unexpected Hit", "The Worst Dodge Ever", "Nobody Saw That Coming"];
for (let i = 0; i < 3; i++) {
  if (i > 0) {
    await page.$eval(".plus-btn", (el) => el.click());
    await page.waitForFunction((n) => document.querySelectorAll(".clip-card").length === n, {}, i + 1);
  }
  if (i === 1) {
    // Test real YouTube link import into VIDEO 2
    const urlInput = (await page.$$(".clip-card"))[i].$(".url-input");
    await (await urlInput).type("https://www.youtube.com/watch?v=jNQXAC9IVRw");
    const fetchBtn = await (await page.$$(".clip-card"))[i].$(".url-btn");
    await fetchBtn.click();
    await page.waitForFunction(
      (ci) => document.querySelectorAll(".clip-card")[ci]?.querySelector(".clip-media"),
      { timeout: 60000 },
      i,
    );
    log("✓ fetched real YouTube video into VIDEO 2 via link");
  } else {
    await dropInto(i, i);
  }
  const inputs = await page.$$(".clip-card .text-input");
  await inputs[i].type(texts[i]);
}
assert((await page.$$(".clip-card")).length === 3, "PLUS created VIDEO 2 and VIDEO 3");

const readCards = () =>
  page.evaluate(() =>
    [...document.querySelectorAll(".clip-card")].map((c) => ({
      heading: c.querySelector(".clip-title").textContent,
      rank: c.querySelector(".rank-chip")?.textContent,
      file: c.querySelector(".file-name")?.textContent,
      text: c.querySelector(".text-input").value,
    })),
  );
const before = await readCards();
console.table(before);
assert(before.map((c) => c.rank).join() === "1.,2.,3.", "automatic numbering 1. 2. 3.");

await page
  .waitForFunction(() => [...document.querySelectorAll(".clip-meta .file-info")].filter((e) => e.textContent.includes("×")).length === 3, { timeout: 20000 })
  .catch(async () => log("metadata not read for all clips:", await page.$$eval(".clip-meta .file-info", (els) => els.map((e) => e.textContent))));
await page.screenshot({ path: join(OUT, "ui-before-shuffle.png"), fullPage: false });

// Shuffle.
const pairs = new Map(before.map((c) => [c.file, c.text]));
await page.click(".btn-secondary");
await new Promise((r) => setTimeout(r, 700));
const after = await readCards();
console.table(after);
assert(after.map((c) => c.file).join() !== before.map((c) => c.file).join(), "shuffle changed the actual order");
assert(after.every((c) => pairs.get(c.file) === c.text), "each video kept its own text");
assert(new Set(after.map((c) => c.file)).size === 3, "no videos lost or duplicated");
assert(after.map((c) => c.rank).join() === "1.,2.,3." && after[0].heading === "VIDEO 1", "numbers updated after shuffle");

// Preview playback sanity.
await page.click(".big-play");
await new Promise((r) => setTimeout(r, 1200));
await page.screenshot({ path: join(OUT, "ui-preview-playing.png") });
await page.click(".play-btn");

// Export.
const t0 = Date.now();
await page.click(".btn-primary");
let lastStage = "";
const poll = setInterval(async () => {
  const s = await page.evaluate(() => document.querySelector(".modal[open] .modal-text")?.textContent + " " + (document.querySelector(".progress-pct")?.textContent ?? "")).catch(() => "");
  if (s !== lastStage) log("  ", (lastStage = s));
}, 1000);
await page.waitForFunction(
  () => /ready|didn't finish/.test(document.querySelector(".modal[open] .modal-title")?.textContent ?? ""),
  { timeout: 10 * 60 * 1000 },
);
clearInterval(poll);
const heading = await page.$eval(".modal[open] .modal-title", (e) => e.textContent);
if (!heading.includes("ready")) {
  const msg = await page.$eval(".modal[open] .modal-text", (e) => e.textContent);
  throw new Error("Export failed: " + msg);
}
log(`export finished in ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// Verify the exported MP4 in the browser.
const info = await page.evaluate(async () => {
  const v = document.querySelector(".result-video");
  if (v.readyState < 1) await new Promise((r) => (v.onloadedmetadata = r));
  const frames = [];
  const grab = async (t) => {
    v.currentTime = t;
    await new Promise((r) => (v.onseeked = r));
    const c = document.createElement("canvas");
    c.width = 540;
    c.height = 960;
    c.getContext("2d").drawImage(v, 0, 0, 540, 960);
    frames.push(c.toDataURL("image/png"));
  };
  for (const t of [0.8, 3.0, Math.max(4.5, v.duration - 0.6)]) await grab(Math.min(t, v.duration - 0.1));
  return { w: v.videoWidth, h: v.videoHeight, d: v.duration, frames };
});
info.frames.forEach((f, k) => writeFileSync(join(OUT, `export-frame-${k + 1}.png`), Buffer.from(f.split(",")[1], "base64")));
log("exported video:", info.w, "x", info.h, "duration", info.d.toFixed(2), "s");
assert(info.w === 1080 && info.h === 1920, "output is 1080x1920");
assert(info.d > 20 && info.d < 25, "full duration of all 3 clips preserved (~22.5s incl. 19s YouTube clip)");

await new Promise((r) => setTimeout(r, 1500));
const files = readdirSync(OUT).filter((f) => f.endsWith(".mp4"));
assert(files.length === 1 && files[0] === "ranking-best-dodgeball-fails.mp4", "MP4 downloaded with title-based name");
log("download size:", (statSync(join(OUT, files[0])).size / 1024).toFixed(0), "KB");

// Reset.
await page.click(".modal[open] .btn-secondary");
await page.click(".btn-ghost");
await page.waitForSelector("#reset-title", { visible: true });
await page.click(".modal[open] .btn-danger");
await new Promise((r) => setTimeout(r, 400));
const state = await page.evaluate(() => ({
  cards: document.querySelectorAll(".clip-card").length,
  title: document.querySelector("#main-title").value,
  text: document.querySelector(".text-input").value,
  hasMedia: !!document.querySelector(".clip-media"),
}));
assert(state.cards === 1 && !state.title && !state.text && !state.hasMedia, "reset returns to a single empty VIDEO 1");

await browser.close();
log("ALL CHECKS PASSED");
