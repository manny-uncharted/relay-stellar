import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const url =
  process.env.LAB_URL || "https://manny-uncharted.github.io/relay-stellar/";
mkdirSync(".private", { recursive: true, mode: 0o700 });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const p = await browser.newPage({ reducedMotion: "reduce" });
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const button = (name) => p.getByRole("button", { name, exact: true });
const run = async (name) => button(name).click();
const check = async () =>
  assert.ok(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    "Horizontal overflow at " + p.viewportSize().width,
  );
const until = async (message, timeout = 60000) => {
  await p
    .getByText(message, { exact: true })
    .or(p.locator("p[role=alert]"))
    .first()
    .waitFor({ timeout });
  assert.equal(
    await p
      .locator("p[role=alert]")
      .textContent({ timeout: 200 })
      .catch(() => ""),
    "",
  );
};
try {
  await p.goto(url, { waitUntil: "networkidle" });
  await p.keyboard.press("Tab");
  assert.ok(await p.locator("a:focus-visible").count());
  for (const width of [1440, 768, 375, 320]) {
    await p.setViewportSize({ width, height: 900 });
    await run("Lab");
    await check();
    await p.screenshot({
      path: ".private/lab" + width + ".png",
      fullPage: true,
    });
    await run("Results");
    await button("Verify 32 payouts").waitFor();
    await check();
    await p.screenshot({
      path: ".private/results" + width + ".png",
      fullPage: true,
    });
    await run("Recovery");
    await check();
    await p.getByLabel("Batch reference").fill('{"network":"stellar:pubnet"}');
    await run("Verify record");
    await p.getByText("Expected Stellar testnet").waitFor();
    await run("Wallet");
    await p.getByLabel("Recipient CSV").fill("recipient,amount\ninvalid,1");
    await run("Review destinations");
    await p.locator("p[role=alert]").waitFor();
    await check();
  }
  await run("Connect Varial");
  await p.getByText("Varial is not connected").waitFor();
  await p.setViewportSize({ width: 1280, height: 900 });
  await run("Results");
  await run("Verify 32 payouts");
  await until("Verified on Stellar");
  await run("Demo");
  await p.locator("video").evaluate(async (v) => {
    await v.play();
  });
  await p.waitForFunction(
    () => document.querySelector("video").currentTime > 0.3,
  );
  await run("Lab");
  for (const scenario of ["Worker crash", "Missing trustline"]) {
    await run(scenario);
    await run("Verify live");
    await until("Verified on Stellar");
    console.log("Verified", scenario);
  }
  await run("Recovery");
  const bad = JSON.parse(readFileSync("evidence/XLM-crash.json"));
  bad.rows[0].amount = "1";
  await p.getByLabel("Batch reference").fill(JSON.stringify(bad));
  await run("Verify record");
  await p
    .getByText("Snapshot differs from the live batch")
    .waitFor({ timeout: 60000 });
  if (process.argv.includes("--live")) {
    await run("Lab");
    await run("Worker crash");
    await run("Run experiment");
    await until("Reconciled on Stellar", 220000);
    await p.getByText("4 duplicate simulations rejected").waitFor();
    await run("Recovery");
    await run("Last funded batch");
    await run("Verify record");
    await until("Verified on Stellar");
    console.log("Fresh crash and recovery passed");
  }
  assert.deepEqual(errors, []);
  console.log("Public lab passed");
} finally {
  await browser.close();
}
