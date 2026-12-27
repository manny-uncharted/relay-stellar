import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
mkdirSync(".private", { recursive: true, mode: 0o700 });
const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const p = await b.newPage({ viewport: { width: 1440, height: 970 } });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
p.on("console", (e) => {
  if (e.type() === "error") errors.push(e.text());
});
const click = async (text) =>
  p.getByText(text, { exact: true }).first().click({ timeout: 25000 });
const wait = async (text) =>
  p.getByText(text, { exact: false }).first().waitFor({ timeout: 90000 });
try {
  await p.goto("http://127.0.0.1:4177");
  await wait("New payout");
  await p.keyboard.press("Tab");
  assert.equal(
    await p.evaluate(() => document.activeElement.textContent),
    "Skip navigation",
  );
  await p.evaluate(() => document.fonts.ready);
  for (const width of [1440, 1024, 768, 375]) {
    await p.setViewportSize({ width, height: 970 });
    await p.screenshot({
      path: ".private/next" + width + ".png",
      fullPage: true,
    });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  }
  await p.setViewportSize({ width: 1440, height: 970 });
  await click("Batch history");
  await wait("Saved on this computer");
  await click("Verify evidence");
  await p.locator("input[type=file]").setInputFiles("evidence/run.json");
  await wait("Matches live ledger");
  await click("Payouts");
  await click("New payout");
  await wait("Review payout");
  const sample = JSON.parse(
    (await import("node:fs")).readFileSync("evidence/run.json"),
  );
  await p
    .locator("input[type=file]")
    .setInputFiles({
      name: "pay.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        "recipient,xlm\n" + sample.rows[0].recipient + ",0.0000001",
      ),
    });
  await click("Review payout");
  await wait("Fund 0.0000001 test XLM");
  await click("Back");
  await click("Payouts");
  console.log("navigation, verification and preview passed");
  if (process.argv.includes("--live")) {
    await click("New payout");
    await p.getByLabel("Batch name").fill("Contributor payouts");
    await click("Review payout");
    await click("Fund 80 test XLM");
    await wait("Batch funded");
    await click("Start A");
    await wait("Submitted");
    await click("Kill worker");
    await wait("Worker killed");
    await click("Recover with B");
    await wait("Test replay");
    await click("Test replay");
    await wait("Replay rejected · 04");
    await p.screenshot({ path: ".private/live.png", fullPage: true });
    console.log("Live recovery passed");
  }
} finally {
  await b.close();
  assert.deepEqual(errors, []);
}
