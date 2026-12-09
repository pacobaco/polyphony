import puppeteer from "puppeteer-core";
const base = process.argv[2] || "http://localhost:3123";
const out = process.argv[3] || "/tmp";
const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"],
});
const page = await browser.newPage();
const logs = [];
page.on("console", (m) => logs.push(`[${m.type()}] ${m.text()}`));
page.on("pageerror", (e) => logs.push(`[pageerror] ${e.message}`));
await page.setViewport({ width: 1366, height: 900 });
await page.goto(base + "/", { waitUntil: "networkidle0" });
await page.screenshot({ path: `${out}/home-desktop.png` });
await page.screenshot({ path: `${out}/home-desktop-full.png`, fullPage: true });
for (const id of ["ein-feste-burg", "mille-regrets"]) {
  await page.goto(`${base}/piece/${id}?part=alto`, { waitUntil: "networkidle0" });
  await page.waitForSelector(".score-host svg", { timeout: 30000 });
  await new Promise((r) => setTimeout(r, 1000));
  const info = await page.evaluate(() => ({
    svgs: document.querySelectorAll(".score-host svg").length,
    lyrics: [...document.querySelectorAll(".score-host svg text")].map((t) => t.textContent).slice(0, 30).join(" "),
    phrases: document.querySelectorAll(".phrase-chip").length,
    status: document.querySelector(".score-status")?.textContent ?? null,
  }));
  console.log(id, JSON.stringify(info));
  // play
  await page.click(".play");
  await new Promise((r) => setTimeout(r, 4500));
  const st = await page.evaluate(() => ({ btn: document.querySelector(".play").textContent, time: document.querySelector(".time").textContent, cursor: !!document.querySelector("#cursorImg-0") || document.querySelectorAll("img[id^=cursorImg]").length }));
  console.log(" playing", JSON.stringify(st));
  await page.screenshot({ path: `${out}/piece-${id}-desktop.png` });
  await page.click(".play");
}
// sing-back mode
await page.goto(`${base}/piece/o-haupt?part=soprano`, { waitUntil: "networkidle0" });
await page.waitForSelector(".score-host svg", { timeout: 30000 });
const modes = await page.$$(".mode");
await modes[1].click();
await page.click(".play");
await new Promise((r) => setTimeout(r, 7000));
const sing = await page.evaluate(() => ({ btn: document.querySelector(".play").textContent, stats: document.querySelector(".sing-stats")?.textContent, err: document.querySelector(".sing .notice")?.textContent ?? null }));
console.log("sing", JSON.stringify(sing));
await page.screenshot({ path: `${out}/piece-sing-desktop.png` });
await page.click(".play");
await new Promise((r) => setTimeout(r, 500));
console.log("after stop", await page.evaluate(() => document.querySelector(".sing-stats")?.textContent));
// mobile
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
await page.goto(base + "/", { waitUntil: "networkidle0" });
await page.screenshot({ path: `${out}/home-mobile.png` });
await page.goto(`${base}/piece/wachet-auf?part=tenor`, { waitUntil: "networkidle0" });
await page.waitForSelector(".score-host svg", { timeout: 30000 });
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: `${out}/piece-mobile.png` });
await page.screenshot({ path: `${out}/piece-mobile-full.png`, fullPage: true });
console.log(logs.filter((l) => !l.includes("Download the React DevTools")).slice(0, 30).join("\n"));
await browser.close();
