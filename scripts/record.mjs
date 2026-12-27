import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
mkdirSync(".private", { recursive: true, mode: 0o700 });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const ctx = await browser.newContext({
  viewport: { width: 1280, height: 900 },
  recordVideo: { dir: ".private/capture", size: { width: 1280, height: 900 } },
});
const p = await ctx.newPage();
p.on("pageerror", (e) => console.log("ERROR", e.message));
const start = Date.now();
const mark = async (text) => {
  console.log(Math.floor((Date.now() - start) / 100) / 10, text);
  await p.screenshot({ path: ".private/" + text + ".png" });
};
const button = (name) => p.getByRole("button", { name, exact: true });
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const until = async (text) => {
  await p
    .getByText(text, { exact: false })
    .first()
    .or(p.locator("p[role=alert]"))
    .first()
    .waitFor({ timeout: 160000 });
  if (await p.locator("p[role=alert]").count())
    throw Error(await p.locator("p[role=alert]").innerText());
};
try {
  await p.goto(
    process.env.LAB_URL || "https://manny-uncharted.github.io/relay-stellar/",
  );
  await p.evaluate(() => document.fonts.ready);
  await button("Run experiment").hover();
  await mark("before");
  await wait(3700);
  await button("Run experiment").click();
  await until("Disposable testnet");
  await mark("provision");
  await until("Fund batch · success");
  await mark("funded");
  await until("Worker A terminated");
  await mark("kill");
  await until("Worker B found");
  await mark("recover");
  await until("Payment 3 · success");
  await mark("almost");
  await until("Reconciled on Stellar");
  await mark("finish");
  await wait(3800);
  await button("Verify live").click();
  await until("Verified on Stellar");
  await mark("verified");
  await wait(4000);
  await button("Concurrent workers").click();
  await wait(1700);
  await mark("race");
  await button("Missing trustline").click();
  await wait(3600);
  await mark("trust");
  await button("Expired batch").click();
  await wait(3000);
  await button("Worker crash").click();
  await wait(2500);
  await mark("end");
} finally {
  await ctx.close();
  console.log(await p.video().path());
  await browser.close();
}
